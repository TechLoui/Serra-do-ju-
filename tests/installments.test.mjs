import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_INSTALLMENT_POLICY as defaults,
  validateInstallmentPolicy,
  installmentPlan,
  installmentOptions,
  installmentLabel,
} from "../public/installments.mjs";
test("Sem juros preserva o total exato mesmo quando a divisão deixa centavos", () => {
  const plan = installmentPlan(100001, 3, defaults);
  assert.equal(plan.totalCents, 100001);
  assert.equal(plan.interestCents, 0);
  assert.equal(plan.installmentCents, 33334);
  assert.match(installmentLabel(plan), /≈/);
});
test("Juros começam no plano configurado; parcelas anteriores continuam sem acréscimo", () => {
  const policy = {
    ...defaults,
    maxInstallments: 6,
    interestEnabled: true,
    interestFrom: 3,
    monthlyInterestBps: 200,
  };
  assert.equal(installmentPlan(100000, 2, policy).interestCents, 0);
  assert.ok(installmentPlan(100000, 3, policy).interestCents > 0);
  assert.equal(installmentPlan(100000, 1, policy).hasInterest, false);
  const price = installmentPlan(100000, 2, { ...policy, interestFrom: 2 });
  assert.equal(price.totalCents, 103010);
  assert.equal(price.interestCents, 3010);
  assert.equal(price.installmentCents, 51505);
  assert.equal(
    installmentPlan(100000, 3, { ...policy, monthlyInterestBps: 100 })
      .totalCents,
    102007,
  );
});
test("Desativar juros ignora taxa guardada; máximo e tipos inválidos são recusados", () => {
  assert.equal(
    installmentPlan(100000, 3, { ...defaults, monthlyInterestBps: 500 })
      .interestCents,
    0,
  );
  for (const bad of [
    { maxInstallments: 0 },
    { maxInstallments: 13 },
    { maxInstallments: "3" },
    { interestEnabled: "true" },
    { interestFrom: 1 },
    { monthlyInterestBps: 1.5 },
    { monthlyInterestBps: -1 },
    { interestEnabled: true, monthlyInterestBps: 0 },
    { interestEnabled: true, interestFrom: 4, monthlyInterestBps: 100 },
  ])
    assert.throws(
      () => validateInstallmentPolicy({ ...defaults, ...bad }),
      /INVALID_INSTALLMENT_POLICY/,
    );
  assert.throws(
    () => installmentPlan(100000, 4, defaults),
    /INVALID_INSTALLMENT_PLAN/,
  );
  assert.throws(
    () => installmentPlan(100000, 2.5, defaults),
    /INVALID_INSTALLMENT_PLAN/,
  );
});
test("Mínimo de parcela limita ofertas sem aumentar o principal; overflow é recusado", () => {
  assert.deepEqual(
    installmentOptions(999, defaults).map((p) => p.installments),
    [1],
  );
  assert.deepEqual(
    installmentOptions(1000, defaults).map((p) => p.installments),
    [1, 2],
  );
  assert.throws(
    () =>
      installmentPlan(Number.MAX_SAFE_INTEGER, 12, {
        ...defaults,
        maxInstallments: 12,
        interestEnabled: true,
        monthlyInterestBps: 10000,
      }),
    /INVALID_INSTALLMENT_PLAN/,
  );
});
