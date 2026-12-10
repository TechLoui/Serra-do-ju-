import { randomUUID } from "node:crypto";

export const isPaymentId = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const failure = (code, httpStatus = 0) =>
  Object.assign(new Error(code), { httpStatus });
export function createCieloClient({
  env = process.env,
  sandbox = false,
  fetchImpl = fetch,
} = {}) {
  const authHost = sandbox
    ? "https://authsandbox.braspag.com.br"
    : "https://auth.braspag.com.br";
  const sopHost = sandbox
    ? "https://transactionsandbox.pagador.com.br"
    : "https://transaction.pagador.com.br";
  const mpiHost = sandbox
    ? "https://mpisandbox.braspag.com.br"
    : "https://mpi.braspag.com.br";
  const queryHost = sandbox
    ? "https://apiquerysandbox.cieloecommerce.cielo.com.br"
    : "https://apiquery.cieloecommerce.cielo.com.br";
  async function request(url, options = {}, stage = "query") {
    let response;
    try {
      response = await fetchImpl(url, {
        ...options,
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw Object.assign(failure("CIELO_NETWORK_ERROR"), { stage });
    }
    if (!response.ok) {
      let upstreamCode;
      try {
        const data = await response.json();
        if (
          [
            "invalid_client",
            "invalid_grant",
            "unauthorized_client",
            "invalid_request",
          ].includes(data.error)
        )
          upstreamCode = data.error;
      } catch {}
      throw Object.assign(failure("CIELO_HTTP_ERROR", response.status), {
        stage,
        upstreamCode,
      });
    }
    try {
      return await response.json();
    } catch {
      throw failure("CIELO_INVALID_RESPONSE", response.status);
    }
  }
  function basic(id, secret) {
    if (!id || !secret) throw failure("CIELO_CREDENTIALS_MISSING");
    return "Basic " + Buffer.from(id + ":" + secret).toString("base64");
  }
  return {
    async sopSession() {
      const oauth = await request(
        authHost + "/oauth2/token",
        {
          method: "POST",
          headers: {
            Authorization: basic(
              env.CIELO_SOP_CLIENT_ID,
              env.CIELO_SOP_CLIENT_SECRET,
            ),
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: "grant_type=client_credentials",
        },
        "sop-oauth",
      );
      if (
        typeof oauth.access_token !== "string" ||
        !oauth.access_token ||
        !env.CIELO_MERCHANT_ID
      )
        throw failure("CIELO_INVALID_RESPONSE");
      const result = await request(
        sopHost + "/post/api/public/v2/accesstoken",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + oauth.access_token,
            MerchantId: env.CIELO_MERCHANT_ID,
            "Content-Type": "application/json",
          },
        },
        "sop-session",
      );
      if (
        typeof result.AccessToken !== "string" ||
        !result.AccessToken ||
        result.MerchantId?.toLowerCase() !== env.CIELO_MERCHANT_ID.toLowerCase()
      )
        throw failure("CIELO_INVALID_RESPONSE");
      return { accessToken: result.AccessToken, expiresAt: result.ExpiresIn };
    },
    async mpiSession() {
      // MPI browser v2.1 mantém o endpoint de autenticação v2.
      if (
        !/^\d{1,10}$/.test(env.CIELO_ESTABLISHMENT_CODE || "") ||
        !/^\d{4}$/.test(env.CIELO_MCC || "") ||
        !env.CIELO_MERCHANT_NAME ||
        env.CIELO_MERCHANT_NAME.length > 25
      )
        throw failure("CIELO_3DS_REGISTRATION_MISSING");
      const result = await request(
        mpiHost + "/v2/auth/token",
        {
          method: "POST",
          headers: {
            Authorization: basic(
              env.CIELO_3DS_CLIENT_ID,
              env.CIELO_3DS_CLIENT_SECRET,
            ),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            EstablishmentCode: +env.CIELO_ESTABLISHMENT_CODE,
            MerchantName: env.CIELO_MERCHANT_NAME,
            MCC: env.CIELO_MCC,
          }),
        },
        "3ds-session",
      );
      if (typeof result.access_token !== "string" || !result.access_token)
        throw failure("CIELO_INVALID_RESPONSE");
      return { accessToken: result.access_token, expiresIn: result.expires_in };
    },
    async query(paymentId) {
      if (!isPaymentId(paymentId)) throw failure("INVALID_PAYMENT_ID");
      if (!env.CIELO_MERCHANT_ID || !env.CIELO_MERCHANT_KEY)
        throw failure("CIELO_CREDENTIALS_MISSING");
      const result = await request(queryHost + "/1/sales/" + paymentId, {
        headers: {
          MerchantId: env.CIELO_MERCHANT_ID,
          MerchantKey: env.CIELO_MERCHANT_KEY,
        },
      });
      const p = result.Payment;
      if (
        !isPaymentId(p?.PaymentId) ||
        p.PaymentId.toLowerCase() !== paymentId.toLowerCase() ||
        !Number.isInteger(p.Status) ||
        !Number.isSafeInteger(p.Amount) ||
        p.Amount <= 0 ||
        typeof result.MerchantOrderId !== "string" ||
        result.MerchantOrderId.length > 100
      )
        throw failure("CIELO_INVALID_RESPONSE");
      return {
        id: p.PaymentId.toLowerCase(),
        reference: result.MerchantOrderId,
        amountCents: p.Amount,
        currency: p.Currency || "BRL",
        status: p.Status,
        capturedCents: p.CapturedAmount ?? null,
        voidedCents: p.VoidedAmount ?? null,
      };
    },
  };
}
export async function probeCielo({
  client = createCieloClient(),
  now = () => Date.now(),
} = {}) {
  const check = async (id, action) => {
    try {
      await action();
      return { id, state: "verified" };
    } catch (e) {
      // Consulta de UUID aleatório não comprova titularidade nem homologação.
      if (id === "query" && e.httpStatus === 404)
        return {
          id,
          state: "reachable",
          httpStatus: 404,
          code: "NO_PAYMENT_FOR_VALIDATION",
        };
      return {
        id,
        state: "pending",
        code: /^CIELO_[A-Z0-9_]+$/.test(e.message)
          ? e.message
          : "CIELO_CHECK_FAILED",
        ...(e.stage ? { stage: e.stage } : {}),
        ...(e.upstreamCode ? { upstreamCode: e.upstreamCode } : {}),
        ...(e.httpStatus ? { httpStatus: e.httpStatus } : {}),
      };
    }
  };
  const checks = await Promise.all([
    check("query", () => client.query(randomUUID())),
    check("sop", () => client.sopSession()),
    check("3ds", () => client.mpiSession()),
  ]);
  return {
    checkedAt: new Date(now()).toISOString(),
    checks,
    chargesCreated: 0,
  };
}
