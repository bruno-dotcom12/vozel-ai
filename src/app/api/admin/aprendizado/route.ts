import { contaLigada } from "@/lib/auth/conta";
import { adminOk, erro, json, MSG_SENHA, options } from "@/lib/http";
import { metricasAdmin, PERIODO_METRICAS_DIAS, principiosAdmin } from "@/lib/aprendizado";

export const runtime = "nodejs";
export const OPTIONS = options;

/**
 * Aprendizado por workspace para o time: aprovação de primeira, edição e regenerações, lotes normais contra os de
 * controle. Rodada 9: por princípio do cânone em cada conta (por_principio), em todas as contas (principios) e por
 * nicho (principios_por_nicho). ?dias=N (padrão 28). Com a conta desligada, listas vazias.
 */
export async function GET(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const n = Number(new URL(req.url).searchParams.get("dias") ?? PERIODO_METRICAS_DIAS);
  const dias = Number.isInteger(n) && n >= 1 && n <= 365 ? n : PERIODO_METRICAS_DIAS;
  if (!contaLigada()) return json({ workspaces: [], principios: [], principios_por_nicho: [], periodo_dias: dias });
  try {
    const [workspaces, principios] = await Promise.all([metricasAdmin(dias), principiosAdmin(dias)]);
    return json({ workspaces, ...principios, periodo_dias: dias });
  } catch (e) {
    console.error("[admin] aprendizado indisponível:", e instanceof Error ? e.name : "erro");
    return erro("Métricas do aprendizado indisponíveis agora.", 503);
  }
}
