/** Artax depende do contrato técnico do fornecedor: nenhuma rota é presumida. */
export class ArtaxPendingAdapter {
  async quote() {
    throw new Error("ARTAX_CONTRACT_REQUIRED");
  }
  async hold() {
    throw new Error("ARTAX_CONTRACT_REQUIRED");
  }
  async confirm() {
    throw new Error("ARTAX_CONTRACT_REQUIRED");
  }
}
/** Consulta Cielo no servidor. Criação/captura/estorno ficam bloqueados. */
export function cieloQuery({
  merchantId,
  merchantKey,
  sandbox = true,
  fetchImpl = fetch,
}) {
  return async (paymentId) => {
    if (!merchantId || !merchantKey) throw new Error("CIELO_NOT_CONFIGURED");
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        paymentId,
      )
    )
      throw new Error("INVALID_PAYMENT_ID");
    const host = sandbox
      ? "https://apiquerysandbox.cieloecommerce.cielo.com.br"
      : "https://apiquery.cieloecommerce.cielo.com.br";
    const response = await fetchImpl(`${host}/1/sales/${paymentId}`, {
      headers: { MerchantId: merchantId, MerchantKey: merchantKey },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("CIELO_QUERY_FAILED");
    const result = await response.json();
    return {
      id: result.Payment?.PaymentId,
      status: result.Payment?.Status,
      amountCents: result.Payment?.Amount,
      reference: result.MerchantOrderId,
    };
  };
}
