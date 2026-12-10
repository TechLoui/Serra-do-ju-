import { esc, icon } from "./admin-ui.mjs";
let flowSerial = 0;

/** Etapas mantêm os mesmos elementos no DOM: voltar nunca apaga o preenchimento. */
export function createAdminFlow({
  root,
  panels,
  labels,
  actionBar,
  primary,
  initial = 0,
  onStep = () => {},
  beforeMove = () => true,
  reveal = () => {},
  validateScope = root,
  insertBefore = panels[0],
  scroll = true,
}) {
  let current = Math.max(0, Math.min(initial, panels.length - 1)),
    locked = false;
  const idBase = "admin-flow-" + ++flowSerial;
  const nav = document.createElement("div");
  nav.className = "admin-flow-nav";
  nav.innerHTML = `<nav aria-label="Etapas do formulário"><ol>${labels.map((label, i) => `<li><button type="button" data-flow-to="${i}" aria-controls="admin-flow-${i}"><span class="flow-number">${i + 1}</span><span>${esc(label)}</span></button></li>`).join("")}</ol></nav><p class="flow-progress" role="status"></p><p class="flow-error" role="alert" hidden></p>`;
  insertBefore.before(nav);
  const back = document.createElement("button"),
    next = document.createElement("button");
  back.type = next.type = "button";
  back.className = "secondary-button flow-back";
  next.className = "button flow-next";
  back.innerHTML = `${icon("arrow")} Voltar`;
  next.innerHTML = `Continuar ${icon("arrow")}`;
  actionBar.insertBefore(back, primary);
  actionBar.insertBefore(next, primary);
  panels.forEach((panel, i) => {
    panel.dataset.flowPanel = String(i);
    panel.id ||= idBase + "-" + i;
    nav
      .querySelector(`[data-flow-to="${i}"]`)
      .setAttribute("aria-controls", panel.id);
    panel.tabIndex = -1;
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", labels[i]);
  });
  const controls = (scope) =>
    [...scope.querySelectorAll("input,select,textarea")].filter(
      (el) => el.willValidate && !el.hasAttribute("data-flow-skip-validation"),
    );
  function invalidControl(scope) {
    return controls(scope).find((el) => !el.validity.valid);
  }
  function show(focus = false) {
    panels.forEach((panel, i) => {
      panel.hidden = i !== current;
      panel.querySelectorAll("video").forEach((video) => {
        if (i !== current) video.pause();
      });
    });
    nav.querySelectorAll("[data-flow-to]").forEach((button, i) => {
      button.setAttribute("aria-current", i === current ? "step" : "false");
      button.classList.toggle("is-complete", i < current);
      button.disabled = locked;
    });
    nav.querySelector(".flow-progress").textContent =
      `Etapa ${current + 1} de ${panels.length} · ${labels[current]}`;
    const list = nav.querySelector("ol"),
      active = nav.querySelector('[aria-current="step"]');
    if (list.scrollWidth > list.clientWidth)
      list.scrollLeft = active.offsetLeft - list.offsetLeft - 8;
    back.hidden = current === 0;
    next.hidden = current === panels.length - 1;
    primary.hidden = current !== panels.length - 1;
    back.disabled = next.disabled = locked;
    onStep(current);
    if (focus) {
      panels[current].focus({ preventScroll: true });
      if (scroll) nav.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }
  function showInvalid(input) {
    reveal(input);
    const owner = panels.findIndex((panel) => panel.contains(input));
    if (owner >= 0) current = owner;
    show();
    input.focus();
    input.reportValidity();
    return false;
  }
  function go(index, { validate = true, focus = true } = {}) {
    if (locked || index < 0 || index >= panels.length) return false;
    nav.querySelector(".flow-error").hidden = true;
    if (validate && index > current) {
      const result = beforeMove(current, index);
      if (result !== true) {
        const error = nav.querySelector(".flow-error");
        error.textContent =
          typeof result === "string"
            ? result
            : "Revise os dados antes de continuar.";
        error.hidden = false;
        return false;
      }
      // Revisão verifica todas as partes; etapas intermediárias verificam as anteriores.
      const bad =
        index === panels.length - 1
          ? invalidControl(validateScope)
          : panels.slice(0, index).map(invalidControl).find(Boolean);
      if (bad) return showInvalid(bad);
    }
    current = index;
    show(focus);
    return true;
  }
  back.onclick = () => go(current - 1);
  next.onclick = () => go(current + 1);
  nav.onclick = (event) => {
    const button = event.target.closest("[data-flow-to]");
    if (button) go(+button.dataset.flowTo);
  };
  show();
  return {
    go,
    next: () => go(current + 1),
    isLast: () => current === panels.length - 1,
    error(message) {
      const error = nav.querySelector(".flow-error");
      error.textContent = message;
      error.hidden = false;
    },
    validateAll() {
      const bad = invalidControl(validateScope);
      return bad ? showInvalid(bad) : true;
    },
    reveal: showInvalid,
    lock(value) {
      locked = value;
      show();
    },
    get current() {
      return current;
    },
  };
}
