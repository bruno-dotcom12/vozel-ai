import { cronAutorizado } from "@/lib/cron";
import { marcarCusto } from "@/lib/llm/medidor";
import { enviarReelsGuardados } from "@/lib/video/publicar";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Reels agendados para mais de ~24 h ficam guardados; de hora em hora (Worker da Cloudflare) este cron manda à Zernio
 * os que chegaram à véspera, com link novo do R2. Resposta só com contagens, sem dado de conta.
 */
export async function GET(request: Request) {
  marcarCusto({ rota: "cron/reels-agendados" });
  if (!cronAutorizado(request)) return new Response("Não autorizado.", { status: 401 });
  if (process.env.ZERNIO_ENABLED !== "1") return Response.json({ enviados: 0, motivo: "publicação pela Zernio desligada" });
  try {
    return Response.json(await enviarReelsGuardados({ limite: 50, prazoMs: 240_000 }));
  } catch (e) {
    console.error(`[cron] reels agendados falhou: ${e instanceof Error ? e.message.slice(0, 80) : "erro"}`);
    return Response.json({ enviados: 0, erro: "Não deu para ler os Reels guardados agora." }, { status: 503 });
  }
}
