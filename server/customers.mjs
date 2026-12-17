import { createHash, randomBytes, randomUUID } from "node:crypto";
import { parseDate } from "../public/domain.mjs";
import { businessToday } from "./assistant-domain.mjs";

const customerFields = ["name", "email", "phone", "birthDate"];
const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const fold = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const fail = (status, code) => Object.assign(Error(code), { status, code });

export function validateBirthDate(value, today = businessToday()) {
  if (value === "") return "";
  if (typeof value !== "string" || !parseDate(value) || value < "1900-01-01" || value > today)
    throw fail(400, "CUSTOMER_BIRTH_DATE_INVALID");
  return value;
}

function profileFields(input) {
  const clean = {};
  for (const key of customerFields) {
    const value = input[key] ?? "";
    if (typeof value !== "string") throw fail(400, "CUSTOMER_INVALID");
    clean[key] = value.trim();
  }
  clean.name = clean.name.replace(/\s+/gu, " ");
  clean.email = clean.email.toLowerCase();
  clean.phone = clean.phone.replace(/\D/g, "");
  if (clean.name.length < 2 || clean.name.length > 180 ||
    (clean.email && (clean.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email))) ||
    (clean.phone && !/^\d{8,15}$/.test(clean.phone)))
    throw fail(400, "CUSTOMER_INVALID");
  clean.birthDate = validateBirthDate(clean.birthDate);
  return clean;
}

function contactKeys(profile) {
  const { name, email, phone } = profile;
  const normalizedPhone = phone.length > 11 && phone.startsWith("55") ? phone.slice(2) : phone;
  return [
    ...(email ? [hash(JSON.stringify([fold(name), "email", email]))] : []),
    ...(phone ? [hash(JSON.stringify([fold(name), "phone", normalizedPhone]))] : []),
  ];
}

const publicRow = (id, value) => ({
  id,
  name: value.name,
  email: value.email || "",
  phone: value.phone || "",
  birthDate: value.birthDate || "",
  reservationIds: value.reservationIds || [],
  revision: value.revision,
});

export function createCustomerStore(db, { now = Date.now } = {}) {
  const customer = (id) => {
    if (typeof id !== "string" || !idPattern.test(id)) throw fail(404, "NOT_FOUND");
    return db.doc("customers/" + id);
  };
  const identity = (key) => db.doc("customerIdentities/" + key);
  const link = (value) => db.doc("customerBirthdayLinks/" + value);

  async function save(input, { id, revision, reservationIds = [], source = "manual" } = {}) {
    const profile = profileFields(input);
    const automatic = source !== "manual";
    const reservations = [...new Set(reservationIds.map(String))];
    if (reservations.some((value) => !/^\d{1,20}$/.test(value))) throw fail(400, "CUSTOMER_INVALID");
    const bookingKeys = reservations.map((value) => hash("artax:" + value));
    const keys = [...contactKeys(profile), ...bookingKeys];
    return db.runTransaction(async (tx) => {
      const identities = await Promise.all(keys.map((key) => tx.get(identity(key))));
      const matches = [...new Set(identities.map((item) => item.data()?.customerId).filter(Boolean))];
      if (matches.length > 1 || (matches.length && (id ? matches[0] !== id : !automatic)))
        throw fail(409, "CUSTOMER_DUPLICATE");
      const reference = customer(id || matches[0] || randomUUID());
      const current = (await tx.get(reference)).data();
      if (id && !current) throw fail(404, "NOT_FOUND");
      if (id && current.revision !== revision) throw fail(409, "CUSTOMER_CHANGED");
      const fields = automatic && current
        ? Object.fromEntries(customerFields.map((key) => [key, current[key] || profile[key]]))
        : profile;
      const combined = [...new Set([...(current?.reservationIds || []), ...reservations])];
      const unchanged = current && customerFields.every((key) => fields[key] === current[key]) &&
        combined.length === (current.reservationIds || []).length;
      const record = unchanged ? current : {
        ...current,
        ...fields,
        source: current?.source || source,
        reservationIds: combined,
        createdAt: current?.createdAt || new Date(now()).toISOString(),
        updatedAt: new Date(now()).toISOString(),
        revision: (current?.revision || 0) + 1,
        ...(fields.birthDate ? { pendingBirthdayLink: null } : {}),
      };
      if (!unchanged) tx.set(reference, record);
      for (let index = 0; index < keys.length; index++) {
        if (!identities[index].exists) tx.set(identity(keys[index]), { customerId: reference.id });
      }
      return publicRow(reference.id, record);
    });
  }

  return {
    capture: (profile, reservationIds, source = "booking") => save(profile, { reservationIds, source }),
    async birthDateForReservation(bookingId) {
      const match = (await identity(hash("artax:" + bookingId)).get()).data();
      if (!match?.customerId) return "";
      return (await customer(match.customerId).get()).data()?.birthDate || "";
    },
    async save(id, input) {
      if (Object.keys(input).some((key) => ![...customerFields, "revision"].includes(key)))
        throw fail(400, "CUSTOMER_INVALID");
      if (id && !Number.isSafeInteger(input.revision)) throw fail(400, "CUSTOMER_INVALID");
      return save(input, { id, revision: input.revision });
    },
    async list({ view = "all", month, query = "", page = 1 } = {}) {
      if (!["all", "birthdays", "missing"].includes(view) || !Number.isInteger(page) || page < 1 ||
        (month != null && (!Number.isInteger(month) || month < 1 || month > 12)) || query.length > 254)
        throw fail(400, "CUSTOMER_INVALID");
      const records = (await db.collection("customers").get()).docs.map((item) => publicRow(item.id, item.data()));
      const selectedMonth = String(month || Number(businessToday().slice(5, 7))).padStart(2, "0");
      const matchesMonth = (item) => item.birthDate.slice(5, 7) === selectedMonth;
      const search = fold(query.trim());
      const matching = records.filter((item) =>
        (view === "all" || (view === "missing" ? !item.birthDate : matchesMonth(item))) &&
        fold([item.name, item.email, item.phone].join(" ")).includes(search),
      );
      matching.sort((a, b) =>
        (view === "birthdays" ? a.birthDate.slice(8).localeCompare(b.birthDate.slice(8)) : 0) ||
        a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id),
      );
      const pageSize = 25;
      return {
        records: matching.slice((page - 1) * pageSize, page * pageSize),
        counts: {
          all: records.length,
          birthdays: records.filter(matchesMonth).length,
          missing: records.filter((item) => !item.birthDate).length,
        },
        matching: matching.length,
        pageSize,
      };
    },
    async issueLink(id) {
      const reference = customer(id);
      const token = randomBytes(32).toString("base64url");
      const digest = hash(token);
      const expiresAt = now() + 7 * 86400000;
      await db.runTransaction(async (tx) => {
        const current = (await tx.get(reference)).data();
        if (!current) throw fail(404, "NOT_FOUND");
        if (current.birthDate) throw fail(409, "CUSTOMER_BIRTH_DATE_PRESENT");
        tx.set(link(digest), { customerId: id, expiresAt });
        tx.set(reference, { ...current, pendingBirthdayLink: digest });
      });
      return { url: "/atualizar-nascimento#" + token, expiresAt };
    },
    async submitBirthDate(token, value) {
      if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) throw fail(410, "CUSTOMER_LINK_EXPIRED");
      const birthDate = validateBirthDate(value);
      if (!birthDate) throw fail(400, "CUSTOMER_BIRTH_DATE_INVALID");
      const digest = hash(token);
      await db.runTransaction(async (tx) => {
        const invitation = (await tx.get(link(digest))).data();
        if (!invitation || invitation.expiresAt <= now()) throw fail(410, "CUSTOMER_LINK_EXPIRED");
        const reference = customer(invitation.customerId);
        const current = (await tx.get(reference)).data();
        if (!current || current.birthDate || current.pendingBirthdayLink !== digest)
          throw fail(410, "CUSTOMER_LINK_EXPIRED");
        tx.set(reference, {
          ...current,
          birthDate,
          pendingBirthdayLink: null,
          revision: current.revision + 1,
          updatedAt: new Date(now()).toISOString(),
        });
        tx.set(link(digest), { expiresAt: 0 });
      });
    },
  };
}
