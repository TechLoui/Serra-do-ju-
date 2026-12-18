import { addDays, dateLabel, localISO, nightsBetween, parseDate } from "./domain.mjs";

const mounts = new WeakMap();
const monthLabel = new Intl.DateTimeFormat("pt-BR", {
  month: "long", year: "numeric", timeZone: "UTC",
});
const fullDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });
const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const calendarId = "stay-calendar";
let calendar;
let selection;

function shiftMonth(month, delta) {
  const date = parseDate(month + "-01");
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

function draw({ focus = false } = {}) {
  const { month, start, end, pickingDeparture, activeDay, oldest } = selection;
  const first = parseDate(month + "-01");
  const last = addDays(shiftMonth(month, 1) + "-01", -1);
  const latest = pickingDeparture ? addDays(start, 30) : null;
  const dayIsAvailable = day => day >= oldest && (!latest || day <= latest);
  const days = Array.from({ length: Number(last.slice(-2)) }, (_, day) => addDays(month + "-01", day));
  const focusDay = days.includes(activeDay) && dayIsAvailable(activeDay)
    ? activeDay
    : days.find(dayIsAvailable);
  selection.activeDay = focusDay;

  calendar.querySelector("[data-stay-calendar-month]").textContent = monthLabel.format(first);
  calendar.querySelector("[data-stay-calendar-prev]").disabled = month <= oldest.slice(0, 7);
  calendar.querySelector("[data-stay-calendar-next]").disabled = !!latest && month >= latest.slice(0, 7);
  calendar.querySelector("[data-stay-calendar-restart]").disabled = !pickingDeparture;
  calendar.querySelector("[role=status]").textContent = pickingDeparture
    ? "Agora escolha o check-out. Check-in em " + dateLabel(start)
    : "Escolha o dia de check-in.";

  calendar.querySelector("[data-stay-calendar-days]").innerHTML =
    weekdays.map(day => '<span class="stay-calendar-weekday">' + day + '</span>').join("") +
    '<span aria-hidden="true"></span>'.repeat(first.getUTCDay()) +
    days.map(day => {
      const endpoint = day === start || day === end;
      const between = !!end && start < day && day < end;
      const description = day === start ? ", check-in" : day === end ? ", check-out" : "";
      return '<button type="button" data-stay-day="' + day + '" class="' +
        (endpoint ? "is-selected" : between ? "is-between" : "") +
        '" aria-label="' + fullDate.format(parseDate(day)) + description +
        '" aria-pressed="' + endpoint + '" tabindex="' + (day === focusDay ? "0" : "-1") +
        '"' + (dayIsAvailable(day) ? "" : " disabled") + ">" + Number(day.slice(-2)) + "</button>";
    }).join("");

  if (focus && focusDay) calendar.querySelector('[data-stay-day="' + focusDay + '"]').focus();
}

function moveMonth(delta) {
  selection.month = shiftMonth(selection.month, delta);
  draw({ focus: true });
}

function pickDay(day) {
  if (!selection.pickingDeparture || day <= selection.start) {
    Object.assign(selection, { start: day, end: "", pickingDeparture: true, activeDay: addDays(day, 1) });
    selection.month = selection.activeDay.slice(0, 7);
    draw({ focus: true });
    return;
  }
  const { start, fields, refresh, onSelect } = selection;
  fields.arrival.value = start;
  fields.departure.value = day;
  refresh();
  calendar.close();
  fields.arrival.dispatchEvent(new Event("change", { bubbles: true }));
  fields.departure.dispatchEvent(new Event("change", { bubbles: true }));
  onSelect?.();
}

function createCalendar() {
  const dialog = document.createElement("dialog");
  dialog.id = calendarId;
  dialog.className = "price-calendar price-calendar-modal stay-calendar";
  dialog.setAttribute("aria-labelledby", calendarId + "-title");
  dialog.innerHTML = `
    <header class="price-calendar-modal-header">
      <h2 id="${calendarId}-title">Escolha suas datas</h2>
      <button type="button" data-stay-calendar-close aria-label="Fechar calendário">×</button>
    </header>
    <div class="price-calendar-content">
      <p class="stay-calendar-status" role="status"></p>
      <div class="price-calendar-toolbar">
        <button type="button" data-stay-calendar-prev aria-label="Mês anterior">‹</button>
        <strong data-stay-calendar-month></strong>
        <button type="button" data-stay-calendar-next aria-label="Próximo mês">›</button>
      </div>
      <div class="price-calendar-grid stay-calendar-grid" data-stay-calendar-days role="group" aria-label="Dias do mês"></div>
    </div>
    <footer class="price-calendar-modal-footer">
      <button type="button" data-stay-calendar-restart>Alterar check-in</button>
      <button type="button" data-stay-calendar-close>Cancelar</button>
    </footer>`;
  dialog.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button?.hasAttribute("data-stay-calendar-close")) dialog.close();
    if (button?.hasAttribute("data-stay-calendar-prev")) moveMonth(-1);
    if (button?.hasAttribute("data-stay-calendar-next")) moveMonth(1);
    if (button?.hasAttribute("data-stay-calendar-restart")) {
      Object.assign(selection, { pickingDeparture: false, end: "", activeDay: selection.start });
      selection.month = selection.start.slice(0, 7);
      draw({ focus: true });
    }
    if (button?.dataset.stayDay) pickDay(button.dataset.stayDay);
  });
  dialog.addEventListener("keydown", event => {
    const day = event.target.dataset.stayDay;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!day || !delta) return;
    event.preventDefault();
    const next = addDays(day, delta);
    if (next < selection.oldest ||
      (selection.pickingDeparture && nightsBetween(selection.start, next) > 30)) return;
    selection.activeDay = next;
    selection.month = next.slice(0, 7);
    draw({ focus: true });
  });
  document.body.append(dialog);
  return dialog;
}

export function mountStayCalendar(form, { onSelect } = {}) {
  if (!form || mounts.has(form) || typeof globalThis.HTMLDialogElement?.prototype.showModal !== "function") return;
  const fields = {
    arrival: form.querySelector('input[type="date"][name="arrival"]'),
    departure: form.querySelector('input[type="date"][name="departure"]'),
  };
  if (!fields.arrival || !fields.departure) return;
  calendar ??= createCalendar();

  const triggers = Object.entries(fields).map(([name, field]) => {
    const label = name === "arrival" ? "Check-in" : "Check-out";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stay-calendar-trigger";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", calendar.id);
    field.type = "hidden";
    field.after(button);
    button.addEventListener("click", () => {
      const oldest = fields.arrival.min || localISO();
      const savedArrival = fields.arrival.value;
      const start = parseDate(savedArrival) && savedArrival >= oldest ? savedArrival : "";
      const savedDeparture = fields.departure.value;
      const end = start && parseDate(savedDeparture) && savedDeparture > start ? savedDeparture : "";
      const pickingDeparture = name === "departure" && !!start;
      const activeDay = pickingDeparture ? end || addDays(start, 1) : start || oldest;
      selection = { fields, refresh, onSelect, oldest, start, end, pickingDeparture, activeDay, month: activeDay.slice(0, 7) };
      draw();
      calendar.showModal();
      calendar.querySelector('[data-stay-day="' + selection.activeDay + '"]')?.focus();
    });
    return { field, button, label };
  });

  function refresh() {
    for (const { field, button, label } of triggers) {
      button.textContent = parseDate(field.value) ? dateLabel(field.value) : "Selecionar data";
      button.setAttribute("aria-label", label + ": " + button.textContent);
    }
  }
  mounts.set(form, refresh);
  refresh();
}

export function refreshStayCalendar(form) {
  mounts.get(form)?.();
}
