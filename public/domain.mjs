export const MAX_ADULTS = 12;
export const DEMO_TODAY = "2026-12-09";
export const rooms = [
  {
    id: "garden",
    name: "Acomodação com jardim",
    tagline: "Aconchego e verde",
    image: "room-garden",
    priceCents: 52000,
    description: "Luz natural, texturas acolhedoras e o verde como companhia.",
    features: ["Cama de casal", "Vista para o verde"],
    capacity: 2,
  },
  {
    id: "view",
    name: "Acomodação com varanda",
    tagline: "Um horizonte só de vocês",
    image: "room-view",
    priceCents: 64000,
    description:
      "Portas abertas para a paisagem. Um lugar para ficar junto e descansar.",
    features: ["Cama de casal", "Varanda com vista"],
    capacity: 2,
  },
  {
    id: "bath",
    name: "Acomodação com banheira",
    tagline: "Uma pausa para se cuidar",
    image: "room-bath",
    priceCents: 78000,
    description: "Um banho demorado e tempo para cuidar de você.",
    features: ["Cama de casal", "Banheira"],
    capacity: 2,
  },
];
export function localISO(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
const propertyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
export const businessToday = (date = new Date()) => propertyDate.format(date);
export function addDays(iso, count) {
  const d = parseDate(iso);
  if (!d) throw new Error("Data inválida.");
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
export function parseDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === iso ? d : null;
}
export function validCPF(value) {
  if (typeof value !== "string" || !/^\d{11}$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  for (const length of [9, 10]) {
    const sum = [...value.slice(0, length)].reduce((total, digit, index) => total + Number(digit) * (length + 1 - index), 0);
    if ((sum * 10 % 11) % 10 !== Number(value[length])) return false;
  }
  return true;
}
export function nightsBetween(arrival, departure) {
  const a = parseDate(arrival),
    b = parseDate(departure);
  if (!a || !b) return 0;
  return Math.round((b - a) / 86400000);
}
export function validateStayDates(
  { arrival, departure },
  today = localISO(),
) {
  const nights = nightsBetween(arrival, departure);
  if (!parseDate(arrival) || !parseDate(departure))
    return "Escolha as datas de chegada e partida.";
  if (arrival < today)
    return "A chegada precisa ser hoje ou em uma data futura.";
  if (nights < 1) return "A partida precisa ser depois da chegada.";
  if (nights > 30)
    return "Para estadias acima de 30 noites, consulte a equipe.";
  return "";
}
export function validateStay(stay,today=localISO()) {
  return validateStayDates(stay,today)||validateParty(stay);
}
// Limites do formulário atual; capacidade e classificação tarifária vêm do PMS.
export function validateParty({ adults, kids = 0, ages = [] }) {
  if (
    adults === "" ||
    adults === null ||
    !Number.isInteger(+adults) ||
    +adults < 1 ||
    +adults > MAX_ADULTS
  )
    return `Escolha entre 1 e ${MAX_ADULTS} adultos.`;
  if (
    kids === "" ||
    kids === null ||
    !Number.isInteger(+kids) ||
    +kids < 0 ||
    +kids > 4
  )
    return "Escolha entre 0 e 4 crianças.";
  if (
    !Array.isArray(ages) ||
    ages.length !== +kids ||
    ages.some((age) => !Number.isInteger(age) || age < 0 || age > 17)
  )
    return "Informe a idade de cada criança na data de chegada.";
  return "";
}
export function partyLabel({ adults, kids = 0, ages = [] }, withAges = false) {
  if(adults===null||adults===''||adults===undefined)return 'Informe os hóspedes';
  const label = `${adults} adulto${+adults === 1 ? "" : "s"}`;
  if(kids===null||kids==='')return label+' · crianças a informar';
  if (!+kids) return label;
  const details = withAges
    ? ` (${ages.map((age) => (age === null ? "idade a informar" : age === 0 ? "menos de 1 ano" : `${age} ano${age === 1 ? "" : "s"}`)).join(", ")})`
    : "";
  return `${label} · ${kids} criança${+kids === 1 ? "" : "s"}${details}`;
}
export function quoteDemo(roomId, stay) {
  const room = rooms.find((r) => r.id === roomId);
  if (!room) throw new Error("Acomodação inválida.");
  const nights = nightsBetween(stay.arrival, stay.departure);
  if (nights < 1 || nights > 30) throw new Error("Período inválido.");
  const partyError = validateParty(stay);
  if (partyError) throw new Error(partyError);
  if (+stay.adults + +(stay.kids || 0) > room.capacity)
    throw new Error("Esta acomodação demonstrativa recebe até 2 hóspedes.");
  return {
    nights,
    nightlyCents: room.priceCents,
    totalCents: room.priceCents * nights,
  };
}
export function money(cents) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
export function dateLabel(iso) {
  const d = parseDate(iso);
  return d
    ? new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      }).format(d)
    : "—";
}
export function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
