import { rodarCronDaCaixa } from "@/lib/caixa";
import { rodarCronDoMaterial } from "@/lib/caixa/material-banco";
import { contarComentariosLinkedIn } from "@/lib/caixa/linkedin";
import { avisarComentariosLinkedIn } from "@/lib/alertas/linkedin";
import { cronAutorizado } from "@/lib/cron";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Caixa de entrada, de 10 em 10 minutos (Worker da Cloudflare): manda as respostas que venceram a espera, fecha as
 * presas, classifica o que ficou sem classe, manda o material por DM da fila (Onda C) e lê a contagem de comentários do
 * LinkedIn (o aviso é do Ocre). Resposta só com contagens, sem dado de conta.
 */
export async function GET(request: Request) {
  marcarCusto({ rota: "cron/caixa" });
  if (!cronAutorizado(request)) return new Response("Não autorizado.", { status: 401 });
  if (process.env.ZERNIO_ENABLED !== "1") return Response.json({ enviadas: 0, motivo: "publicação pela Zernio desligada" });
  const caixa = await rodarCronDaCaixa({ limite: 40 });
  // Onda C (Rodada 11): o material por DM que ficou na fila ou falhou com espera.
  const material = await rodarCronDoMaterial({ limite: 40 });
  const linkedin = await contarComentariosLinkedIn({ limite: 50 });
  if (linkedin.length) await avisarComentariosLinkedIn(linkedin).catch(() => undefined);
  return Response.json({ ...caixa, linkedin: linkedin.length, material });
}
