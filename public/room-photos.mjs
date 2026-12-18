import { escapeHTML as esc } from "./domain.mjs";

export function roomPhotos(category) {
  return category.photos?.length ? category.photos : category.photo ? [category.photo] : [];
}

export function roomPhotosMarkup(category) {
  const photos = roomPhotos(category);
  if (!photos.length) return "";
  const id = esc(category.id);
  return `<figure class="room-thumbnails" aria-label="Fotos de ${esc(category.name)}">
    <div>${photos.slice(0, 3).map((photo, index) => `
      <button type="button" data-room-photo="${id}" data-room-photo-index="${index}" aria-label="Ampliar foto ${index + 1} de ${esc(category.name)}">
        <img src="${esc(photo.thumb || photo.src)}" alt="${esc(photo.alt)}" loading="lazy" decoding="async" width="240" height="160">
      </button>`).join("")}</div>
    <button class="room-photo-count" type="button" data-room-photo="${id}" data-room-photo-index="0">
      ${photos.length > 1 ? `Ver todas as ${photos.length} fotos` : "Ampliar foto"} ↗
    </button>
  </figure>`;
}
