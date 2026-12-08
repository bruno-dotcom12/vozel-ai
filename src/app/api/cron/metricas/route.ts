import { cronAutorizado } from "@/lib/cron";
import { sincronizarMetricas } from "@/lib/publicacao/metricas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Números dos posts publicados pela Zernio, de hora em hora (Worker da Cloudflare): lê as janelas de 24 h, 72 h e 7 dias
 * que venceram. Resposta só com contagens, sem dado de conta.
 */
export async function GET(request: Request) {
  marcarCusto({ rota: "cron/metricas" });
  if (!cronAutorizado(request)) return new Response("Não autorizado.", { status: 401 });
  if (process.env.ZERNIO_ENABLED !== "1") return Response.json({ lidas: 0, motivo: "publicação pela Zernio desligada" });
  return Response.json(await sincronizarMetricas({ limite: 80, prazoMs: 240_000 }));
}
