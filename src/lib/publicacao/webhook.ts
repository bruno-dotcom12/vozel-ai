// Conferência da assinatura do webhook da Zernio: HMAC-SHA256 do corpo cru com o segredo do webhook, em hex, no
// cabeçalho X-Zernio-Signature (ou X-Late-Signature, o nome antigo).
import { createHmac, timingSafeEqual } from "node:crypto";

export function assinaturaValida(corpo: string, assinatura: string | null, segredo: string): boolean {
  if (!assinatura || !segredo) return false;
  const esperada = createHmac("sha256", segredo).update(corpo).digest("hex");
  const recebida = assinatura.trim().replace(/^sha256=/i, "").toLowerCase();
  return recebida.length === esperada.length && timingSafeEqual(Buffer.from(recebida), Buffer.from(esperada));
}
