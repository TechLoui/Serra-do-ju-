const failure = (code, httpStatus = 0) =>
  Object.assign(new Error(code), { code, httpStatus });
export function createDeepSeekClient({
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const key = env.DEEPSEEK_API_KEY?.trim(),
    model = env.DEEPSEEK_MODEL?.trim() || "deepseek-flash";
  async function request(path, payload) {
    if (!key) throw failure("DEEPSEEK_NOT_CONFIGURED");
    let response;
    try {
      response = await fetchImpl("https://api.deepseek.com" + path, {
        method: payload ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(45000),
        headers: {
          Authorization: "Bearer " + key,
          Accept: "application/json",
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
    } catch {
      throw failure("DEEPSEEK_NETWORK_ERROR");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw failure(
        response.status === 402
          ? "DEEPSEEK_BALANCE_REQUIRED"
          : [401, 403].includes(response.status)
            ? "DEEPSEEK_AUTH_REJECTED"
            : response.status === 429
              ? "DEEPSEEK_RATE_LIMIT"
              : "DEEPSEEK_UNAVAILABLE",
        response.status,
      );
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) throw 0;
        chunks.push(chunk);
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw failure("DEEPSEEK_INVALID_RESPONSE");
    }
  }
  return {
    configured: !!key,
    model,
    async probe() {
      const data = await request("/models");
      if (!Array.isArray(data.data)) throw failure("DEEPSEEK_INVALID_RESPONSE");
      return {
        authenticated: true,
        model,
        modelAvailable: data.data.some((m) => m.id === model),
        checkedAt: new Date().toISOString(),
      };
    },
    async complete({ messages, tools = [], maxTokens = 800 }) {
      const data = await request("/chat/completions", {
        model,
        messages,
        stream: false,
        thinking: { type: "disabled" },
        temperature: 0.3,
        max_tokens: Math.max(16, Math.min(800, maxTokens)),
        ...(tools.length
          ? { tools, tool_choice: "auto", parallel_tool_calls: false }
          : {}),
      });
      const choice = data.choices?.[0],
        message = choice?.message;
      if (
        !message ||
        choice.finish_reason === "length" ||
        (message.content != null &&
          (typeof message.content !== "string" ||
            message.content.length > 6000))
      )
        throw failure("DEEPSEEK_INVALID_RESPONSE");
      const calls = message.tool_calls || [];
      if (
        !Array.isArray(calls) ||
        calls.length > 3 ||
        calls.some(
          (c) =>
            typeof c.id !== "string" ||
            !/^[\w-]{1,200}$/.test(c.id) ||
            c.type !== "function" ||
            typeof c.function?.name !== "string" ||
            typeof c.function?.arguments !== "string" ||
            c.function.arguments.length > 6000,
        )
      )
        throw failure("DEEPSEEK_INVALID_RESPONSE");
      return {
        role: "assistant",
        content: message.content || null,
        ...(calls.length
          ? {
              tool_calls: calls.map((c) => ({
                id: c.id,
                type: "function",
                function: {
                  name: c.function.name,
                  arguments: c.function.arguments,
                },
              })),
            }
          : {}),
      };
    },
  };
}
