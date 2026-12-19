import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { ARTAX_BASE, artaxBookingPayload } from "./artax-contract.mjs";
import { validateBirthDate } from "./customers.mjs";
import { parseDate } from "../public/domain.mjs";

const fail = (status, code, fields = []) => Object.assign(Error(code), { status, code, fields });
const invalid = () => fail(400, "ARTAX_ADMIN_INVALID");
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const sameKeys = (value, allowed) => value && !Array.isArray(value) && typeof value === "object" &&
  Object.keys(value).every((key) => allowed.includes(key));
const timeFormat = /^([01]\d|2[0-3]):[0-5]\d$/;
const note = (value) => {
  if (value !== undefined && (typeof value !== "string" || value.length > 500)) throw invalid();
  return value?.trim() || "";
};
const id = (value) => {
  if (!/^\d{1,15}$/.test(String(value)) || !positive(Number(value))) throw invalid();
  return Number(value);
};
const statusCodes = [1, 2, 3, 4, 5, 6];
const purposes = ["shopping", "conference_trade_show", "studies_courses", "leisure_vocation", "business", "family_friends", "religion", "health", "other"];
const transports = ["plane", "car", "bus", "motorcycle", "ship_ferry_boat", "train", "bicycle", "on_foot", "other"];
const occupantFields = ["first_name", "last_name", "birthdate", "gender", "phone", "email", "document_type", "document"];
const holderFields = ["first_name", "last_name", "birthdate", "phone", "email", "document_type", "document",
  "occupation", "zip_code", "street", "street_number", "neighborhood", "country", "state", "city"];
const tripFields = ["arriving_from", "next_destination", "trip_purpose", "arriving_by", "license_plate", "model", "color_car"];
const checkinIdentity = (person, allowed) => {
  if (!sameKeys(person, allowed)) throw invalid();
  const result = {};
  for (const key of allowed) {
    if (person[key] == null || person[key] === "") continue;
    if (key === "is_guest" && typeof person[key] === "boolean") result[key] = person[key];
    else if (key === "gender" && [0, 1, 2].includes(person[key])) result[key] = person[key];
    else if (key !== "is_guest" && key !== "gender" && typeof person[key] === "string" && person[key].length <= 254)
      result[key] = person[key].trim();
    else throw invalid();
  }
  return result;
};
function attachmentUrl(value) {
  if (typeof value !== "string" || value.length > 2048) throw invalid();
  let url;
  try { url = new URL(value); } catch { throw invalid(); }
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      isIP(url.hostname.replace(/^\[|\]$/g, "")) || !url.hostname.includes(".") ||
      /\.(?:local|internal|localhost|lan|test|invalid|example)\.?$/i.test(url.hostname)) throw invalid();
  return url.href;
}
function attachmentFile(file) {
  if (!sameKeys(file, ["name", "base64"]) || typeof file.name !== "string" || typeof file.base64 !== "string" ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(file.base64) || file.base64.length > Math.ceil(2 * 1024 * 1024 / 3) * 4) throw invalid();
  const bytes = Buffer.from(file.base64, "base64");
  if (!bytes.length || bytes.length > 2 * 1024 * 1024 || bytes.toString("base64") !== file.base64) throw invalid();
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const type = (extension === "jpg" || extension === "jpeg") && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? "image/jpeg" :
    extension === "png" && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png" :
    extension === "pdf" && bytes.subarray(0, 5).toString() === "%PDF-" ? "application/pdf" : null;
  if (!type) throw fail(400, "ARTAX_ADMIN_INVALID_FILE");
  return { bytes, type, name: file.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(-120) };
}
const publicBooking = (value) => ({
  id: value.booking_id,
  status: value.status,
  arrival: value.checkin,
  departure: value.checkout,
  holder: value.holder_guest?.name || "",
  provider: value.provider || "",
  units: value.units || "",
  checkinSubmittedAt: value.webcheckin_at || null,
});
const cents = (value) => Number.isFinite(value) ? Math.round(value * 100) : null;
function checkinUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password &&
        /(?:^|\.)artaxnet\.(?:com|net|com\.br)$/.test(url.hostname)) return url.href;
  } catch {}
  return "";
}

/** One durable record for each write intent, without holding guest information or the payload. */
export function createArtaxWriteStore(db, now = Date.now) {
  return {
    async list() {
      const result = await db.collection("artaxAdminActions").orderBy("createdAt", "desc").limit(50).get();
      return result.docs.map((doc) => {
        const { operation, state, target, createdAt, result } = doc.data();
        return { id: doc.id, operation, state, target, createdAt, result: result || null };
      });
    },
    async run({ requestId, operation, fingerprint, user, target = null }, write) {
      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId || "")) throw invalid();
      const ref = db.doc("artaxAdminActions/" + requestId.toLowerCase());
      const intent = {
        operation, fingerprint, target, actor: user.uid, state: "sending",
        createdAt: new Date(now()).toISOString(),
      };
      const old = await db.runTransaction(async (tx) => {
        const previous = (await tx.get(ref)).data();
        if (previous) return previous;
        tx.create(ref, intent);
        return null;
      });
      if (old) {
        if (old.fingerprint !== fingerprint || old.actor !== user.uid) throw fail(409, "ARTAX_ADMIN_REQUEST_CONFLICT");
        if (old.state === "saved") return old.result;
        if (old.state === "refused") throw fail(422, "ARTAX_ADMIN_REFUSED");
        throw fail(409, "ARTAX_ADMIN_REVIEW");
      }
      let result;
      try {
        result = await write();
      } catch (error) {
        const refused = error.notSent || [400, 401, 403, 404, 409, 422, 429].includes(error.upstreamStatus);
        await ref.set({ ...intent, state: refused ? "refused" : "review", code: error.code || "ARTAX_ADMIN_REVIEW" });
        if (refused) throw error;
        throw fail(409, "ARTAX_ADMIN_REVIEW");
      }
      await ref.set({ ...intent, state: "saved", result });
      return result;
    },
  };
}

export function createArtaxAdmin({ env, artax, journal, budget, fetchImpl = fetch, now = Date.now }) {
  const key = env.ARTAX_PRIVATE_API_KEY?.trim();
  const inflight = new Map(), requests = [];
  let pausedUntil = 0;
  async function send(method, path, payload) {
    const skip = (status, code) => Object.assign(fail(status, code), { notSent: true });
    if (!key) throw skip(503, "ARTAX_CREDENTIALS_MISSING");
    const at = now();
    if (at < pausedUntil) throw skip(503, "ARTAX_CONNECTION_PAUSED");
    while (requests.length && at - requests[0] >= 60000) requests.shift();
    if (requests.length >= 25) throw skip(429, "ARTAX_LOCAL_RATE_LIMIT");
    if (budget && !budget.take()) throw skip(429, "ARTAX_LOCAL_RATE_LIMIT");
    requests.push(at);
    let response;
    const multipart = payload instanceof FormData;
    try {
      response = await fetchImpl(ARTAX_BASE + path, {
        method, redirect: "error", signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: "Bearer " + key, Accept: "application/json",
          ...(payload && !multipart ? { "Content-Type": "application/json" } : {}),
        },
        ...(payload ? { body: multipart ? payload : JSON.stringify(payload) } : {}),
      });
    } catch { throw fail(503, "ARTAX_NETWORK_ERROR"); }
    if (!response.ok) {
      const status = response.status;
      if ([401, 403].includes(status)) pausedUntil = at + 60000;
      if (status === 429) {
        pausedUntil = at + 60000;
        budget?.pause();
      }
      const body = await response.json().catch(() => null);
      const fields = Object.keys(body?.details || {}).filter((field) => /^[\w.\-\[\]]{1,90}$/.test(field)).slice(0, 12);
      const error = status === 404 ? fail(404, "NOT_FOUND") :
        [400, 422].includes(status) ? fail(422, "ARTAX_ADMIN_REFUSED", fields) :
        status === 429 ? fail(429, "ARTAX_RATE_LIMIT") :
        fail(503, [401, 403].includes(status) ? "ARTAX_AUTH_REJECTED" : "ARTAX_HTTP_ERROR");
      throw Object.assign(error, { upstreamStatus: status });
    }
    if (response.status === 204) return {};
    return response.json().catch(() => { throw fail(503, "ARTAX_INVALID_RESPONSE"); });
  }
  function get(path) {
    if (!inflight.has(path)) {
      inflight.set(path, send("GET", path).finally(() => inflight.delete(path)));
    }
    return inflight.get(path);
  }
  function change({ operation, method, path, payload, requestId, user, target, result, identity = payload }) {
    if (!journal) throw fail(503, "ARTAX_ADMIN_STORAGE");
    const fingerprint = createHash("sha256").update(JSON.stringify([method, path, identity])).digest("hex");
    return journal.run({ requestId, operation, fingerprint, user, target }, async () => {
      const reply = await send(method, path, payload);
      return result ? result(reply) : { saved: true };
    });
  }
  const array = (value) => {
    if (!Array.isArray(value)) throw fail(503, "ARTAX_INVALID_RESPONSE");
    return value;
  };
  async function booking(bookingId) {
    const value = await get("/booking/" + id(bookingId));
    if (value?.booking_id !== Number(bookingId)) throw fail(503, "ARTAX_INVALID_RESPONSE");
    return {
      ...publicBooking(value),
      email: value.holder_guest?.email || "",
      phones: Array.isArray(value.holder_guest?.phones) ? value.holder_guest.phones : [],
      totalCents: cents(value.total_reservation),
      paidCents: cents(value.total_paid),
      adults: value.adults,
      kids: value.kids,
      comment: value.comment || "",
      checkinUrl: checkinUrl(value.webcheckin_link),
      rooms: array(value.rooms).map(({ unit_id, name, room_type, rateplan, total_rates }) => ({
        id: String(unit_id), name, category: room_type, rateplan, amountCents: cents(total_rates),
      })),
    };
  }
  async function finance() {
    const [methods, centers] = await Promise.all([get("/payment-methods"), get("/cost-centers")]);
    return {
      methods: array(methods.payment_methods).map(({ id, name, type }) => ({ id, name, type })),
      centers: array(centers.cost_centers).map(({ id, name, code }) => ({ id, name, code })),
    };
  }
  async function catalog() {
    const [categories, plans] = await Promise.all([artax.roomTypes(), artax.rateplans()]);
    return {
      categories: categories.map(({ id, name, adults_max, kids_max, party_max, units }) => ({
        id, name, adultsMax: adults_max, kidsMax: kids_max, partyMax: party_max,
        units: (units || []).map(({ id, name }) => ({ id, name })),
      })),
      plans: plans.map(({ id, name }) => ({ id, name })),
    };
  }
  async function housekeeping(filters) {
    const query = new URLSearchParams({ page: id(filters.get("page") || 1) });
    const status = filters.get("status");
    if (status) {
      if (!["clean", "dirty"].includes(status)) throw invalid();
      query.set("status", status);
    }
    for (const category of filters.getAll("room_type")) query.append("room_types[]", String(id(category)));
    const data = await get("/housekeeping?" + query);
    if (!data.data || typeof data.data !== "object") throw fail(503, "ARTAX_INVALID_RESPONSE");
    return {
      page: data.current_page,
      pages: data.total_pages,
      total: data.total_items,
      rooms: Object.values(data.data).flatMap((category) => array(category.units).map((unit) => ({
        id: unit.id, name: unit.name, category: category.room_name, status: unit.status,
        floor: unit.floor, cleaningTime: unit.cleaning_time, orders: Object.values(unit.next_orders || {})
          .map(({ open, obs, employee }) => ({ open, obs, employee })),
      }))),
    };
  }
  return {
    booking, finance, catalog, housekeeping,
    async bookings(filters) {
      const query = new URLSearchParams({ per_page: "50", page: String(id(filters.get("page") || 1)) });
      for (const key of ["checkin", "checkout", "created", "period_one", "period_two"]) {
        const value = filters.get(key);
        if (value && !parseDate(value)) throw invalid();
        if (value) query.set(key, value);
      }
      if (query.has("period_one") !== query.has("period_two") ||
        (query.has("period_one") && query.get("period_one") > query.get("period_two"))) throw invalid();
      for (const key of ["booking_id", "guest"]) if (filters.get(key)) query.set(key, String(id(filters.get(key))));
      const status = filters.get("status");
      if (status) {
        if (!statusCodes.includes(+status)) throw invalid();
        query.set("status", status);
      }
      const data = await get("/bookings?" + query);
      return { page: data.current_page, pages: data.total_pages, total: data.total_bookings, records: array(data.bookings).map(publicBooking) };
    },
    async coupons(filters) {
      const arrival = filters.get("arrival"), departure = filters.get("departure");
      if ((arrival || departure) && (!parseDate(arrival) || !parseDate(departure) || arrival >= departure)) throw invalid();
      const query = arrival ? "?" + new URLSearchParams({ available: "true", arrival_date: arrival, departure_date: departure }) : "";
      const data = await get("/coupons" + query);
      const names = values => (values || []).map(value => value?.name || String(value?.id ?? value));
      return { records: array(data.coupons).map(coupon => ({
        code: coupon.code, type: coupon.discount_type, value: coupon.discount_value, quantity: coupon.quantity ?? null,
        startsAt: coupon.starts_at ?? null, expiresAt: coupon.expire_at ?? null,
        periodStart: coupon.period_start ?? null, periodEnd: coupon.period_end ?? null,
        roomTypes: names(coupon.room_types), rateplans: names(coupon.rateplans),
      })) };
    },
    async createCoupon(input, user) {
      if (!sameKeys(input, ["requestId", "name", "coupon", "quantity", "document", "documentType", "roomTypes", "rateplans", "type", "value"]) ||
        typeof input.name !== "string" || !input.name.trim() || input.name.length > 120 ||
        typeof input.coupon !== "string" || (input.coupon && !/^[A-Za-z0-9]{1,8}$/.test(input.coupon)) ||
        (input.quantity !== null && !integer(input.quantity, 1, 100000)) ||
        !["percentage", "absolute"].includes(input.type) || !Number.isFinite(input.value) ||
        input.value <= 0 || input.value > (input.type === "percentage" ? 100 : 1000000) ||
        !Array.isArray(input.roomTypes) || !Array.isArray(input.rateplans) ||
        input.roomTypes.length > 50 || input.rateplans.length > 50 ||
        (input.document && (!["cpf", "cnpj", "passport"].includes(input.documentType) || !/^[\w.\-/ ]{1,40}$/.test(input.document))))
        throw invalid();
      const { categories, plans } = await catalog();
      const roomTypes = [...new Set(input.roomTypes.map(id))], rateplans = [...new Set(input.rateplans.map(id))];
      if (roomTypes.some((key) => !categories.some((category) => category.id === key)) ||
        rateplans.some((key) => !plans.some((plan) => plan.id === key))) throw invalid();
      const payload = {
        name: input.name.trim(), discount_type: input.type, discount_value: input.value,
        ...(input.coupon ? { coupon: input.coupon.toUpperCase() } : {}),
        ...(input.quantity !== null ? { quantity: input.quantity } : {}),
        ...(input.document ? { document: input.document, document_type: input.documentType } : {}),
        room_types: roomTypes, rateplans,
      };
      return change({ operation: "coupon.create", method: "POST", path: "/coupons", payload, requestId: input.requestId, user,
        result: (reply) => {
          if (typeof reply.code !== "string" || !reply.code) throw fail(503, "ARTAX_INVALID_RESPONSE");
          return { code: reply.code };
        },
      });
    },
    async availability(stay) {
      if (!sameKeys(stay, ["arrival", "departure", "adults", "kids", "ages"])) throw invalid();
      const data = await artax.availability(stay);
      return { offers: Object.values(data).flatMap((group) => Object.values(group || {})).filter((row) => row?.allots > 0)
        .map((row) => ({ category: row.room_type_name || row.room_name || "", categoryId: row.room_type_id,
          plan: row.rateplan_name, planId: row.rateplan_id, available: row.allots, amountCents: cents(Number(row.price)),
          cancellation: row.cancellation_policy || "", prepayment: row.prepayment_policy || "" })) };
    },
    async createBooking(input, user) {
      if (!sameKeys(input, ["requestId", "arrival", "departure", "rateplanId", "guest", "rooms", "comment", "couponCode"]) ||
        !sameKeys(input.guest, ["first_name", "last_name", "email", "phone", "document", "document_type", "type"]) ||
        Object.values(input.guest).some((value) => typeof value !== "string" || value.length > 254) ||
        !Array.isArray(input.rooms) || !integer(input.rooms.length, 1, 20)) throw invalid();
      const { categories, plans } = await catalog();
      const selected = new Set();
      let payload;
      const rateplanId = id(input.rateplanId);
      if (!plans.some((plan) => plan.id === rateplanId)) throw invalid();
      for (const room of input.rooms) {
        if (!sameKeys(room, ["categoryId", "adults", "kids", "ages", "quantity", "price"])) throw invalid();
        const categoryId = id(room.categoryId);
        const category = categories.find((entry) => entry.id === categoryId);
        if (!category || selected.has(categoryId) || !integer(room.quantity, 1, category.units.length) ||
          !integer(room.adults, 1, category.adultsMax) || !integer(room.kids, 0, category.kidsMax) ||
          room.adults + room.kids > category.partyMax || (room.price !== undefined && !integer(room.price, 1, 1000000))) throw invalid();
        selected.add(categoryId);
        const part = artaxBookingPayload({
          stay: { arrival: input.arrival, departure: input.departure, adults: room.adults, kids: room.kids, ages: room.ages },
          selection: { roomTypeId: categoryId, rateplanId }, guest: input.guest,
          comment: note(input.comment), couponCode: note(input.couponCode),
        });
        const bookingRoom = part.room_units[categoryId];
        bookingRoom.quantity = room.quantity;
        if (room.price !== undefined) bookingRoom.price = room.price;
        if (!payload) payload = part;
        else payload.room_units[categoryId] = bookingRoom;
      }
      return change({ operation: "booking.create", method: "POST", path: "/booking/create", payload,
        requestId: input.requestId, user, result: ({ booking_id }) => {
          if (!positive(booking_id)) throw fail(503, "ARTAX_INVALID_RESPONSE");
          return { id: booking_id };
        },
      });
    },
    async registerPayments(bookingId, input, user) {
      if (!sameKeys(input, ["requestId", "payments"]) || !Array.isArray(input.payments) || !integer(input.payments.length, 1, 10)) throw invalid();
      bookingId = id(bookingId);
      const [reservation, { methods, centers }] = await Promise.all([booking(bookingId), finance()]);
      if ([5, 6].includes(reservation.status)) throw invalid();
      const payments = input.payments.map((item) => {
        if (!sameKeys(item, ["methodId", "cents", "installments", "dueDate", "confirmed", "observation", "centerId"]) ||
          !methods.some((method) => method.id === item.methodId && ["in", "both"].includes(method.type)) ||
          !integer(item.cents, 1, 100000000) || !integer(item.installments, 1, 120) ||
          !parseDate(item.dueDate) || typeof item.confirmed !== "boolean" ||
          (item.centerId && !centers.some((center) => center.id === item.centerId))) throw invalid();
        return {
          payment_method_id: item.methodId, gross_amount: item.cents / 100,
          installments: item.installments, due_date: item.dueDate, confirmed: item.confirmed,
          ...(item.centerId ? { cost_center_id: item.centerId } : {}), ...(item.observation ? { obs: note(item.observation) } : {}),
        };
      });
      return change({ operation: "booking.payments", method: "POST", path: "/booking/" + bookingId + "/payments",
        payload: { payments }, requestId: input.requestId, user, target: bookingId,
        result: (value) => ({ saved: true, billIds: array(value.bills).map((item) => id(item.bill_id)) }),
      });
    },
    async registerCheckin(bookingId, input, user) {
      bookingId = id(bookingId);
      if (!sameKeys(input, ["requestId", "guest", "occupied_units", ...tripFields]) || !input.occupied_units ||
        Array.isArray(input.occupied_units) || typeof input.occupied_units !== "object") throw invalid();
      const reservation = await booking(bookingId);
      if (reservation.checkinSubmittedAt || [4, 5, 6].includes(reservation.status)) throw fail(409, "ARTAX_ADMIN_CHECKIN_CLOSED");
      const guest = checkinIdentity(input.guest, [...holderFields, "is_guest"]);
      if (typeof guest.is_guest !== "boolean" || holderFields.filter((key) => key !== "occupation").some((key) => !guest[key]) ||
        !["cpf", "passport"].includes(guest.document_type) || !/^[A-Z]{3}$/.test(guest.country) ||
        !/^[A-Z]{2}$/.test(guest.state) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email) ||
        !/^\d{8,15}$/.test(guest.phone.replace(/\D/g, ""))) throw invalid();
      validateBirthDate(guest.birthdate);
      const occupied_units = {};
      let count = guest.is_guest ? 1 : 0;
      for (const [key, people] of Object.entries(input.occupied_units)) {
        id(key);
        if (!reservation.rooms.some((room) => room.id === key) || !Array.isArray(people) || people.length > 20) throw invalid();
        occupied_units[key] = people.map((person) => {
          const value = checkinIdentity(person, occupantFields);
          if (!value.first_name || !value.last_name || !value.birthdate ||
            (value.document && !["cpf", "passport"].includes(value.document_type)) ||
            (value.document && value.document === guest.document)) throw invalid();
          validateBirthDate(value.birthdate);
          return value;
        });
        count += people.length;
      }
      if (!Object.keys(occupied_units).length ||
        (Number.isSafeInteger(reservation.adults) && Number.isSafeInteger(reservation.kids) && count !== reservation.adults + reservation.kids))
        throw fail(400, "ARTAX_ADMIN_OCCUPANTS");
      const trip = checkinIdentity(Object.fromEntries(tripFields.filter((field) => input[field]).map((key) => [key, input[key]])), tripFields);
      if ((trip.trip_purpose && !purposes.includes(trip.trip_purpose)) || (trip.arriving_by && !transports.includes(trip.arriving_by))) throw invalid();
      return change({ operation: "booking.checkin", method: "POST", path: "/booking/" + bookingId + "/web-check-in",
        payload: { guest, occupied_units, ...trip }, requestId: input.requestId, user, target: bookingId,
        result: (reply) => {
          if (reply.booking_id !== bookingId || !reply.webcheckin_at) throw fail(503, "ARTAX_INVALID_RESPONSE");
          return { saved: true, at: reply.webcheckin_at };
        },
      });
    },
    async attachFile(bookingId, input, user) {
      bookingId = id(bookingId);
      if (!sameKeys(input, ["requestId", "file", "urls"]) || !!input.file === !!input.urls) throw invalid();
      const form = new FormData();
      let identity;
      if (input.file) {
        const { bytes, type, name } = attachmentFile(input.file);
        form.append("file", new Blob([bytes], { type }), name);
        identity = { name, digest: createHash("sha256").update(bytes).digest("hex") };
      } else {
        if (!Array.isArray(input.urls) || !integer(input.urls.length, 1, 4)) throw invalid();
        const urls = [...new Set(input.urls.map(attachmentUrl))];
        form.append("urls", JSON.stringify(urls));
        identity = { urls };
      }
      return change({ operation: "booking.attachment", method: "POST", path: "/booking/" + bookingId + "/upload-file",
        payload: form, identity, requestId: input.requestId, user, target: bookingId,
        result: (reply) => {
          if (reply.booking_id !== bookingId || !integer(reply.attached_count, 0, 4)) throw fail(503, "ARTAX_INVALID_RESPONSE");
          return { saved: true, count: reply.attached_count };
        },
      });
    },
    async housekeepingAction(action, input, user, unitId) {
      const common = ["requestId", "units", "startDate", "endDate", "time", "observation", "employeeId"];
      if (!sameKeys(input, common)) throw invalid();
      const { requestId } = input;
      if (action === "status") {
        if (!Array.isArray(input.units) || !integer(input.units.length, 1, 100)) throw invalid();
        const units = input.units.map((unit) => {
          if (!sameKeys(unit, ["id", "status"]) || !["clean", "dirty"].includes(unit.status)) throw invalid();
          return { unit_id: id(unit.id), status: unit.status };
        });
        if (new Set(units.map((unit) => unit.unit_id)).size !== units.length) throw invalid();
        return change({ operation: "housekeeping.status", method: "PATCH", path: "/housekeeping/units/status", payload: { units }, requestId, user });
      }
      if (!parseDate(input.startDate) || !timeFormat.test(input.time || "")) throw invalid();
      const payload = { start_date: input.startDate, time: input.time };
      if (input.observation) payload.obs = note(input.observation);
      if (action === "order") {
        if (!Array.isArray(input.units) || !integer(input.units.length, 1, 100)) throw invalid();
        payload.units = [...new Set(input.units.map(id))];
        if (input.employeeId) payload.employee_id = id(input.employeeId);
        return change({ operation: "housekeeping.create", method: "POST", path: "/housekeeping", payload, requestId, user });
      }
      if (action !== "close" || !parseDate(input.endDate) || input.endDate < input.startDate) throw invalid();
      payload.end_date = input.endDate;
      const path = "/housekeeping/" + id(unitId);
      return change({ operation: "housekeeping.close", method: "PUT", path, payload, requestId, user, target: id(unitId) });
    },
  };
}
