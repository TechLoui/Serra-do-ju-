import test from 'node:test';
import assert from 'node:assert/strict';
import {createControlledCheckout} from '../server/checkout-test.mjs';
import {createPiriaCheckoutRoutes} from '../server/piria-checkout.mjs';
test('readiness excludes test inventory and never grants permission to sell or touches payments',async()=>{
 let reads=0;const checkout=createControlledCheckout({store:{},payments:{},env:{CHECKOUT_TEST_ENABLED:'true',CHECKOUT_TEST_ROOM_TYPE_ID:'8053',CHECKOUT_TEST_RATEPLAN_ID:'5088'},artax:{roomTypes:async()=>{reads++;return[{id:8053,name:'Teste '},{id:2,name:'Superior'}];},rateplans:async()=>[{id:5088,name:'Teste '}]},now:()=>123});
 const result=await checkout.readiness();assert.equal(result.commercialRoomCount,1);assert.equal(result.commercialRateplanCount,0);assert.equal(result.canBook,false);assert.equal(result.mode,'technical_only');assert.equal(reads,1);
 const secret='a'.repeat(64),route=createPiriaCheckoutRoutes({checkout,store:{},env:{PIRIA_CHECKOUT_ENABLED:'true',PIRIA_CHECKOUT_SECRET:secret},readBody:()=>{throw Error('Readiness must not read a body');}}),request=async authorization=>{const response={setHeader(){}};await route({method:'GET',headers:{authorization}},response,'/api/piria-checkout/readiness',(_req,res,status,data)=>Object.assign(res,{status,data}));return response;};
 assert.equal((await request('Bearer wrong')).status,401);assert.equal(reads,1);const safe=await request('Bearer '+secret);assert.equal(safe.status,200);assert.equal(safe.data.canBook,false);assert.ok(!JSON.stringify(safe.data).includes(secret));
});
