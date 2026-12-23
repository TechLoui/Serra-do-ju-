import { MAX_ADULTS, validateParty } from "../public/domain.mjs";

const error = (code, status = 400) => Object.assign(new Error(code), { code, status });
const validId = value => Number.isSafeInteger(value) && value > 0;
const roomKeys = new Set(["adults", "kids", "ages", "roomTypeId", "rateplanId"]);
const orderedAges = ages => [...ages].sort((left, right) => left - right);
const sameAges = (left, right) => JSON.stringify(orderedAges(left)) === JSON.stringify(orderedAges(right));

export function validateRoomSelection(selection, party) {
  if (selection === null) return;
  if (!selection || typeof selection !== "object" || Array.isArray(selection))
    throw error("CONTINUATION_INVALID_SELECTION");
  if (!Object.hasOwn(selection, "rooms")) {
    if (Object.keys(selection).length !== 2 || !validId(selection.roomTypeId) || !validId(selection.rateplanId))
      throw error("CONTINUATION_INVALID_SELECTION");
    return;
  }
  const { rooms } = selection;
  if (Object.keys(selection).length !== 1 || !Array.isArray(rooms) || rooms.length < 2 || rooms.length > MAX_ADULTS)
    throw error("CONTINUATION_INVALID_SELECTION");
  for (const room of rooms) {
    if (!room || Object.keys(room).some(key => !roomKeys.has(key)) ||
      !Number.isInteger(room.adults) || !Number.isInteger(room.kids) || !Array.isArray(room.ages) || validateParty(room) ||
      !(room.roomTypeId === null && room.rateplanId === null || validId(room.roomTypeId) && validId(room.rateplanId)))
      throw error("CONTINUATION_INVALID_SELECTION");
  }
  const adults = rooms.reduce((total, room) => total + room.adults, 0);
  const kids = rooms.reduce((total, room) => total + room.kids, 0);
  if (adults !== party.adults || kids !== party.kids || !sameAges(rooms.flatMap(room => room.ages), party.ages))
    throw error("BOOKING_ROOM_PARTY_MISMATCH");
  groupSelectedRooms(rooms.filter(room => room.roomTypeId !== null));
}

// O Artax aceita um plano por reserva e uma composição por categoria.
export function groupSelectedRooms(rooms) {
  const groups = new Map();
  const rateplanId = rooms[0]?.rateplanId;
  for (const room of rooms) {
    if (room.rateplanId === null || room.roomTypeId === null)
      throw error("BOOKING_ROOMS_INCOMPLETE");
    if (room.rateplanId !== rateplanId) throw error("BOOKING_ROOM_RATEPLAN_MISMATCH");
    const group = groups.get(room.roomTypeId);
    if (group) {
      if (group.adults !== room.adults || group.kids !== room.kids || !sameAges(group.ages, room.ages))
        throw error("BOOKING_ROOM_OCCUPANCY_MISMATCH");
      group.quantity += 1;
    } else {
      groups.set(room.roomTypeId, { ...room, quantity: 1 });
    }
  }
  return [...groups.values()];
}

export function groupOffer(selection, availability) {
  const { rooms } = selection;
  const lines = rooms.map((room, index) => availability.roomOffers[index]?.find(
    item => Number(item.roomTypeId) === room.roomTypeId && Number(item.rateplanId) === room.rateplanId,
  ));
  if (lines.some(line => !line)) throw error("BOOKING_NO_AVAILABILITY", 409);

  const units = groupSelectedRooms(rooms).map(group => {
    const item = lines.find(offer => Number(offer.roomTypeId) === group.roomTypeId);
    if (item.availableUnits < group.quantity) throw error("BOOKING_INVENTORY_BUSY", 409);
    const allowedUnits = availability.categories.find(category => category.id === item.categoryId)?.units;
    if (!allowedUnits?.length) throw error("BOOKING_INVALID_CATEGORY", 409);
    return {
      roomTypeId: group.roomTypeId,
      quantity: group.quantity,
      availableUnits: item.availableUnits,
      ...(item.discountCents ? { promotionPrice: item.amountCents * group.quantity / 100 } : {}),
      inventoryBefore: item.inventoryBefore ?? Math.max(...availability.roomOffers[rooms.findIndex(room => room.roomTypeId === group.roomTypeId)]
        .filter(offer => Number(offer.roomTypeId) === group.roomTypeId).map(offer => offer.availableUnits)),
      allowedUnits: allowedUnits.map(unit => String(unit.id)),
    };
  });
  const amountCents = lines.reduce((total, item) => total + item.amountCents, 0);
  const discountCents = lines.reduce((total, item) => total + (item.discountCents || 0), 0);
  const policy = field => [...new Set(lines.map(line => line[field]).filter(Boolean))].join(" ");
  return {
    name: rooms.length + " acomodações",
    amountCents,
    ...(discountCents ? { discountCents, baseAmountCents: amountCents + discountCents } : {}),
    currency: "BRL",
    cancellationPolicy: policy("cancellationPolicy"),
    prepaymentPolicy: policy("prepaymentPolicy"),
    additionalTerms: policy('additionalTerms'),
    termsRevision: Math.max(0,...lines.map(line=>line.termsRevision||0)),
    rooms: lines.map(({ name, amountCents, baseAmountCents, rateplanName, cancellationPolicy, prepaymentPolicy }) =>
      ({ name, amountCents, rateplanName, cancellationPolicy, prepaymentPolicy, ...(baseAmountCents ? { baseAmountCents } : {}) })),
    units,
  };
}

export function publicRoomOffer(offer) {
  const { units, allowedUnits, inventoryBefore, ...view } = offer;
  return view;
}
