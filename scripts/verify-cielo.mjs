// Verifica autenticação e emissão de sessão descartável. Nunca cria pagamento.
import { createCieloClient, probeCielo } from "../server/cielo-client.mjs";
import { firebaseServices } from "../server/firebase.mjs";
const sandbox = process.argv.includes("--public-sandbox");
// Credenciais públicas exclusivas de teste, publicadas pela Cielo em integrando-com-o-sop.
const sandboxEnv = {
  CIELO_MERCHANT_ID: "832ce400-9c97-4fe7-9d4f-0928675e36cd",
  CIELO_MERCHANT_KEY: "IIHc5F35mO9BS1FQ64ZGaqqYPG9L1OvMh2ld8kYv",
  CIELO_SOP_CLIENT_ID: "6631016d-72e6-4db1-a2d2-9cbe61464925",
  CIELO_SOP_CLIENT_SECRET: "flY1vN/dDx/5A9g/shJoOlTEiZfb9bZrig/WtJojqMM=",
};
const report = {
  ...(await probeCielo({
    client: createCieloClient({
      env: sandbox ? sandboxEnv : process.env,
      sandbox,
    }),
  })),
  environment: sandbox ? "public-sandbox" : "production",
};
if (process.argv.includes("--persist")) {
  if (sandbox) throw new Error("SANDBOX_REPORT_NOT_FOR_PRODUCTION");
  const services = firebaseServices();
  if (!services) throw new Error("FIREBASE_NOT_CONFIGURED");
  await services.saveIntegrationCheck("cielo", report);
}
console.log(JSON.stringify(report));
