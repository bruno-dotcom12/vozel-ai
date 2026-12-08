// Rodada 14 (auditoria independente, achado 6; método do Zero-Lero): calibra o detector de marcas de IA
// (src/lib/qualidade/marcas-ia.ts) contra texto HUMANO real em português. Cada padrão de voz ganha a taxa humana
// (ocorrências por 100 palavras) medida no corpus de CALIBRAÇÃO; o detector só marca acima de 3x essa taxa. O corpus de
// TESTE (a outra metade) mede o falso positivo; a amostra r13 (as 20 peças que o Bruno comentou) mede se o detector
// continua pegando as marcas.
//
// Corpus humano: as legendas dos virais do radar (nicho_posts, idioma pt, fonte Meta; leitura pela service role, só
// SELECT), guardadas em data/qualidade/r14/corpus-humano.json, e as peças com nota 7 ou mais do Bruno
// (data/qualidade/notas-bruno-r8b.json). A divisão calibração/teste é pelo hash do id (estável).
//
//   npx tsx --env-file=.env.local scripts/r14-calibrar-marcas.ts --do-banco   (relê as legendas do radar)
//   npx tsx scripts/r14-calibrar-marcas.ts [--gravar]                          (mede; --gravar reescreve a tabela)
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { FORMAS_DA_MARCA, MARCAS_DE_VOZ, marcasDaPeca, ocorrenciasDaPeca, TAXA_HUMANA, type AchadoIa, type PecaParaMarcas } from "../src/lib/qualidade/marcas-ia";

const ARQ_CORPUS = path.resolve("data/qualidade/r14/corpus-humano.json");
const ARQ_RELATORIO = path.resolve("data/qualidade/r14/calibracao-marcas.json");
const ARQ_TABELA = path.resolve("src/lib/qualidade/marcas-calibracao.ts");
const args = process.argv.slice(2);

export interface LegendaHumana {
  id: string;
  nicho: string;
  legenda: string;
}
export interface CorpusHumano {
  descricao: string;
  lido_em: string;
  legendas: LegendaHumana[];
}

/** Metade estável pelo hash do id: "calibracao" ou "teste". */
export const metade = (id: string) => (createHash("sha1").update(id).digest()[0] % 2 === 0 ? "calibracao" : "teste");

async function doBanco(): Promise<CorpusHumano> {
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const legendas: LegendaHumana[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await c.from("nicho_posts").select("id, nicho, legenda").eq("viral", true).eq("idioma", "pt").eq("fonte", "meta-business-discovery").order("id").range(de, de + 999);
    if (error) throw new Error(`nicho_posts: ${error.code ?? error.message}`);
    legendas.push(...((data ?? []) as LegendaHumana[]).filter((x) => x.legenda.trim().split(/\s+/).length >= 8));
    if (!data || data.length < 1000) break;
  }
  return { descricao: "Legendas dos virais do radar em português (texto humano), para calibrar o detector de marcas de IA.", lido_em: new Date().toISOString(), legendas };
}

type Item = {
  tipo: string;
  post?: { gancho: string; slides: { titulo: string; texto: string }[]; legenda: string; hashtags?: string[] };
  roteiro?: { gancho: string; cenas: { fala: string }[]; legenda: string; chamada_final: string };
  arte?: { post?: { template?: string } };
};
export const pecaDoItem = (it: Item): PecaParaMarcas =>
  it.roteiro
    ? { tipo: "roteiro", gancho: it.roteiro.gancho, laminas: it.roteiro.cenas.map((c) => ({ texto: c.fala })), legenda: it.roteiro.legenda, chamada_final: it.roteiro.chamada_final }
    : { gancho: it.post!.gancho, laminas: it.post!.slides, legenda: it.post!.legenda, template: it.arte?.post?.template, hashtags: it.post!.hashtags };

/** As peças que o Bruno avaliou bem (nota 7 ou mais), uma vez cada. */
function boasDoBruno(): { id: string; peca: PecaParaMarcas }[] {
  const notas = JSON.parse(readFileSync("data/qualidade/notas-bruno-r8b.json", "utf8")) as { nota: number; item_id: string; item: Item }[];
  const vistos = new Set<string>();
  return notas.filter((n) => n.nota >= 7 && !vistos.has(n.item_id) && vistos.add(n.item_id)).map((n) => ({ id: n.item_id, peca: pecaDoItem(n.item) }));
}

const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const palavrasDaPeca = (p: PecaParaMarcas) => palavras([p.gancho, ...(p.laminas ?? []).flatMap((l) => [l.titulo, l.texto]), p.legenda, p.chamada_final].filter(Boolean).join(" "));
/** As chaves da tabela: cada padrão de voz e cada forma dele que tem taxa própria. */
const VOZ: string[] = MARCAS_DE_VOZ.flatMap((m) => [m, ...(FORMAS_DA_MARCA[m] ?? []).map((f) => `${m}:${f}`)]);
/** As chaves de um achado: o padrão e, se houver, a forma. */
const chaves = (a: AchadoIa) => [a.marca, ...(a.forma ? [`${a.marca}:${a.forma}`] : [])].filter((k) => VOZ.includes(k));

/** Taxa por 100 palavras de cada padrão de voz (ocorrências distintas por peça) num conjunto de peças. */
function taxas(pecas: PecaParaMarcas[]): Record<string, { ocorrencias: number; pecas: number; por_100: number }> {
  const total = pecas.reduce((s, p) => s + palavrasDaPeca(p), 0);
  const out: Record<string, { ocorrencias: number; pecas: number; por_100: number }> = {};
  for (const k of VOZ) out[k] = { ocorrencias: 0, pecas: 0, por_100: 0 };
  for (const p of pecas) {
    const por = new Map<string, Set<string>>();
    for (const a of ocorrenciasDaPeca(p)) {
      for (const k of chaves(a)) por.set(k, (por.get(k) ?? new Set()).add(a.trecho.toLowerCase()));
    }
    for (const [k, xs] of por) {
      out[k].ocorrencias += xs.size;
      out[k].pecas++;
    }
  }
  for (const k of VOZ) out[k].por_100 = Math.round((out[k].ocorrencias / Math.max(1, total)) * 100 * 10000) / 10000;
  return out;
}

/** Quantas peças saem com pelo menos uma marca de voz (e com qualquer marca), e as marcas que mais aparecem. */
function marcadas(pecas: PecaParaMarcas[]) {
  let voz = 0;
  let qualquer = 0;
  const por: Record<string, number> = {};
  for (const p of pecas) {
    const ms = new Set(marcasDaPeca(p).map((m) => m.marca));
    if (ms.size) qualquer++;
    if ([...ms].some((m) => (MARCAS_DE_VOZ as string[]).includes(m))) voz++;
    for (const m of ms) por[m] = (por[m] ?? 0) + 1;
  }
  const pct = (n: number) => Math.round((n / Math.max(1, pecas.length)) * 1000) / 10;
  return { pecas: pecas.length, com_marca_de_voz: voz, pct_voz: pct(voz), com_qualquer_marca: qualquer, pct_qualquer: pct(qualquer), por_marca: Object.fromEntries(Object.entries(por).sort((a, b) => b[1] - a[1])) };
}

async function main() {
  if (args.includes("--do-banco") || !existsSync(ARQ_CORPUS)) {
    const corpus = await doBanco();
    writeFileSync(ARQ_CORPUS, `${JSON.stringify(corpus, null, 1)}\n`);
    console.log(`corpus: ${corpus.legendas.length} legendas em português`);
  }
  const corpus = JSON.parse(readFileSync(ARQ_CORPUS, "utf8")) as CorpusHumano;
  const legenda = (x: LegendaHumana): PecaParaMarcas => ({ legenda: x.legenda });
  const boas = boasDoBruno();
  const calibracao = [...corpus.legendas.filter((x) => metade(x.id) === "calibracao").map(legenda), ...boas.filter((x) => metade(x.id) === "calibracao").map((x) => x.peca)];
  const testeRadar = corpus.legendas.filter((x) => metade(x.id) === "teste").map(legenda);
  const testeBruno = boas.filter((x) => metade(x.id) === "teste").map((x) => x.peca);
  const r13 = (JSON.parse(readFileSync("data/qualidade/r13/amostra-notas-r13.json", "utf8")) as { itens: Item[] }).itens.map(pecaDoItem);

  const medidas = taxas(calibracao);
  if (args.includes("--gravar")) {
    const linhas = VOZ.map((k) => `  ${/^[a-z]+$/.test(k) ? k : `"${k}"`}: ${medidas[k].por_100},`).join("\n");
    void TAXA_HUMANA;
    writeFileSync(
      ARQ_TABELA,
      `// Gerado por scripts/r14-calibrar-marcas.ts (--gravar). Não edite à mão: rode o script de novo.\n// Ocorrências por 100 palavras de cada padrão de VOZ no corpus humano de calibração (legendas dos virais do radar em\n// português e peças com nota 7 ou mais do Bruno, metade de cada). Relatório: data/qualidade/r14/calibracao-marcas.json.\nexport const TAXA_HUMANA_CALIBRADA = {\n${linhas}\n} as const;\n`,
    );
    console.log("tabela gravada: rode de novo (sem --gravar) para medir com ela");
  }
  const relatorio = {
    gerado_em: new Date().toISOString(),
    metodo: "Zero-Lero: densidade contra a taxa humana; marca acima de 3x (taxa quase zero: 1 ocorrência; senão, no mínimo 2).",
    calibracao: { pecas: calibracao.length, palavras: calibracao.reduce((s, p) => s + palavrasDaPeca(p), 0), taxas: medidas },
    tabela_em_uso: TAXA_HUMANA,
    teste: {
      radar: marcadas(testeRadar),
      bruno_nota_7_ou_mais: marcadas(testeBruno),
      humano_total: marcadas([...testeRadar, ...testeBruno]),
    },
    r13: marcadas(r13),
  };
  writeFileSync(ARQ_RELATORIO, `${JSON.stringify(relatorio, null, 1)}\n`);
  console.log(JSON.stringify({ calibracao: medidas, teste: relatorio.teste, r13: relatorio.r13 }, null, 1));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
