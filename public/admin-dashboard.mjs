import { esc, date, calendarDay, currency, icon, badge } from "./admin-ui.mjs";
import { fileSize } from "./admin-upload.mjs";
const dayOffset = (day, n) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export function dashboardStats(
  data,
  days = 30,
  today = calendarDay(new Date().toISOString()),
) {
  const start = dayOffset(today, -days + 1),
    inRange = (r) => {
      const day = calendarDay(r.createdAt);
      return day >= start && day <= today;
    };
  const bookings = data.bookings.filter(inRange),
    payments = data.payments.filter(inRange),
    paid = payments.filter((p) => p.state === "paid");
  const revenue = paid.reduce(
    (s, p) => s + (Number.isSafeInteger(p.amountCents) ? p.amountCents : 0),
    0,
  );
  const dates = Array.from({ length: days }, (_, i) => dayOffset(start, i));
  const series = dates.map((day) => ({
    day,
    value: paid
      .filter((p) => calendarDay(p.createdAt) === day)
      .reduce(
        (s, p) => s + (Number.isSafeInteger(p.amountCents) ? p.amountCents : 0),
        0,
      ),
  }));
  const groups = [
    {
      name: "Confirmadas",
      color: "#667254",
      count: bookings.filter((b) => b.state === "confirmed").length,
    },
    {
      name: "Aguardando pagamento",
      color: "#c4a56c",
      count: bookings.filter((b) =>
        ["pending", "payment_pending"].includes(b.state),
      ).length,
    },
    {
      name: "Canceladas / expiradas",
      color: "#a78976",
      count: bookings.filter((b) => ["cancelled", "expired"].includes(b.state))
        .length,
    },
  ];
  groups.push({
    name: "Em acompanhamento",
    color: "#aeb9a3",
    count: bookings.length - groups.reduce((s, g) => s + g.count, 0),
  });
  const upcoming = data.bookings
    .filter(
      (b) =>
        b.state === "confirmed" &&
        b.arrival >= today &&
        b.arrival <= dayOffset(today, 7),
    )
    .sort((a, b) => a.arrival.localeCompare(b.arrival))
    .slice(0, 5);
  const channels = new Map();
  for (const b of bookings) {
    const source = String(b.source || "Origem não informada");
    channels.set(source, (channels.get(source) || 0) + 1);
  }
  return {
    bookings,
    payments,
    paid,
    revenue,
    average: paid.length ? Math.round(revenue / paid.length) : null,
    series,
    groups,
    upcoming,
    channels: [...channels].sort((a, b) => b[1] - a[1]).slice(0, 5),
    arrivals: data.bookings.filter(
      (b) => b.state === "confirmed" && b.arrival === today,
    ).length,
    departures: data.bookings.filter(
      (b) => b.state === "confirmed" && b.departure === today,
    ).length,
    today,
  };
}
const art = (name) =>
  `<span class="serra-art art-${name}" aria-hidden="true"></span>`;
const metric = (name, value, copy, artName) =>
  `<article class="serra-metric"><div>${art(artName)}<span>${name}</span></div><strong>${value}</strong><p>${copy}</p></article>`;
const title = (name, copy, extra = "") =>
  `<div class="dash-section-title"><div><h2>${name}</h2><p>${copy}</p></div>${extra}</div>`;
const blank = (heading, copy, artName = "house") =>
  `<div class="dash-empty">${art(artName)}<h3>${heading}</h3><p>${copy}</p></div>`;
function revenueChart(s) {
  if (!s.paid.length)
    return blank(
      "Os próximos encontros começam aqui.",
      "Os recebimentos confirmados aparecerão neste gráfico.",
      "payments",
    );
  const max = Math.max(...s.series.map((x) => x.value), 1),
    w = 720,
    h = 172,
    pad = 8;
  const points = s.series.map((x, i) => ({
    x: pad + (i * (w - 2 * pad)) / (s.series.length - 1),
    y: h - pad - (x.value / max) * (h - 2 * pad),
    ...x,
  }));
  const line = points
    .map((p, i) => (i ? "L" : "M") + p.x.toFixed(1) + "," + p.y.toFixed(1))
    .join(" ");
  return `<div class="chart-summary"><strong>${currency(s.revenue)}</strong><span>${s.paid.length} pagamento(s) aprovado(s) no período</span></div><div class="revenue-plot"><div class="chart-scale"><span>${currency(max)}</span><span>${currency(Math.round(max / 2))}</span><span>R$ 0</span></div><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Recebimentos diários no período: ${esc(currency(s.revenue))}"><defs><linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8c9d74" stop-opacity=".34"/><stop offset="100%" stop-color="#8c9d74" stop-opacity=".02"/></linearGradient></defs>${[pad, h / 2, h - pad].map((y) => `<path class="plot-grid" d="M0 ${y}H${w}"/>`).join("")}<path class="plot-area" d="${line} L${w - pad},${h - pad} L${pad},${h - pad} Z"/><path class="plot-line" d="${line}"/>${points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" tabindex="0" role="img" aria-label="${date(p.day)}: ${esc(currency(p.value))}"><title>${date(p.day)} · ${currency(p.value)}</title></circle>`).join("")}</svg></div><div class="plot-dates"><span>${date(s.series[0].day)}</span><span>${date(s.series[Math.floor(s.series.length / 2)].day)}</span><span>${date(s.series.at(-1).day)}</span></div>`;
}
function distribution(s) {
  if (!s.bookings.length)
    return blank(
      "Cada chegada tem sua história.",
      "Os status das reservas sincronizadas aparecerão aqui.",
      "bookings",
    );
  let cursor = 0;
  const gradient = s.groups
    .filter((g) => g.count)
    .map((g) => {
      const a = cursor;
      cursor += (g.count / s.bookings.length) * 100;
      return g.color + " " + a + "% " + cursor + "%";
    })
    .join(",");
  return `<div class="reservation-breakdown"><div class="reservation-donut" style="background:conic-gradient(${gradient})" role="img" aria-label="${esc(s.groups.map((g) => g.name + ": " + g.count).join("; "))}"><span><strong>${s.bookings.length}</strong><small>reservas</small></span></div><ul>${s.groups
    .filter((g) => g.count)
    .map(
      (g) =>
        `<li><i style="background:${g.color}"></i><span>${g.name}</span><strong>${g.count}</strong></li>`,
    )
    .join("")}</ul></div>`;
}
export function dashboardMarkup(data, permissions, days = 30) {
  const s = dashboardStats(data, days),
    finance = permissions.includes("payments"),
    operation = permissions.includes("bookings"),
    editing = permissions.includes("gallery");
  const fullDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const primary = editing ? "gallery" : operation ? "bookings" : "payments";
  return `<section class="dashboard-welcome"><img src="/assets/sunset.webp" alt="O horizonte da Serra do Juá ao pôr do sol"><div class="welcome-copy"><p>Serra do Juá / Gestão da hospitalidade</p><h1>O cuidado começa<br>nos detalhes.</h1><span>Um olhar sobre a operação. Mais tempo para receber bem.</span><button data-tab="${primary}" class="welcome-button">${editing ? "Cuidar da presença digital" : operation ? "Acompanhar as reservas" : "Ver pagamentos"} ${icon("arrow")}</button></div><div class="welcome-date"><span>Hoje, na Serra</span><strong>${esc(fullDate)}</strong><i></i><small>Hospitalidade em cada escolha.</small></div></section><div class="dashboard-toolbar"><div><p class="workspace-eyebrow">Seu dia, em perspectiva</p><h2>Visão da operação</h2></div><div><span class="dashboard-range-note">Registros sincronizados · até 100 recentes</span><select id="overview-period" aria-label="Período do dashboard">${[7, 30, 90].map((n) => `<option value="${n}" ${n === days ? "selected" : ""}>Últimos ${n} dias</option>`).join("")}</select></div></div><div class="serra-metrics">${operation ? metric("Reservas confirmadas", s.groups[0].count, "Criadas no período selecionado", "bookings") : ""}${finance ? metric("Recebimentos", currency(s.revenue), "Pagamentos aprovados no período", "payments") : ""}${operation ? metric("Aguardando pagamento", s.groups[1].count, "Reservas que pedem acompanhamento", "compass") : ""}${finance ? metric("Valor médio recebido", currency(s.average), "Média por pagamento aprovado", "marketing") : ""}${metric("Categorias publicadas", data.categories, "Apresentação das acomodações", "house")}${metric("Fotos e filmes", data.photos + (data.videos || 0), data.photos + " fotos · " + (data.videos || 0) + " filmes publicados", "gallery")}</div><div class="dashboard-charts"><section class="dash-card revenue-card">${title(finance ? "Recebimentos ao longo dos dias" : "Movimento das reservas", finance ? "Valores efetivamente pagos · em reais" : "Reservas criadas no período selecionado", `<span class="dash-period-pill">${days} dias</span>`)}${finance ? revenueChart(s) : distribution(s)}</section>${operation ? `<section class="dash-card">${title("O momento de cada reserva", "Distribuição dos registros no período")}${distribution(s)}</section>` : `<section class="dash-card editorial-card">${art("house")}<p class="workspace-eyebrow">Feito para acolher</p><h2>A Serra também<br>vive nos detalhes.</h2><p>Uma imagem escolhida com carinho. Uma informação clara. O cuidado começa antes da chegada.</p><button data-tab="${editing ? "content" : "integrations"}" class="text-link">${editing ? "Revisar a abertura do site" : "Acompanhar integrações"} ${icon("arrow")}</button></section>`}</div>${operation ? `<div class="dashboard-middle"><section class="dash-card arrivals-card">${title("As próximas boas-vindas", "Chegadas confirmadas nos próximos 7 dias", `<div class="today-pills"><span>${s.arrivals} chegada(s) hoje</span><span>${s.departures} saída(s) hoje</span></div>`)}${s.upcoming.length ? `<div class="arrival-list">${s.upcoming.map((b) => `<button data-record="${esc(b.id)}" data-kind="bookings"><span class="arrival-date"><strong>${b.arrival.slice(8)}</strong><small>${new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(b.arrival + "T12:00:00Z"))}</small></span><span><strong>${esc(b.guestName || "Hóspede")}</strong><small>${esc(b.category || b.id)}</small></span>${badge(b.state)}${icon("arrow")}</button>`).join("")}</div>` : blank("Vamos preparar os próximos encontros.", "As chegadas aparecerão após a sincronização com o Artax.", "bookings")}</section><section class="dash-card channel-card">${title("Como chegam até a Serra", "Origem registrada nas reservas")}${s.channels.length ? `<ul>${s.channels.map(([name, count]) => `<li><div><span>${esc(name)}</span><strong>${count}</strong></div><div class="channel-track"><span style="width:${(count / s.bookings.length) * 100}%"></span></div></li>`).join("")}</ul>` : blank("Cada caminho conta.", "A origem será exibida quando vier informada com a reserva.", "compass")}</section></div>` : ""}<section class="dashboard-quick-section">${title("O cuidado em suas mãos", "Atalhos para deixar cada detalhe pronto.")}<div class="dashboard-quick-grid">${[
    ["gallery", "Fotos e filmes", "Novos olhares, sempre.", "gallery"],
    ["content", "Abertura do site", "A primeira impressão.", "house"],
    ["rooms", "Acomodações", "Cada ninho no seu lugar.", "bookings"],
    ["integrations", "Integrações", "Os caminhos se encontram.", "compass"],
  ]
    .filter(([id]) => permissions.includes(id))
    .map(
      ([id, label, copy, illustration]) =>
        `<button data-tab="${id}">${art(illustration)}<span><strong>${label}</strong><small>${copy}</small></span>${icon("arrow")}</button>`,
    )
    .join(
      "",
    )}</div></section><div class="dashboard-bottom">${finance ? `<section class="dash-card payment-brief">${title("Financeiro em acompanhamento", "Sinal e hospedagem permanecem separados")}<div><span>Aprovados no período<strong>${s.paid.length}</strong></span><span>A conciliar<strong>${s.payments.filter((p) => p.state === "reconciliation_required").length}</strong></span><span>Estornos registrados<strong>${s.payments.filter((p) => ["refunded", "partially_refunded"].includes(p.state)).length}</strong></span></div><button data-tab="payments" class="text-link">Ver todos os pagamentos ${icon("arrow")}</button></section>` : ""}${editing ? `<section class="dash-card library-brief">${title("Uma janela para a Serra", "Acervo e publicações")}<div class="library-brief-content">${art("gallery")}<div><strong>${data.mediaTotal || 0} mídias no acervo</strong><span>${data.storage?.ready ? fileSize(data.storage.usedBytes) + " de " + fileSize(data.storage.quotaBytes) + " utilizados" : "Armazenamento aguardando configuração"}</span><button class="text-link" data-tab="gallery">Organizar e enviar arquivos ${icon("arrow")}</button></div></div></section>` : ""}${permissions.includes("audit") ? `<section class="dash-card activity-card">${title("Os últimos cuidados", "Publicações e arquivos recentes")}${data.activity?.length ? `<ul>${data.activity.map((a) => `<li><span class="activity-dot"></span><div><strong>${esc(a.summary || "Publicação do site")}</strong><small>${date(a.createdAt, true)} · ${esc(a.actorEmail || "Equipe Serra")}</small></div>${icon("check")}</li>`).join("")}</ul>` : '<p class="activity-placeholder">Cada publicação e envio de arquivo ficará registrado aqui, com data e autoria.</p>'}<button data-tab="audit" class="text-link">Abrir histórico ${icon("arrow")}</button></section>` : ""}</div><div class="dashboard-data-note">${icon("integrations")}<p>Reservas e recebimentos dependem da integração Artax e Cielo. Campanhas, investimento e conversões aguardam as APIs de marketing. Os gráficos usam somente os registros disponíveis no painel.</p></div>`;
}
