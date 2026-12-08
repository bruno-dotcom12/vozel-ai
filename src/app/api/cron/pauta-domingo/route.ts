import { timingSafeEqual } from "node:crypto";
import { rodarPautaDomingo } from "@/lib/semanal";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Até 2 contas por execução, cada pauta com 1 a 2 minutos.
export const maxDuration = 300;

/** O cron da Vercel manda Authorization: Bearer <CRON_SECRET>. Sem o segredo configurado, nada roda. */
function autorizado(request: Request): boolean {
  const segredo = process.env.CRON_SECRET?.trim();
  if (!segredo) return false;
  const esperado = Buffer.from(`Bearer ${segredo}`);
  const recebido = Buffer.from(request.headers.get("authorization") ?? "");
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

/**
 * Pauta de domingo (vercel.json: de 10 em 10 minutos no domingo e na madrugada de segunda em UTC): gera e manda a
 * pauta das contas cuja hora já chegou. Resposta sem e-mail nem dado da conta, só a contagem.
 */
export async function GET(request: Request) {
  marcarCusto({ rota: "cron/pauta-domingo" });
  if (!autorizado(request)) return new Response("Não autorizado.", { status: 401 });
  const r = await rodarPautaDomingo();
  const contar = (s: string) => r.processadas.filter((p) => p.resultado.status === s).length;
  return Response.json({ enviadas: contar("enviado"), falhas: contar("falhou"), puladas: contar("pulado"), ...(r.motivo ? { motivo: r.motivo } : {}) });
}
