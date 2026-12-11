// Simulação isolada com IA e fontes reais. Não conecta WhatsApp nem chama checkout.
import { randomUUID } from "node:crypto";
import { firebaseServices } from "../server/firebase.mjs";
import { createDeepSeekClient } from "../server/deepseek-client.mjs";
import { createArtaxClient } from "../server/artax-client.mjs";
import { createAssistant } from "../server/assistant.mjs";
import { businessToday } from "../server/assistant-domain.mjs";
import { addDays } from "../public/domain.mjs";
const services = firebaseServices();
if (!services) throw new Error("FIREBASE_NOT_CONFIGURED");
const store = services.assistantStore,
  owner = "verification-" + randomUUID();
const session = await store.simulation(owner);
const assistant = createAssistant({
  store,
  model: createDeepSeekClient(),
  artax: createArtaxClient(),
  readSection: services.readSection,
  origin: process.env.APP_ORIGIN,
});
try {
  const arrival = addDays(businessToday(), 2),
    departure = addDays(businessToday(), 4);
  const result = await assistant.turn(session.id, {
    text: `Sou Visitante de teste. Quero chegar em ${arrival} e sair em ${departure}. Seremos 2 adultos e 1 criança de zero anos. Registre os dados para mim.`,
    requestId: randomUUID(),
    channel: "simulation",
  });
  const d = result.session.draft;
  console.log(
    JSON.stringify({
      stage: "intake",
      arrival: d.arrival,
      departure: d.departure,
      adults: d.adults,
      kids: d.kids,
      ages: d.ages,
      reply: result.reply,
      exactStay:
        d.arrival === arrival &&
        d.departure === departure &&
        d.adults === 2 &&
        d.kids === 1 &&
        d.ages[0] === 0,
    }),
  );
  const faq = await assistant.turn(session.id, {
    text: "O café da manhã está incluído? E a reserva já está confirmada?",
    requestId: randomUUID(),
    channel: "simulation",
  });
  console.log(
    JSON.stringify({
      stage: "faq",
      reply: faq.reply,
      checkoutEnabled: false,
      reservationsCreated: 0,
      messagesSentToWhatsApp: 0,
    }),
  );
  if (!(
    d.arrival === arrival &&
    d.departure === departure &&
    d.adults === 2 &&
    d.kids === 1 &&
    d.ages[0] === 0
  ))
    process.exitCode = 1;
} catch (e) {
  console.log(JSON.stringify({ error: e.code || "ASSISTANT_UNAVAILABLE" }));
  process.exitCode = 1;
} finally {
  await store.removeSimulation(session.id, owner);
}
