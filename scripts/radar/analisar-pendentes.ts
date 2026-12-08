// Rodada 10 (Lente, C2): analisa com o Gemini os virais já guardados que ainda não têm análise ok (inclui os que
// falharam 3 vezes; fora a falha definitiva), nichos com menos modelos primeiro, e no fim a reanálise das versões
// antigas. Teto pelo livro de custos: soma de custos_ia com a tarefa "prova:r10-radar" (padrão US$ 5). Link de mídia
// vencido não baixa nem gasta tentativa: a coleta do cron pede a mídia de novo (precisaMidiaNova). Nunca chama a Graph
// API. Mesma análise do cron (analisarViraisPendentes): Gemini nas imagens e nos Reels; se o Gemini falhar, o Haiku.
//
//   npx tsx --env-file=.env.local scripts/radar/analisar-pendentes.ts [--limite 10] [--teto 5] [--sem-reanalise] [--seco]
//   npx tsx --env-file=.env.local scripts/radar/analisar-pendentes.ts --cron [nicho] [--limite 60]   (a fila do cron)
import { provedorConfigurado } from "../../src/lib/llm";
import { definirGravadorDoLivro } from "../../src/lib/llm/livro";
import { analisarViraisPendentes, custoDoDiaAnalises, MODELO_IMAGEM_PADRAO, type PostPendente, type RepositorioAnalise } from "../../src/lib/radar/analise";
import { clienteRadar, repositorioAnaliseSupabase } from "../../src/lib/radar/analise-banco";
import { filaDoLote, type AnaliseGuardada } from "../../src/lib/radar/analise-lote";
import { IDS_NICHO, type Nicho } from "../../src/lib/types";

const TAREFA = "prova:r10-radar";
/** O cron analisa até 200 por vez; o lote vai em pedaços do mesmo tamanho. */
const PEDACO = 200;

const args = process.argv.slice(2);
const valor = (nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? Number(args[i + 1]) : NaN;
};

async function todas<T>(tabela: string, colunas: string, igual?: [coluna: string, valor: string | boolean]): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    let q = clienteRadar().from(tabela).select(colunas).range(de, de + 999);
    if (igual) q = q.eq(igual[0], igual[1]);
    const { data, error } = await q;
    if (error) throw new Error(`${tabela}: ${error.code ?? error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function gastoDaProva(): Promise<number> {
  const linhas = await todas<{ usd: unknown }>("custos_ia", "usd", ["tarefa", TAREFA]);
  return linhas.reduce((s, r) => s + (Number(r.usd) || 0), 0);
}

async function filaDoCron() {
  const nicho = (args.find((a) => (IDS_NICHO as readonly string[]).includes(a)) as Nicho | undefined) ?? null;
  const limite = Number.isFinite(valor("--limite")) ? valor("--limite") : 60;
  console.log("Antes:", await custoDoDiaAnalises());
  console.log(await analisarViraisPendentes({ nicho, limite }));
  console.log("Depois:", await custoDoDiaAnalises());
}

async function lote() {
  const teto = Number.isFinite(valor("--teto")) ? valor("--teto") : 5;
  const limite = Number.isFinite(valor("--limite")) ? valor("--limite") : Infinity;
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) throw new Error("GEMINI_API_KEY ausente: o lote é pelo Gemini.");
  const gemini = { chave, modelo: process.env.GEMINI_MODEL_RADAR?.trim() || MODELO_IMAGEM_PADRAO };

  // Toda chamada de IA deste script vai para o livro como prova:r10-radar (e não prova:analisar-pendentes).
  definirGravadorDoLivro(async (linhas) => {
    const { error } = await clienteRadar().rpc("registrar_custos_ia", { p_itens: linhas.map((l) => ({ ...l, tarefa: TAREFA })) });
    if (error) throw new Error(error.code ?? "rpc");
  });

  const colunas = "id, nicho, usuario, media_type, media_product_type, legenda, media_url, thumbnail_url, filhos_urls, curtidas, comentarios, visualizacoes, multiplo, seguidores_na_leitura";
  const virais = await todas<PostPendente>("nicho_posts", colunas, ["viral", true]);
  const linhas = await todas<AnaliseGuardada & { post_id: string; nicho: Nicho; serve_de_modelo: boolean | null; receita: { laminas?: unknown[] } | null }>(
    "nicho_analises", "post_id, nicho, status, tentativas, erro, versao, serve_de_modelo, evidencia, receita",
  );
  // R13: modelo, evidência e lâminas da receita para a reanálise dos carrosséis relidos (precisaReanaliseLaminas).
  const analises = new Map(linhas.map(({ receita, ...a }) => [a.post_id, {
    ...a, modelo: a.status === "ok" && a.serve_de_modelo === true, receita_laminas: Array.isArray(receita?.laminas) ? receita.laminas.length : null,
  }]));
  const modelos: Partial<Record<Nicho, number>> = {};
  for (const a of linhas) if (a.status === "ok" && a.serve_de_modelo) modelos[a.nicho] = (modelos[a.nicho] ?? 0) + 1;
  const fila = filaDoLote(virais, analises, modelos, { reanalisar: !args.includes("--sem-reanalise") }).slice(0, limite);

  let gasto = await gastoDaProva();
  console.log(`Virais: ${virais.length}. Análises: ${linhas.length}. Na fila: ${fila.length}. Gasto da prova até agora: US$ ${gasto.toFixed(4)} de ${teto}.`);
  const porNicho: Record<string, number> = {};
  for (const p of fila) porNicho[p.nicho] = (porNicho[p.nicho] ?? 0) + 1;
  console.log("Fila por nicho (na ordem):", porNicho);
  if (args.includes("--seco")) return;

  // A fila do cron (mesmas regras de análise, gravação e miniatura), com a nossa fila e o teto da prova.
  process.env.RADAR_ANALISE_TETO_DIA_USD = String(teto);
  const banco = repositorioAnaliseSupabase();
  const total = { analisados: 0, falhas: 0, aguardando_recoleta: 0, pulados_por_teto: 0, custo_usd: 0 };
  for (let i = 0; i < fila.length; i += PEDACO) {
    const pedaco = fila.slice(i, i + PEDACO);
    const repo: RepositorioAnalise = { ...banco, pendentes: async () => pedaco, custoDesde: async () => gasto };
    const r = await analisarViraisPendentes({ llm: provedorConfigurado("rapido"), repositorio: repo, limite: pedaco.length, fonteImagem: gemini, fonteVideo: gemini });
    if (r.sem_ia) throw new Error("Sem IA com visão para o reserva (Haiku).");
    total.analisados += r.analisados;
    total.falhas += r.falhas;
    total.aguardando_recoleta += r.aguardando_recoleta ?? 0;
    total.pulados_por_teto += r.pulados_por_teto;
    total.custo_usd += r.custo_usd;
    gasto += r.custo_usd;
    if (r.pulados_por_teto) break;
  }
  const tentadas = total.analisados + total.falhas;
  console.log({ ...total, custo_usd: Math.round(total.custo_usd * 10000) / 10000, custo_medio_usd: tentadas ? Math.round((total.custo_usd / tentadas) * 10000) / 10000 : 0, gasto_da_prova_usd: Math.round(gasto * 10000) / 10000 });
}

(args.includes("--cron") ? filaDoCron() : lote()).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
