import {validateStay} from '../public/domain.mjs';
import {businessToday} from './assistant-domain.mjs';
const technical=name=>/(?:^|\s)(?:teste?|test|ensaio)(?:\s|$)/i.test(String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,''));
const fail=(code,status=503)=>Object.assign(Error(code),{code,status});
const integer=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=1000;
export function createBookingCatalogue({artax,readSite,now=Date.now}){
 async function catalogue(){
  const [rooms,plans,site]=await Promise.all([artax.roomTypes(),artax.rateplans(),readSite()]);
  const categories=rooms.filter(r=>!technical(r.name)).map(r=>{
   if(!integer(r.adults_max,1)||!integer(r.kids_max)||!integer(r.party_max,1)||!Array.isArray(r.units))throw fail('BOOKING_INVALID_CATALOGUE');
   const units=r.units.map(u=>({id:String(u.id),name:String(u.name).trim(),number:Number(/\((\d+)\)\s*$/.exec(String(u.name))?.[1])||null}));
   const numbers=units.map(u=>u.number).filter(Boolean).sort((a,b)=>a-b);
   const editorial=site.rooms.items.find(item=>item.active&&numbers.length===units.length&&JSON.stringify([...item.units].sort((a,b)=>a-b))===JSON.stringify(numbers));
   return{id:String(r.id),name:r.name.trim(),capacity:{adults:r.adults_max,kids:r.kids_max,total:r.party_max},units,description:editorial?.description||'',photo:editorial?.photo?{src:editorial.photo.src,alt:editorial.photo.alt||r.name.trim()}:null};
  });
  return{provider:'artax',mode:'read_only',bookingEnabled:false,categories,commercialRateplanCount:plans.filter(p=>!technical(p.name)).length,checkedAt:new Date(now()).toISOString()};
 }
 async function availability(stay){
  if(!stay||Object.keys(stay).some(k=>!['arrival','departure','adults','kids','ages'].includes(k))||typeof stay.adults!=='number'||typeof stay.kids!=='number'||validateStay(stay,businessToday()))throw fail('BOOKING_INVALID_STAY',400);
  const [view,data,plans]=await Promise.all([catalogue(),artax.availability(stay),artax.rateplans()]);
  const validPlans=new Set(plans.filter(p=>!technical(p.name)).map(p=>p.id));
  const byId=new Map(view.categories.map(c=>[c.id,c]));
  const offers=Object.values(data||{}).flatMap(row=>Object.values(row||{})).filter(r=>r&&validPlans.has(r.rateplan_id)&&byId.has(String(r.room_type_id))&&integer(r.allots,1)).map(r=>{
   const category=byId.get(String(r.room_type_id));
   if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(String(r.price))||!Array.isArray(r.taxes))throw fail('BOOKING_INVALID_OFFER');
   const [whole,fraction='']=String(r.price).split('.');const amountCents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
   if(!amountCents||r.taxes.length)throw fail('BOOKING_PRICE_REQUIRES_REVIEW');
   if(stay.adults>category.capacity.adults||stay.kids>category.capacity.kids||stay.adults+stay.kids>category.capacity.total)return null;
   return{id:r.room_type_id+':'+r.rateplan_id,roomTypeId:r.room_type_id,rateplanId:r.rateplan_id,categoryId:category.id,name:category.name,rateplanName:String(r.rateplan_name).trim(),amountCents,currency:'BRL',availableUnits:r.allots,cancellationPolicy:String(r.cancellation_policy||''),prepaymentPolicy:String(r.prepayment_policy||'')};
  }).filter(Boolean);
  return{...view,stay,offers,available:offers.length>0,state:!view.commercialRateplanCount?'awaiting_rates':offers.length?'quote_only':'no_availability',checkedAt:new Date(now()).toISOString()};
 }
 return{catalogue,availability};
}
