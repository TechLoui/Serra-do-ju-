import { ARTAX_BASE, artaxAvailabilityParams } from "./artax-contract.mjs";

const fail = (code, httpStatus = 0) =>
  Object.assign(new Error(code), { code, httpStatus });
/** Consultas somente leitura. Sem criação de reservas, pagamentos ou alteração de tarifas. */
export function createArtaxClient({
  env = process.env,
  fetchImpl = fetch,
  now = Date.now,
  maxRequestsPerMinute = 40,
  budget,
} = {}) {
  const key = env.ARTAX_PRIVATE_API_KEY?.trim();
  const cache = new Map(),
    inflight = new Map();
  let windowStart = now(),
    count = 0,
    blockedUntil = 0;
  const availabilityPath = "/rooms/availability?";
  async function get(endpoint, field, ttl, fresh = false) {
    if (!key) throw fail("ARTAX_CREDENTIALS_MISSING");
    const previous = cache.get(endpoint);
    if (!fresh && previous && previous.expires > now())
      return structuredClone(previous.value);
    if (!fresh && inflight.has(endpoint))
      return structuredClone(await inflight.get(endpoint));
    const pending = (async () => {
      if (now() < blockedUntil) throw fail("ARTAX_CONNECTION_PAUSED");
      if (now() - windowStart >= 60000) {
        windowStart = now();
        count = 0;
      }
      // Margem sob o limite de 100/min do fornecedor; uma instância por serviço.
      if (count >= Math.min(90,Math.max(1,maxRequestsPerMinute))) throw fail("ARTAX_LOCAL_RATE_LIMIT");
      if (budget && !budget.take()) throw fail("ARTAX_LOCAL_RATE_LIMIT");
      count++;
      let response;
      try {
        response = await fetchImpl(ARTAX_BASE + endpoint, {
          method: "GET",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + key,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(12000),
        });
      } catch {
        throw fail("ARTAX_NETWORK_ERROR");
      }
      if (!response.ok) {
        if ([401, 403].includes(response.status)) blockedUntil = Infinity;
        if (response.status === 429) {
          budget?.pause();
          const retry = response.headers.get("retry-after");
          const seconds = /^\d+$/.test(retry || "") ? +retry : 60;
          blockedUntil = now() + Math.min(900, Math.max(60, seconds)) * 1000;
        }
        await response.body?.cancel();
        throw fail(
          [401, 403].includes(response.status)
            ? "ARTAX_AUTH_REJECTED"
            : response.status === 429
              ? "ARTAX_RATE_LIMIT"
              : "ARTAX_HTTP_ERROR",
          response.status,
        );
      }
      let data;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of response.body) {
          size += chunk.length;
          if (size > 2 * 1024 * 1024) throw 0;
          chunks.push(chunk);
        }
        data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        throw fail("ARTAX_INVALID_RESPONSE");
      }
      if (
        !data ||
        !Object.hasOwn(data, field) ||
        typeof data[field] !== "object" ||
        data[field] === null
      )
        throw fail("ARTAX_INVALID_RESPONSE");
      if (field === "coupons" && !Array.isArray(data[field]))
        throw fail("ARTAX_INVALID_RESPONSE");
      if (
        (field === "room_types" || field === "rateplans") &&
        (!Array.isArray(data[field]) ||
          data[field].length > 1000 ||
          data[field].some(
            (item) =>
              !item ||
              !Number.isSafeInteger(item.id) ||
              item.id < 1 ||
              typeof item.name !== "string",
          ))
      )
        throw fail("ARTAX_INVALID_RESPONSE");
      if (inflight.get(endpoint) === pending)
        cache.set(endpoint, { value: data[field], expires: now() + ttl });
      // Evita crescimento indefinido quando houver consultas para muitos períodos.
      while (cache.size > 100) cache.delete(cache.keys().next().value);
      return data[field];
    })();
    inflight.set(endpoint, pending);
    try {
      return structuredClone(await pending);
    } finally {
      if (inflight.get(endpoint) === pending) inflight.delete(endpoint);
    }
  }
  return {
    roomTypes: () => get("/room-types", "room_types", 60000),
    rateplans: () => get("/rateplans", "rateplans", 60000),
    coupons: ({ arrival, departure }, { fresh = false } = {}) => get(
      "/coupons?" + new URLSearchParams({ available: "true", arrival_date: arrival, departure_date: departure }),
      "coupons", 8000, fresh,
    ),
    availability: (stay, { fresh = false, ...options } = {}) =>
      get(
        availabilityPath + artaxAvailabilityParams(stay, options),
        "rooms",
        10000,
        fresh,
      ),
    invalidateAvailability() {
      for (const map of [cache, inflight])
        for (const path of map.keys())
          if (path.startsWith(availabilityPath)) map.delete(path);
    },
  };
}

export async function probeArtax({ client, now = new Date() }) {
  const report = {
    checkedAt: now.toISOString(),
    mode: "read-only",
    authenticated: false,
    catalogReady: false,
    reservationsCreated: 0,
    checks: [],
  };
  for (const [id, method] of [
    ["room-types", "roomTypes"],
    ["rateplans", "rateplans"],
  ]) {
    try {
      const rows = await client[method]();
      report.authenticated = true;
      report.checks.push({
        id,
        state: rows.length ? "verified" : "empty",
        count: rows.length,
      });
    } catch (e) {
      report.checks.push({
        id,
        state: "pending",
        code: [
          "ARTAX_CREDENTIALS_MISSING",
          "ARTAX_CONNECTION_PAUSED",
          "ARTAX_LOCAL_RATE_LIMIT",
          "ARTAX_NETWORK_ERROR",
          "ARTAX_INVALID_RESPONSE",
          "ARTAX_AUTH_REJECTED",
          "ARTAX_RATE_LIMIT",
          "ARTAX_HTTP_ERROR",
        ].includes(e.code)
          ? e.code
          : "ARTAX_UNAVAILABLE",
        httpStatus: Number.isInteger(e.httpStatus) ? e.httpStatus : 0,
      });
      // Não repetir falhas de autenticação ou limites em outro endpoint.
      break;
    }
  }
  report.catalogReady =
    report.checks.length === 2 &&
    report.checks.every((c) => c.state === "verified");
  return report;
}
