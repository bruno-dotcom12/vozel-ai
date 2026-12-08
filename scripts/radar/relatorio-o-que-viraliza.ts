// Rodada 10 (Lente, C2): gera docs/pesquisa/radar-o-que-viraliza.md do banco do radar (nicho_posts e nicho_analises),
// por nicho (src/lib/radar/relatorio.ts). Só leitura; não chama IA nem a Graph API. A "Leitura da Lente" no topo do
// arquivo é escrita à mão: o script a preserva (tudo antes da linha "<!-- gerado -->").
//
//   npx tsx --env-file=.env.local scripts/radar/relatorio-o-que-viraliza.ts
import { readFileSync, writeFileSync } from "node:fs";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { montarRelatorio, type AnaliseDoRelatorio, type LinhaRelatorio } from "../../src/lib/radar/relatorio";

const ARQUIVO = "docs/pesquisa/radar-o-que-viraliza.md";
const MARCA = "<!-- gerado -->";

async function todas<T>(tabela: string, colunas: string): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await clienteRadar().from(tabela).select(colunas).order(tabela === "nicho_posts" ? "id" : "post_id").range(de, de + 999);
    if (error) throw new Error(`${tabela}: ${error.code ?? error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function main() {
  const posts = await todas<Omit<LinhaRelatorio, "analise" | "filhos"> & { filhos_urls: unknown }>("nicho_posts", "id, nicho, usuario, viral, multiplo, curtidas, comentarios, publicado_em, legenda, media_type, filhos_urls");
  // video, versao e evidencia: a cobertura de cada análise (registro de Artur Castro, PR #31; migração 202610020102).
  const brutas = await todas<Omit<AnaliseDoRelatorio, "video"> & { post_id: string; video: unknown }>(
    "nicho_analises",
    "post_id, status, formato, tipo_gancho, texto_gancho, estrutura, gatilho_salvar, gatilho_compartilhar, tipo_conteudo, serve_de_modelo, motivo_nao_modelo, por_que, emocao, video, versao, evidencia",
  );
  const analises = brutas.map((a) => ({ ...a, video: !!a.video && typeof a.video === "object" }));
  const porPost = new Map(analises.map((a) => [a.post_id, a]));
  const postsPorNicho: Record<string, number> = {};
  for (const p of posts) postsPorNicho[p.nicho] = (postsPorNicho[p.nicho] ?? 0) + 1;
  // Só o que o relatório usa: virais e os de múltiplo alto (para achar a promoção barrada na coleta).
  const linhas: LinhaRelatorio[] = posts
    .filter((p) => p.viral || (p.multiplo ?? 0) >= 5)
    .map(({ filhos_urls, ...p }) => ({ ...p, filhos: Array.isArray(filhos_urls) ? filhos_urls.length : 0, multiplo: p.multiplo === null ? null : Number(p.multiplo), analise: porPost.get(p.id) ?? null }));
  const gerado = montarRelatorio(linhas, { postsPorNicho });
  let topo = "# O que viraliza hoje, por nicho (radar)\n\n";
  try {
    const atual = readFileSync(ARQUIVO, "utf8");
    if (atual.includes(MARCA)) topo = atual.slice(0, atual.indexOf(MARCA));
  } catch {
    // Primeira vez: só o título.
  }
  writeFileSync(ARQUIVO, `${topo}${MARCA}\n\n${gerado}`);
  console.log(`${ARQUIVO}: ${posts.length} posts, ${linhas.filter((l) => l.viral).length} virais.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
