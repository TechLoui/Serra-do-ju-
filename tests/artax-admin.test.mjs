import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createArtaxAdmin, createArtaxWriteStore } from "../server/artax-admin.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";

const actor = { uid: "admin" };
function fixture() {
  const calls = [];
  const journal = createArtaxWriteStore(fakeFirestore());
  const client = createArtaxAdmin({
    env: { ARTAX_PRIVATE_API_KEY: "fixture-private" },
    artax: {
      async roomTypes() {
        return [{ id: 14, name: "Varanda", adults_max: 2, kids_max: 1, party_max: 3, units: [{ id: "12345", name: "UH 1" }] }];
      },
      async rateplans() { return [{ id: 20, name: "Básico" }]; },
    },
    journal,
    fetchImpl: async (url, options) => {
      const path = new URL(url).pathname.replace("/pms-api/v1", "");
      assert.equal(options.headers.Authorization, "Bearer fixture-private");
      assert.equal(new URL(url).origin, "https://artaxnet.com");
      assert.equal(options.redirect, "error");
      const body = options.body instanceof FormData ? options.body : options.body && JSON.parse(options.body);
      calls.push({ path, method: options.method, body, query: new URL(url).search });
      if (path === "/booking/100") return Response.json({
        booking_id: 100, status: 2, adults: 2, kids: 0, rooms: [{ unit_id: "12345", name: "UH 1" }],
        total_reservation: 530.75, total_paid: 0, holder_guest: { name: "Pessoa de Teste" },
      });
      if (path === "/booking/create") return Response.json({ booking_id: 100 });
      if (path.endsWith("/web-check-in")) return Response.json({ booking_id: 100, webcheckin_at: "2027-01-03 10:00:00" });
      if (path.endsWith("/upload-file")) return Response.json({ booking_id: 100, attached_count: 1, file_ids: [10] });
      if (path === "/coupons" && options.method === "GET") return Response.json({ coupons: [{
        code: "SERRA10", discount_type: "percentage", discount_value: 10, quantity: 5,
        starts_at: "2027-01-01", expire_at: "2027-02-28", period_start: "2027-02-01", period_end: "2027-02-28",
        room_types: [{ id: 14, name: "Varanda" }], rateplans: [{ id: 20, name: "Básico" }],
      }] });
      if (path === "/coupons") return Response.json({ code: "SERRA10" });
      if (path === "/payment-methods") return Response.json({ payment_methods: [{ id: 6, name: "Pix", type: "in" }] });
      if (path === "/cost-centers") return Response.json({ cost_centers: [{ id: 9, name: "Hospedagem" }] });
      if (path.endsWith("/payments")) return Response.json({ bills: [{ bill_id: 12 }] });
      if (path === "/housekeeping/units/status") return new Response(null, { status: 204 });
      throw new Error("Chamada inesperada");
    },
  });
  return { client, calls, journal };
}

test("pré-reserva preserva ocupação por categoria e só envia cada intenção uma vez", async () => {
  const { client, calls } = fixture();
  const year = new Date().getFullYear() + 1;
  const input = {
    requestId: randomUUID(), arrival: year + "-01-03", departure: year + "-01-05", rateplanId: 20,
    guest: { type: "guest", first_name: "Pessoa", last_name: "de Teste" },
    rooms: [{ categoryId: 14, quantity: 1, adults: 2, kids: 1, ages: [0], price: 530 }], comment: "Teste local",
  };
  assert.deepEqual(await client.createBooking(input, actor), { id: 100 });
  assert.deepEqual(await client.createBooking(input, actor), { id: 100 });
  await assert.rejects(client.createBooking({ ...input, comment: "Diferente" }, actor), { code: "ARTAX_ADMIN_REQUEST_CONFLICT" });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.room_units, { 14: { price: 530, quantity: 1, adults: 2, kids: 1, ages: [0] } });
});

test("lista cupons do Artax com a validade e os nomes das restrições", async () => {
  const { client, calls } = fixture();
  const result = await client.coupons(new URLSearchParams({ arrival: "2027-02-08", departure: "2027-02-09" }));
  assert.equal(calls[0].query, "?available=true&arrival_date=2027-02-08&departure_date=2027-02-09");
  assert.deepEqual(result.records, [{
    code: "SERRA10", type: "percentage", value: 10, quantity: 5,
    startsAt: "2027-01-01", expiresAt: "2027-02-28", periodStart: "2027-02-01", periodEnd: "2027-02-28",
    roomTypes: ["Varanda"], rateplans: ["Básico"],
  }]);
});

test("lança o pagamento em reais com vencimento e meio permitido", async () => {
  const { client, calls } = fixture();
  assert.deepEqual(await client.registerPayments(100, { requestId: randomUUID(),
    payments: [{ methodId: 6, centerId: 9, cents: 53075, installments: 2, dueDate: "2027-01-03", confirmed: false }],
  }, actor), { saved: true, billIds: [12] });
  assert.deepEqual(calls.find((call) => call.path.endsWith("/payments")).body.payments[0], {
    payment_method_id: 6, cost_center_id: 9, gross_amount: 530.75, installments: 2, due_date: "2027-01-03", confirmed: false,
  });
});

test("pré-check-in valida a unidade e conta o titular uma vez", async () => {
  const { client, calls } = fixture();
  const guest = {
    is_guest: true, first_name: "Pessoa", last_name: "Teste", birthdate: "1989-02-12",
    email: "guest@example.com", phone: "62999990001", document: "TEST123", document_type: "passport",
    zip_code: "72980000", street: "Test Street", street_number: "10", neighborhood: "Bairro",
    country: "BRA", state: "GO", city: "Pirenópolis",
  };
  const person = { first_name: "Outra", last_name: "Pessoa", birthdate: "1996-02-29", gender: 0 };
  await assert.rejects(client.registerCheckin(100, { requestId: randomUUID(), guest, occupied_units: { 46: [person] } }, actor));
  assert.equal(calls.filter((call) => call.method !== "GET").length, 0);
  assert.equal((await client.registerCheckin(100, { requestId: randomUUID(), guest, occupied_units: { 12345: [person] },
    trip_purpose: "leisure_vocation" }, actor)).saved, true);
  assert.deepEqual(calls.find((call) => call.method === "POST").body.occupied_units, { 12345: [person] });
});

test("anexo usa multipart, cupom usa as restrições da propriedade e limpeza usa o estado do Artax", async () => {
  const { client, calls } = fixture();
  await assert.rejects(client.attachFile(100, { requestId: randomUUID(), file: { name: "fixture.pdf", base64: "bm90LXBkZg==" } }, actor),
    { code: "ARTAX_ADMIN_INVALID_FILE" });
  await client.attachFile(100, { requestId: randomUUID(), file: {
    name: "fixture.pdf", base64: Buffer.from("%PDF-1.7\nExample").toString("base64"),
  } }, actor);
  assert.equal(calls[0].body.get("file").type, "application/pdf");
  assert.equal(calls[0].body.has("urls"), false);
  const result = await client.createCoupon({ requestId: randomUUID(), name: "Serra", coupon: "serra10", quantity: 10,
    type: "percentage", value: 10, roomTypes: [14], rateplans: [20] }, actor);
  assert.deepEqual(result, { code: "SERRA10" });
  assert.deepEqual(calls[1].body, { coupon: "SERRA10", name: "Serra", discount_type: "percentage",
    discount_value: 10, quantity: 10, room_types: [14], rateplans: [20] });
  await client.housekeepingAction("status", { requestId: randomUUID(), units: [{ id: 12345, status: "clean" }] }, actor);
  assert.deepEqual(calls[2].body, { units: [{ unit_id: 12345, status: "clean" }] });
});

test("quando o resultado do fornecedor é incerto, o histórico impede nova escrita com a mesma intenção", async () => {
  const { journal } = fixture();
  const intent = { requestId: randomUUID(), operation: "booking.create", fingerprint: "same", user: actor };
  let sends = 0;
  const write = () => { sends++; throw new Error("network"); };
  await assert.rejects(journal.run(intent, write), { code: "ARTAX_ADMIN_REVIEW" });
  await assert.rejects(journal.run(intent, write), { code: "ARTAX_ADMIN_REVIEW" });
  assert.equal(sends, 1);
  assert.equal((await journal.list())[0].state, "review");
});
