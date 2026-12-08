import { erro, json, options } from "@/lib/http";
import { viraisParecidos } from "@/lib/radar/consultas";
import { reservarConsultaVirais } from "@/lib/radar/limite";
import { IDS_NICHO, type Nicho } from "@/lib/types";
import { marcarCusto } from "@/lib/llm/medidor";

export const OPTIONS = options;

/**
 * Virais reais do nicho para o cartão ("Ver virais parecidos") e para Resultados. Sem conta (a demo usa), com limite
 * por IP. GET /api/virais/parecidos?nicho=fintech&padrao=carrossel--numero&ids=a,b&limite=3
 * Sem padrao nem ids: os que estão salvando no nicho agora (30 dias).
 */
export async function GET(req: Request) {
  marcarCusto({ rota: "virais/parecidos" });
  const q = new URL(req.url).searchParams;
  const nicho = q.get("nicho");
  if (!nicho || !(IDS_NICHO as readonly string[]).includes(nicho)) return erro("Informe ?nicho= com um nicho válido.", 400);
  const padrao = q.get("padrao")?.trim() || undefined;
  if (padrao && !/^[a-z-]+--[a-z-]+$/.test(padrao)) return erro("Padrão inválido.", 400);
  const ids = (q.get("ids") ?? "").split(",").map((x) => x.trim()).filter((x) => x && x.length <= 120).slice(0, 12);
  // O viral de origem do post (o founder não vê o @ dele): nunca volta na lista.
  const sem = (q.get("sem") ?? "").split(",").map((x) => x.trim()).filter((x) => x && x.length <= 120).slice(0, 6);
  const limite = Math.min(Math.max(Number(q.get("limite")) || 3, 1), 12);
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!reservarConsultaVirais(ip)) return erro("Muitas consultas em pouco tempo. Espere alguns minutos e tente de novo.", 429);
  const r = await viraisParecidos({ nicho: nicho as Nicho, padrao_id: padrao, ids: ids.length ? ids : undefined, ...(sem.length ? { excluir: sem } : {}), limite });
  const res = json(r);
  // Os links das miniaturas valem um dia; a resposta pode ficar alguns minutos no navegador.
  res.headers.set("cache-control", "private, max-age=300");
  return res;
}
