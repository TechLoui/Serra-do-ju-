import { createArtaxClient, probeArtax } from "../server/artax-client.mjs";
import { firebaseServices } from "../server/firebase.mjs";

const report = await probeArtax({ client: createArtaxClient() });
if (process.argv.includes("--save")) {
  const services = firebaseServices();
  if (!services) throw new Error("FIREBASE_NOT_CONFIGURED");
  await services.saveIntegrationCheck("artax", report);
}
// Somente estado e contagens; nunca imprime credenciais ou a resposta bruta do PMS.
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.authenticated ? 0 : 1;
