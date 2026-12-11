// Prévia em loopback com dados apenas em memória; a chave pode vir de railway run.
import { createApp } from "../server/app.mjs";
import { memoryServices } from "../tests/helpers/memory.mjs";
import { fakeFirestore } from "../tests/helpers/firestore.mjs";
import { createAssistantStore } from "../server/assistant-store.mjs";
const port = 4173;
const env = {
  ...process.env,
  NODE_ENV: "development",
  APP_ORIGIN: "http://127.0.0.1:" + port,
  ADMIN_PREVIEW_MODE: "true",
  MEDIA_STORAGE_PATH: "",
};
const services = memoryServices();
services.assistantStore = createAssistantStore({ db: fakeFirestore() });
const server = await createApp({
  services,
  env,
});
server.prependListener("request", (req) => {
  if (
    req.url.startsWith("/api/admin/") ||
    req.url.startsWith("/api/auth/session")
  )
    req.headers.cookie = [req.headers.cookie, "sj_session=test-session"]
      .filter(Boolean)
      .join("; ");
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    "Prévia do atendimento em http://127.0.0.1:" +
      port +
      " · dados em memória, WhatsApp desconectado.",
  ),
);
