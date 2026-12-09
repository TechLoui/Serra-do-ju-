/** Orquestração independente de fornecedor. Não é exposta até a homologação. */
export function createCheckout({
  pms,
  payments,
  store,
  enabled = false,
  now = () => Date.now(),
}) {
  return {
    async quote(stay, category) {
      if (!enabled) throw new Error("BOOKING_NOT_ENABLED");
      const quote = await pms.quote(stay, category);
      if (
        !Number.isSafeInteger(quote.totalCents) ||
        quote.totalCents <= 0 ||
        quote.currency !== "BRL" ||
        quote.expiresAt <= now()
      )
        throw new Error("INVALID_QUOTE");
      // O valor sempre vem do PMS. O navegador recebe uma referência imutável.
      return store.createQuote({
        ...quote,
        stay,
        category,
        depositCents: Math.ceil(quote.totalCents / 2),
      });
    },
    async begin({ quoteId, guest, paymentToken, idempotencyKey }) {
      if (!enabled) throw new Error("BOOKING_NOT_ENABLED");
      if (!/^[a-zA-Z0-9_-]{16,100}$/.test(idempotencyKey || ""))
        throw new Error("INVALID_IDEMPOTENCY_KEY");
      const quote = await store.getQuote(quoteId);
      if (!quote || quote.expiresAt <= now()) throw new Error("QUOTE_EXPIRED");
      // O adapter de storage deve fazer aquisição atômica e rejeitar outra cotação
      // para a mesma chave. Nunca reenvia uma cobrança com resultado incerto.
      const claim = await store.acquire(idempotencyKey, quoteId, {
        depositCents: quote.depositCents,
        currency: "BRL",
      });
      if (!claim.acquired) return claim.existing;
      let hold;
      try {
        hold = await pms.hold(quote);
        await store.update(idempotencyKey, {
          state: "payment_pending",
          holdId: hold.id,
        });
        const payment = await payments.create({
          amountCents: quote.depositCents,
          currency: "BRL",
          paymentToken,
          reference: idempotencyKey,
          guest,
        });
        await store.update(idempotencyKey, {
          paymentId: payment.id,
          state: "payment_pending",
        });
        return { state: "payment_pending", reference: idempotencyKey };
      } catch (e) {
        // Falha de rede pode ter ocorrido depois da cobrança: conciliar antes de
        // cancelar o bloqueio ou permitir nova tentativa.
        await store.update(idempotencyKey, {
          state: "reconciliation_required",
          holdId: hold?.id || null,
        });
        throw new Error("RECONCILIATION_REQUIRED", { cause: e });
      }
    },
    async reconcile(reference) {
      if (!enabled) throw new Error("BOOKING_NOT_ENABLED");
      return store.withLease(reference, async (record) => {
        if (record.state === "confirmed") return record;
        const payment = record.paymentId
          ? await payments.get(record.paymentId)
          : await payments.findByReference(reference);
        if (!payment)
          return store.update(reference, { state: "reconciliation_required" });
        if (
          payment.reference !== reference ||
          payment.amountCents !== record.depositCents ||
          payment.currency !== "BRL"
        )
          throw new Error("PAYMENT_MISMATCH");
        if (payment.status !== "paid")
          return store.update(reference, {
            state:
              payment.status === "failed"
                ? "payment_failed"
                : "payment_pending",
          });
        // PMS deve ter confirmação idempotente por referência externa.
        const reservation = await pms.confirm({
          holdId: record.holdId,
          reference,
          paymentId: payment.id,
        });
        if (reservation.status !== "confirmed")
          return store.update(reference, {
            state: "reconciliation_required",
            paymentId: payment.id,
          });
        return store.update(reference, {
          state: "confirmed",
          paymentId: payment.id,
          pmsId: reservation.id,
        });
      });
    },
  };
}
