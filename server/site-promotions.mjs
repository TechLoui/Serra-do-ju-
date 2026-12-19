import { addDays, parseDate } from "../public/domain.mjs";

export const emptyPromotions = () => ({ revision: 0, items: [] });
export const MAX_PROMOTIONS = 30;
const promotionMethods = new Set(["all", "pix", "credit"]);

export function validatePromotions(value) {
  const invalid = () => { throw Object.assign(new Error("INVALID_PROMOTION"), { status: 400 }); };
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 ||
      !Array.isArray(value.items) || value.items.length > MAX_PROMOTIONS) invalid();
  const ids = new Set();
  const items = value.items.map(rule => {
    if (!rule || typeof rule.id !== "string" || !/^promo-[a-z0-9-]{1,50}$/.test(rule.id) || ids.has(rule.id) ||
        typeof rule.name !== "string" || !rule.name.trim() || rule.name.length > 80 ||
        typeof rule.active !== "boolean" || !Number.isSafeInteger(rule.discountBps) ||
        rule.discountBps < 1 || rule.discountBps > 9999 ||
        (rule.paymentMethod !== undefined && !promotionMethods.has(rule.paymentMethod)) ||
        !parseDate(rule.start) || !parseDate(rule.end) || rule.start > rule.end ||
        !Array.isArray(rule.weekdays) || !rule.weekdays.length || rule.weekdays.length > 7 ||
        rule.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6) ||
        !Array.isArray(rule.exceptions) || rule.exceptions.length > 366 ||
        rule.exceptions.some(day => !parseDate(day) || day < rule.start || day > rule.end)) invalid();
    ids.add(rule.id);
    return {
      id: rule.id, name: rule.name.trim(), active: rule.active, discountBps: rule.discountBps,
      start: rule.start, end: rule.end, paymentMethod: rule.paymentMethod ?? "all",
      weekdays: [...new Set(rule.weekdays)].sort(),
      exceptions: [...new Set(rule.exceptions)].sort(),
    };
  });
  return { revision: value.revision, items };
}

function periodsForStay(stay, settings, paymentMethod) {
  const rules = settings.items.filter(rule => rule.active && rule.start < stay.departure && rule.end >= stay.arrival &&
    (!rule.paymentMethod || rule.paymentMethod === "all" || rule.paymentMethod === paymentMethod));
  if (!rules.length) return [];
  const periods = [];
  for (let day = stay.arrival; day < stay.departure; day = addDays(day, 1)) {
    const weekday = parseDate(day).getUTCDay();
    const bps = rules.reduce((best, rule) => day >= rule.start && day <= rule.end &&
      rule.weekdays.includes(weekday) && !rule.exceptions.includes(day) ? Math.max(best,rule.discountBps) : best, 0);
    const tomorrow = addDays(day, 1);
    if (periods.at(-1)?.bps === bps) periods.at(-1).departure = tomorrow;
    else periods.push({ arrival: day, departure: tomorrow, bps });
  }
  return periods.some(period => period.bps) ? periods : [];
}

export function artaxAmount(value) {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(String(value))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export async function applySitePromotions({ offers, stay, settings, readAvailability, fresh, paymentMethod }) {
  if (!offers.length || !settings?.items?.length) return offers;
  const periods = periodsForStay(stay, settings, paymentMethod);
  if (!periods.length) return offers;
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
    const amounts = totals.length ? totals.map(values => values.get(offer.id)) : [offer.amountCents];
    if (amounts.some(value => !Number.isSafeInteger(value) || value <= 0) ||
        amounts.reduce((sum, value) => sum + value, 0) !== offer.amountCents) return offer;
    const final = amounts.reduce((sum, value, index) => sum + value * (10000 - periods[index].bps), 0);
    // O Artax recebe preços de categoria em reais inteiros. Arredondar para cima
    // conserva o limite do desconto configurado e produz o mesmo total no Pix.
    const amountCents = Math.ceil(final / 1000000) * 100;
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
