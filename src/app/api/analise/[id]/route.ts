import { demoPorId } from "@/lib/engine/demo";
import { erro, json, options } from "@/lib/http";
import { humanizarAnalise } from "@/lib/motor/checar-numeros";
import { revalidarProvas } from "@/lib/radar/motor";
import { store } from "@/lib/store";

export const OPTIONS = options;

export async function GET(_req: Request, ctx: RouteContext<"/api/analise/[id]">) {
  const { id } = await ctx.params;
  const demo = demoPorId(id);
  const a = demo ?? (await store.buscarAnalise(id).catch(() => null));
  if (!a) return erro("Análise não encontrada. Ela pode ter expirado se o Supabase não estiver configurado.", 404);
  // Pauta guardada antes dos filtros de texto: limpa na leitura, sem regravar. A prova que cita um modelo do radar é
  // refeita pelo radar de hoje (o modelo pode ter deixado de ser modelo).
  return json(demo ? humanizarAnalise(a) : await revalidarProvas(humanizarAnalise(a)));
}
