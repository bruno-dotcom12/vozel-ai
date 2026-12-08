// Rodada 13 (Lente, docs/rodada-13-motor-de-virais.md): reanálise dos virais com a receita (análise versão 8), para cada
// post nascer de um viral real. Fila (filaDaReanalise): os modelos de versão antiga primeiro, depois os virais sem
// análise ok (nichos com menos modelos primeiro), depois as outras análises de versão antiga. Com os modelos, os
// carrosséis que a coleta releu com todas as lâminas (a análise tinha visto só 3; migração 202610020190). A mesma análise do cron
// (analisarViraisPendentes: Gemini nas imagens e nos Reels; se o Gemini falhar, o Haiku), com o teto DESTA execução
// (op.teto), não o do dia. Cada chamada de IA vai para o livro (custos_ia) pelo medidor, como prova:r13-reanalisar.
// Link de mídia vencido não baixa nem gasta tentativa (o cron recoleta). Nunca chama a Graph API.
// Atenção: o gasto entra no custo_usd de nicho_analises de hoje, que o teto do dia do cron soma (o cron pode pular o
// resto do dia).
//
//   npx tsx --env-file=.env.local scripts/radar/r13-reanalisar.ts --dry-run            (só lê: fila e custo estimado)
//   npx tsx --env-file=.env.local scripts/radar/r13-reanalisar.ts [--teto-usd 8] [--nicho pets] [--limite 50]
import { provedorConfigurado } from "../../src/lib/llm";
import { analisarViraisPendentes, MODELO_IMAGEM_PADRAO, urlsDoPost, type PostPendente, type RepositorioAnalise } from "../../src/lib/radar/analise";
import { clienteRadar, repositorioAnaliseSupabase } from "../../src/lib/radar/analise-banco";
import { custoEstimadoDaFila, filaDaReanalise, linkVencido, precisaReanaliseLaminas, type AnaliseGuardada } from "../../src/lib/radar/analise-lote";
import { VERSAO_ANALISE } from "../../src/lib/radar/analise-contrato";
import { IDS_NICHO, type Nicho } from "../../src/lib/types";

/** O cron analisa até 200 por vez; o lote vai em pedaços do mesmo tamanho. */
const PEDACO = 200;
/** A receita acrescenta saída (~500 tokens) e pedido: a medida da versão 7 sobe cerca de um quarto (estimativa). */
const FATOR_RECEITA = 1.25;

const args = process.argv.slice(2);
const valor = (nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? Number(args[i + 1]) : NaN;
};
const texto = (nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const usd = (n: number, casas = 2) => `US$ ${n.toFixed(casas)}`;

async function todas<T>(tabela: string, colunas: string, filtro: { eq?: [string, string | boolean]; em?: [string, string[]] } = {}): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    let q = clienteRadar().from(tabela).select(colunas).range(de, de + 999);
    if (filtro.eq) q = q.eq(filtro.eq[0], filtro.eq[1]);
    if (filtro.em) q = q.in(filtro.em[0], filtro.em[1]);
    const { data, error } = await q;
    if (error) throw new Error(`${tabela}: ${error.code ?? error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Custo medido por chamada de análise no livro (cron e lote da R10). */
async function custoMedidoPorAnalise(): Promise<{ medio: number; chamadas: number } | null> {
  const linhas = await todas<{ usd: unknown }>("custos_ia", "usd", { em: ["tarefa", ["radar", "prova:r10-radar"]] });
  if (!linhas.length) return null;
  return { medio: linhas.reduce((s, r) => s + (Number(r.usd) || 0), 0) / linhas.length, chamadas: linhas.length };
}

async function main() {
  const teto = Number.isFinite(valor("--teto-usd")) ? valor("--teto-usd") : 8;
  const limite = Number.isFinite(valor("--limite")) ? valor("--limite") : undefined;
  const nichoArg = texto("--nicho");
  if (nichoArg && !(IDS_NICHO as readonly string[]).includes(nichoArg)) throw new Error(`nicho desconhecido: ${nichoArg}`);
  const nicho = (nichoArg as Nicho | undefined) ?? null;
  const seco = args.includes("--dry-run");
  const agora = new Date();

  const colunas = "id, fonte, nicho, usuario, media_type, media_product_type, legenda, media_url, thumbnail_url, filhos_urls, curtidas, comentarios, visualizacoes, multiplo, seguidores_na_leitura, publicado_em, lido_em";
  const virais = await todas<PostPendente>("nicho_posts", colunas, { eq: ["viral", true] });
  const linhas = await todas<Omit<AnaliseGuardada, "video"> & { post_id: string; nicho: Nicho; serve_de_modelo: boolean | null; video: unknown; receita: { laminas?: unknown[] } | null }>(
    "nicho_analises", "post_id, nicho, status, tentativas, erro, versao, serve_de_modelo, video, evidencia, receita",
  );
  // R13: a evidência e as lâminas da receita dizem se o carrossel relido com todas as lâminas volta (precisaReanaliseLaminas).
  const analises = new Map(linhas.map(({ receita, ...a }) => [a.post_id, {
    ...a, video: a.video != null, modelo: a.status === "ok" && a.serve_de_modelo === true, receita_laminas: Array.isArray(receita?.laminas) ? receita.laminas.length : null,
  }]));
  const modelos: Partial<Record<Nicho, number>> = {};
  for (const a of linhas) if (a.status === "ok" && a.serve_de_modelo) modelos[a.nicho] = (modelos[a.nicho] ?? 0) + 1;
  const fila = filaDaReanalise(virais, analises, modelos, { nicho, limite });

  // O retrato da fila: grupo, nicho, links vencidos e o custo.
  const grupo = (p: PostPendente) => {
    const a = analises.get(p.id);
    return !a || a.status !== "ok" ? "sem_analise" : precisaReanaliseLaminas(p, a) ? "laminas" : a.modelo ? "modelo" : "outra";
  };
  const vencidos = fila.filter((p) => linkVencido(urlsDoPost(p)[0], agora));
  const porNicho: Record<string, { modelo: number; laminas: number; sem_analise: number; outra: number; vencidos: number; modelos_hoje: number }> = {};
  for (const p of fila) {
    const n = (porNicho[p.nicho] ??= { modelo: 0, laminas: 0, sem_analise: 0, outra: 0, vencidos: 0, modelos_hoje: modelos[p.nicho] ?? 0 });
    n[grupo(p)]++;
    if (linkVencido(urlsDoPost(p)[0], agora)) n.vencidos++;
  }
  const prontos = fila.filter((p) => !linkVencido(urlsDoPost(p)[0], agora));
  const reserva = custoEstimadoDaFila(prontos, { videoPeloGemini: true });
  const medido = await custoMedidoPorAnalise();
  const contagem = { modelo: 0, laminas: 0, sem_analise: 0, outra: 0 };
  for (const p of fila) contagem[grupo(p)]++;
  console.log(`Virais: ${virais.length}. Análises: ${linhas.length}. Versão atual: ${VERSAO_ANALISE}. Na fila: ${fila.length} (modelos ${contagem.modelo}, carrosséis com as lâminas relidas ${contagem.laminas}, sem análise ok ${contagem.sem_analise}, outras de versão antiga ${contagem.outra}); link vencido (esperam a recoleta): ${vencidos.length}.`);
  console.table(Object.entries(porNicho).map(([n, x]) => ({ nicho: n, ...x })));
  console.log(`Reserva do teto pelas estimativas (${prontos.length} com link no prazo): ${usd(reserva)}.`);
  if (medido) {
    const porAnalise = medido.medio * FATOR_RECEITA;
    console.log(`Pelo custo medido (média ${usd(medido.medio, 4)} em ${medido.chamadas} chamadas do radar no livro, +${Math.round((FATOR_RECEITA - 1) * 100)}% pela receita): ${usd(porAnalise * prontos.length)} (${usd(porAnalise, 4)} por análise).`);
  }
  console.log(`Teto desta execução: ${usd(teto)}.`);
  if (seco) return;

  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) throw new Error("GEMINI_API_KEY ausente: a reanálise é pelo Gemini.");
  const gemini = { chave, modelo: process.env.GEMINI_MODEL_RADAR?.trim() || MODELO_IMAGEM_PADRAO };
  const banco = repositorioAnaliseSupabase();
  const total = { analisados: 0, falhas: 0, aguardando_recoleta: 0, pulados_por_teto: 0, custo_usd: 0 };
  let gasto = 0;
  for (let i = 0; i < fila.length; i += PEDACO) {
    const pedaco = fila.slice(i, i + PEDACO);
    // A fila é nossa e o gasto que conta é o desta execução (o teto do dia do cron fica de fora).
    const repo: RepositorioAnalise = { ...banco, pendentes: async () => pedaco, custoDesde: async () => gasto };
    const r = await analisarViraisPendentes({ llm: provedorConfigurado("rapido"), repositorio: repo, limite: pedaco.length, fonteImagem: gemini, fonteVideo: gemini, teto, agora });
    if (r.sem_ia) throw new Error("Sem IA com visão para o reserva (Haiku).");
    total.analisados += r.analisados;
    total.falhas += r.falhas;
    total.aguardando_recoleta += r.aguardando_recoleta ?? 0;
    total.pulados_por_teto += r.pulados_por_teto;
    total.custo_usd += r.custo_usd;
    gasto += r.custo_usd;
    if (r.pulados_por_teto) {
      total.pulados_por_teto += Math.max(0, fila.length - i - PEDACO);
      break;
    }
  }
  const tentadas = total.analisados + total.falhas;
  console.log({ ...total, custo_usd: Math.round(total.custo_usd * 10000) / 10000, custo_medio_usd: tentadas ? Math.round((total.custo_usd / tentadas) * 10000) / 10000 : 0 });
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
