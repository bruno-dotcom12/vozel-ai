import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { clientesDaConta } from "@/lib/caixa/material-banco";
import type { RespostaClientes } from "@/lib/caixa/contrato-onda-c";

export const runtime = "nodejs";

// Onda C (Rodada 11): a aba Clientes da caixa e o placar. Quem pediu algo por DM ou comentário com intenção de compra
// (classe possivel_cliente) vira lead, um por conversa, com o post de onde veio. Migração 202610020140 (leads_cliente);
// o dono lê pelo RLS. O acesso liberado vem do proxy (/api/conta).

/** GET /api/conta/clientes -> RespostaClientes (src/lib/caixa/contrato-onda-c.ts). */
export async function GET() {
  try {
    const scope = await requireConta();
    const r: RespostaClientes = await clientesDaConta(scope);
    return privateJson(r);
  } catch (error) {
    return privateError(error);
  }
}
