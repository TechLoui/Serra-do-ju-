import { parseDate, validateStay, MAX_ADULTS } from "../public/domain.mjs";
export const assistantFailure = (code, status = 400) =>
  Object.assign(new Error(code), { code, status });
export const businessToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
export const emptyDraft = () => ({
  arrival: "",
  departure: "",
  adults: null,
  kids: null,
  ages: [],
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  note: "",
  categoryPreference: "",
  occasion: "",
  paymentMethod: "pix",
  installments: 1,
  stage: 0,
});
export function explicitGuestName(text){
 if(typeof text!=='string')return null;
 const explicit=/\b(?:meu nome(?: completo)? [ée]|me chamo)\s+([\p{L}][\p{L}'’ -]{2,178}?)(?=\s+(?:e\s+)?(?:quero|gostaria|preciso|vou)\b|[.,;!?]|$)/iu.exec(text);
 const introduction=/^(?:Ol[áa][,!]?\s*)?Sou\s+([\p{Lu}][\p{L}'’-]*(?:\s+(?:d[aeo]s?|e|[\p{Lu}][\p{L}'’-]*)){1,10})(?=[.,;!?]|$)/u.exec(text);
 const name=(explicit?.[1]||introduction?.[1]||'').trim().replace(/\s+/g,' '),parts=name.split(' ');
 if(parts.length<2||name.length>179||/^(?:Cliente|Administrador|Funcionário|Proprietário|Turista|Morador|Brasileiro|Um|Uma)\b/iu.test(name))return null;
 return{first_name:parts.shift(),last_name:parts.join(' ')};
}
const textLimits = {
  first_name: 80,
  last_name: 100,
  email: 150,
  phone: 20,
  note: 500,
  categoryPreference: 160,
  occasion: 160,
};
function luhn(value) {
  let sum = 0,
    twice = false;
  for (let i = value.length - 1; i >= 0; i--) {
    let n = +value[i];
    if (twice) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    twice = !twice;
  }
  return sum % 10 === 0 && !/^(\d)\1+$/.test(value);
}
export function hasPaymentSecret(text) {
  if (
    /\bsk-[a-zA-Z0-9_-]{16,}|\b(?:cvv|cvc|c[oó]digo de seguran[çc]a)\s*[:=-]?\s*\d{3,4}\b/i.test(
      text,
    )
  )
    return true;
  return [...text.matchAll(/(?:\d[ -]?){13,19}/g)].some((m) => {
    const n = m[0].replace(/\D/g, "");
    return n.length >= 13 && n.length <= 19 && luhn(n);
  });
}
export function patchDraft(draft, patch, { today = businessToday() } = {}) {
  if (
    !patch ||
    Array.isArray(patch) ||
    typeof patch !== "object" ||
    Object.keys(patch).some((k) => !Object.hasOwn(emptyDraft(), k))
  )
    throw assistantFailure("ASSISTANT_INVALID_DRAFT");
  const next = structuredClone(draft);
  for (const [key, value] of Object.entries(patch)) {
    if (key in textLimits) {
      if (
        typeof value !== "string" ||
        value.length > textLimits[key] ||
        hasPaymentSecret(value)
      )
        throw assistantFailure("ASSISTANT_INVALID_DRAFT");
      next[key] = value.trim().replace(/[\u0000-\u0008\u000b-\u001f]/g, "");
    } else if (["arrival", "departure"].includes(key)) {
      if (
        typeof value !== "string" ||
        (value &&
          (!parseDate(value) || (value < today && value !== draft[key])))
      )
        throw assistantFailure("ASSISTANT_INVALID_DRAFT");
      next[key] = value;
    } else if (["adults", "kids"].includes(key)) {
      if (
        value !== null &&
        (!Number.isInteger(value) ||
          value < (key === "adults" ? 1 : 0) ||
          value > (key === "adults" ? MAX_ADULTS : 4))
      )
        throw assistantFailure("ASSISTANT_INVALID_DRAFT");
      next[key] = value;
    } else if (key === "ages") {
      if (
        !Array.isArray(value) ||
        value.length > 4 ||
        value.some(
          (n) => n !== null && (!Number.isInteger(n) || n < 0 || n > 17),
        )
      )
        throw assistantFailure("ASSISTANT_INVALID_DRAFT");
      next.ages = [...value];
    } else if (key === "paymentMethod") {
      if (!["pix", "credit"].includes(value))
        throw assistantFailure("ASSISTANT_INVALID_DRAFT");
      next[key] = value;
    } else if (key === "installments" || key === "stage") {
      if (
        !Number.isInteger(value) ||
        value < (key === "stage" ? 0 : 1) ||
        value > (key === "stage" ? 4 : 12)
      )
        throw assistantFailure("ASSISTANT_INVALID_DRAFT");
      next[key] = value;
    }
  }
  next.ages = Array.from(
    { length: next.kids || 0 },
    (_, i) => next.ages[i] ?? null,
  );
  if (next.arrival && next.departure && next.departure <= next.arrival)
    throw assistantFailure("ASSISTANT_INVALID_DRAFT");
  return next;
}
export function missingDraft(draft) {
  const fields = [];
  if (!draft.arrival) fields.push("data de chegada");
  if (!draft.departure) fields.push("data de saída");
  if (draft.adults === null) fields.push("número de adultos");
  if (draft.kids === null) fields.push("número de crianças");
  if (
    draft.kids > 0 &&
    (draft.ages.length !== draft.kids || draft.ages.some((n) => n === null))
  )
    fields.push("idade de cada criança");
  return fields;
}
export function stayFromDraft(draft) {
  const stay = Object.fromEntries(
    ["arrival", "departure", "adults", "kids", "ages"].map((k) => [
      k,
      draft[k],
    ]),
  );
  if (missingDraft(draft).length || validateStay(stay, businessToday()))
    throw assistantFailure("ASSISTANT_STAY_INCOMPLETE");
  return stay;
}
export function publicAssistantSession(session) {
  return {
    id: session.id,
    revision: session.revision,
    draft: session.draft,
    messages: session.messages.map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      at: m.at,
      channel: m.channel,
      ...(m.attachment?{attachment:m.attachment}:{}),
    })),
    mode: session.mode,
    handoffRequested: session.handoffRequested,
    updatedAt: session.updatedAt,
    expiresAt: session.expiresAt,
    checkoutEnabled: false,
  };
}
