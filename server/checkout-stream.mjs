// SSE autenticado: somente status, sem dados do titular ou código Pix.
export async function streamCheckout({req,res,checkout,id,user,connections}) {
 const initial=await checkout.get(id,user);
 const count=connections.get(user.uid)||0;
 if(count>=4)throw Object.assign(new Error('CHECKOUT_STREAM_LIMIT'),{status:429});
 connections.set(user.uid,count+1);
 let stopped=false,unsubscribe,heartbeat,expiry;
 const close=()=>{if(stopped)return;stopped=true;clearInterval(heartbeat);clearTimeout(expiry);unsubscribe?.();const n=connections.get(user.uid)||1;if(n<=1)connections.delete(user.uid);else connections.set(user.uid,n-1);if(!res.writableEnded)res.end();};
 res.once('close',close);
 res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
 const send=value=>{if(stopped)return;const {id,state,gatewayStatus,syncState,observedAt}=value;if(!res.write('event: payment\ndata: '+JSON.stringify({id,state,gatewayStatus,syncState,observedAt})+'\n\n'))close();};
 heartbeat=setInterval(()=>{if(!stopped&&!res.write(': heartbeat\n\n'))close();},15000);heartbeat.unref?.();
 expiry=setTimeout(close,5*60000);expiry.unref?.();
 send(initial);
 try{const stop=await checkout.watch(id,user,send,close);if(stopped)stop();else unsubscribe=stop;}catch{close();}
}
