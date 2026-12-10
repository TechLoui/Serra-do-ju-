// Esteira em loop: rolagem nativa para toque, arraste e ampliação das fotos.
const track = document.querySelector("#moments-track");
const home = location.pathname === "/" || location.pathname === "/index.html";
if (home && track) {
  const section = track.closest("[data-carousel]");
  const slides = [...track.children];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const toggle = section.querySelector("[data-carousel-playback]");
  const count = section.querySelector("#moment-count");
  let enabled = !reduce.matches && !navigator.connection?.saveData;
  let inView = false,
    hovered = false,
    touching = false;
  let keyboardFocus = false;
  let cycle = 0,
    step = 0,
    position = 0,
    written = 0;
  let frame = 0,
    lastTime = 0,
    restUntil = 0,
    tween = null,
    drag = null;
  let suppressClickUntil = 0;

  // Cópias mantêm o loop visual; só o conjunto original participa da navegação por Tab.
  for (const side of ["before", "after"]) {
    const copies = slides.map((slide) => {
      const copy = slide.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      copy.dataset.momentCopy = "";
      copy
        .querySelectorAll("button")
        .forEach((button) => (button.tabIndex = -1));
      return copy;
    });
    if (side === "before") track.prepend(...copies);
    else track.append(...copies);
  }

  const wrap = (value) => cycle + ((((value - cycle) % cycle) + cycle) % cycle);
  function updateCount() {
    const index = Math.round((position - cycle) / step) % slides.length;
    const value = `${String(index + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    if (count.textContent !== value) count.textContent = value;
  }
  function place(value) {
    if (!cycle) return;
    position = wrap(value);
    track.scrollLeft = position;
    written = track.scrollLeft;
    updateCount();
  }
  function autoplay() {
    return (
      enabled &&
      !hovered &&
      !touching &&
      !drag &&
      !(keyboardFocus && section.contains(document.activeElement)) &&
      !document.querySelector("dialog[open]") &&
      !document.body.classList.contains("menu-open")
    );
  }
  function tick(time) {
    frame = 0;
    const elapsed = lastTime ? Math.min(time - lastTime, 50) : 0;
    lastTime = time;
    if (tween) {
      const progress = Math.min((time - tween.start) / 430, 1);
      place(tween.from + tween.distance * (1 - (1 - progress) ** 3));
      if (progress === 1) tween = null;
    } else if (autoplay() && time > restUntil) {
      place(position + elapsed * 0.026);
    }
    schedule();
  }
  function schedule() {
    if (inView && !document.hidden && cycle && (tween || autoplay())) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
    }
  }
  function rest() {
    restUntil = performance.now() + 3000;
    tween = null;
    schedule();
  }
  function move(direction, target) {
    if (!cycle) return;
    rest();
    const destination =
      target ??
      cycle + (Math.round((position - cycle) / step) + direction) * step;
    if (reduce.matches) place(destination);
    else
      tween = {
        from: position,
        distance: destination - position,
        start: performance.now(),
      };
    schedule();
  }
  function measure() {
    const phase = cycle ? (position - cycle) / cycle : 0;
    cycle = slides[0].offsetLeft - track.children[0].offsetLeft;
    step = slides[1].offsetLeft - slides[0].offsetLeft;
    tween = null;
    place(cycle * (1 + phase));
    schedule();
  }
  function updateToggle() {
    toggle.setAttribute(
      "aria-label",
      enabled ? "Pausar esteira de fotos" : "Reproduzir esteira de fotos",
    );
    toggle.setAttribute("aria-pressed", String(!enabled));
    toggle.querySelector("span").textContent = enabled ? "Ⅱ" : "▶";
    schedule();
  }
  toggle.addEventListener("click", () => {
    enabled = !enabled;
    updateToggle();
  });
  section
    .querySelector("[data-carousel-prev]")
    .addEventListener("click", () => move(-1));
  section
    .querySelector("[data-carousel-next]")
    .addEventListener("click", () => move(1));
  track.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "Home" || event.key === "End")
        move(0, cycle + (event.key === "Home" ? 0 : slides.length - 1) * step);
      else move(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  track.addEventListener(
    "scroll",
    () => {
      // Não arredondar a posição animada: pequenos avanços acumulam em alta frequência.
      if (Math.abs(track.scrollLeft - written) > 1) {
        const value = track.scrollLeft;
        rest();
        place(value);
      }
    },
    { passive: true },
  );
  track.addEventListener("wheel", rest, { passive: true });
  track.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") {
      hovered = true;
      schedule();
    }
  });
  track.addEventListener("pointerleave", () => {
    hovered = false;
    schedule();
  });
  section.addEventListener("focusin", schedule);
  section.addEventListener("focusout", () => queueMicrotask(schedule));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      keyboardFocus = true;
      schedule();
    }
  });
  document.addEventListener("pointerdown", () => {
    keyboardFocus = false;
    schedule();
  });
  track.addEventListener("pointerdown", (event) => {
    rest();
    if (event.pointerType !== "mouse") {
      touching = true;
      schedule();
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault();
    drag = {
      id: event.pointerId,
      x: event.clientX,
      start: event.clientX,
      moved: false,
    };
    schedule();
  });
  track.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(event.clientX - drag.start) < 6) return;
    if (!drag.moved) track.setPointerCapture(event.pointerId);
    drag.moved = true;
    track.classList.add("is-dragging");
    place(position + drag.x - event.clientX);
    drag.x = event.clientX;
  });
  function release() {
    if (drag?.moved) suppressClickUntil = performance.now() + 300;
    drag = null;
    touching = false;
    track.classList.remove("is-dragging");
    rest();
  }
  window.addEventListener("pointerup", () => {
    if (drag || touching) release();
  });
  track.addEventListener("pointercancel", release);
  track.addEventListener("lostpointercapture", release);
  track.addEventListener(
    "click",
    (event) => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  new ResizeObserver(measure).observe(track);
  new IntersectionObserver(
    ([entry]) => {
      inView = entry.isIntersecting;
      schedule();
    },
    { threshold: 0.05 },
  ).observe(track);
  document.addEventListener("visibilitychange", schedule);
  document.querySelectorAll("dialog").forEach((dialog) => {
    new MutationObserver(schedule).observe(dialog, {
      attributes: true,
      attributeFilter: ["open"],
    });
  });
  new MutationObserver(schedule).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  reduce.addEventListener("change", () => {
    enabled = !reduce.matches;
    updateToggle();
  });
  measure();
  updateToggle();
}
