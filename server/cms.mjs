import { validateInstallmentPolicy } from "../public/installments.mjs";
import { emptyBookingTerms, validateBookingTerms } from '../public/booking-terms.mjs';
import { emptyPromotions, normalizePromotionSchedule, validatePromotions } from "./site-promotions.mjs";
import { readFile } from "node:fs/promises";
const [defaults, manifest, films] = await Promise.all(
  ["site-defaults.json", "gallery.json", "videos.json"].map(async (file) =>
    JSON.parse(
      await readFile(new URL("../public/" + file, import.meta.url), "utf8"),
    ),
  ),
);
export const sections = [
  "content",
  "gallery",
  "rooms",
  "settings",
  "faq",
  "billing",
  "promotions",
  "booking-terms",
];
export const sectionLabels = {
  content: "Abertura do site",
  gallery: "Galeria e vídeos",
  rooms: "Acomodações",
  settings: "Informações da pousada",
  billing: "Parcelamento",
  faq: "Perguntas frequentes",
  promotions: "Promoções",
  "booking-terms": "Condições da reserva",
};
export const mediaCatalog = [
  ...[
    "hero",
    "sunset",
    "pool",
    "balcony",
    "room-view",
    "room-garden",
    "room-bath",
    "breakfast",
    "bistro",
    "nature",
    "view",
  ].map((scene) => ({
    id: "scene-" + scene,
    src: "/assets/" + scene + ".webp",
    thumb: "/assets/" + scene + ".webp",
    alt: {
      hero: "Piscina e horizonte",
      sunset: "Pôr do sol",
      pool: "Piscina",
      balcony: "Varanda com rede",
      "room-view": "Acomodação e varanda",
      "room-garden": "Acomodação com jardim",
      "room-bath": "Ambiente de banho",
      breakfast: "Café da manhã",
      bistro: "Forno & Serra",
      nature: "Natureza",
      view: "Paisagem",
    }[scene],
  })),
  ...manifest.photos,
];
export const photoById = new Map(mediaCatalog.map((p) => [p.id, p]));
const galleryById = new Map(manifest.photos.map((p) => [p.id, p]));
const filmById = new Map(films.map((v, i) => ["video-" + (i + 1), v]));
export const categories = manifest.categories;
export const defaultContent = defaults.content;
const defaultGallery = {
  revision: 0,
  photos: manifest.photos.map((p, i) => ({
    id: p.id,
    alt: p.alt,
    category: p.category,
    visible: true,
    order: i,
  })),
  videos: films.map((v, i) => ({
    id: "video-" + (i + 1),
    title: v.title,
    visible: true,
    order: i,
  })),
};
export function catalogMaps(assets = []) {
  return {
    photos: new Map(
      [...mediaCatalog, ...assets.filter((a) => a.kind === "photo")].map(
        (a) => [a.id, a],
      ),
    ),
    films: new Map([
      ...filmById,
      ...assets.filter((a) => a.kind === "video").map((a) => [a.id, a]),
    ]),
  };
}
export function sectionDefault(section, assets = []) {
  if (!sections.includes(section)) throw new Error("INVALID_SECTION");
  if (section === "promotions") return emptyPromotions();
  if (section === 'booking-terms') return emptyBookingTerms();
  const value = structuredClone(
    section === "gallery" ? defaultGallery : defaults[section],
  );
  if (section === "gallery")
    for (const a of assets) {
      if (a.kind === "photo")
        value.photos.push({
          id: a.id,
          alt: a.alt,
          category: a.category,
          visible: false,
          order: value.photos.length,
        });
      else if (a.kind === "video")
        value.videos.push({
          id: a.id,
          title: a.title,
          visible: false,
          order: value.videos.length,
        });
    }
  return value;
}
export function mergeSection(section, saved, assets = []) {
  const base = sectionDefault(section, assets);
  if (!saved) return base;
  const value = { ...base, ...saved };
  if (section === "promotions") value.items = value.items.map(normalizePromotionSchedule);
  if (section === "content")
    value.heroPhotoId = catalogMaps(assets).photos.has(value.heroPhotoId)
      ? value.heroPhotoId
      : "scene-hero";
  if (section === "settings")
    value.address = { ...base.address, ...saved.address };
  if (section === "gallery") {
    for (const key of ["photos", "videos"]) {
      const overrides = new Map((saved[key] || []).map((p) => [p.id, p]));
      value[key] = base[key].map((p) => ({ ...p, ...overrides.get(p.id) }));
    }
  }
  return value;
}
const invalid = () => {
  throw Object.assign(new Error("INVALID_CONTENT"), { status: 400 });
};
function text(v, max, optional = false) {
  if (typeof v !== "string" || v.length > max || (!optional && !v.trim()))
    invalid();
  return v.trim();
}
function bool(v) {
  if (typeof v !== "boolean") invalid();
  return v;
}
function id(v) {
  if (typeof v !== "string" || !/^[a-z][a-z0-9-]{1,60}$/.test(v)) invalid();
  return v;
}
function list(v, max) {
  if (!Array.isArray(v) || v.length > max) invalid();
  return v;
}
function unique(values) {
  if (new Set(values).size !== values.length) invalid();
}
export function validateSection(section, value, assets = []) {
  if (section === "promotions") return validatePromotions(value);
  if (section === 'booking-terms') return validateBookingTerms(value);
  if (!value || !Number.isSafeInteger(value.revision) || value.revision < 0)
    invalid();
  const revision = value.revision;
  if (section === "content") {
    const c = { ...sectionDefault(section), ...value };
    if (!catalogMaps(assets).photos.has(c.heroPhotoId)) invalid();
    return {
      revision,
      title: text(c.title, 110),
      description: text(c.description, 220),
      eyebrow: text(c.eyebrow, 80),
      buttonLabel: text(c.buttonLabel, 40),
      heroPhotoId: c.heroPhotoId,
      heroVideoEnabled: bool(c.heroVideoEnabled),
    };
  }
  if (section === "billing") {
    try {
      return validateInstallmentPolicy(value);
    } catch {
      invalid();
    }
  }
  if (section === "settings") {
    const result = { revision };
    for (const [key, max] of Object.entries({
      name: 80,
      tagline: 160,
      email: 150,
      whatsapp: 13,
      instagram: 30,
      breakfastNote: 600,
      parkingNote: 600,
      petNote: 600,
      childrenNote: 600,
      arrivalNote: 600,
      accessibilityNote: 600,
      cancellationNote: 600,
    }))
      result[key] = text(value[key], max, key === "instagram");
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email) ||
      !/^55\d{10,11}$/.test(result.whatsapp) ||
      !/^[a-zA-Z0-9._]*$/.test(result.instagram)
    )
      invalid();
    const a = value.address || {};
    result.address = {
      street: text(a.street, 180),
      neighborhood: text(a.neighborhood, 100),
      city: text(a.city, 100),
      state: text(a.state, 2).toUpperCase(),
      postalCode: text(a.postalCode, 9),
    };
    if (
      !/^[A-Z]{2}$/.test(result.address.state) ||
      !/^\d{5}-?\d{3}$/.test(result.address.postalCode)
    )
      invalid();
    return result;
  }
  if (section === "rooms") {
    const units = [];
    const items = list(value.items, 12).map((r) => {
      if (
        !r ||
        (r.photoId !== null && !catalogMaps(assets).photos.has(r.photoId))
      )
        invalid();
      const roomUnits = list(r.units, 12);
      for (const unit of roomUnits) {
        if (!Number.isInteger(unit) || unit < 1 || unit > 12) invalid();
        units.push(unit);
      }
      return {
        id: id(r.id),
        name: text(r.name, 100),
        description: text(r.description, 450),
        units: roomUnits,
        active: bool(r.active),
        featured: bool(r.featured),
        photoId: r.photoId,
      };
    });
    if (!items.length || !items.some((r) => r.active)) invalid();
    unique(items.map((r) => r.id));
    unique(units);
    return { revision, items };
  }
  if (section === "faq") {
    const items = list(value.items, 20).map((f) => {
      if (!f || typeof f !== "object") invalid();
      return {
        id: id(f.id),
        question: text(f.question, 140),
        answer: text(f.answer, 800),
        visible: bool(f.visible),
      };
    });
    unique(items.map((f) => f.id));
    return { revision, items };
  }
  if (section === "gallery") {
    const maps = catalogMaps(assets);
    const photos = list(
      value.photos,
      manifest.photos.length + assets.length,
    ).map((p) => {
      if (
        !p ||
        !maps.photos.has(p.id) ||
        p.id.startsWith("scene-") ||
        !Object.hasOwn(categories, p.category) ||
        !Number.isInteger(p.order) ||
        p.order < 0 ||
        p.order > 10000
      )
        invalid();
      return {
        id: p.id,
        alt: text(p.alt, 200),
        category: p.category,
        visible: bool(p.visible),
        order: p.order,
      };
    });
    const videos = list(value.videos, films.length + assets.length).map((v) => {
      if (
        !v ||
        !maps.films.has(v.id) ||
        !Number.isInteger(v.order) ||
        v.order < 0 ||
        v.order > 10000
      )
        invalid();
      return {
        id: v.id,
        title: text(v.title, 100),
        visible: bool(v.visible),
        order: v.order,
      };
    });
    unique(photos.map((p) => p.id));
    unique(videos.map((v) => v.id));
    return mergeSection(section, { revision, photos, videos }, assets);
  }
  invalid();
}
export function publicGallery(value, assets = []) {
  const gallery = validateSection(
      "gallery",
      mergeSection("gallery", value, assets),
      assets,
    ),
    maps = catalogMaps(assets);
  return {
    categories,
    photos: gallery.photos
      .filter((p) => p.visible)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .map((p) => ({
        ...publicAsset(maps.photos.get(p.id)),
        alt: p.alt,
        category: p.category,
      })),
    videos: gallery.videos
      .filter((v) => v.visible)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .map((v) => ({
        ...publicAsset(maps.films.get(v.id)),
        id: v.id,
        title: v.title,
      })),
  };
}
export async function publicSiteData(services) {
  const assets = services?.mediaAssets ? await services.mediaAssets() : [],
    maps = catalogMaps(assets);
  const data = Object.fromEntries(
    await Promise.all(
      ["content", "settings", "rooms", "faq", "billing"].map(
        async (section) => [
          section,
          validateSection(
            section,
            mergeSection(
              section,
              services ? await services.readSection(section) : null,
              assets,
            ),
            assets,
          ),
        ],
      ),
    ),
  );
  data.heroPhoto = publicAsset(maps.photos.get(data.content.heroPhotoId));
  data.rooms.items = data.rooms.items.map((r) => ({
    ...r,
    photo: r.photoId ? publicAsset(maps.photos.get(r.photoId)) : null,
  }));
  return data;
}
export function publicAsset(a) {
  const result = {};
  for (const key of [
    "id",
    "kind",
    "src",
    "thumb",
    "poster",
    "alt",
    "category",
    "title",
    "width",
    "height",
    "duration",
    "bytes",
    "mimeType",
    "codec",
  ])
    if (a?.[key] !== undefined) result[key] = a[key];
  return result;
}
export function safeRecord(record) {
  const result = { id: record.id };
  for (const key of [
    "arrival",
    "departure",
    "method",
    "state",
    "amountCents",
    "totalCents",
    "depositCents",
    "category",
    "source",
    "guestName",
    "guestEmail",
    "guestPhone",
    "adults",
    "children",
    "kids",
    "ages",
    "pmsId",
    "paymentId",
    "syncState",
    "createdAt",
    "updatedAt",
  ])
    if (record[key] !== undefined) {
      const v = record[key];
      result[key] = v?.toDate ? v.toDate().toISOString() : v;
    }
  return result;
}
