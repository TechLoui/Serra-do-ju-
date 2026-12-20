import { addDays, businessToday, dateLabel, escapeHTML, nightsBetween, parseDate } from "./domain.mjs";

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

function draw({ focus = false, element = calendar, model = selection } = {}) {
  const { month, start, end, pickingDeparture, activeDay, oldest } = model;
  const first = parseDate(month + "-01");
  const last = addDays(shiftMonth(month, 1) + "-01", -1);
  const latest = pickingDeparture ? addDays(start, 30) : null;
  const dayIsAvailable = day => day >= oldest && (!latest || day <= latest);
  const days = Array.from({ length: Number(last.slice(-2)) }, (_, day) => addDays(month + "-01", day));
  const focusDay = days.includes(activeDay) && dayIsAvailable(activeDay)
    ? activeDay
    : days.find(dayIsAvailable);
  model.activeDay = focusDay;

  element.querySelector("[data-stay-calendar-month]").textContent = monthLabel.format(first);
  element.querySelector("[data-stay-calendar-prev]").disabled = month <= oldest.slice(0, 7);
  element.querySelector("[data-stay-calendar-next]").disabled = !!latest && month >= latest.slice(0, 7);
  const restart = element.querySelector("[data-stay-calendar-restart]");
  if (restart) restart.disabled = !pickingDeparture;
  element.querySelector("[data-stay-calendar-status]").textContent = end && !pickingDeparture
    ? nightsBetween(start, end) + (nightsBetween(start, end) === 1 ? " noite selecionada" : " noites selecionadas")
    : pickingDeparture
    ? "Agora escolha o check-out. Check-in em " + dateLabel(start)
    : "Escolha o dia de check-in.";

  element.querySelector("[data-stay-calendar-days]").innerHTML =
    weekdays.map(day => '<span class="stay-calendar-weekday">' + day + '</span>').join("") +
    '<span aria-hidden="true"></span>'.repeat(first.getUTCDay()) +
    days.map(day => {
      const endpoint = day === start || day === end;
      const between = !!end && start < day && day < end;
      const description = day === start ? ", check-in" : day === end ? ", check-out" : "";
      return '<button type="button" data-stay-day="' + day + '" class="' +
        (endpoint ? "is-selected" + (end ? (day === start ? " range-start" : " range-end") : "") : between ? "is-between" : "") +
        '" aria-label="' + fullDate.format(parseDate(day)) + description +
        '" aria-pressed="' + endpoint + '" tabindex="' + (day === focusDay ? "0" : "-1") +
        '"' + (dayIsAvailable(day) ? "" : " disabled") + ">" + Number(day.slice(-2)) + "</button>";
    }).join("");

  if (focus && focusDay) element.querySelector('[data-stay-day="' + focusDay + '"]').focus({ preventScroll: true });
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
      <p class="stay-calendar-status" data-stay-calendar-status role="status"></p>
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

export function mountStayCalendar(form, { onSelect, openStep, controls } = {}) {
  if (!form || mounts.has(form) || typeof globalThis.HTMLDialogElement?.prototype.showModal !== "function") return;
  const fields = {
    arrival: form.querySelector('input[type="date"][name="arrival"]'),
    departure: form.querySelector('input[type="date"][name="departure"]'),
  };
  if (!fields.arrival || !fields.departure) return;
  if (!openStep) calendar ??= createCalendar();

  const triggers = Object.entries(fields).map(([name, field]) => {
    const label = name === "arrival" ? "Check-in" : "Check-out";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stay-calendar-trigger";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", controls || calendar.id);
    field.type = "hidden";
    field.after(button);
    button.addEventListener("click", () => {
      if (openStep) {
        openStep(name);
        return;
      }
      const oldest = fields.arrival.min || businessToday();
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

export function inlineStayCalendarMarkup(arrival = "", departure = "") {
  return `<div class="stay-calendar stay-calendar-inline" data-inline-stay-calendar>
    <input type="hidden" name="arrival" value="${escapeHTML(arrival)}">
    <input type="hidden" name="departure" value="${escapeHTML(departure)}">
    <div class="stay-range-cards">
      <button type="button" data-stay-edit="arrival"><span>Entrada</span><strong></strong></button>
      <button type="button" data-stay-edit="departure"><span>Saída</span><strong></strong></button>
    </div>
    <div class="stay-range-body">
      <p class="stay-calendar-status" data-stay-calendar-status role="status"></p>
      <div class="price-calendar-toolbar">
        <button type="button" data-stay-calendar-prev aria-label="Mês anterior">‹</button>
        <strong data-stay-calendar-month aria-live="polite"></strong>
        <button type="button" data-stay-calendar-next aria-label="Próximo mês">›</button>
      </div>
      <div class="price-calendar-grid stay-calendar-grid" data-stay-calendar-days role="group" aria-label="Dias do mês"></div>
    </div>
  </div>`;
}

export function mountInlineStayCalendar(form, { onSelect } = {}) {
  const element = form?.querySelector("[data-inline-stay-calendar]");
  if (!element || mounts.has(form)) return;
  const arrival = form.elements.arrival, departure = form.elements.departure;
  const oldest = businessToday();
  const initial = () => {
    const start = parseDate(arrival.value) && arrival.value >= oldest ? arrival.value : "";
    const end = start && parseDate(departure.value) && departure.value > start ? departure.value : "";
    const activeDay = end || (start ? addDays(start, 1) : oldest);
    return { start, end, activeDay, oldest, pickingDeparture: !!start && !end, month: activeDay.slice(0, 7) };
  };
  let model = initial();
  function update(focus = false) {
    for (const button of element.querySelectorAll("[data-stay-edit]")) {
      const isArrival = button.dataset.stayEdit === "arrival";
      const value = isArrival ? model.start : model.end;
      const active = isArrival ? !model.pickingDeparture && !model.end : model.pickingDeparture;
      button.disabled = !isArrival && !model.start;
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-filled", !!value);
      button.querySelector("strong").textContent = value ? dateLabel(value) : "Selecionar data";
    }
    draw({ element, model, focus });
  }
  function commit() {
    arrival.value = model.start;
    departure.value = model.end;
    onSelect?.({ arrival: model.start, departure: model.end });
  }
  element.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const { stayDay: day, stayEdit: edit } = button.dataset;
    if (day) {
      if (model.pickingDeparture && day > model.start) {
        Object.assign(model, { end: day, pickingDeparture: false, activeDay: day });
      } else {
        const next = addDays(day, 1);
        Object.assign(model, { start: day, end: "", pickingDeparture: true, activeDay: next, month: next.slice(0, 7) });
      }
      commit();
    } else if (edit) {
      model.pickingDeparture = edit === "departure";
      if (edit === "arrival") {
        model.start = "";
        model.end = "";
      } else {
        model.end = "";
        model.activeDay = addDays(model.start, 1);
        model.month = model.activeDay.slice(0, 7);
      }
      commit();
    } else {
      model.month = shiftMonth(model.month, button.hasAttribute("data-stay-calendar-prev") ? -1 : 1);
    }
    update(!!day || !!edit);
  });
  element.addEventListener("keydown", event => {
    const day = event.target.dataset.stayDay;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!day || !delta) return;
    event.preventDefault();
    const next = addDays(day, delta);
    if (next < oldest || (model.pickingDeparture && nightsBetween(model.start, next) > 30)) return;
    Object.assign(model, { activeDay: next, month: next.slice(0, 7) });
    update(true);
  });
  mounts.set(form, () => { model = initial(); update(); });
  update();
}
