import {businessToday,validateStay} from '../public/domain.mjs';
import {applySitePromotions,artaxAmount,emptyPromotions} from './site-promotions.mjs';
import gallery from '../public/gallery.json' with {type:'json'};
import {applyBookingTerms,emptyBookingTerms} from '../public/booking-terms.mjs';
const technical=name=>/(?:^|\s)(?:teste?|test|ensaio)(?:\s|$)/i.test(String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,''));
const fail=(code,status=503)=>Object.assign(Error(code),{code,status});
const integer=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=1000;
const SERRA_NET_RATEPLAN_ID = 5091;
const photosById = new Map(gallery.photos.map(photo => [photo.id, photo]));
// Seleção do acervo da pousada por categoria e conjunto de UHs.
const roomGallery = {
 'confortavel': [68, 69],
 'confortavel-varanda': [128, 130, 131],
 'superior-varanda': [146, 33, 35],
 'superior-mata': [8, 9, 10],
 'premium-varanda': [166, 167, 174],
 'premium-mata': [41, 38, 42],
};
function roomGalleryPhotos(editorial, name) {
 if (!editorial) return [];
 const pictures = [editorial.photo, ...(roomGallery[editorial.id] || []).map(number =>
  photosById.get('foto-' + String(number).padStart(3, '0')))];
 return [...new Map(pictures.filter(photo => photo?.src).map(({src,thumb}) => [src,{src,thumb,alt:name}])).values()];
}
function artaxPhotos(rows,name){const urls=rows.flatMap(r=>[r?.main_image,...(Array.isArray(r?.images)?r.images:[]),...(Array.isArray(r?.photos)?r.photos:[])]).map(p=>typeof p==='string'?p:p?.url).filter(p=>{try{const u=new URL(p);return p.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}});return [...new Set(urls)].slice(0,30).map(src=>({src,alt:name}));}
export function createBookingCatalogue({artax,readSite,readPromotions=emptyPromotions,readTerms=emptyBookingTerms,env={},now=Date.now}){
 const configuredId = env.ARTAX_BOOKING_RATEPLAN_ID?.trim();
 const bookingPlanId = configuredId ? Number(configuredId) : env.NODE_ENV === 'production' ? SERRA_NET_RATEPLAN_ID : null;
 const bookingPlans = plans => bookingPlanId === null ? plans : plans.filter(plan => plan.id === bookingPlanId);
 async function catalogue(){
  const [rooms,plans,site]=await Promise.all([artax.roomTypes(),artax.rateplans(),readSite()]);
  const categories=rooms.filter(r=>!technical(r.name)).map(r=>{
   if(!integer(r.adults_max,1)||!integer(r.kids_max)||!integer(r.party_max,1)||!Array.isArray(r.units))throw fail('BOOKING_INVALID_CATALOGUE');
   const units=r.units.map(u=>({id:String(u.id),name:String(u.name).trim(),number:Number(/\((\d+)\)\s*$/.exec(String(u.name))?.[1])||null}));
   const numbers=units.map(u=>u.number).filter(Boolean).sort((a,b)=>a-b);
   const editorial=site.rooms.items.find(item=>item.active&&numbers.length===units.length&&JSON.stringify([...item.units].sort((a,b)=>a-b))===JSON.stringify(numbers));
   const name=r.name.trim();
   const pictures=artaxPhotos([r],name);
   const photos=pictures.length?pictures:roomGalleryPhotos(editorial,name);
   return{id:String(r.id),name,capacity:{adults:r.adults_max,kids:r.kids_max,total:r.party_max},units,description:editorial?.description||'',photos,photo:photos[0]||null};
  });
  return{provider:'artax',mode:'read_only',bookingEnabled:false,categories,commercialRateplanCount:bookingPlans(plans).length,checkedAt:new Date(now()).toISOString()};
 }
 async function availability(stay,{catalogueView,fresh=false,sitePromotions=false,promotionSettings,paymentMethod,allowCreditPreview}={}){
  const today=businessToday(new Date(now()));
  if(!stay||Object.keys(stay).some(k=>!['arrival','departure','adults','kids','ages'].includes(k))||typeof stay.adults!=='number'||typeof stay.kids!=='number'||validateStay(stay,today))throw fail('BOOKING_INVALID_STAY',400);
  const [view,data,plans,terms]=await Promise.all([catalogueView?structuredClone(catalogueView):catalogue(),artax.availability(stay,{fresh}),artax.rateplans(),readTerms()]);
  const validPlans=new Set(plans.map(p=>p.id));
  const bookablePlans=new Set(bookingPlans(plans).map(p=>p.id));
  const byId=new Map(view.categories.map(c=>[c.id,c]));
  const rows=Object.values(data||{}).flatMap(row=>Object.values(row||{}));
  view.categories=view.categories.map(c=>{const photos=artaxPhotos(rows.filter(r=>String(r?.room_type_id)===c.id),c.name);return photos.length?{...c,photos,photo:photos[0]}:c;});
  const stockRows=rows.filter(r=>r&&validPlans.has(r.rateplan_id)&&byId.has(String(r.room_type_id))&&integer(r.allots,1));
  const stockByCategory=new Map();
  for (const row of stockRows) {
   stockByCategory.set(row.room_type_id,Math.max(stockByCategory.get(row.room_type_id)||0,row.allots));
  }
  let offers=stockRows.filter(r=>bookablePlans.has(r.rateplan_id)).map(r=>{
   const category=byId.get(String(r.room_type_id));
   const amountCents=artaxAmount(r.price);
   if(amountCents===null||!Array.isArray(r.taxes))throw fail('BOOKING_INVALID_OFFER');
   if(!amountCents||r.taxes.length)throw fail('BOOKING_PRICE_REQUIRES_REVIEW');
   if(stay.adults>category.capacity.adults||stay.kids>category.capacity.kids||stay.adults+stay.kids>category.capacity.total)return null;
   return{id:r.room_type_id+':'+r.rateplan_id,roomTypeId:r.room_type_id,rateplanId:r.rateplan_id,categoryId:category.id,name:category.name,rateplanName:String(r.rateplan_name).trim(),amountCents,currency:'BRL',availableUnits:r.allots,inventoryBefore:stockByCategory.get(r.room_type_id),cancellationPolicy:String(r.cancellation_policy||''),prepaymentPolicy:String(r.prepayment_policy||'')};
  }).filter(Boolean).map(offer=>applyBookingTerms(offer,terms));
  if(sitePromotions&&offers.length){
   const settings = promotionSettings || await readPromotions();
   const queries = new Map();
   const readAvailability = (period, options) => {
    const key = period.arrival + ':' + period.departure;
    if (!queries.has(key)) queries.set(key, artax.availability(period, options));
    return queries.get(key);
   };
   const price = method => applySitePromotions({offers,stay,settings,readAvailability,fresh,paymentMethod:method,today});
   if(!allowCreditPreview) offers = await price(paymentMethod);
   else {
    const [common, pix] = await Promise.all([price(), price('pix')]);
    const hasCreditRule = settings?.items?.some(rule => rule.active && rule.paymentMethod === 'credit');
    const credit = hasCreditRule ? await price('credit') : common;
    // A condição exibida deve poder ser concluída pelo meio anunciado.
    const payableByCard = credit.map(offer => allowCreditPreview(offer, stay));
    const extraCreditSavings = credit.reduce((total, offer, i) => total + (payableByCard[i] ? common[i].amountCents - offer.amountCents : 0), 0);
    const extraPixSavings = pix.reduce((total, offer, i) => total + common[i].amountCents - offer.amountCents, 0);
    const method = paymentMethod || (extraCreditSavings > extraPixSavings ? 'credit' : 'pix');
    offers = common.map((offer, i) => {
     const selectedMethod = method === 'credit' && !payableByCard[i] && !paymentMethod ? 'pix' : method;
     const deal = selectedMethod === 'pix' ? pix[i] : credit[i];
     const priceSummary = ({ amountCents, discountCents = 0 }) => ({ amountCents, discountCents });
     return {...deal,
      ...(deal.amountCents < offer.amountCents ? {promotionPaymentMethod:selectedMethod} : {}),
      paymentPrices:{pix:priceSummary(pix[i]),credit:{...priceSummary(payableByCard[i] ? credit[i] : offer),
       ...(!payableByCard[i] ? {available:false} : {})}},
     };
    });
   }
  }
  return{...view,stay,offers,requiresMultipleRooms:view.categories.length>0&&view.categories.every(c=>stay.adults>c.capacity.adults||stay.kids>c.capacity.kids||stay.adults+stay.kids>c.capacity.total),available:offers.length>0,state:!view.commercialRateplanCount?'awaiting_rates':offers.length?'quote_only':'no_availability',checkedAt:new Date(now()).toISOString()};
 }
 async function availabilityByRoom(stay, rooms, {fresh=false,sitePromotions=false,paymentMethod,allowCreditPreview}={}) {
  const base = await catalogue();
  const promotionSettings=sitePromotions?await readPromotions():undefined;
  const queries = new Map();
  const results = await Promise.all(rooms.map(({adults,kids,ages}) => {
   const party = {adults,kids,ages:[...ages].sort((a,b)=>a-b)};
   const key = JSON.stringify(party);
   if(!queries.has(key)) queries.set(key,availability({arrival:stay.arrival,departure:stay.departure,...party},{catalogueView:base,fresh,sitePromotions,promotionSettings,paymentMethod,allowCreditPreview}));
   return queries.get(key);
  }));
  const categories = base.categories.map(category => {
   const pictures = results.flatMap(result => result.categories.find(item => item.id === category.id)?.photos || []);
   const photos = [...new Map(pictures.map(photo => [photo.src, photo])).values()].slice(0,30);
   return {...category,photos,photo:photos[0]||null};
  });
  return {...base,categories,roomOffers:results.map(result=>result.offers),offers:[],available:results.every(result=>result.available),state:!base.commercialRateplanCount?'awaiting_rates':results.every(result=>result.available)?'quote_only':'no_availability'};
 }
 async function inventoryReserved({ stay, selection, offer }) {
  const units = offer.units || [{
   roomTypeId: offer.roomTypeId, availableUnits: offer.availableUnits, inventoryBefore: offer.inventoryBefore, quantity: 1,
  }];
  artax.invalidateAvailability?.();
  const queries = new Map();
  const check = async unit => {
   const room = selection.rooms?.find(item => item.roomTypeId === unit.roomTypeId) || stay;
   const party = { adults: room.adults, kids: room.kids, ages: [...room.ages].sort((a,b)=>a-b) };
   const key = JSON.stringify(party);
   if (!queries.has(key))
    queries.set(key, artax.availability({ arrival: stay.arrival, departure: stay.departure, ...party }, { fresh: true }));
   const available = await queries.get(key);
   const rows = Object.values(available).flatMap(row => Object.values(row || {}));
   const relevant = rows.filter(item => Number(item.room_type_id) === Number(unit.roomTypeId));
   if (relevant.some(item => !integer(item.allots))) throw fail("ARTAX_INVALID_OFFER");
   const remaining = Math.max(0, ...relevant.map(item => item.allots));
   return remaining <= (unit.inventoryBefore ?? unit.availableUnits) - unit.quantity;
  };
  return (await Promise.all(units.map(check))).every(Boolean);
 }
 return{catalogue,availability,availabilityByRoom,inventoryReserved,readPromotions,readCoupons:artax.coupons};
}
