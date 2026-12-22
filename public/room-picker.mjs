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
const roomPrice = (offer, method) => offer.paymentPrices?.[method] || offer;

const paymentIconPaths = {
  pix: "m9.9 3.9-6 6a3 3 0 0 0 0 4.2l6 6a3 3 0 0 0 4.2 0l6-6a3 3 0 0 0 0-4.2l-6-6a3 3 0 0 0-4.2 0ZM5 8.8h2.8l3.2 3.1a1.4 1.4 0 0 0 2 0l3.2-3.1H19M5 15.2h2.8l3.2-3.1m2 0 3.2 3.1H19",
  credit: "M3 8a2.5 2.5 0 0 1 2.5-2.5h13A2.5 2.5 0 0 1 21 8v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16V8Zm0 2h18M6.5 15h3.5",
};

export function paymentIcon(method) {
  return `<svg class="payment-method-icon payment-method-icon--${method}" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paymentIconPaths[method]}"/></svg>`;
}

function priceComparison({ pix, credit } = {}) {
  if (!pix || !credit || pix.amountCents === credit.amountCents) return "";
  return `<dl class="room-payment-prices">
    <div${pix.amountCents < credit.amountCents || credit.available === false ? ' class="is-lower"' : ''}><dt>${paymentIcon("pix")}Pix</dt><dd>${money(pix.amountCents)}</dd></div>
    <div${credit.available !== false && credit.amountCents < pix.amountCents ? ' class="is-lower"' : ''}><dt>${paymentIcon("credit")}Cartão</dt><dd>${money(credit.amountCents)}${credit.available === false ? '<span class="room-payment-unavailable">Indisponível nesta reserva</span>' : ''}</dd></div>
  </dl>`;
}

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
  const lines = [...cart.values()];
  const paymentPrices = lines.length && lines.every(({ offer }) => offer.paymentPrices)
    ? Object.fromEntries(["pix", "credit"].filter(method => lines.every(({ offer }) => offer.paymentPrices[method]))
      .map(method => [method, {
        amountCents: lines.reduce((sum, { offer, quantity }) => sum + quantity * roomPrice(offer, method).amountCents, 0),
        available: lines.every(({ offer }) => roomPrice(offer, method).available !== false),
      }]))
    : undefined;
  const paymentMethod = paymentPrices
    ? (paymentPrices.credit?.available && paymentPrices.credit.amountCents < paymentPrices.pix.amountCents ? "credit" : "pix")
    : lines.find(line => line.offer.promotionPaymentMethod)?.offer.promotionPaymentMethod;
  const rooms = [];
  let total = 0;
  let savings = 0;
  for (const { offer, quantity, party } of lines) {
    for (let index = 0; index < quantity; index++) rooms.push({
      ...party, roomTypeId: Number(offer.roomTypeId), rateplanId: Number(offer.rateplanId),
    });
    const price = roomPrice(offer, paymentMethod);
    total += quantity * price.amountCents;
    savings += quantity * (price.discountCents || 0);
  }
  return { rooms, total, savings, paymentPrices, paymentMethod,
    adults: rooms.reduce((sum, room) => sum + room.adults, 0), kids: rooms.reduce((sum, room) => sum + room.kids, 0) };
}

export function canAddRoom(cart, offer, party) {
  const { adults, kids } = cartDetails(cart);
  if (adults + party.adults > MAX_ADULTS || kids + party.kids > 4) return false;
  const lines = [...cart.values()];
  if (lines.some(line => Number(line.offer.rateplanId) !== Number(offer.rateplanId))) return false;
  const selected = lines.find(line => Number(line.offer.roomTypeId) === Number(offer.roomTypeId));
  return !selected || (partyKey(selected.party) === partyKey(party) && selected.quantity < offer.availableUnits);
}

function roomQuantity(offer, cart, data, party, method) {
  const selected = cart.get(offer.id);
  const current = data?.offers.find(item => item.id === offer.id);
  const quantity = selected?.quantity || 0;
  const name = esc(offer.name + " · " + offer.rateplanName);
  const comparison = priceComparison(offer.paymentPrices);
  const best = comparison ? (offer.paymentPrices.credit.available !== false &&
    offer.paymentPrices.credit.amountCents < offer.paymentPrices.pix.amountCents ? offer.paymentPrices.credit : offer.paymentPrices.pix) : offer;
  const original = best.amountCents + (best.discountCents || 0);
  const deal = best.discountCents ? `<div class="room-deal-prices"><span class="room-deal-label">Promoção</span><s aria-label="Tarifa original">${money(original)}</s>${comparison ? "" : `<strong>${money(best.amountCents)}</strong>`}</div>` : "";
  const single = comparison || deal ? "" : `<strong>${money(best.amountCents)}</strong>`;
  return `<div class="booking-room-rate${best.discountCents ? " booking-room-rate-deal" : ""}">
    <div>${deal}${comparison || single}
      <small>${esc(offer.rateplanName)} · por quarto na estadia</small>
      ${best.discountCents ? `<small class="room-promotion">Economize ${comparison ? "até " : ""}${money(best.discountCents)}${!comparison && offer.promotionPaymentMethod === "pix" ? " no Pix" : ""}</small>` : ""}
      ${selected ? `<small class="room-line-total">${esc(partyLabel(selected.party,true))} por quarto · ${money(roomPrice(offer,method).amountCents * quantity)}</small>` : ""}</div>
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
  const { paymentMethod } = cartDetails(cart);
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
        ${category.description ? `<p>${esc(category.description)}</p>` : ""}${rates.map(offer=>roomQuantity(offer,cart,data,party,paymentMethod)).join("")}</div>
      </article>`;
    }).join("")}`;
}

export function cartMarkup(cart, { actions = false } = {}) {
  const { rooms, total, savings, paymentMethod, paymentPrices } = cartDetails(cart);
  const comparison = priceComparison(paymentPrices);
  const condition = paymentPrices && !comparison && paymentPrices.credit?.available ? ''
    : paymentMethod === 'credit' ? ' no cartão' : paymentMethod === 'pix' ? ' no Pix' : '';
  return `<div class="room-cart" aria-label="Resumo dos quartos">
    <div class="room-cart-total" role="status"><span>${rooms.length === 1 ? "1 quarto" : rooms.length + " quartos"}</span>${comparison || `<strong>${rooms.length ? money(total) : "Total da estadia"}</strong>`}</div>
    ${savings ? `<small class="room-promotion">Economia total de ${money(savings)}${condition}</small>` : ""}
    ${actions ? `<button class="primary" data-continue-cart ${rooms.length ? "" : "disabled"}>Continuar para meus dados ↗</button>`
      : `<ol class="booking-room-breakdown">${[...cart.values()].map(({offer,quantity})=>`<li><span>${quantity} × ${esc(offer.name)}</span><strong>${money(quantity*roomPrice(offer,paymentMethod).amountCents)}</strong></li>`).join("")}</ol>`}
  </div>`;
}
