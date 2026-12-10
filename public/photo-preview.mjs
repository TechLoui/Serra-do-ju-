// Uma ampliação compartilhada, restrita ao conjunto de fotos que foi aberto.
const dialog = document.querySelector("#gallery-dialog");
const image = dialog.querySelector("img");
const previous = dialog.querySelector("[data-photo-previous]");
const next = dialog.querySelector("[data-photo-next]");
const status = dialog.querySelector("[role=status]");
let photos = [],
  current = 0,
  returnFocus = null;
function render() {
  const photo = photos[current];
  image.src = photo.src;
  image.alt = photo.alt || "Fotografia da Serra do Juá";
  status.textContent = `Foto ${current + 1} de ${photos.length}. ${image.alt}`;
  previous.hidden = next.hidden = photos.length < 2;
}
function move(direction) {
  if (photos.length < 2) return;
  current = (current + direction + photos.length) % photos.length;
  render();
}
export function openPhotoPreview(
  items,
  index = 0,
  trigger = document.activeElement,
) {
  if (!items.length) return;
  photos = [...items];
  current = Math.min(Math.max(index, 0), photos.length - 1);
  returnFocus = trigger;
  render();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("[data-photo-close]").focus({ preventScroll: true });
}
dialog
  .querySelector("[data-photo-close]")
  .addEventListener("click", () => dialog.close());
previous.addEventListener("click", () => move(-1));
next.addEventListener("click", () => move(1));
dialog.addEventListener("click", (event) => {
  if (event.target === dialog || event.target.tagName === "FIGURE")
    dialog.close();
});
dialog.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }
});
dialog.addEventListener("close", () => {
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
});
let touch = null;
image.addEventListener(
  "touchstart",
  (event) => {
    touch =
      event.touches.length === 1
        ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
        : null;
  },
  { passive: true },
);
image.addEventListener(
  "touchend",
  (event) => {
    if (!touch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.x,
      dy = end.clientY - touch.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5)
      move(dx < 0 ? 1 : -1);
    touch = null;
  },
  { passive: true },
);
image.addEventListener("touchcancel", () => (touch = null), { passive: true });
