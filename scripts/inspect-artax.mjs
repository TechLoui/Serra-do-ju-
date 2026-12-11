// Consulta somente leitura para inspecionar oferta e unidade monetária de teste.
import {createArtaxClient} from "../server/artax-client.mjs";
import {businessToday} from "../server/assistant-domain.mjs";
import {addDays} from "../public/domain.mjs";
const client=createArtaxClient();
const roomTypes=await client.roomTypes(),rateplans=await client.rateplans();
console.log(JSON.stringify({roomTypes,rateplans}));
const stay={arrival:addDays(businessToday(),1),departure:addDays(businessToday(),2),adults:1,kids:0,ages:[]};
console.log(JSON.stringify({stay,availability:await client.availability(stay)}));
