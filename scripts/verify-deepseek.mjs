import { createDeepSeekClient } from "../server/deepseek-client.mjs";
const client = createDeepSeekClient();
try {
  const report = await client.probe();
  if (process.argv.includes("--completion")) {
    const reply = await client.complete({
      messages: [
        {
          role: "user",
          content:
            "Responda somente OK. Teste técnico de conexão, sem dados de hóspedes.",
        },
      ],
      maxTokens: 16,
    });
    report.inferenceVerified =
      typeof reply.content === "string" && reply.content.length > 0;
  }
  console.log(JSON.stringify(report));
} catch (e) {
  console.log(
    JSON.stringify({
      authenticated: false,
      code: e.code || "DEEPSEEK_UNAVAILABLE",
      httpStatus: e.httpStatus || 0,
    }),
  );
  process.exitCode = 1;
}
