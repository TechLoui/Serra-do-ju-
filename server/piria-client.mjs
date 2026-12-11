import {randomUUID,createHash} from 'node:crypto';

const failure=(code,status=503)=>Object.assign(Error(code),{code,status});
const toolNames=new Set(['atualizar_estadia','consultar_disponibilidade','preparar_checkout','continuar_no_site','chamar_equipe']);
export function createPiriaClient({env=process.env,fetchImpl=fetch}={}){
  const secret=env.PIRIA_ASSISTANT_SECRET;
  const businessId=env.PIRIA_ASSISTANT_BUSINESS_ID||'diretorio-pousada-serra-do-jua';
  let endpoint;
  try{
    const url=new URL(env.PIRIA_ASSISTANT_URL);
    const local=env.NODE_ENV!=='production'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    if((url.protocol==='https:'||local&&url.protocol==='http:')&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/api/piria/serra/assistant')endpoint=url.href;
  }catch{}
  const configured=env.PIRIA_ASSISTANT_ENABLED==='true'&&!!endpoint&&typeof secret==='string'&&/^[A-Za-z0-9_-]{48,128}$/.test(secret);
  let lastContextHash,lastContext;
  async function request(data,path=''){
    if(!configured)throw failure('PIRIA_NOT_CONFIGURED');
    try{
      const response=await fetchImpl(endpoint+path,{method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+secret,Accept:'application/json',...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});
      if(!response.ok||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||'')){const code=response.status===429?'PIRIA_RATE_LIMIT':response.status===409?'PIRIA_CONTEXT_CONFLICT':'PIRIA_UNAVAILABLE';await response.body?.cancel();throw failure(code);}
      let size=0;const chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>131072)throw failure('PIRIA_INVALID_RESPONSE');chunks.push(Buffer.from(chunk));}
      const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(value.provider!=='piria'||value.businessId!==businessId||value.exclusive!==true)throw failure('PIRIA_SCOPE_INVALID');
      return value;
    }catch(error){if(/^PIRIA_/.test(error.code||''))throw error;throw failure('PIRIA_UNAVAILABLE');}
  }
  return{
    configured,model:'piria-serra',provider:'piria',
    async sendBookingNotice(value){return request(value,'/notifications');},
    async getWhatsApp(){return request(undefined,'/whatsapp');},
    async connectWhatsApp(){return request({confirm:true},'/whatsapp/connect');},
    async disconnectWhatsApp(){return request({confirm:true},'/whatsapp/disconnect');},
    async syncContext(data,{force=false}={}){
      const {whatsappEnabled,...context}=data,key=createHash('sha256').update(JSON.stringify(context)).digest('hex');
      if(!force&&!('whatsappEnabled'in data)&&lastContextHash===key)return lastContext;
      const value=await request(data,'/context');lastContextHash=key;lastContext=value;return value;
    },
    async probe(){const value=await request();return{authenticated:true,model:'piria-serra',modelAvailable:value.available===true,checkedAt:new Date().toISOString()};},
    async complete({messages,tools=[]}){
      const value=await request({requestId:randomUUID(),messages,tools}),message=value.message,calls=message?.tool_calls||[];
      if(message?.role!=='assistant'||message.content!=null&&(typeof message.content!=='string'||message.content.length>6000)||!Array.isArray(calls)||calls.length>3||calls.some(c=>c.type!=='function'||typeof c.id!=='string'||!/^[\w-]{1,200}$/.test(c.id)||!toolNames.has(c.function?.name)||typeof c.function.arguments!=='string'||c.function.arguments.length>6000))throw failure('PIRIA_INVALID_RESPONSE');
      return{role:'assistant',content:message.content||null,...(calls.length?{tool_calls:calls}:{})};
    },
  };
}
