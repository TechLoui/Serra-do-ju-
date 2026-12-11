// Verifica somente handshake e geração do QR. Não pareia conta nem envia mensagens.
import {setTimeout as delay} from "node:timers/promises";
import {fakeFirestore} from "../tests/helpers/firestore.mjs";
import {createAssistantStore} from "../server/assistant-store.mjs";
import {createWhatsappGateway} from "../server/whatsapp.mjs";
const gateway=createWhatsappGateway({store:createAssistantStore({db:fakeFirestore()}),assistant:{turn:async()=>{throw new Error("TEST_DOES_NOT_SEND");}}});
try {
 await gateway.start({pair:true});
 const until=Date.now()+35000;
 while(Date.now()<until){const s=gateway.status();if(s.qr){console.log(JSON.stringify({qrGenerated:true,state:s.state,accountPaired:false,messagesSent:0}));break;}if(s.state==="error")break;await delay(500);}
 if(!gateway.status().qr){console.log(JSON.stringify({qrGenerated:false,state:gateway.status().state,code:gateway.status().lastError}));process.exitCode=1;}
} finally {await gateway.stop();}
