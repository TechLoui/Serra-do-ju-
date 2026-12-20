import { money } from "./domain.mjs";
export const INSTALLMENT_THRESHOLD_CENTS = 120000;
export const DEFAULT_INSTALLMENT_POLICY = Object.freeze({
  revision: 0,
  maxInstallments: 3,
  interestEnabled: false,
  interestFrom: 2,
  monthlyInterestBps: 0,
});
export function validateInstallmentPolicy(value) {
  if (
    !value ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    !Number.isInteger(value.maxInstallments) ||
    value.maxInstallments < 1 ||
    value.maxInstallments > 12 ||
    typeof value.interestEnabled !== "boolean" ||
    !Number.isInteger(value.interestFrom) ||
    value.interestFrom < 2 ||
    value.interestFrom > 12 ||
    !Number.isInteger(value.monthlyInterestBps) ||
    value.monthlyInterestBps < 0 ||
    value.monthlyInterestBps > 10000 ||
    (value.interestEnabled &&
      (value.interestFrom > value.maxInstallments ||
        value.monthlyInterestBps === 0))
  )
    throw new Error("INVALID_INSTALLMENT_POLICY");
  return {
    revision: value.revision,
    maxInstallments: value.maxInstallments,
    interestEnabled: value.interestEnabled,
    interestFrom: value.interestFrom,
    monthlyInterestBps: value.monthlyInterestBps,
  };
}
export function installmentPlan(principalCents, installments, policy) {
  const rules = validateInstallmentPolicy(policy);
  if (
    !Number.isSafeInteger(principalCents) ||
    principalCents < 1 ||
    !Number.isInteger(installments) ||
    installments < 1 ||
    installments > rules.maxInstallments ||
    (installments > 1 && principalCents <= INSTALLMENT_THRESHOLD_CENTS)
  )
    throw new Error("INVALID_INSTALLMENT_PLAN");
  const hasInterest =
    rules.interestEnabled && installments >= rules.interestFrom;
  const count = BigInt(installments),
    principal = BigInt(principalCents);
  let total = principal;
  if (hasInterest) {
    // Tabela Price com razão inteira; sem erro binário no arredondamento de centavos.
    const base = 10000n,
      rate = BigInt(rules.monthlyInterestBps);
    const power = (base + rate) ** count;
    const numerator = principal * rate * count * power;
    const denominator = base * (power - base ** count);
    total = (numerator * 2n + denominator) / (denominator * 2n);
  }
  const totalCents = Number(total);
  if (!Number.isSafeInteger(totalCents) || totalCents < principalCents)
    throw new Error("INVALID_INSTALLMENT_PLAN");
  if (installments > 1 && total / count < 500n)
    throw new Error("INSTALLMENT_TOO_SMALL");
  return {
    installments,
    principalCents,
    totalCents,
    interestCents: totalCents - principalCents,
    installmentCents: Number((total * 2n + count) / (count * 2n)),
    hasInterest,
    monthlyInterestBps: hasInterest ? rules.monthlyInterestBps : 0,
    policyRevision: rules.revision,
  };
}
export function installmentOptions(principalCents, policy) {
  const rules = validateInstallmentPolicy(policy),
    options = [];
  const maximum = principalCents > INSTALLMENT_THRESHOLD_CENTS ? rules.maxInstallments : 1;
  for (let count = 1; count <= maximum; count++) {
    try {
      options.push(installmentPlan(principalCents, count, rules));
    } catch (error) {
      if (error.message !== "INSTALLMENT_TOO_SMALL") throw error;
    }
  }
  return options;
}
export function installmentLabel(plan) {
  const approximate =
    plan.installmentCents * plan.installments !== plan.totalCents;
  return `${plan.installments}x de ${approximate ? "≈ " : ""}${money(plan.installmentCents)} · ${plan.installments === 1 ? "à vista" : plan.hasInterest ? "com juros" : "sem juros"}`;
}
