import { after } from "next/server";
import { classificarDaCaixa, ehEventoDaCaixa, receberEventoDaCaixa, situacaoDoEvento } from "@/lib/caixa";
import { enviarMaterialDaCaixa } from "@/lib/caixa/material-banco";
import { lerCorpoLimitado } from "@/lib/contexto/requisicao";
import { eventoZernio } from "@/lib/publicacao";
import { assinaturaValida } from "@/lib/publicacao/webhook";
import { comoServidor } from "@/lib/workspace/servidor";

export const runtime = "nodejs";
// A classificação das mensagens novas roda depois de responder (after).
export const maxDuration = 120;

/**
 * Webhook da Zernio. post.* (published, failed, partial, cancelled, platform.*): atualiza o estado da publicação.
 * Rodada 8: comment.received e message.received gravam na caixa de entrada (e a Lente classifica depois de
 * responder); account.disconnected e account.connected marcam a situação da conta. Sem ZERNIO_WEBHOOK_SECRET ou com
 * assinatura errada: 401. Responde rápido (a Zernio espera 5 s). Evento repetido não grava duas vezes.
 */
export async function POST(request: Request) {
  const segredo = process.env.ZERNIO_WEBHOOK_SECRET?.trim() ?? "";
  let corpo: string;
  try { corpo = new TextDecoder("utf-8", { fatal: true }).decode(await lerCorpoLimitado(request, 200_000)); } catch { return new Response("Corpo inválido.", { status: 400 }); }
  if (!assinaturaValida(corpo, request.headers.get("x-zernio-signature") ?? request.headers.get("x-late-signature"), segredo)) return new Response("Assinatura inválida.", { status: 401 });
  let evento: unknown;
  try { evento = JSON.parse(corpo); } catch { return new Response("JSON inválido.", { status: 400 }); }
  try {
    if (ehEventoDaCaixa(evento) || situacaoDoEvento(evento)) {
      const r = await receberEventoDaCaixa(evento);
      if (r.novas.length) {
        after(async () => {
          for (const n of r.novas) {
            // Onda C (Rodada 11): comentário com a palavra do material leva a DM antes da classificação (que leva segundos).
            await comoServidor(n, () => enviarMaterialDaCaixa(n, n.id)).catch(() => null);
            await comoServidor(n, () => classificarDaCaixa(n, n.id)).catch(() => null);
          }
        });
      }
      return Response.json({ ok: true, novas: r.novas.length, contas: r.contas });
    }
    const n = await eventoZernio(evento);
    return Response.json({ ok: true, atualizadas: n });
  } catch (e) {
    console.error(`[zernio] webhook ${e instanceof Error ? e.name : "erro"}`);
    // 5xx: a Zernio manda de novo mais tarde.
    return new Response("Tente de novo.", { status: 503 });
  }
}
