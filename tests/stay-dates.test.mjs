import test from 'node:test';
import assert from 'node:assert/strict';
import {validateStayDates,validateStay} from '../public/domain.mjs';

test('Datas podem avançar antes de escolher hóspedes, sem relaxar a validação da reserva',()=>{
 const stay={arrival:'2027-01-04',departure:'2027-01-06',adults:null,kids:0,ages:[]};
 assert.equal(validateStayDates(stay,'2026-12-26'),'');
 assert.match(validateStay(stay,'2026-12-26'),/adultos/);
 assert.equal(validateStay({...stay,adults:1},'2026-12-26'),'');
 assert.match(validateStay({...stay,adults:1,kids:1,ages:[]},'2026-12-26'),/idade/);
});
test('Entrada, saída, datas passadas e limite de estadia continuam obrigatórios na primeira etapa',()=>{
 for(const [arrival,departure] of [['',''],['2027-01-04',''],['2027-02-30','2027-03-02'],['2026-12-25','2026-12-27'],['2027-01-04','2027-01-04'],['2027-01-04','2027-01-03'],['2027-01-04','2027-02-04']])assert.ok(validateStayDates({arrival,departure},'2026-12-26'),arrival+' '+departure);
 assert.equal(validateStayDates({arrival:'2027-01-04',departure:'2027-02-03'},'2026-12-26'),'');
});
