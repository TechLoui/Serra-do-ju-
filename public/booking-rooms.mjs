import { escapeHTML as esc, money, partyLabel, MAX_ADULTS } from "./domain.mjs";
import { guestCounter } from "./guest-counter.mjs";
import { roomPhotosMarkup } from "./room-photos.mjs?v=20261218-quartos";

export function ageFields(party, prefix = "") {
  return Array.from({ length: party.kids || 0 }, (_, index) =>
    `<label>Idade da criança ${index + 1}<select name="${prefix}age-${index}" required>
      <option value="" disabled ${party.ages[index] == null ? "selected" : ""}>Selecione</option>
      ${Array.from({ length: 18 }, (_, age) => `<option value="${age}" ${party.ages[index] === age ? "selected" : ""}>${age} ano${age === 1 ? "" : "s"}</option>`).join("")}
    </select></label>`).join("");
}

export function clearOffers(rooms) {
  return rooms.map(room => ({ ...room, roomTypeId: null, rateplanId: null }));
}

export function resizeRooms(current, count) {
  const rooms = current.slice(0, count).map(({ adults, kids, ages }) => ({
    adults: adults || 1,
    kids: kids || 0,
    ages: [...(ages || [])],
  }));
  for (const room of current.slice(count)) {
    rooms[0].adults += room.adults;
    rooms[0].kids += room.kids;
    rooms[0].ages.push(...room.ages);
  }
  while (rooms.length < count) {
    const donor = rooms.reduce((largest, room) => room.adults > largest.adults ? room : largest);
    if (donor.adults > 1) donor.adults -= 1;
    rooms.push({ adults: 1, kids: 0, ages: [] });
  }
  return clearOffers(rooms);
}

export function collectRoomParty(draft, rooms) {
  draft.adults = rooms.reduce((total, room) => total + room.adults, 0);
  draft.kids = rooms.reduce((total, room) => total + room.kids, 0);
  draft.ages = rooms.flatMap(room => room.ages);
}

export function roomCountField(rooms) {
  return `<div class="booking-room-count">${guestCounter({ name: "roomCount", label: "Quartos", min: 1, max: MAX_ADULTS, value: rooms?.length || 1 })}</div>`;
}

export function roomPartyFields(rooms) {
  return `<div class="booking-room-parties">${rooms.map((room, index) => {
    const prefix = `room-${index}-`;
    return `<fieldset class="booking-room-party"><legend>Quarto ${index + 1}</legend><div class="form-grid">
      ${guestCounter({ name: prefix + "adults", label: "Adultos", min: 1, max: Math.max(room.adults, MAX_ADULTS - rooms.length + 1), value: room.adults })}
      ${guestCounter({ name: prefix + "kids", label: "Crianças", min: 0, max: 4, value: room.kids })}
      ${ageFields(room, prefix)}
    </div></fieldset>`;
  }).join("")}</div>`;
}

function compatible(offer, candidates, room) {
  const matching = candidates.filter(item => item.roomTypeId === Number(offer.roomTypeId));
  return candidates.every(item => item.rateplanId === Number(offer.rateplanId))
    && matching.length < offer.availableUnits
    && matching.every(item => item.adults === room.adults && item.kids === room.kids
      && [...item.ages].sort().join(",") === [...room.ages].sort().join(","));
}

export function groupOptions({ availability, selection, offer }) {
  const { rooms } = selection;
  const selected = rooms.filter(room => room.roomTypeId !== null).length;
  return `<h2>Escolha seus quartos</h2><p class="notice booking-group-progress" role="status">${selected} de ${rooms.length} quartos selecionados. Os quartos da mesma reserva seguem um único plano tarifário.</p>
    ${rooms.map((room, index) => {
      const options = availability.roomOffers[index] || [];
      const others = rooms.filter((item, i) => i !== index && item.roomTypeId !== null);
      return `<section class="booking-room-group" aria-labelledby="booking-room-${index}">
        <header><div><h3 id="booking-room-${index}">Quarto ${index + 1}</h3><p>${esc(partyLabel(room, true))}</p></div>
        ${room.roomTypeId !== null ? `<button class="secondary" data-unselect-room="${index}">Limpar escolha</button>` : ""}</header>
        ${options.length ? availability.categories.map(category => {
          const offers = options.filter(item => item.categoryId === category.id);
          if (!offers.length) return "";
          return `<article class="room-option ${room.roomTypeId === Number(category.id) ? "is-selected" : ""}">
            ${roomPhotosMarkup(category)}
            <div class="room-option-info"><h4>${esc(category.name)}</h4>${category.description ? `<p>${esc(category.description)}</p>` : ""}
            ${offers.map(item => {
              const chosen = room.roomTypeId === Number(item.roomTypeId) && room.rateplanId === Number(item.rateplanId);
              const enabled = !chosen && compatible(item, others, room);
              return `<div class="booking-room-rate"><div><strong>${money(item.amountCents)}</strong><small>${esc(item.rateplanName)} · total deste quarto</small></div>
                <button class="${chosen ? "primary" : "secondary"}" data-select-room="${index}" data-group-offer="${esc(item.id)}" ${enabled ? "" : "disabled"}>
                  ${chosen ? "Selecionado ✓" : enabled ? "Escolher quarto" : "Indisponível nesta combinação"}
                </button></div>`;
            }).join("")}</div></article>`;
        }).join("") : `<p class="notice">Nenhuma oferta para este quarto e esta composição. Ajuste os hóspedes ou o período para consultar novamente.</p>`}
      </section>`;
    }).join("")}
    ${selected === rooms.length && !offer ? '<p class="notice" role="status">A combinação escolhida perdeu disponibilidade. Revise as opções para continuar.</p>' : ""}
    <div class="actions booking-group-actions"><button class="secondary" data-stage="0">Editar estadia e quartos</button><button class="primary" data-stage="2" ${offer ? "" : "disabled"}>Continuar para meus dados ↗</button></div>`;
}

export function roomBreakdown(offer) {
  if (!offer?.rooms?.length) return "";
  return `<ol class="booking-room-breakdown">${offer.rooms.map((room, index) => `<li><span>Quarto ${index + 1} · ${esc(room.name)}</span><strong>${money(room.amountCents)}</strong></li>`).join("")}</ol>`;
}
