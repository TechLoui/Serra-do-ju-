import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  artaxAvailabilityParams,
  artaxBookingPayload,
  verifyArtaxWebhook,
} from "../server/artax-contract.mjs";
const today = "2026-12-09";
const stay = {
  arrival: "2026-12-10",
  departure: "2026-12-12",
  adults: 2,
  kids: 2,
  ages: [0, 7],
};
const guest = {
  first_name: "Pessoa",
  last_name: "de teste",
  type: "guest",
  email: "teste@example.com",
  phone: "+55 (62) 99999-9999",
};
const selection = { roomTypeId: 32, rateplanId: 10 };
test("Consulta Artax envia adults, kids e todas as ages, incluindo zero", () => {
  const query = artaxAvailabilityParams(stay, { today });
  assert.equal(query.get("arrival_date"), stay.arrival);
  assert.equal(query.get("departure_date"), stay.departure);
  assert.equal(query.get("kids"), "2");
  assert.deepEqual(query.getAll("ages[]"), ["0", "7"]);
  assert.equal(
    artaxAvailabilityParams({ ...stay, kids: 0, ages: [] }, { today }).get(
      "kids",
    ),
    "0",
  );
  assert.throws(
    () => artaxAvailabilityParams({ ...stay, ages: [0] }, { today }),
    /INVALID_STAY/,
  );
});
test("Criação indexa categoria, preserva idades e ignora preço enviado pelo cliente", () => {
  const payload = artaxBookingPayload(
    {
      stay,
      guest,
      selection: { ...selection, price: 1 },
      couponCode: " ferias7 ",
    },
    { today },
  );
  assert.equal(payload.rateplan_id, 10);
  assert.deepEqual(payload.room_units, {
    32: { quantity: 1, adults: 2, kids: 2, ages: [0, 7] },
  });
  assert.equal(payload.guest.phone, "5562999999999");
  assert.equal(payload.coupon_code, "FERIAS7");
  payload.room_units[32].ages[0] = 5;
  assert.deepEqual(stay.ages, [0, 7]);
  assert.throws(
    () =>
      artaxBookingPayload(
        { stay, guest, selection: { roomTypeId: 32 } },
        { today },
      ),
    /INVALID_SELECTION/,
  );
  assert.throws(
    () =>
      artaxBookingPayload(
        { stay, guest, selection: { ...selection, quantity: 2 } },
        { today },
      ),
    /MULTI_UNIT/,
  );
});
test("Campos de contato/documento respeitam exigências da propriedade e enum document_type", () => {
  assert.throws(
    () =>
      artaxBookingPayload(
        {
          stay,
          selection,
          guest: { first_name: "Teste", type: "guest" },
          requiredGuestFields: ["phone"],
        },
        { today },
      ),
    /REQUIRED_GUEST_FIELD_PHONE/,
  );
  assert.throws(
    () =>
      artaxBookingPayload(
        { stay, selection, guest: { ...guest, document: "AB123" } },
        { today },
      ),
    /DOCUMENT_TYPE_REQUIRED/,
  );
  assert.equal(
    artaxBookingPayload(
      {
        stay,
        selection,
        guest: { ...guest, document: "AB123", document_type: "passport" },
      },
      { today },
    ).guest.document_type,
    "passport",
  );
  assert.equal(
    Object.hasOwn(
      artaxBookingPayload(
        { stay, selection, guest: { ...guest, document_type: "cpf" } },
        { today },
      ).guest,
      "document_type",
    ),
    false,
  );
});
const secret = "chave-ficticia-exclusiva-do-teste";
const timestamp = 1700000000;
const sign = (raw) =>
  `t=${timestamp},v1=${createHmac("sha256", secret)
    .update(timestamp + ".")
    .update(raw)
    .digest("hex")}`;
test("Webhook autentica bytes brutos, timestamp e evento; adulteração e replay são recusados", () => {
  const raw = Buffer.from(
    '{ "id":"evento-1", "event":"booking_confirmed", "data":{"booking_id":42}}',
  );
  const options = {
    secret,
    event: "booking_confirmed",
    signature: sign(raw),
    now: timestamp * 1000,
  };
  assert.equal(verifyArtaxWebhook(raw, options).bookingId, 42);
  assert.throws(
    () =>
      verifyArtaxWebhook(Buffer.from(JSON.stringify(JSON.parse(raw))), options),
    /INVALID_SIGNATURE/,
  );
  assert.throws(
    () =>
      verifyArtaxWebhook(raw, { ...options, now: (timestamp + 301) * 1000 }),
    /EXPIRED_SIGNATURE/,
  );
  assert.throws(
    () => verifyArtaxWebhook(raw, { ...options, event: "booking_canceled" }),
    /INVALID_EVENT/,
  );
});
test("Probe assinado do Artax não exige booking_id nem altera reserva", () => {
  const raw = Buffer.from(
    '{"id":"probe-1","event":"webhook-test","data":{"timestamp":"2026-12-09T12:00:00Z"}}',
  );
  assert.deepEqual(
    verifyArtaxWebhook(raw, {
      secret,
      event: "webhook-test",
      signature: sign(raw),
      now: timestamp * 1000,
    }),
    { id: "probe-1", event: "webhook-test", bookingId: null, probe: true },
  );
});
