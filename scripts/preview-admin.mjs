// Prévia de desenvolvimento, isolada em loopback. Não é copiada para o Docker.
import { createApp } from "../server/app.mjs";
import { memoryServices } from "../tests/helpers/memory.mjs";
import { fileURLToPath } from "node:url";
if (process.env.NODE_ENV === "production")
  throw new Error("A prévia não pode ser executada em produção.");
const port = 3005,
  env = {
    NODE_ENV: "development",
    APP_ORIGIN: "http://127.0.0.1:" + port,
    ADMIN_PREVIEW_MODE: "true",
    MEDIA_STORAGE_PATH: fileURLToPath(
      new URL("../.local-media/preview/", import.meta.url),
    ),
    FFMPEG_PATH: process.env.FFMPEG_PATH,
  };
const server = await createApp({
  services: memoryServices({ seed: true }),
  env,
});
// Sessão de teste injetada somente neste servidor de desenvolvimento.
server.prependListener("request", (req) => {
  req.headers.cookie = "sj_session=test-session";
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    "Prévia local do painel: http://127.0.0.1:" +
      port +
      "/admin · somente dados de teste em memória.",
  ),
);
