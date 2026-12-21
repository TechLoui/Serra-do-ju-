import { addDays, businessToday, parseDate } from "../public/domain.mjs";

export const emptyPromotions = () => ({ revision: 0, items: [] });
export const MAX_PROMOTIONS = 30;
const promotionMethods = new Set(["all", "pix", "credit"]);

export function normalizePromotionSchedule(rule) {
  const { start, end, exceptions, ...promotion } = rule;
  return {
    ...promotion,
    periods: promotion.periods === undefined ? [{ start, end: end ?? "" }] : promotion.periods,
    exceptionPeriods: promotion.exceptionPeriods === undefined
      ? (rule.type === "fixed" ? [] : exceptions?.map(day => ({ start: day, end: day })))
      : promotion.exceptionPeriods,
  };
}

export function validatePromotions(value) {
  const invalid = () => { throw Object.assign(new Error("INVALID_PROMOTION"), { status: 400 }); };
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 ||
      !Array.isArray(value.items) || value.items.length > MAX_PROMOTIONS) invalid();
  const ids = new Set();
  const items = value.items.map(rule => {
    if (!rule || typeof rule.id !== "string" || !/^promo-[a-z0-9-]{1,50}$/.test(rule.id) || ids.has(rule.id) ||
        typeof rule.name !== "string" || !rule.name.trim() || rule.name.length > 80 ||
        typeof rule.active !== "boolean" ||
        (rule.paymentMethod !== undefined && !promotionMethods.has(rule.paymentMethod))) invalid();
    const fixed = rule.type === "fixed";
    const lastMinute = !fixed && rule.sameDayOnly === true;
    if (rule.exceptionPeriods === undefined && !fixed &&
        (!Array.isArray(rule.exceptions) || rule.exceptions.length > 366 ||
          rule.exceptions.some(day => !parseDate(day) || day < rule.start || (rule.end && day > rule.end)))) invalid();
    const { periods, exceptionPeriods } = normalizePromotionSchedule(rule);
    if (!Array.isArray(periods) || !periods.length || periods.some(period =>
      !parseDate(period?.start) || (period.end === "" ? !lastMinute :
        !parseDate(period.end) || period.start > period.end || (fixed && period.start === period.end)))) invalid();
    if (!Array.isArray(exceptionPeriods) || exceptionPeriods.length > 366 || exceptionPeriods.some(period =>
      !parseDate(period?.start) || !parseDate(period.end) || period.start > period.end)) invalid();
    ids.add(rule.id);
    const common = {
      id: rule.id, name: rule.name.trim(), active: rule.active,
      periods: periods.map(({ start, end }) => ({ start, end })),
      exceptionPeriods: exceptionPeriods.map(({ start, end }) => ({ start, end })),
      paymentMethod: rule.paymentMethod ?? "all",
    };
    if (fixed) {
      if (!Number.isSafeInteger(rule.roomTypeId) || rule.roomTypeId < 1 ||
          !Number.isSafeInteger(rule.fixedAmountCents) || rule.fixedAmountCents < 100 ||
          rule.fixedAmountCents > 100000000 || rule.fixedAmountCents % 100 !== 0) invalid();
      return { ...common, type: "fixed", roomTypeId: rule.roomTypeId, fixedAmountCents: rule.fixedAmountCents };
    }
    if ((rule.type !== undefined && rule.type !== "percentage") ||
        (rule.sameDayOnly !== undefined && typeof rule.sameDayOnly !== "boolean") ||
        !Number.isSafeInteger(rule.discountBps) || rule.discountBps < 1 || rule.discountBps > 9999 ||
        !Array.isArray(rule.weekdays) || !rule.weekdays.length || rule.weekdays.length > 7 ||
        rule.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) invalid();
    return {
      ...common, discountBps: rule.discountBps,
      ...(lastMinute ? { sameDayOnly:true } : {}),
      weekdays: [...new Set(rule.weekdays)].sort(),
    };
  });
  return { revision: value.revision, items };
}

const coversDay = ({ start, end }, day) => start <= day && (!end || day <= end);
const overlapsStay = ({ start, end }, stay) => start < stay.departure && (!end || end >= stay.arrival);

function periodsForStay(stay, rules, today, stack) {
  const scale = stack ? 10000n ** BigInt(rules.length) : 10000n;
  const periods = [];
  if (!rules.length) return { periods, scale };
  for (let day = stay.arrival; day < stay.departure; day = addDays(day, 1)) {
    const weekday = parseDate(day).getUTCDay();
    const eligible = rule => (!rule.sameDayOnly || day === today) && rule.weekdays.includes(weekday) &&
      rule.periods.some(period => coversDay(period, day)) && !rule.exceptionPeriods.some(period => coversDay(period, day));
    const factor = stack
      ? rules.reduce((product, rule) => product * BigInt(eligible(rule) ? 10000 - rule.discountBps : 10000), 1n)
      : BigInt(10000 - rules.reduce((best, rule) => eligible(rule) ? Math.max(best, rule.discountBps) : best, 0));
    const tomorrow = addDays(day, 1);
    if (periods.at(-1)?.factor === factor) periods.at(-1).departure = tomorrow;
    else periods.push({ arrival: day, departure: tomorrow, factor });
  }
  return { periods: periods.some(period => period.factor !== scale) ? periods : [], scale };
}

export function artaxAmount(value) {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(String(value))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export async function applySitePromotions({ offers, stay, settings, readAvailability, fresh, paymentMethod, today=businessToday() }) {
  if (!offers.length || !settings?.items?.length) return offers;
  const rules = settings.items.filter(rule => rule.active &&
    (!rule.paymentMethod || rule.paymentMethod === "all" || rule.paymentMethod === paymentMethod))
    .map(normalizePromotionSchedule)
    .filter(rule => rule.periods.some(period => overlapsStay(period, stay)));
  const { periods, scale } = periodsForStay(stay, rules.filter(rule => rule.type !== "fixed"), today, paymentMethod === "pix");
  const fixedPrices = new Map();
  for (const rule of rules) {
    if (rule.type === "fixed" && rule.periods.some(({ start, end }) => start === stay.arrival && end === stay.departure) &&
        !rule.exceptionPeriods.some(period => overlapsStay(period, stay))) {
      const cheaper = Math.min(rule.fixedAmountCents, fixedPrices.get(rule.roomTypeId) ?? Infinity);
      fixedPrices.set(rule.roomTypeId, cheaper);
    }
  }
  if (!periods.length && !fixedPrices.size) return offers;
  const totals = [];
  if (periods.length > 1) {
    for (const {arrival, departure} of periods) {
      const result = await readAvailability({ ...stay, arrival, departure }, { fresh });
      const rows = Object.values(result || {}).flatMap(row => Object.values(row || {}));
      totals.push(new Map(rows.filter(row => Array.isArray(row?.taxes) && !row.taxes.length)
        .map(row => [row.room_type_id + ":" + row.rateplan_id, artaxAmount(row.price)])));
    }
  }
  return offers.map(offer => {
    let amountCents = Math.min(offer.amountCents, fixedPrices.get(offer.roomTypeId) ?? Infinity);
    if (periods.length) {
      const amounts = totals.length ? totals.map(values => values.get(offer.id)) : [offer.amountCents];
      if (amounts.every(value => Number.isSafeInteger(value) && value > 0) &&
          amounts.reduce((sum, value) => sum + value, 0) === offer.amountCents) {
        const final = amounts.reduce((sum, value, index) => sum + BigInt(value) * periods[index].factor, 0n);
        // O Artax aceita um preço de categoria em reais inteiros.
        const realScale = scale * 100n;
        amountCents = Math.min(amountCents, Number((final + realScale - 1n) / realScale) * 100);
      }
    }
    if (amountCents >= offer.amountCents) return offer;
    return { ...offer, amountCents, baseAmountCents: offer.amountCents, discountCents: offer.amountCents - amountCents };
  });
}

export function promotionCategoryPrices(offer) {
  if (offer.units) return Object.fromEntries(offer.units
    .filter(unit => unit.promotionPrice !== undefined)
    .map(unit => [unit.roomTypeId, unit.promotionPrice]));
  return offer.discountCents ? { [offer.roomTypeId]: offer.amountCents / 100 } : {};
}
