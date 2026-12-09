import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDate,
  addDays,
  nightsBetween,
  validateStay,
  quoteDemo,
  escapeHTML,
} from "../public/domain.mjs";
test("Datas reais e virada de mês/ano são tratadas em UTC", () => {
  assert.equal(parseDate("2026-02-30"), null);
  assert.equal(parseDate("2026-13-01"), null);
  assert.equal(parseDate("09/12/2026"), null);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(nightsBetween("2026-12-31", "2027-01-02"), 2);
  assert.equal(nightsBetween("2028-02-28", "2028-03-01"), 2);
});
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
    { adults: 5 },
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
