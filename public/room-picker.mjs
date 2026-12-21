import { escapeHTML as esc, MAX_ADULTS, money, partyLabel } from "./domain.mjs";
import { guestCounter } from "./guest-counter.mjs";
import { ageFields } from "./booking-rooms.mjs";
import { roomPhotosMarkup } from "./room-photos.mjs?v=20261218-quartos";

export const roomParty = ({ adults, kids, ages }) => ({ adults: adults ?? null, kids: kids ?? 0, ages: [...(ages || [])] });
export function readRoomParty(form, prefix = "room-") {
  const fields = new FormData(form);
  const adults = fields.get(prefix + "adults"), kids = Number(fields.get(prefix + "kids"));
  const ages = Array.from({ length: kids }, (_, index) => {
    const age = fields.get(prefix + "age-" + index);
    return age === null || age === "" ? null : Number(age);
  });
  return { adults: adults ? Number(adults) : null, kids, ages };
}

export const roomOccupancyPrompt = "Informe a quantidade de adultos para consultar os valores.";

export function roomSearchPartyFields(party, prefix = "room-") {
  const ages=ageFields(party,prefix);
  return `<div class="room-guest-fields">
    <div class="room-guest-card${party.adults===null?" is-unselected":""}">
      ${guestCounter({ name:prefix+"adults", label:"Adultos", min:1, max:MAX_ADULTS, value:party.adults })}
      ${party.adults===null?'<span class="room-guest-caption">Seleção obrigatória</span>':""}
    </div>
    <div class="room-guest-card">
      ${guestCounter({ name:prefix+"kids", label:"Crianças", min:0, max:4, value:party.kids })}
      <span class="room-guest-caption">Até 17 anos</span>
    </div>
    ${ages?`<div class="room-child-ages form-grid">${ages}</div>`:""}
  </div>`;
}
const partyKey = party => JSON.stringify([party.adults, party.kids, [...party.ages].sort((a,b)=>a-b)]);
const offerId = ({ roomTypeId, rateplanId }) => `${roomTypeId}:${rateplanId}`;

export function restoreRoomCart(state) {
  const cart = new Map();
  const rooms = state.selection?.rooms || (state.selection ? [{ ...roomParty(state.draft), ...state.selection }] : []);
  for (const [index, room] of rooms.entries()) {
    const id = offerId(room);
    const options = state.availability?.roomOffers?.[index] || state.availability?.offers || [];
    const offer = options.find(item => item.id === id);
    if (!offer) continue;
    const existing = cart.get(id);
    if (existing) existing.quantity++;
    else cart.set(id, { offer, quantity: 1, party: roomParty(room) });
  }
  return cart;
}

export function cartDetails(cart) {
  const rooms = [];
  let total = 0;
  let savings = 0;
  for (const { offer, quantity, party } of cart.values()) {
    for (let index = 0; index < quantity; index++) rooms.push({
      ...party, roomTypeId: Number(offer.roomTypeId), rateplanId: Number(offer.rateplanId),
    });
    total += quantity * offer.amountCents;
    savings += quantity * (offer.discountCents || 0);
  }
  return { rooms, total, savings, adults: rooms.reduce((sum, room) => sum + room.adults, 0), kids: rooms.reduce((sum, room) => sum + room.kids, 0) };
}

export function canAddRoom(cart, offer, party) {
  const { adults, kids } = cartDetails(cart);
  if (adults + party.adults > MAX_ADULTS || kids + party.kids > 4) return false;
  const lines = [...cart.values()];
  if (lines.some(line => Number(line.offer.rateplanId) !== Number(offer.rateplanId))) return false;
  const selected = lines.find(line => Number(line.offer.roomTypeId) === Number(offer.roomTypeId));
  return !selected || (partyKey(selected.party) === partyKey(party) && selected.quantity < offer.availableUnits);
}

function roomQuantity(offer, cart, data, party) {
  const selected = cart.get(offer.id);
  const current = data?.offers.find(item => item.id === offer.id);
  const quantity = selected?.quantity || 0;
  const name = esc(offer.name + " · " + offer.rateplanName);
  return `<div class="booking-room-rate${offer.discountCents ? " booking-room-rate-deal" : ""}">
    <div>${offer.discountCents ? `<div class="room-deal-prices"><span class="room-deal-label">Promoção</span><s aria-label="Tarifa original">${money(offer.baseAmountCents)}</s><strong>${money(offer.amountCents)}</strong></div>` : `<strong>${money(offer.amountCents)}</strong>`}
      <small>${esc(offer.rateplanName)} · por quarto na estadia</small>
      ${offer.discountCents ? `<small class="room-promotion">Economize ${money(offer.discountCents)}</small>` : ""}
      ${selected ? `<small class="room-line-total">${esc(partyLabel(selected.party,true))} por quarto · ${money(offer.amountCents * quantity)}</small>` : ""}</div>
    <div class="room-quantity" role="group" aria-label="Quantidade de ${name}">
      <button type="button" data-cart-delta="-1" data-cart-rate="${esc(offer.id)}" aria-label="Remover quarto de ${name}" ${quantity ? "" : "disabled"}>−</button>
      <output aria-live="polite">${quantity}</output>
      <button type="button" data-cart-delta="1" data-cart-rate="${esc(offer.id)}" aria-label="Adicionar quarto de ${name}" ${current && canAddRoom(cart,current,party) ? "" : "disabled"}>+</button>
    </div></div>`;
}

export function roomPickerMarkup({ data, catalogue, cart, party, error = "" }) {
  const additions = data?.offers || [];
  const lines = [...cart.values()];
  const offers = [...new Map([...additions, ...lines.map(line => line.offer)].map(item => [item.id, item])).values()];
  const categories = data?.categories || catalogue || [];
  return `<h2>Escolha suas acomodações</h2>
    <form data-step="room-search" class="room-search">
      <fieldset aria-describedby="room-occupancy-help">
        <legend>Hóspedes por quarto</legend>
        <p class="room-occupancy-help" id="room-occupancy-help">${party.adults===null?roomOccupancyPrompt:"A tarifa considera a ocupação de cada quarto."}</p>
        ${roomSearchPartyFields(party)}
      </fieldset>
      ${error ? `<p class="room-search-status" role="status">${esc(error)}</p>` : ""}
      <button class="room-search-submit" type="submit">Consultar acomodações</button>
    </form>
    ${lines.length ? `<p class="room-rate-note">Plano desta reserva <strong>${esc(lines[0].offer.rateplanName)}</strong>.</p>` : ""}
    ${data && additions.length ? `<p class="room-rate-note">Valores por quarto para <strong>${esc(partyLabel(party,true))}</strong>.</p>` : ""}
    ${!additions.length && data ? '<p class="notice">Sem disponibilidade para essa ocupação. Ajuste os hóspedes por quarto ou as datas.</p>' : ""}
    ${categories.map(category => {
      const rates = offers.filter(item => item.categoryId === category.id);
      if (!rates.length) return "";
      return `<article class="room-option ${rates.some(item => cart.has(item.id)) ? "is-selected" : ""}">
        ${roomPhotosMarkup(category)}<div class="room-option-info"><h3>${esc(category.name)}</h3>
        ${category.description ? `<p>${esc(category.description)}</p>` : ""}${rates.map(offer=>roomQuantity(offer,cart,data,party)).join("")}</div>
      </article>`;
    }).join("")}`;
}

export function cartMarkup(cart, { actions = false } = {}) {
  const { rooms, total, savings } = cartDetails(cart);
  const paymentMethod = [...cart.values()].find(line => line.offer.promotionPaymentMethod)?.offer.promotionPaymentMethod;
  const condition = paymentMethod === 'credit' ? ' no cartão' : paymentMethod === 'pix' ? ' no Pix' : '';
  return `<div class="room-cart" aria-label="Resumo dos quartos">
    <div class="room-cart-total" role="status"><span>${rooms.length === 1 ? "1 quarto" : rooms.length + " quartos"}</span><strong>${rooms.length ? money(total) : "Total da estadia"}</strong></div>
    ${savings ? `<small class="room-promotion">Economia total de ${money(savings)}${condition}</small>` : ""}
    ${actions ? `<button class="primary" data-continue-cart ${rooms.length ? "" : "disabled"}>Continuar para meus dados ↗</button>`
      : `<ol class="booking-room-breakdown">${[...cart.values()].map(({offer,quantity})=>`<li><span>${quantity} × ${esc(offer.name)}</span><strong>${money(quantity*offer.amountCents)}</strong></li>`).join("")}</ol>`}
  </div>`;
}
