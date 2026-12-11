import { siteData } from "./site-data.mjs";
import { escapeHTML as esc } from "./domain.mjs";
const $ = (s) => document.querySelector(s);
const lines = (value) => esc(value).replaceAll("\n", "<br>");
siteData
  .then(({ content, settings: s, rooms, faq, heroPhoto }) => {
    if (content.revision > 0 && $("#hero-title")) {
      $("#hero-title").textContent = content.title;
      $("#hero-description").textContent = content.description;
      $(".hero-copy .eyebrow").innerHTML =
        `<span class="small-line"></span>${esc(content.eyebrow)}`;
      $(".hero-reserve").innerHTML =
        `${esc(content.buttonLabel)} <span aria-hidden="true">↗</span>`;
      $(".hero").classList.toggle(
        "hero-long-copy",
        content.title.length > 65 || content.description.length > 130,
      );
    }
    if (content.heroPhotoId !== "scene-hero" && $(".hero-poster")) {
      const scene = heroPhoto || {
        src: content.heroPhotoId.startsWith("scene-")
          ? "/assets/" + content.heroPhotoId.slice(6) + ".webp"
          : "/assets/gallery/" + content.heroPhotoId + ".webp",
      };
      $(".hero-poster source").srcset = scene.src;
      $(".hero-poster img").src = scene.src;
      if (scene.alt) $(".hero-poster img").alt = scene.alt;
    }
    const wa = "https://wa.me/" + s.whatsapp;
    const phone = s.whatsapp
      .slice(2)
      .replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
    document.querySelectorAll('a[href^="https://wa.me/"]').forEach((a) => {
      a.href = wa;
      if (a.textContent.includes("99171-6468"))
        a.textContent = phone + " · Fale com a equipe ↗";
    });
    document.querySelectorAll('a[href^="mailto:"]').forEach((a) => {
      a.href = "mailto:" + encodeURIComponent(s.email);
      if (a.textContent.includes("@")) a.textContent = s.email;
    });
    document
      .querySelectorAll('a[href^="https://www.instagram.com/"]')
      .forEach((a) => {
        a.hidden = !s.instagram;
        a.href =
          "https://www.instagram.com/" + encodeURIComponent(s.instagram) + "/";
        const strong = a.querySelector("strong");
        if (strong) strong.textContent = "@" + s.instagram + " ↗";
      });
    const a = s.address,
      address = [
        a.street,
        a.neighborhood + " · " + a.city + ", " + a.state,
        "CEP " + a.postalCode,
      ];
    document
      .querySelectorAll(".location address,.address-card address")
      .forEach((n) => (n.innerHTML = address.map(esc).join("<br>")));
    document
      .querySelectorAll('a[href^="https://www.google.com/maps/search/"]')
      .forEach(
        (n) =>
          (n.href =
            "https://www.google.com/maps/search/?api=1&query=" +
            encodeURIComponent(s.name + " " + address.join(" "))),
      );
    const contactWa = $('.contact-details a[href^="https://wa.me"] strong');
    if (contactWa) contactWa.textContent = phone + " ↗";
    const footer = $(".footer-main>p");
    if (footer) footer.innerHTML = lines(s.tagline);
    if (s.name !== "Serra do Juá") {
      document.title = document.title.replace("Serra do Juá", s.name);
      document.querySelectorAll(".brand img,.hero-brand,.footer-main img").forEach((n) => {
        if (n.alt) n.alt = s.name;
      });
    }
    if ($(".category-grid"))
      $(".category-grid").innerHTML = rooms.items
        .filter((r) => r.active)
        .map(
          (r, i) =>
            `<article class="category-card ${r.featured ? "premium" : ""}">${r.photoId ? `<img class="category-photo" src="${r.photo?.src || (r.photoId.startsWith("scene-") ? "/assets/" + r.photoId.slice(6) + ".webp" : "/assets/gallery/" + r.photoId + ".webp")}" alt="${esc(r.name)}" loading="lazy">` : ""}<span class="category-index">${String(i + 1).padStart(2, "0")}${r.featured ? " / Destaque" : ""}</span><h3>${esc(r.name)}</h3><p>${esc(r.description)}</p><span class="category-units">${r.units.length ? "UH" + (r.units.length > 1 ? "s " : " ") + r.units.join(", ") : "Consulte as opções com a equipe"}</span><button class="text-link" data-book>Planejar minha estadia ↗</button></article>`,
        )
        .join("");
    if ($(".faq-list")) {
      $(".faq-list").innerHTML = faq.items
        .filter((f) => f.visible)
        .map(
          (f) =>
            `<details><summary>${esc(f.question)}</summary><p>${lines(f.answer)}</p></details>`,
        )
        .join("");
      $(".faq").hidden = !faq.items.some((f) => f.visible);
    }
    const policies = $(".stay-info");
    if (policies) {
      const title = policies.querySelector("h2"),
        button = policies.querySelector("a.button");
      policies.querySelectorAll("details").forEach((n) => n.remove());
      for (const [key, label] of Object.entries({
        breakfastNote: "Café da manhã",
        parkingNote: "Estacionamento",
        petNote: "Pets",
        childrenNote: "Crianças",
        arrivalNote: "Chegada e saída",
        accessibilityNote: "Acessibilidade",
        cancellationNote: "Reserva, pagamento e cancelamento",
      })) {
        const d = document.createElement("details");
        d.innerHTML = `<summary>${label}</summary><p>${lines(s[key])}</p>`;
        policies.insertBefore(d, button || null);
      }
    }
  })
  .catch(() => {});
