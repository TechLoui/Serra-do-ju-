import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDate,
  addDays,
  nightsBetween,
  validateStay,
  quoteDemo,
  escapeHTML,
  partyLabel,
} from "../public/domain.mjs";
test("Datas reais e virada de mês/ano são tratadas em UTC", () => {
  assert.equal(parseDate("2026-02-30"), null);
  assert.equal(parseDate("2026-13-01"), null);
  assert.equal(parseDate("09/12/2026"), null);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(nightsBetween("2026-12-31", "2027-01-02"), 2);
  assert.equal(nightsBetween("2028-02-28", "2028-03-01"), 2);
});
test('Consulta aceita grupos acima de três adultos sem alterar capacidade de um quarto',()=>{const stay={arrival:'2026-12-12',departure:'2026-12-13',adults:12,kids:0,ages:[]};assert.equal(validateStay(stay,'2026-12-11'),'');assert.throws(()=>quoteDemo('garden',stay));});
test("Reserva rejeita passado, saída inválida, prazo longo e ocupação inválida", () => {
  const today = "2026-12-09";
  const base = { arrival: "2026-12-10", departure: "2026-12-12", adults: 2 };
  assert.equal(validateStay(base, today), "");
  for (const bad of [
    { arrival: "2026-12-08" },
    { departure: "2026-12-10" },
    { departure: "2026-12-09" },
    { departure: "2027-02-10" },
    { adults: 0 },
    { adults: 13 },
    { adults: 1.5 },
    { arrival: "invalid" },
  ])
    assert.notEqual(validateStay({ ...base, ...bad }, today), "");
});
test("Cotação ilustrativa usa centavos inteiros e respeita capacidade", () => {
  const stay = { arrival: "2026-12-10", departure: "2026-12-13", adults: 2 };
  assert.deepEqual(quoteDemo("garden", stay), {
    nights: 3,
    nightlyCents: 52000,
    totalCents: 156000,
  });
  assert.throws(() => quoteDemo("unknown", stay));
  assert.throws(() => quoteDemo("garden", { ...stay, adults: 3 }));
  assert.throws(() =>
    quoteDemo("garden", { ...stay, departure: stay.arrival }),
  );
});
test("Texto editável é escapado antes de entrar em templates HTML", () => {
  assert.equal(
    escapeHTML('<img src=x onerror="alert(1)">'),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
  );
});

test("Crianças exigem uma idade por hóspede, preservando bebê de zero anos", () => {
  const stay = {
    arrival: "2026-12-10",
    departure: "2026-12-12",
    adults: 1,
    kids: 1,
    ages: [0],
  };
  assert.equal(validateStay(stay, "2026-12-09"), "");
  for (const changes of [
    { ages: [] },
    { ages: [null] },
    { ages: [""] },
    { ages: ["0"] },
    { ages: [-1] },
    { ages: [18] },
    { ages: [1.5] },
    { ages: [0, 4] },
    { kids: -1 },
    { kids: 5 },
  ])
    assert.notEqual(validateStay({ ...stay, ...changes }, "2026-12-09"), "");
  assert.equal(partyLabel(stay, true), "1 adulto · 1 criança (menos de 1 ano)");
  assert.equal(
    partyLabel({ ...stay, kids: 2, ages: [1, 7] }, true),
    "1 adulto · 2 crianças (1 ano, 7 anos)",
  );
});

test("Crianças não desaparecem da ocupação nem autorizam exceder capacidade ilustrativa", () => {
  const stay = {
    arrival: "2026-12-10",
    departure: "2026-12-12",
    adults: 1,
    kids: 1,
    ages: [6],
  };
  assert.equal(quoteDemo("garden", stay).nights, 2);
  assert.throws(
    () => quoteDemo("garden", { ...stay, adults: 2 }),
    /2 hóspedes/,
  );
  assert.throws(() => quoteDemo("garden", { ...stay, ages: [] }), /idade/);
});

test('Composição em branco não assume adultos nem ausência de crianças',()=>{
 assert.equal(partyLabel({adults:null,kids:null}),'Informe os hóspedes');
 assert.equal(partyLabel({adults:2,kids:null}),'2 adultos · crianças a informar');
 assert.notEqual(validateStay({arrival:'2026-12-12',departure:'2026-12-14',adults:2,kids:null},'2026-12-10'),'');
});
