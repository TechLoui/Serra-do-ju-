import { createApp } from "./app.mjs";

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT deve ser um inteiro entre 1 e 65535.");
}
const host = process.env.HOST || "0.0.0.0";
const server = await createApp();
server.on("error", () => {
  console.error("Não foi possível iniciar o servidor.");
  process.exit(1);
});
server.listen(port, host, () =>
  console.log(`Serra do Juá · demonstração · ${host}:${port}`),
);

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const timer = setTimeout(() => {
      server.closeAllConnections();
      process.exit(1);
    }, 10000);
    timer.unref();
    server.close(() => {
      clearTimeout(timer);
      process.exit(0);
    });
  });
}
