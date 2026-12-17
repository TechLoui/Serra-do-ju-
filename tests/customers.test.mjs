import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../server/app.mjs";
import { createCustomerStore } from "../server/customers.mjs";
import { fakeFirestore } from "./helpers/firestore.mjs";
import { memoryServices } from "./helpers/memory.mjs";

test("importar novamente vincula a reserva sem apagar nascimento ou juntar homônimos", async () => {
  const store = createCustomerStore(fakeFirestore());
  const original = await store.capture({ name: "João da Serra", phone: "62999990001" }, [101], "spreadsheet");
  const newer = await store.capture({ name: "Joao da Serra", phone: "+55 62 99999-0001", birthDate: "1992-02-29" }, [102]);
  assert.equal(newer.id, original.id);
  const retry = await store.capture({ name: "João da Serra" }, [101], "spreadsheet");
  assert.equal(retry.birthDate, "1992-02-29");
  assert.equal(retry.phone, "62999990001");
  assert.deepEqual(retry.reservationIds, ["101", "102"]);
  await store.capture({ name: "João da Serra", phone: "62999990002" }, [103], "spreadsheet");
  const month = await store.list({ view: "birthdays", month: 2 });
  assert.deepEqual(month.counts, { all: 2, birthdays: 1, missing: 1 });
  assert.deepEqual(month.records.map((row) => row.id), [original.id]);
});

test("aniversário atualiza por link vigente uma única vez e exige acesso para consultar o cadastro", async (t) => {
  const customers = createCustomerStore(fakeFirestore());
  const server = await createApp({
    services: { ...memoryServices(), customers },
    env: { NODE_ENV: "test" },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  const request = (path, options) => fetch(origin + path, options);
  const cookie = "sj_session=test-session";
  const session = await request("/api/auth/session", { headers: { Cookie: cookie } }).then((r) => r.json());
  const authenticated = { Cookie: cookie, Origin: origin, "X-CSRF-Token": session.csrf, "Content-Type": "application/json" };
  const record = await customers.capture({ name: "Pessoa de Teste", email: "hospede@example.com" }, [105]);
  assert.equal((await request("/api/admin/customers")).status, 401);
  assert.equal((await request("/api/admin/customers/" + record.id + "/birthday-link", {
    method: "POST", headers: { ...authenticated, "X-CSRF-Token": "invalid" },
  })).status, 403);
  const issue = () => request("/api/admin/customers/" + record.id + "/birthday-link", {
    method: "POST", headers: authenticated, body: "{}",
  }).then(async (response) => {
    assert.equal(response.status, 201);
    return (await response.json()).url.split("#")[1];
  });
  const superseded = await issue();
  const token = await issue();
  const submit = (token, birthDate) => request("/api/customer-birthday", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ token, birthDate }),
  });
  assert.equal((await submit(superseded, "1996-05-15")).status, 410);
  assert.equal((await submit(token, "1996-02-30")).status, 400);
  const outcomes = await Promise.all([submit(token, "1996-05-15"), submit(token, "1996-05-15")]);
  assert.deepEqual(outcomes.map((response) => response.status).sort(), [200, 410]);
  const directory = await request("/api/admin/customers?view=birthdays&month=5", {
    headers: { Cookie: cookie },
  }).then((response) => response.json());
  assert.equal(directory.records[0].birthDate, "1996-05-15");
  assert.equal(directory.counts.missing, 0);
  assert.equal((await request("/atualizar-nascimento")).status, 200);
});
