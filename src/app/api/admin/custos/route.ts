import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { comEmailDoDono, contasAcimaNoMes, contasSemEmail, inicioDoMesEmBrasilia, lerResumoCustos } from "@/lib/client/custos";
import { adminOk, erro, json, MSG_SENHA, options } from "@/lib/http";

export const OPTIONS = options;

/** Resumo do livro de custos da IA: ?dias=1..90 (padrão 14). Por dia, por conta, por conta e dia, por ação e modelos sem preço. */
export async function GET(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const dias = Math.max(1, Math.min(90, Math.trunc(Number(new URL(req.url).searchParams.get("dias") ?? 14)) || 14));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return erro("O banco não está configurado neste ambiente.", 503);
  const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.rpc("resumo_custos_ia", { p_dias: dias });
  if (error) return erro(error.code === "PGRST202" ? "O livro de custos ainda não foi criado neste banco (migração 202610010070)." : "Não deu para ler os custos agora.", error.code === "PGRST202" ? 404 : 503);
  // Aviso do mês por conta (decisão do Bruno: destaque no admin, sem travar). Soma do mês corrente, 1.000 por página.
  const aviso = Number(process.env.CUSTO_AVISO_MES_USD) > 0 ? Number(process.env.CUSTO_AVISO_MES_USD) : 15;
  const linhas: { workspace_id: string | null; email: string | null; url: string | null; usd: number }[] = [];
  for (let pagina = 0; pagina < 100; pagina++) {
    const r = await c.from("custos_ia").select("workspace_id, email, url, usd").gte("criado_em", inicioDoMesEmBrasilia())
      .order("id", { ascending: true }).range(pagina * 1000, pagina * 1000 + 999);
    if (r.error || !r.data) break;
    linhas.push(...(r.data as typeof linhas));
    if (r.data.length < 1000) break;
  }
  // Orçamento do mês das provas (bancas e scripts locais), com aviso a partir de 75% (decisão do Bruno, 01/10).
  const orcamento = Number(process.env.CUSTO_PROVAS_MES_USD) > 0 ? Number(process.env.CUSTO_PROVAS_MES_USD) : 160;
  const resumo = { ...lerResumoCustos(data, dias), aviso_mes_usd: aviso, acima_no_mes: contasAcimaNoMes(linhas, aviso), orcamento_provas_usd: orcamento };
  return json(comEmailDoDono(resumo, await emailsDosDonos(c, contasSemEmail(resumo))));
}

/** E-mail do dono de cada workspace (até 100 contas por leitura). Falha vira mapa vazio: a tela mostra o id. */
async function emailsDosDonos(c: SupabaseClient, workspaces: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!workspaces.length) return out;
  const { data, error } = await c.from("workspaces").select("id, owner_user_id").in("id", workspaces.slice(0, 100));
  if (error || !Array.isArray(data)) return out;
  await Promise.all((data as { id: string; owner_user_id: string | null }[]).map(async (w) => {
    if (!w.owner_user_id) return;
    const u = await c.auth.admin.getUserById(w.owner_user_id).catch(() => null);
    const email = u?.data?.user?.email;
    if (email) out.set(w.id, email);
  }));
  return out;
}
