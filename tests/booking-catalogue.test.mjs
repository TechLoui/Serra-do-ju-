import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createBookingCatalogue} from '../server/booking-catalogue.mjs';
import {createApp} from '../server/app.mjs';
import {availabilityMarkup} from '../public/booking-availability.mjs';
import {addDays} from '../public/domain.mjs';
import {businessToday} from '../server/assistant-domain.mjs';
import {roomPhotos,roomPhotosMarkup} from '../public/room-photos.mjs';
const stay={arrival:addDays(businessToday(),3),departure:addDays(businessToday(),4),adults:2,kids:0,ages:[]};
const room={id:8055,name:'Quarto confortável ',adults_max:3,kids_max:1,party_max:3,units:[{id:'40615',name:'Confortável(4)'}]};
const site={rooms:{items:[{active:true,units:[4],description:'Acolhimento',photo:{src:'/media/categoria.webp',alt:'Quarto 4'}}]}};
const client=(plans=[{id:5088,name:'Teste '}],data={})=>({roomTypes:async()=>[room],rateplans:async()=>plans,availability:async()=>data});
const service=(artax=client(),readSite=async()=>site)=>createBookingCatalogue({artax,readSite});

test('Catálogo conserva a capacidade do PMS e usa a foto vinculada à mesma categoria se o Artax não tiver foto',async()=>{
 const data=await service().catalogue();
 assert.equal(data.categories[0].capacity.adults,3);
 assert.equal(data.categories[0].units[0].number,4);
 assert.equal(data.categories[0].photo.src,'/media/categoria.webp');
 assert.equal(data.categories[0].photos.length,1);
 const other=await service(client(),async()=>({rooms:{items:[{...site.rooms.items[0],units:[1,2,3]}]}})).catalogue();
 assert.equal(other.categories[0].photo,null);
 assert.equal(data.bookingEnabled,false);
});
test('Retorno vazio não vira oferta fictícia nem preço de hospedagem',async()=>{
 const value=await service().availability(stay);
 assert.equal(value.state,'no_availability');assert.equal(value.available,false);assert.deepEqual(value.offers,[]);
 const markup=availabilityMarkup({data:value},'https://wa.me/5562991716468');
 assert.match(markup,/Quarto confortável/);assert.doesNotMatch(markup,/R\$|data-select-room|520|640|780/);
});
test('Preço vem do PMS; capacidade total, taxas e dados incompletos impedem oferta incorreta',async()=>{
 const offer={room_type_id:8055,rateplan_id:9,room_name:'Quarto',rateplan_name:'Balcão',price:'349.90',allots:1,taxes:[]};
 const value=await service(client([{id:9,name:'Balcão'}],{8055:{9:offer}})).availability(stay);
 assert.equal(value.offers[0].amountCents,34990);assert.equal(value.mode,'read_only');
 const excess=await service(client([{id:9,name:'Balcão'}],{8055:{9:offer}})).availability({...stay,adults:3,kids:1,ages:[0]});
 assert.equal(excess.offers.length,0);
 await assert.rejects(service().availability({...stay,kids:1,ages:[]}),{code:'BOOKING_INVALID_STAY'});
 await assert.rejects(service(client([{id:9,name:'Balcão'}],{8055:{9:{...offer,taxes:[{}]}}})).availability(stay),{code:'BOOKING_PRICE_REQUIRES_REVIEW'});
});
test('API pública consulta sem credenciais no cliente; escrita ou origem externa são recusadas',async()=>{
 const server=await createApp({services:null,artaxClient:client(),env:{NODE_ENV:'test'}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 try{
  const cat=await fetch(origin+'/api/booking/catalogue');assert.equal(cat.status,200);assert.equal(cat.headers.get('cache-control'),'no-store');
  const result=await fetch(origin+'/api/booking/availability',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({stay})});
  assert.equal(result.status,200);assert.equal((await result.json()).state,'no_availability');
  const cross=await fetch(origin+'/api/booking/availability',{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:JSON.stringify({stay})});assert.equal(cross.status,403);
  const write=await fetch(origin+'/api/booking/catalogue',{method:'DELETE'});assert.equal(write.status,405);
 }finally{server.closeIdleConnections();await new Promise(resolve=>server.close(resolve));}
});

test('Plano chamado Teste permanece elegível quando o Artax retorna oferta real para uma categoria cadastrada',async()=>{const data={8055:{5088:{room_type_id:8055,rateplan_id:5088,rateplan_name:'Teste',price:'5.00',allots:1,taxes:[]}}};const result=await service(client([{id:5088,name:'Teste'}],data)).availability(stay);assert.equal(result.offers[0].amountCents,500);assert.equal(result.available,true);});

test('O motor da Serra do Juá usa somente o plano Básico/NET e preserva o estoque conferido no PMS', async () => {
 const plans = [{id:5091,name:'Básico'},{id:5099,name:"Ota's"}];
 const offer = {room_type_id:8055,rateplan_id:5091,rateplan_name:'Básico',price:465,allots:2,taxes:[]};
 const ota = {...offer,rateplan_id:5099,rateplan_name:"Ota's",price:744,allots:3};
 let availability = {8055:{5091:offer,5099:ota}};
 const artax = {...client(plans),availability:async()=>availability};
 const motor = createBookingCatalogue({artax,readSite:async()=>site,env:{NODE_ENV:'production'}});
 const data = await motor.availability(stay);
 assert.equal(data.commercialRateplanCount,1);
 assert.deepEqual(data.offers.map(({rateplanId,amountCents})=>[rateplanId,amountCents]),[[5091,46500]]);
 assert.equal(data.offers[0].inventoryBefore,3);
 const group = await motor.availabilityByRoom(stay,[{adults:1,kids:0,ages:[]},{adults:1,kids:0,ages:[]}]);
 assert.deepEqual(group.roomOffers.map(options=>options.map(option=>option.rateplanId)),[[5091],[5091]]);

 availability = {8055:{5099:ota}};
 const empty = await motor.availability(stay);
 assert.equal(empty.state,'no_availability');
 assert.deepEqual(empty.offers,[]);
});

test('Fotos do Artax têm prioridade, removem links inválidos e abrem uma galeria da categoria',async()=>{const row={room_type_id:8055,rateplan_id:5088,rateplan_name:'Básico',price:540,allots:1,taxes:[],main_image:'https://images.example/room4.jpg',images:['https://images.example/room4.jpg','https://images.example/room4-b.jpg','javascript:alert(1)','https://images.example/room4-c.jpg','https://images.example/room4-d.jpg']};const data=await service(client([{id:5088,name:'Básico'}],{8055:{5088:row}})).availability(stay),c=data.categories[0];assert.equal(c.photos.length,4);assert.equal(c.photo.src,row.main_image);assert.equal(roomPhotos(c).length,4);assert.match(roomPhotosMarkup(c),/Ver todas as 4 fotos/);assert.equal(roomPhotosMarkup({id:'empty',photos:[],photo:null}),'');assert.doesNotMatch(roomPhotosMarkup(c),/javascript:/);});
