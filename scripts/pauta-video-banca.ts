// Gera UMA pauta nova na conta de teste (workspace do metodo-claro.com) pelo mesmo caminho do servidor que a pauta de
// domingo usa (src/lib/semanal: comoServidor + contexto salvo + marca da última pauta + analisar com as ligações da
// conta), sem sessão do cliente. A pauta fica salva na conta como uma pauta normal (analisar registra o lote). O
// custo vai para o livro como prova (prova:pauta-video-banca, pelo nome deste script). Imprime os roteiros de vídeo.
//
//   npx tsx --tsconfig tsconfig.json scripts/pauta-video-banca.ts [--base CYwp0aCg] [--teto 1]
import { readFileSync, writeFileSync } from "node:fs";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };

async function main() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  const base = arg("--base") ?? "CYwp0aCg";
  const teto = Number(arg("--teto") ?? 1);
  const { createClient } = await import("@supabase/supabase-js");
  const { store } = await import("@/lib/store");
  const { comoServidor } = await import("@/lib/workspace/servidor");
  const { carregarContexto } = await import("@/lib/workspace/contexto");
  const { preferenciasSchema } = await import("@/lib/motor/contrato");
  const { aplicarContextoMarca } = await import("@/lib/contexto/revisao");
  const { analisar } = await import("@/lib/engine");
  const { ligacoesDaConta } = await import("@/lib/engine/conta");
  const { medirCusto } = await import("@/lib/llm/medidor");

  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: lote } = await c.from("lotes_gerados").select("workspace_id").eq("analise_id", base).single();
  const workspaceId = (lote as { workspace_id: string }).workspace_id;
  const { data: w } = await c.from("workspaces").select("owner_user_id").eq("id", workspaceId).single();
  const scope = { userId: (w as { owner_user_id: string }).owner_user_id, workspaceId };
  const ultima = await store.buscarAnalise(base);
  if (!ultima) throw new Error(`Pauta base ${base} não encontrada.`);

  const r = await comoServidor(scope, async () => {
    const pref = preferenciasSchema.parse((await carregarContexto(scope)).dados);
    const brand = aplicarContextoMarca(ultima.brand, pref.contexto_empresa);
    return medirCusto(() => analisar(brand, {
      quantidade: ultima.posts.length || 6, preferencias: pref, forcarNovo: true, identificadores: ["prova:pauta-video-banca"], email: null, ...ligacoesDaConta(scope),
    }));
  });
  const a = r.valor;
  const linhas: string[] = [`Pauta ${a.id} (${a.brand.dominio}), ${a.posts.length} posts, ${a.roteiros?.length ?? 0} roteiros de vídeo. Custo da IA: US$ ${r.dolares.toFixed(3)} (teto ${teto}).`, ""];
  for (const v of a.roteiros ?? []) {
    linhas.push(`## ${v.titulo}`, `- Id: ${v.id} · ${v.rede} · ~${v.duracao_seg} s${v.agenda ? ` · ${v.agenda.dia_semana} ${v.agenda.data} às ${v.agenda.horario}` : ""}`);
    linhas.push(`- Gancho falado: ${v.gancho}`, `- Gancho na tela: ${v.gancho_tela ?? "(sem)"}`);
    v.cenas.forEach((cn, i) => linhas.push(`- Cena ${i + 1}: ${cn.fala}${cn.tela ? ` [tela: ${cn.tela}]` : ""}`));
    linhas.push(`- Chamada final: ${v.chamada_final}`);
    if (v.dica_gravacao) linhas.push(`- Dica de gravação: ${v.dica_gravacao}`);
    if (v.precisa_revisao?.length) linhas.push(`- Para conferir: ${v.precisa_revisao.join(" ")}`);
    linhas.push("");
  }
  writeFileSync(".teste-video/pauta-video-banca.md", linhas.join("\n"));
  console.log(linhas.join("\n"));
  if (r.dolares > teto) console.error(`ATENÇÃO: passou do teto (US$ ${r.dolares.toFixed(3)}).`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
