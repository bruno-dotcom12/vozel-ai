import { adminOk, erro, json, lerJson, MSG_SENHA, options } from "@/lib/http";
import { acaoRadarSchema, painelDoRadar } from "@/lib/radar/admin";
import { repositorioRadar } from "@/lib/radar/banco";
import { rodarRadar } from "@/lib/radar/cron";
import { semearPerfisCurados } from "@/lib/radar/perfis";
import { marcarCusto } from "@/lib/llm/medidor";

export const OPTIONS = options;
export const runtime = "nodejs";
// "Coletar agora" roda a mesma execução do cron.
export const maxDuration = 300;

export async function GET(req: Request) {
  marcarCusto({ rota: "admin/radar" });
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  try {
    return json(await painelDoRadar());
  } catch (e) {
    console.error(`[admin/radar] ${e instanceof Error ? e.message.slice(0, 80) : "erro"}`);
    return erro("Não deu para ler o radar agora. Confira se as migrações do radar foram aplicadas.", 503);
  }
}

export async function POST(req: Request) {
  marcarCusto({ rota: "admin/radar" });
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const r = acaoRadarSchema.safeParse(await lerJson(req));
  if (!r.success) return erro(r.error.issues[0]?.message ?? "Ação inválida.", 400);
  const a = r.data;
  try {
    const repo = repositorioRadar();
    if (a.acao === "status") return json({ ok: await repo.statusPerfil(a.id, a.status) });
    if (a.acao === "adicionar") return json({ ok: true, perfil: await repo.salvarPerfil({ nicho: a.nicho, usuario: a.usuario, origem: "curadoria", status: "ativo", por_que: a.por_que ?? null }) });
    if (a.acao === "semear") return json({ ok: true, ...(await semearPerfisCurados()) });
    return json({ ok: true, resultado: await rodarRadar({ nicho: a.nicho }) });
  } catch (e) {
    console.error(`[admin/radar] ${a.acao}: ${e instanceof Error ? e.message.slice(0, 80) : "erro"}`);
    return erro("A ação não foi concluída. Tente de novo em instantes.", 503);
  }
}
