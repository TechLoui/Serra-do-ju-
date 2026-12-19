import {validateParty,parseDate,addDays} from '../public/domain.mjs';
import {businessToday} from './assistant-domain.mjs';
const fail=(code,status=400)=>Object.assign(Error(code),{code,status});
export function createPriceCalendar({catalogue,now=Date.now,today=businessToday}={}){
 const cache=new Map(),pending=new Map();let used=0,windowAt=now();
 return {async prices(input){
  if(!input||Object.keys(input).some(k=>!['month','nights','adults','kids','ages'].includes(k))||!/^\d{4}-\d{2}$/.test(input.month||'')||!Number.isInteger(input.nights)||input.nights<1||input.nights>30||validateParty(input)||typeof input.adults!=='number'||typeof input.kids!=='number')throw fail('BOOKING_CALENDAR_INVALID');
  const {month,nights,adults,kids,ages}=input,first=month+'-01',current=today();
  if(!parseDate(first)||month<current.slice(0,7)||month>addDays(current,365).slice(0,7))throw fail('BOOKING_CALENDAR_INVALID');
  const promotionSettings=await catalogue.readPromotions?.();
  const key=JSON.stringify([month,nights,adults,kids,ages,promotionSettings?.revision]),old=cache.get(key);
  if(old?.until>now())return structuredClone(old.value);if(pending.has(key))return structuredClone(await pending.get(key));
  const task=(async()=>{
   const dates=[];for(let d=first;d.slice(0,7)===month;d=addDays(d,1))if(d>=current)dates.push(d);
   const view=await catalogue.catalogue(),requiresMultipleRooms=view.categories.length>0&&view.categories.every(c=>adults>c.capacity.adults||kids>c.capacity.kids||adults+kids>c.capacity.total);
   if(now()-windowAt>=60000){used=0;windowAt=now();}
   if(!requiresMultipleRooms&&used+dates.length>70)throw fail('BOOKING_CALENDAR_BUSY',429);
   if(!requiresMultipleRooms)used+=dates.length;
   let index=0;const days=new Array(dates.length);
   const worker=async()=>{for(;;){const at=index++;if(at>=dates.length)return;const arrival=dates[at];if(requiresMultipleRooms){days[at]={date:arrival,amountCents:null,state:'multiple_rooms'};continue;}
    try{const data=await catalogue.availability({arrival,departure:addDays(arrival,nights),adults,kids,ages},{catalogueView:view,sitePromotions:true,promotionSettings});const offer=data.offers.reduce((a,b)=>!a||b.amountCents<a.amountCents?b:a,null);days[at]={date:arrival,amountCents:offer?.amountCents??null,state:offer?'available':'unavailable'};}catch{days[at]={date:arrival,amountCents:null,state:'unknown'};}
   }};
   await Promise.all([worker(),worker()]);const amounts=days.filter(d=>d.amountCents!==null).map(d=>d.amountCents),minimumCents=amounts.length?Math.min(...amounts):null;
   const value={month,nights,adults,kids,ages,currency:'BRL',minimumCents,requiresMultipleRooms,days,checkedAt:new Date(now()).toISOString(),expiresAt:now()+300000};
   if(!days.some(d=>d.state==='unknown')){cache.set(key,{until:value.expiresAt,value});while(cache.size>32)cache.delete(cache.keys().next().value);}return value;
  })();pending.set(key,task);try{return structuredClone(await task);}finally{pending.delete(key);}
 }};
}
