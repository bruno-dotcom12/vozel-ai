// Rodada 15B: calibração do avaliador de 100 pontos com as 10 peças da auditoria (pedido da Prisma,
// docs/rodada-15b/pedido-prisma.md). Avalia cada peça duas vezes (estabilidade) e mostra a nota contra a ordem humana
// (melhores: erva, fitness, pets, imobiliário, Cobra Fácil print; piores: agência, Conciliaí carrossel, Vânia).
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15b-avaliador.ts --so-codigo
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15b-avaliador.ts [--esforco low|medium] [--rodadas 2] [--saida nome]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15b-avaliador.ts --ganchos   (os 10 ganchos numa chamada)
//
// Saída em data/qualidade/r15b/avaliador/. Cada chamada paga vai para data/qualidade/r15b/gasto.json. Teto: US$ 4.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { EntradaAvaliacao, ResultadoAvaliacao, Arquetipo } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const FIXTURE = path.join(RAIZ, "src/lib/qualidade/avaliador/__fixtures__/auditoria-10.json");
const PASTA = path.join(RAIZ, "data/qualidade/r15b/avaliador");
const GASTO = path.join(RAIZ, "data/qualidade/r15b/gasto.json");
const TAREFA = "avaliador-prisma";
const TETO_USD = 4;

interface Item {
  id: string; rotulo: string; marca: string; nicho: string; formato: string;
  ordem_humana: "melhor" | "meio" | "pior";
  entrada: EntradaAvaliacao;
  post?: PostGerado;
  roteiro?: RoteiroVideo;
  arquetipo?: Arquetipo;
}
interface Gasto { tarefa: string; provedor: string; modelo: string; dolares: number; em: string }

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const arg = (nome: string) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

function gastoAte(): number {
  if (!existsSync(GASTO)) return 0;
  return ler<Gasto[]>(GASTO).filter((g) => g.tarefa.startsWith(TAREFA)).reduce((s, g) => s + g.dolares, 0);
}
function anotar(rotulo: string, modelo: string, dolares: number) {
  const lista = existsSync(GASTO) ? ler<Gasto[]>(GASTO) : [];
  lista.push({ tarefa: `${TAREFA}:${rotulo}`, provedor: "anthropic", modelo, dolares: +dolares.toFixed(5), em: new Date().toISOString() });
  writeFileSync(GASTO, JSON.stringify(lista, null, 1));
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1)).replace(".", ",");

async function main() {
  const soCodigo = process.argv.includes("--so-codigo");
  const esforco = arg("--esforco") ?? "low";
  const rodadas = soCodigo ? 1 : Number(arg("--rodadas") ?? 2);
  process.env.AVALIADOR_ESFORCO = esforco;
  const { avaliarObjetivo, avaliarPost, postDoRoteiro } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/subjetivo");

  const itens = ler<{ itens: Item[] }>(FIXTURE).itens;
  if (process.argv.includes("--ganchos")) return ganchos(itens);
  const resultados: { item: Item; r: ResultadoAvaliacao[] }[] = [];
  for (const item of itens) {
    const post = item.post ?? { ...postDoRoteiro(item.roteiro!), arquetipo: item.arquetipo };
    const r: ResultadoAvaliacao[] = [];
    for (let k = 0; k < rodadas; k++) {
      if (soCodigo) {
        r.push(avaliarObjetivo(post, { ...item.entrada, so_codigo: true }));
        continue;
      }
      if (gastoAte() >= TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} atingido.`);
      const x = await avaliarPost(post, { ...item.entrada, so_codigo: false });
      if (!x.dolares) throw new Error(`O modelo não respondeu para ${item.rotulo} (ficou só o código).`);
      anotar(`calibracao:${esforco}:${item.id}:${k + 1}`, MODELO_AVALIADOR, x.dolares);
      r.push(x);
      console.error(`${item.rotulo} rodada ${k + 1}: ${x.nota}${x.zerado ? " (zerado)" : ""}  US$ ${x.dolares.toFixed(4)}`);
    }
    resultados.push({ item, r });
  }

  // Tabela: nota (média das rodadas) x ordem humana. Zerado entra com a nota sem o zero entre parênteses.
  const linhas = resultados.map(({ item, r }) => {
    const semZero = r.map((x) => Object.values(x.criterios).reduce((s, v) => s + v, 0));
    const media = semZero.reduce((s, v) => s + v, 0) / semZero.length;
    const dif = semZero.length > 1 ? Math.max(...semZero) - Math.min(...semZero) : 0;
    return { item, r, semZero, media, dif, zerado: r.some((x) => x.zerado) };
  });
  linhas.sort((a, b) => b.media - a.media);
  const crit = ["gancho", "compartilhavel", "utilidade", "historia", "imagem", "voz", "chamada"] as const;
  const md: string[] = [
    `| # | Peça | Ordem humana | ${soCodigo ? "Nota" : rodadas > 1 ? "Rodadas" : "Nota"} | Média | Dif. | ${crit.map((c) => c.slice(0, 4)).join(" | ")} | Zera |`,
    `|---|---|---|---|---|---|${crit.map(() => "---").join("|")}|---|`,
  ];
  for (const [i, l] of linhas.entries()) {
    const mediaCrit = (c: (typeof crit)[number]) => fmt(l.r.reduce((s, x) => s + x.criterios[c], 0) / l.r.length);
    md.push(`| ${i + 1} | ${l.item.rotulo} | ${l.item.ordem_humana} | ${l.semZero.join(" / ")} | ${fmt(l.media)} | ${l.dif} | ${crit.map(mediaCrit).join(" | ")} | ${l.zerado ? "sim" : ""} |`);
  }
  const melhores = linhas.filter((l) => l.item.ordem_humana === "melhor");
  const piores = linhas.filter((l) => l.item.ordem_humana === "pior");
  const pares = melhores.flatMap((m) => piores.map((p) => m.media > p.media));
  const separados = Math.min(...melhores.map((l) => l.media)) > Math.max(...piores.map((l) => l.media));
  const resumo = [
    `Pares melhor x pior na ordem certa: ${pares.filter(Boolean).length} de ${pares.length}.`,
    `Todas as melhores acima de todas as piores: ${separados ? "sim" : "não"}.`,
    ...(rodadas > 1 ? [`Diferença entre rodadas: média ${fmt(linhas.reduce((s, l) => s + l.dif, 0) / linhas.length)}, máxima ${Math.max(...linhas.map((l) => l.dif))}.`] : []),
    ...(soCodigo ? [] : [`Custo: US$ ${resultados.flatMap((x) => x.r).reduce((s, x) => s + x.dolares, 0).toFixed(3)} (${MODELO_AVALIADOR}, esforço ${esforco}).`]),
  ];
  console.log([...md, "", ...resumo].join("\n"));

  mkdirSync(PASTA, { recursive: true });
  const nome = arg("--saida") ?? (soCodigo ? "so-codigo" : `calibracao-${esforco}`);
  writeFileSync(
    path.join(PASTA, `${nome}.json`),
    JSON.stringify({ em: new Date().toISOString(), modelo: soCodigo ? null : MODELO_AVALIADOR, esforco: soCodigo ? null : esforco, resumo, tabela: md, pecas: resultados.map(({ item, r }) => ({ id: item.id, rotulo: item.rotulo, ordem_humana: item.ordem_humana, rodadas: r })) }, null, 1),
  );
}

/** Passo 2 do ciclo: os ganchos das 10 peças numa chamada só (avaliarGanchos), contra a ordem humana. */
async function ganchos(itens: Item[]) {
  const { avaliarGanchos, postDoRoteiro } = await import("@/lib/qualidade/avaliador");
  const { textoDoGancho, formatoDoGancho } = await import("@/lib/qualidade/avaliador/objetivo");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/subjetivo");
  if (gastoAte() >= TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} atingido.`);
  const lista = itens.map((item) => {
    const post = item.post ?? { ...postDoRoteiro(item.roteiro!), arquetipo: item.arquetipo };
    return { texto: textoDoGancho(post), arquetipo: (post.arquetipo ?? "historia") as Arquetipo, formato: formatoDoGancho(post) };
  });
  const { medirCusto } = await import("@/lib/llm/medidor");
  const t0 = Date.now();
  // A nota de gancho não traz o custo (NotaGancho): o medidor soma as linhas de uso da chamada.
  const { valor: notas, dolares } = await medirCusto(() =>
    avaliarGanchos(lista, { ...itens[0].entrada, nicho: "vários (um gancho de cada marca)", objetivo: null, regionalismo: null, so_codigo: false }),
  );
  const ms = Date.now() - t0;
  if (!dolares) throw new Error("O modelo não respondeu (ficou só o código).");
  anotar("ganchos", MODELO_AVALIADOR, dolares);
  const linhas = notas.map((n, i) => ({ n, item: itens[i] })).sort((a, b) => b.n.nota - a.n.nota);
  const md = ["| Gancho | Peça | Ordem humana | Nota (0-25) | Motivos |", "|---|---|---|---|---|", ...linhas.map((l) => `| ${l.n.texto.replace(/\n/g, " / ")} | ${l.item.rotulo} | ${l.item.ordem_humana} | ${l.n.nota} | ${l.n.motivos.join(" ")} |`)];
  console.log(md.join("\n"));
  console.log(`\nUma chamada, ${(ms / 1000).toFixed(1)} s, US$ ${dolares.toFixed(4)}.`);
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(path.join(PASTA, "ganchos.json"), JSON.stringify({ em: new Date().toISOString(), modelo: MODELO_AVALIADOR, ms, dolares, tabela: md, notas }, null, 1));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
