import { businessToday } from "./assistant-domain.mjs";
import { decimalCents } from "./checkout-test.mjs";

const fail = code => Object.assign(new Error(code), { code });
const confirmedStatus = detail => [2, 3, 4].includes(Number(detail.status));

export function createBookingSettlement({ store, payments, bookings, catalogue, verify, env }) {
  async function paymentMethod(method, brand) {
    const methods = (await bookings.paymentMethods()).filter(
      method => Number.isSafeInteger(method.id) && method.id > 0 && ["in", "both"].includes(method.type),
    );
    const named = method => String(method.name).normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
    if (method === "credit") {
      const names = { Visa: ["visa"], Master: ["master", "mastercard"], Elo: ["elo"], Amex: ["amex", "american express"] };
      const candidates = methods.filter(item => names[brand]?.some(label => named(item) === "credito " + label));
      if (candidates.length !== 1) throw fail("ARTAX_CREDIT_PAYMENT_METHOD_REQUIRED");
      return candidates[0].id;
    }
    const configured = env.ARTAX_PIX_PAYMENT_METHOD_ID?.trim();
    const cielo = methods.filter(method => ["pix cielo", "cielo pix"].includes(named(method)));
    const candidates = configured
      ? methods.filter(method => String(method.id) === configured)
      : cielo.length ? cielo : methods.filter(method => named(method) === "pix");
    if (candidates.length !== 1) throw fail("ARTAX_PIX_PAYMENT_METHOD_REQUIRED");
    return candidates[0].id;
  }

  async function synchronize(paymentId) {
    const payment = await payments.findPayment(paymentId);
    if (!/^SJREAL[A-F0-9]{18}$/.test(payment?.reference || "") || payment.gatewayStatus !== 2 ||
        payment.syncState !== "awaiting_pms" || !["pix", "credit"].includes(payment.paymentMethod)) return;
    const flow = await store.getForPayment(payment);
    if (!flow) throw fail("ARTAX_PAYMENT_BOOKING_MISMATCH");
    if (flow.pmsPaymentRecorded && flow.reservationConfirmed) return;

    const update = patch => store.update(flow.id, flow.owner, patch);
    const detail = async () => {
      const result = await bookings.detail(flow.pmsBookingId);
      verify(result, flow, { allowRecordedPayment: true });
      if (![1, 2, 3, 4].includes(Number(result.status))) throw fail("ARTAX_BOOKING_NOT_ACTIVE");
      return result;
    };
    try {
      let booking = await detail();
      const paid = decimalCents(booking.total_paid);
      if (paid === flow.offer.amountCents && !flow.pmsSettlementAttemptedAt)
        throw fail("ARTAX_PAYMENT_ALREADY_RECORDED");
      if (!paid) {
        if (flow.pmsSettlementAttemptedAt) throw fail("ARTAX_PAYMENT_AWAITING_VERIFICATION");
        const methodId = flow.pmsPaymentMethodId || await paymentMethod(flow.method, flow.cardBrand);
        if (!await store.claimSettlement(flow.id, flow.owner)) return;
        const bill = await bookings.addPayment({
          bookingId: flow.pmsBookingId, methodId, amountCents: flow.offer.amountCents,
          dueDate: businessToday(),
          reference: flow.reference, paymentId,
          ...(flow.method === "credit" ? { method: "credit", installments: payment.installments } : {}),
        });
        await update({ pmsBillId: bill.billId });
        booking = await detail();
        if (decimalCents(booking.total_paid) !== flow.offer.amountCents)
          throw fail("ARTAX_PAYMENT_AWAITING_VERIFICATION");
      }
      const inventoryReserved = !catalogue.inventoryReserved || await catalogue.inventoryReserved(flow);
      await update({
        paymentReceived: true, observedStatus: 2, pmsPaymentRecorded: true, pmsStatus: Number(booking.status),
        pmsSettlementError: inventoryReserved ? null : "ARTAX_INVENTORY_NOT_VERIFIED",
        inventoryReserved, reservationConfirmed: inventoryReserved && confirmedStatus(booking),
      });
      if (!inventoryReserved) throw fail("ARTAX_INVENTORY_NOT_VERIFIED");
    } catch (error) {
      await store.markSettlementError(flow.id, flow.owner, error.code || "ARTAX_PAYMENT_PENDING_REVIEW");
      throw error;
    }
  }

  return { pixMethod: () => paymentMethod("pix"), creditMethod: brand => paymentMethod("credit", brand), synchronize };
}
