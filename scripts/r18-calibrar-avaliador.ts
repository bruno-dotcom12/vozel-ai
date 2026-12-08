// Rodada 18, Fase 2 (Prisma, parte 1): a calibração do avaliador no gabarito das notas do Bruno. Mede, em lote (8 posts por chamada,
// as 8 perguntas de uma vez), se K1, K2, K4, K5, H11, V1, V3 e V5 e os portões texto_confuso e voz_ia separam o que ele pôs em
// postaria do que pôs em jogaria; antes ("hoje": a redação de produção) e depois ("impede": a redação por princípio). O treino
// escolhe a regra do portão; o teste só confirma, uma vez.
//
//   npx tsx --tsconfig tsconfig.json scripts/r18-calibrar-avaliador.ts --plano
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r18-calibrar-avaliador.ts --rodar <conjunto> <variante>
//   npx tsx --tsconfig tsconfig.json scripts/r18-calibrar-avaliador.ts --analisar [--conjuntos treino,teste]
//
// Conjuntos: treino (5 postaria e 20 jogaria do motor), teste (6 e 24), r16 (as 15 peças da R16, baldes inferidos) e gente (posts reais
// do Instagram que ele aprovou). Gasto anotado como "prisma:calibracao:<conjunto>:<variante>:<lote>".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { ARQUIVO_DO_GABARITO, carregarGabarito, type NotaDoGabarito } from "@/lib/regras-motor/gabarito";
import { PERGUNTAS } from "@/lib/qualidade/avaliador/perguntas";
import { RUBRICA } from "@/lib/qualidade/avaliador/subjetivo";
import {
  abreTextoConfuso,
  abreVozIa,
  DUVIDA_CALIBRADA,
  DUVIDA_DE_HOJE,
  PERGUNTAS_MEDIDAS,
  REGRAS_TEXTO_CONFUSO,
  REGRAS_VOZ_IA,
  RUIM_SE_SIM_MEDIDAS,
  TEXTO_CALIBRADO,
  type RegraTextoConfuso,
  type RegraVozIa,
  type RespostasDoPost,
  type Variante,
} from "@/lib/qualidade/avaliador/calibracao";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r18/calibracao");
const POSTS_POR_CHAMADA = 8;
/** O teto desta fase (US$ 1,80, o pedido) sobre o que a Prisma já tinha gasto na Fase 1 (US$ 0,4257); e o da parte 1 (~US$ 0,50, com folga). */
const GASTO_ANTES_DA_FASE = 0.4257;
const TETO_DA_FASE = 1.8;
const TETO_DA_CALIBRACAO = 0.70;
const RESERVA_LOTE = 0.03;
const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);

export type Conjunto = "treino" | "teste" | "r16" | "gente";
export const CONJUNTOS: Conjunto[] = ["treino", "teste", "r16", "gente"];

/** Número fixo por texto (o mesmo de validar.ts): a amostra é sempre a mesma. */
function mistura(t: string): number {
  let h = 2166136261;
  for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}
const porMistura = (xs: NotaDoGabarito[]) => [...xs].sort((a, b) => mistura(a.id) - mistura(b.id));

export interface Item { id: string; post_id: string; balde: NotaDoGabarito["balde"]; formato: string; parte: string; origem: string; texto: string }
const item = (n: NotaDoGabarito): Item => ({ id: n.id, post_id: n.post_id, balde: n.balde, formato: n.formato, parte: n.parte, origem: n.origem_post, texto: n.texto });

/** Os jogaria da amostra: metade carrossel (o formato dos aprovados) e metade dos outros, na ordem misturada. */
function jogaria(xs: NotaDoGabarito[], n: number): NotaDoGabarito[] {
  const c = porMistura(xs.filter((x) => x.formato === "carrossel"));
  const o = porMistura(xs.filter((x) => x.formato !== "carrossel"));
  return [...c.slice(0, Math.ceil(n / 2)), ...o.slice(0, Math.floor(n / 2))];
}

export function conjuntoDe(nome: Conjunto, gabarito: NotaDoGabarito[]): Item[] {
  const ouroMotor = gabarito.filter((n) => n.ouro && n.origem_post === "motor" && (n.balde === "postaria" || n.balde === "jogaria"));
  const doConjunto = (parte: "treino" | "teste", njog: number) => {
    const xs = ouroMotor.filter((n) => n.parte === parte);
    return [...xs.filter((n) => n.balde === "postaria"), ...jogaria(xs.filter((n) => n.balde === "jogaria"), njog)];
  };
  if (nome === "treino") return porMistura(doConjunto("treino", 20)).map(item);
  if (nome === "teste") return porMistura(doConjunto("teste", 24)).map(item);
  if (nome === "gente") return porMistura(gabarito.filter((n) => n.ouro && n.origem_post === "instagram" && n.balde === "postaria")).slice(0, 12).map(item);
  // r16: as 15 peças; a do roteiro aparece duas vezes no gabarito (a leitura de texto e a v2), fica a primeira (postaria).
  const r16 = gabarito.filter((n) => /^r16-(texto|v2)-/.test(n.id)).sort((a, b) => Number(b.id.startsWith("r16-texto-")) - Number(a.id.startsWith("r16-texto-")));
  return [...new Map(r16.reverse().map((n) => [n.post_id, n])).values()].reverse().map(item);
}

// ---------- A chamada em lote ----------

export const SCHEMA = {
  type: "object",
  properties: { respostas: { type: "array", items: { type: "object", properties: { k: { type: "integer" }, id: { type: "string", enum: [...PERGUNTAS_MEDIDAS] }, r: { type: "string", enum: ["sim", "nao", "nao_sei"] }, motivo: { type: "string" } }, required: ["k", "id", "r", "motivo"], additionalProperties: false } } },
  required: ["respostas"],
  additionalProperties: false,
};

export function sistemaDa(v: Variante): string {
  const base = RUBRICA.split("## Perguntas")[0].trimEnd();
  const rubrica = v === "impede" ? base.replace(DUVIDA_DE_HOJE, DUVIDA_CALIBRADA) : base;
  return `${rubrica}

## Esta tarefa
Você vai responder um conjunto de perguntas de sim, nao ou nao_sei sobre cada post de uma lista. Cada post é independente: julgue um por vez, sem comparar com os outros. Leia só o texto (as lâminas ou falas e a legenda); a arte não está aqui, então não julgue a arte. Use nao_sei só quando o texto não deixa saber.`;
}

const textoDaPergunta = (id: string, v: Variante) => (v === "impede" && TEXTO_CALIBRADO[id]) || PERGUNTAS.find((p) => p.id === id)!.texto;

export const postsDoLote = (lote: readonly Item[]) => ["## Os posts", ...lote.flatMap((n, i) => [`### Post ${i + 1} (${n.formato})`, n.texto.trim(), ""])].join("\n").trimEnd();

export function perguntasDoLote(v: Variante, n: number): string {
  return [
    "## As perguntas",
    ...PERGUNTAS_MEDIDAS.map((id) => `- ${id}: ${textoDaPergunta(id, v)}${RUIM_SE_SIM_MEDIDAS.has(id) ? " (aqui o sim é o defeito: se for sim, cite entre aspas a frase do post)" : ""}`),
    "",
    `Responda cada pergunta para cada um dos ${n} posts acima, um por vez: ${n * PERGUNTAS_MEDIDAS.length} respostas.`,
    'Responda com o JSON: {"respostas": [{"k": 1, "id": "K1", "r": "sim" | "nao" | "nao_sei", "motivo": "..."}, ...]}, uma para cada par post e pergunta. Em "motivo": no nao de K1, K2, K4 e K5 e no sim de V1 e V5, cite entre aspas a frase exata do post; nas outras, até 15 palavras se a resposta for ruim; vazio se for boa.',
  ].join("\n");
}

export interface Guardado { balde: string; formato: string; parte: string; origem: string; r: Record<string, string>; motivo: Record<string, string> }
export type Arquivo = { conjunto: Conjunto; variante: Variante; dolares: number; posts: Record<string, Guardado> };

const arquivoDe = (c: Conjunto, v: Variante) => path.join(PASTA, `respostas-${c}-${v}.json`);
const lerArquivo = (c: Conjunto, v: Variante): Arquivo => (existsSync(arquivoDe(c, v)) ? (JSON.parse(readFileSync(arquivoDe(c, v), "utf8")) as Arquivo) : { conjunto: c, variante: v, dolares: 0, posts: {} });

async function rodar(c: Conjunto, v: Variante, gabarito: NotaDoGabarito[]) {
  const { chamarAvaliador, MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  mkdirSync(PASTA, { recursive: true });
  const arq = lerArquivo(c, v);
  const faltam = conjuntoDe(c, gabarito).filter((n) => !arq.posts[n.id]);
  const lotes: Item[][] = [];
  for (let i = 0; i < faltam.length; i += POSTS_POR_CHAMADA) lotes.push(faltam.slice(i, i + POSTS_POR_CHAMADA));
  console.log(`${c}/${v}: ${faltam.length} posts em ${lotes.length} lotes.`);
  let reserva = RESERVA_LOTE;
  for (const [i, lote] of lotes.entries()) {
    conferirTetoR18("prisma:calibracao", TETO_DA_CALIBRACAO, reserva);
    conferirTetoR18("prisma", GASTO_ANTES_DA_FASE + TETO_DA_FASE, reserva);
    const r = await chamarAvaliador(sistemaDa(v), [{ type: "text", text: postsDoLote(lote) }], [{ type: "text", text: perguntasDoLote(v, lote.length) }], SCHEMA, "calibracao-lote", 8000);
    reserva = Math.max(r.dolares * 1.1, 0.01);
    anotarR18(`prisma:calibracao:${c}:${v}:${i + 1}`, "anthropic", MODELO_AVALIADOR, r.dolares);
    arq.dolares = +(arq.dolares + r.dolares).toFixed(5);
    const dadas = (r.json as { respostas?: { k?: unknown; id?: unknown; r?: unknown; motivo?: unknown }[] })?.respostas ?? [];
    lote.forEach((n, j) => {
      const g: Guardado = { balde: n.balde, formato: n.formato, parte: n.parte, origem: n.origem, r: {}, motivo: {} };
      for (const x of dadas) {
        if (Number(x.k) !== j + 1 || typeof x.id !== "string") continue;
        g.r[x.id] = x.r === "sim" || x.r === "nao" ? x.r : "nao_sei";
        g.motivo[x.id] = typeof x.motivo === "string" ? x.motivo.trim() : "";
      }
      arq.posts[n.id] = g;
    });
    writeFileSync(arquivoDe(c, v), JSON.stringify(arq, null, 1));
    console.log(`  lote ${i + 1}/${lotes.length}: US$ ${r.dolares.toFixed(4)} (calibração até aqui US$ ${gastoR18("prisma:calibracao").toFixed(3)})`);
  }
}

// ---------- A análise ----------

const ruim = (id: string, r: string | undefined) => (RUIM_SE_SIM_MEDIDAS.has(id) ? r === "sim" : r === "nao");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

interface Linha { nome: string; postaria: [number, number]; jogaria: [number, number]; editaria?: [number, number] }
/** Acerto balanceado quando "ruim" (pergunta) ou "aberto" (portão) quer dizer jogaria. */
const balanceada = (l: Linha) => {
  const tpr = l.jogaria[1] ? l.jogaria[0] / l.jogaria[1] : NaN;
  const tnr = l.postaria[1] ? 1 - l.postaria[0] / l.postaria[1] : NaN;
  return (tpr + tnr) / 2;
};

function contar(arq: Arquivo, textos: Record<string, string>, ehMau: (id: string, g: Guardado, texto: string) => boolean | null): { postaria: [number, number]; jogaria: [number, number]; editaria: [number, number] } {
  const c = { postaria: [0, 0] as [number, number], jogaria: [0, 0] as [number, number], editaria: [0, 0] as [number, number] };
  for (const [id, g] of Object.entries(arq.posts)) {
    const mau = ehMau(id, g, textos[id] ?? "");
    if (mau === null) continue;
    const b = g.balde === "postaria" ? c.postaria : g.balde === "jogaria" ? c.jogaria : c.editaria;
    b[1]++;
    if (mau) b[0]++;
  }
  return c;
}

const doPost = (g: Guardado): RespostasDoPost => ({ r: g.r as RespostasDoPost["r"], motivo: g.motivo });

function analisar(gabarito: NotaDoGabarito[], conjuntos: Conjunto[]) {
  const textos: Record<string, string> = Object.fromEntries(gabarito.map((n) => [n.id, n.texto]));
  const saida: Record<string, unknown> = {};
  for (const c of conjuntos) {
    for (const v of ["hoje", "impede"] as Variante[]) {
      const motor = (c as string) === "motor";
      if (!motor && !existsSync(arquivoDe(c, v))) continue;
      if (motor && !(existsSync(arquivoDe("treino", v)) && existsSync(arquivoDe("teste", v)))) continue;
      // "motor": o treino e o teste juntos, para dar mais aprovados à conta (olhar isso só depois de o teste ser lido).
      const arq: Arquivo = motor ? { conjunto: "treino", variante: v, dolares: lerArquivo("treino", v).dolares + lerArquivo("teste", v).dolares, posts: { ...lerArquivo("treino", v).posts, ...lerArquivo("teste", v).posts } } : lerArquivo(c, v);
      const linhas: Linha[] = [];
      for (const id of PERGUNTAS_MEDIDAS) {
        const k = contar(arq, textos, (_i, g) => (g.r[id] === "sim" || g.r[id] === "nao" ? ruim(id, g.r[id]) : null));
        linhas.push({ nome: `pergunta ${id}`, ...k });
      }
      for (const regra of REGRAS_TEXTO_CONFUSO) linhas.push({ nome: `portão texto_confuso (${regra})`, ...contar(arq, textos, (i, g, t) => abreTextoConfuso(regra as RegraTextoConfuso, doPost(g), t)) });
      for (const regra of REGRAS_VOZ_IA) linhas.push({ nome: `portão voz_ia (${regra})`, ...contar(arq, textos, (i, g, t) => abreVozIa(regra as RegraVozIa, doPost(g), t)) });
      saida[`${c}/${v}`] = { dolares: arq.dolares, posts: Object.keys(arq.posts).length, linhas };
      console.log(`\n=== ${c} / ${v}  (${Object.keys(arq.posts).length} posts, US$ ${arq.dolares.toFixed(3)})`);
      console.log("pergunta/portão".padEnd(40), "postaria ruim".padEnd(15), "jogaria ruim".padEnd(15), "editaria ruim".padEnd(15), "BA");
      for (const l of linhas) {
        console.log(l.nome.padEnd(40), `${l.postaria[0]}/${l.postaria[1]} ${pct(...l.postaria)}`.padEnd(15), `${l.jogaria[0]}/${l.jogaria[1]} ${pct(...l.jogaria)}`.padEnd(15), `${(l as Linha).editaria ? `${(l as Linha).editaria![0]}/${(l as Linha).editaria![1]}` : "-"}`.padEnd(15), Number.isNaN(balanceada(l)) ? "-" : balanceada(l).toFixed(2));
      }
    }
  }
  writeFileSync(path.join(PASTA, "analise.json"), JSON.stringify(saida, null, 1));
}

async function main() {
  const gabarito = carregarGabarito(ARQUIVO_DO_GABARITO);
  if (!gabarito) throw new Error("Sem gabarito.");
  if (process.argv.includes("--plano")) {
    for (const c of CONJUNTOS) {
      const xs = conjuntoDe(c, gabarito);
      const por = (b: string) => xs.filter((x) => x.balde === b).length;
      console.log(`${c}: ${xs.length} posts (postaria ${por("postaria")}, editaria ${por("editaria")}, jogaria ${por("jogaria")}); lotes de ${POSTS_POR_CHAMADA}: ${Math.ceil(xs.length / POSTS_POR_CHAMADA)}; formatos ${JSON.stringify(Object.fromEntries([...new Set(xs.map((x) => x.formato))].map((f) => [f, xs.filter((x) => x.formato === f).length])))}`);
    }
    console.log(`Calibração gasta até agora: US$ ${gastoR18("prisma:calibracao").toFixed(3)} (teto ${TETO_DA_CALIBRACAO}); Prisma na fase: US$ ${(gastoR18("prisma") - GASTO_ANTES_DA_FASE).toFixed(3)} de ${TETO_DA_FASE}.`);
    return;
  }
  if (process.argv.includes("--rodar")) {
    const c = arg("--rodar") as Conjunto;
    const v = process.argv[process.argv.indexOf("--rodar") + 2] as Variante;
    if (!CONJUNTOS.includes(c) || (v !== "hoje" && v !== "impede")) throw new Error("Use --rodar <treino|teste|r16|gente> <hoje|impede>.");
    await rodar(c, v, gabarito);
    return;
  }
  if (process.argv.includes("--analisar")) {
    const cs = (arg("--conjuntos") ?? CONJUNTOS.join(",")).split(",") as Conjunto[];
    analisar(gabarito, cs);
    return;
  }
  console.log("Use --plano, --rodar <conjunto> <variante> ou --analisar.");
}

if (process.argv[1]?.endsWith("r18-calibrar-avaliador.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
