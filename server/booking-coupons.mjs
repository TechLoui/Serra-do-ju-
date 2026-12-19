import { artaxAmount } from "./site-promotions.mjs";

const fail = (code, status = 409) => Object.assign(new Error(code), { code, status });

export function normalizeCouponCode(value = "") {
  if (typeof value !== "string" || (value.trim() && !/^[A-Za-z0-9]{1,8}$/.test(value.trim())))
    throw fail("BOOKING_COUPON_FORMAT", 400);
  return value.trim().toUpperCase();
}

function restrictions(values) {
  if (!Array.isArray(values)) throw fail("ARTAX_INVALID_RESPONSE", 503);
  return values.map(value => {
    const id = Number(value?.id ?? value);
    if (!Number.isSafeInteger(id) || id < 1) throw fail("ARTAX_INVALID_RESPONSE", 503);
    return id;
  });
}

export async function applyBookingCoupon({ code, stay, selection, offer, readCoupons, fresh = false }) {
  if (!code) return offer;
  if (!readCoupons) throw fail("BOOKING_COUPON_UNAVAILABLE", 503);
  let coupons;
  try {
    coupons = await readCoupons(stay, { fresh });
  } catch {
    throw fail("BOOKING_COUPON_UNAVAILABLE", 503);
  }
  const coupon = coupons.find(item => String(item?.code).toUpperCase() === code);
  if (!coupon) throw fail("BOOKING_COUPON_INVALID");

  const roomTypes = restrictions(coupon.room_types);
  const plans = restrictions(coupon.rateplans);
  const rooms = selection.rooms || [selection];
  if (rooms.some(room => (roomTypes.length && !roomTypes.includes(room.roomTypeId)) ||
      (plans.length && !plans.includes(room.rateplanId))))
    throw fail("BOOKING_COUPON_RESTRICTED");

  const rate = artaxAmount(coupon.discount_value);
  const baseAmountCents = offer.baseAmountCents ?? offer.amountCents;
  if (!rate || !["absolute", "percentage"].includes(coupon.discount_type) ||
      (coupon.discount_type === "percentage" && rate > 10000))
    throw fail("ARTAX_INVALID_RESPONSE", 503);
  const discountCents = coupon.discount_type === "percentage" ? Math.round(baseAmountCents * rate / 10000) : rate;
  const amountCents = baseAmountCents - discountCents;
  if (!discountCents || amountCents <= 0) throw fail("BOOKING_COUPON_AMOUNT");
  if (amountCents > offer.amountCents) throw fail("BOOKING_COUPON_PROMOTION_BETTER");

  return {
    ...offer, amountCents, baseAmountCents, discountCents, couponCode: code, priceBeforeCouponCents: offer.amountCents,
    ...(offer.rooms ? { rooms: offer.rooms.map(room => ({
      ...room, amountCents: room.baseAmountCents ?? room.amountCents,
    })) } : {}),
  };
}
