import { cronAutorizado } from "@/lib/cron";
import { rodarRadar } from "@/lib/radar/cron";
import { IDS_NICHO, type Nicho } from "@/lib/types";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Coleta (até ~150 s) e análise dos virais novos no que sobrar.
export const maxDuration = 300;

/**
 * Radar do nicho, de hora em hora (Worker da Cloudflare): lê os perfis de referência atrasados (cada um 1 vez por dia,
 * dentro do limite da Meta) e analisa os virais novos. Resposta só com contagens. ?nicho= dá prioridade a um nicho
 * (o dos pilotos, por exemplo); valor fora da lista é ignorado.
 */
export async function GET(request: Request) {
  marcarCusto({ rota: "cron/radar" });
  if (!cronAutorizado(request)) return new Response("Não autorizado.", { status: 401 });
  const pedido = new URL(request.url).searchParams.get("nicho");
  const nicho = (IDS_NICHO as readonly string[]).includes(pedido ?? "") ? (pedido as Nicho) : undefined;
  const r = await rodarRadar({ nicho });
  if ("desligado" in r) return Response.json({ radar: "desligado", motivo: r.desligado });
  const { coleta_id: _id, ...contagens } = r;
  void _id;
  return Response.json(contagens);
}
