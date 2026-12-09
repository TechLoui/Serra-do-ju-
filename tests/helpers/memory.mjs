import { randomUUID } from "node:crypto";
import {
  sectionDefault,
  mergeSection,
  validateSection,
  safeRecord,
  sectionLabels,
} from "../../server/cms.mjs";
export function memoryServices({ seed = false } = {}) {
  const docs = new Map(),
    history = [],
    collections = { bookings: [], payments: [] };
  if (seed) {
    const now = new Date().toISOString(),
      yesterday = new Date(Date.now() - 86400000).toISOString();
    collections.bookings = [
      {
        id: "EXEMPLO-1002",
        guestName: "Hóspede de exemplo",
        arrival: now.slice(0, 10),
        departure: new Date(Date.now() + 3 * 86400000)
          .toISOString()
          .slice(0, 10),
        category: "Superior · Varanda e Vista",
        state: "confirmed",
        amountCents: 180000,
        source: "Direto",
        createdAt: now,
      },
      {
        id: "EXEMPLO-1001",
        guestName: "Outra reserva de exemplo",
        arrival: now.slice(0, 10),
        departure: new Date(Date.now() + 2 * 86400000)
          .toISOString()
          .slice(0, 10),
        category: "Confortável",
        state: "payment_pending",
        amountCents: 120000,
        source: "Exemplo de campanha",
        createdAt: yesterday,
      },
    ];
    collections.payments = [
      {
        id: "EXEMPLO-PAGAMENTO",
        guestName: "Hóspede de exemplo",
        state: "paid",
        amountCents: 90000,
        method: "Pix de exemplo",
        source: "Direto",
        createdAt: now,
      },
    ];
  }
  const services = {
    user: { uid: "preview-owner", email: "equipe@example.com", role: "admin" },
    async login(token) {
      if (token !== "test-id-token") throw new Error("INVALID_TOKEN");
      return "test-session";
    },
    async session(cookie) {
      if (cookie !== "test-session") throw new Error("INVALID_SESSION");
      return { ...services.user };
    },
    async readSection(section) {
      return mergeSection(section, docs.get(section));
    },
    async saveSection(section, value, user, meta = {}) {
      const old = mergeSection(section, docs.get(section));
      if (old.revision !== value.revision) throw new Error("REVISION_CONFLICT");
      const next = {
        ...validateSection(section, value),
        revision: old.revision + 1,
      };
      docs.set(section, structuredClone(next));
      history.unshift({
        id: randomUUID(),
        section,
        action: section + "." + (meta.action || "update"),
        actor: user.uid,
        actorEmail: user.email || "",
        revision: next.revision,
        summary: sectionLabels[section],
        before: validateSection(section, old),
        after: structuredClone(next),
        createdAt: new Date().toISOString(),
      });
      return structuredClone(next);
    },
    async content() {
      return services.readSection("content");
    },
    async saveContent(value, user) {
      return services.saveSection("content", value, user);
    },
    async list(collection) {
      return collections[collection].map(safeRecord);
    },
    async record(collection, id) {
      const found = collections[collection].find((r) => r.id === id);
      return found ? safeRecord(found) : null;
    },
    async audit(allowed) {
      return history
        .filter((h) => allowed.includes(h.section))
        .map(({ before, after, ...item }) => item)
        .slice(0, 50);
    },
    async auditDetail(id) {
      return structuredClone(history.find((h) => h.id === id) || null);
    },
  };
  return services;
}
