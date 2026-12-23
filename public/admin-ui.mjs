import { escapeHTML as esc, money } from "./domain.mjs";
export { esc, money };
const paths = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  bookings: "M5 5h14v16H5zM8 3v4M16 3v4M5 10h14M8 14h3M14 14h2M8 17h3",
  calendarPromotion: "M5 5h14v16H5zM8 3v4M16 3v4M5 10h14M9 15h6m-3-3v6",
  calendarException: "M5 5h14v16H5zM8 3v4M16 3v4M5 10h14M9 15h6",
  customers: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-4M17 3a4 4 0 0 1 0 8",
  payments: "M3 6h18v13H3zM3 10h18M6 15h4",
  billing: "M3 6h18v13H3zM3 10h18M6 15h4",
  promotions: "M3 3h8l10 10-8 8L3 11zM7 7h.01M10 14l4-4",
  "booking-terms": "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
  coupons: "M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 8v2m0 4v2",
  content: "M4 20l1-5L16 4l4 4L9 19zM14 6l4 4",
  gallery: "M3 4h18v16H3zM3 17l5-6 5 5 3-3 5 5M15 8h.01",
  rooms: "M3 18V8M21 18V8M3 13h18v5M6 13V7h5v6M13 13V7h5v6M3 20v-2M21 20v-2",
  faq: "M4 4h16v13h-9l-6 4v-4H4zM10 8a2 2 0 1 1 3 2c-1 1-1 1-1 2M12 14h.01",
  assistant: "M4 4h16v13h-9l-6 4v-4H4zM8 9h8M8 13h5",
  settings:
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  marketing: "M4 20V4M4 20h17M8 15l4-5 4 2 5-7",
  integrations: "M8 8L5 8a4 4 0 0 0 0 8h3M16 8h3a4 4 0 0 1 0 8h-3M8 12h8",
  audit: "M4 12a8 8 0 1 0 2-5M4 3v5h5M12 7v5l3 2",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l6 6",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "M4 12l5 5L20 6",
  close: "M6 6l12 12M18 6L6 18",
  menu: "M4 6h16M4 12h16M4 18h16",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  plus: "M12 4v16M4 12h16",
  external: "M14 3h7v7M21 3l-9 9M10 5H4v15h15v-6",
  download: "M12 3v12M7 10l5 5 5-5M4 17v4h16v-4",
  logout: "M9 3H4v18h5M9 12h12M16 7l5 5-5 5",
  upload: "M12 16V3M7 8l5-5 5 5M4 14v6h16v-6",
  film: "M3 4h13v16H3zM16 9l5-3v12l-5-3M7 4v16M3 9h4M3 15h4",
};
export const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name] || paths.overview}"/></svg>`;
export const tabList = [
  ["overview", "Visão geral", "Operação"],
  ["bookings", "Reservas", "Operação"],
  ["artax", "Operação Artax", "Operação"],
  ["customers", "Clientes e aniversariantes", "Operação"],
  ["assistant", "Piria", "Operação"],
  ["payments", "Pagamentos", "Financeiro"],
  ["billing", "Parcelamento", "Financeiro"],
  ["promotions", "Promoções", "Financeiro"],
  ["coupons", "Cupons", "Financeiro"],
  ["content", "Abertura do site", "Conteúdo do site"],
  ["gallery", "Fotos e vídeos", "Conteúdo do site"],
  ["rooms", "Acomodações", "Conteúdo do site"],
  ["faq", "Perguntas frequentes", "Conteúdo do site"],
  ["settings", "Informações da pousada", "Configurações"],
  ["booking-terms", "Condições da reserva", "Configurações"],
  ["integrations", "Integrações", "Configurações"],
  ["marketing", "Marketing", "Resultados"],
  ["audit", "Histórico", "Resultados"],
];
export const labels = {
  confirmed: "Confirmada",
  paid: "Pago",
  pending: "Pendente",
  payment_pending: "Aguardando pagamento",
  payment_failed: "Pagamento recusado",
  reconciliation_required: "A conciliar",
  cancelled: "Cancelada",
  refunded: "Estornado",
  expired: "Expirado",
  partially_refunded: "Estorno parcial",
};
export const badge = (state) =>
  `<span class="state-badge ${["paid", "confirmed"].includes(state) ? "success" : ["cancelled", "payment_failed"].includes(state) ? "danger" : "neutral"}">${esc(labels[state] || state || "A conciliar")}</span>`;
export function date(value, withTime = false) {
  if (!value) return "—";
  const d = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T12:00:00Z" : value,
  );
  return Number.isFinite(+d)
    ? new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        ...(withTime ? { timeStyle: "short" } : {}),
      }).format(d)
    : "—";
}
export function calendarDay(value) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isFinite(+d)
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
      }).format(d)
    : "";
}
export const heading = (title, description, action = "") =>
  `<div class="workspace-heading"><span class="serra-art heading-art" aria-hidden="true"></span><div><p class="workspace-eyebrow">Serra do Juá / Gestão</p><h1>${title}</h1><p>${description}</p></div>${action ? `<div class="heading-action">${action}</div>` : ""}</div>`;
export const empty = (title, copy, action = "") =>
  `<div class="workspace-empty">${icon("bookings")}<h2>${title}</h2><p>${copy}</p>${action}</div>`;
export function field(
  label,
  path,
  value,
  {
    type = "text",
    max = 150,
    required = true,
    help = "",
    pattern = "",
    rows = 3,
  } = {},
) {
  const id = "f-" + path.replaceAll(".", "-");
  return `<label class="editor-field" for="${id}"><span>${label}</span>${type === "textarea" ? `<textarea id="${id}" data-path="${path}" maxlength="${max}" rows="${rows}" ${required ? "required" : ""}>${esc(value)}</textarea>` : `<input id="${id}" data-path="${path}" type="${type}" value="${esc(value)}" maxlength="${max}" ${pattern ? `pattern="${pattern}"` : ""} ${required ? "required" : ""}>`}${help ? `<small>${help}</small>` : ""}</label>`;
}
export const checkbox = (label, path, checked) =>
  `<label class="editor-check"><input type="checkbox" data-path="${path}" ${checked ? "checked" : ""}><span>${label}</span></label>`;
export const sectionTitle = (title, description = "") =>
  `<div class="editor-section-title"><h2>${title}</h2>${description ? `<p>${description}</p>` : ""}</div>`;
export const currency = (value) =>
  Number.isSafeInteger(value) ? money(value) : "—";
export function csv(rows) {
  const quote = (v) => {
    let text = String(v ?? "");
    if (/^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + rows.map((r) => r.map(quote).join(";")).join("\r\n");
}
export function downloadCsv(rows, name) {
  const url = URL.createObjectURL(
    new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
