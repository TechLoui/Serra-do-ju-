// Contrato v1.1 lido em /developer/documentation em 09/12/2026.
// Construtores não criam reservas nem habilitam o checkout.
import { createHmac, timingSafeEqual } from "node:crypto";
import { validateStay } from "../public/domain.mjs";
import { groupSelectedRooms, validateRoomSelection } from "./booking-room-selection.mjs";
export const ARTAX_BASE = "https://artaxnet.com/pms-api/v1";
const businessToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
function checkedStay(stay, today) {
  if (validateStay(stay, today)) throw new Error("ARTAX_INVALID_STAY");
  return {
    arrival_date: stay.arrival,
    departure_date: stay.departure,
    adults: +stay.adults,
    kids: +(stay.kids || 0),
    ages: [...(stay.ages || [])],
  };
}
export function artaxAvailabilityParams(
  stay,
  { today = businessToday() } = {},
) {
  const value = checkedStay(stay, today);
  const params = new URLSearchParams({
    arrival_date: value.arrival_date,
    departure_date: value.departure_date,
    adults: String(value.adults),
    kids: String(value.kids),
  });
  value.ages.forEach((age) => params.append("ages[]", String(age)));
  return params;
}
const documentTypes = new Set([
  "cpf",
  "rg",
  "passport",
  "drive_license",
  "nie",
  "dni",
  "cedula",
  "cnpj",
]);
export function artaxBookingPayload(
  { stay, guest, selection, requiredGuestFields = [], comment, couponCode, categoryPrices = {} },
  { today = businessToday() } = {},
) {
  const period = checkedStay(stay, today);
  if (!selection?.rooms &&
    ![selection?.roomTypeId, selection?.rateplanId].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    )
  )
    throw new Error("ARTAX_INVALID_SELECTION");
  if (selection.quantity !== undefined && selection.quantity !== 1)
    throw new Error("ARTAX_MULTI_UNIT_MAPPING_REQUIRED");
  let rateplanId = selection.rateplanId;
  let roomUnits = { [String(selection.roomTypeId)]: {
    quantity: 1, adults: period.adults, kids: period.kids, ages: period.ages,
  } };
  if (selection.rooms) {
    validateRoomSelection(selection, stay);
    const groups = groupSelectedRooms(selection.rooms);
    rateplanId = groups[0].rateplanId;
    roomUnits = Object.fromEntries(groups.map(({ roomTypeId, quantity, adults, kids, ages }) =>
      [String(roomTypeId), { quantity, adults, kids, ages }]));
  }
  for (const [id, price] of Object.entries(categoryPrices)) {
    if (!Object.hasOwn(roomUnits, id) || !Number.isSafeInteger(price) || price <= 0)
      throw new Error("ARTAX_INVALID_BOOKING_PRICE");
    roomUnits[id].price = price;
  }
  const holder = {
    first_name: String(guest?.first_name || "").trim(),
    type: guest?.type || "guest",
  };
  if (!holder.first_name || !["guest", "company"].includes(holder.type))
    throw new Error("ARTAX_INVALID_GUEST");
  for (const field of ["last_name", "email", "document"])
    if (guest[field]?.trim()) holder[field] = guest[field].trim();
  if (guest.phone?.trim()) {
    holder.phone = guest.phone.replace(/\D/g, "");
    if (!/^\d{8,15}$/.test(holder.phone))
      throw new Error("ARTAX_INVALID_PHONE");
  }
  if (holder.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(holder.email))
    throw new Error("ARTAX_INVALID_EMAIL");
  if (holder.document) {
    if (!documentTypes.has(guest.document_type))
      throw new Error("ARTAX_DOCUMENT_TYPE_REQUIRED");
    holder.document_type = guest.document_type;
  }
  if (
    !Array.isArray(requiredGuestFields) ||
    requiredGuestFields.some(
      (field) =>
        ![
          "first_name",
          "last_name",
          "email",
          "phone",
          "document",
          "document_type",
        ].includes(field),
    )
  )
    throw new Error("ARTAX_INVALID_GUEST_REQUIREMENTS");
  for (const field of requiredGuestFields)
    if (!holder[field])
      throw new Error("ARTAX_REQUIRED_GUEST_FIELD_" + field.toUpperCase());
  const payload = {
    arrival_date: period.arrival_date,
    departure_date: period.departure_date,
    rateplan_id: rateplanId,
    guest: holder,
    room_units: roomUnits,
  };
  // Fora das categorias com promoção calculada no servidor, o Artax usa o tarifário.
  if (comment?.trim()) payload.comment = comment.trim().slice(0, 500);
  if (couponCode?.trim()) {
    const code = couponCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,8}$/.test(code)) throw new Error("ARTAX_INVALID_COUPON");
    payload.coupon_code = code;
  }
  return payload;
}
const events = new Set([
  "booking_created",
  "booking_confirmed",
  "booking_hosted",
  "booking_checkout",
  "booking_canceled",
  "booking_no_show",
  "webhook-test",
]);
export function verifyArtaxWebhook(
  rawBody,
  { signature, event, secret, now = Date.now() },
) {
  const match = /^t=(\d+),v1=([a-f0-9]{64})$/i.exec(signature || "");
  if (!Buffer.isBuffer(rawBody) || rawBody.length > 65536 || !secret || !match)
    throw new Error("ARTAX_INVALID_SIGNATURE");
  const timestamp = Number(match[1]);
  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(now / 1000 - timestamp) > 300
  )
    throw new Error("ARTAX_EXPIRED_SIGNATURE");
  const expected = createHmac("sha256", secret)
    .update(match[1] + ".")
    .update(rawBody)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(match[2], "hex")))
    throw new Error("ARTAX_INVALID_SIGNATURE");
  let body;
  try {
    body = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new Error("ARTAX_INVALID_EVENT");
  }
  if (
    typeof body.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(body.id) ||
    !events.has(body.event) ||
    body.event !== event ||
    (event !== "webhook-test" &&
      (!Number.isSafeInteger(body.data?.booking_id) ||
        body.data.booking_id < 1))
  )
    throw new Error("ARTAX_INVALID_EVENT");
  return {
    id: body.id,
    event: body.event,
    bookingId: body.data?.booking_id ?? null,
    probe: event === "webhook-test",
  };
}
