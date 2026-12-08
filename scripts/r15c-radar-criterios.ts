// Rodada 15C, Fase 2 (Ocre): os critérios R1 a R6 do radar (src/lib/radar/referencia.ts) nos 90 posts reais que o
// Bruno avaliou, conferidos com as frases dele. Código sempre; com --modelo, as mesmas perguntas que vão na leitura do
// DNA, ao Gemini Flash com as imagens guardadas (.radar-midia), com cache em data/qualidade/r15c/radar-referencia/.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-radar-criterios.ts            (só código)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-radar-criterios.ts --modelo   (código + modelo)
//
// Cada chamada paga vai para data/qualidade/r15b/gasto.json. Teto: US$ 0,50.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarGasto, gastoDaTarefa, perguntarReferencia } from "./r15c-referencia-modelo";
import { decidirReferencia, lerRespostaReferencia, sinaisDeReferencia, type CodigoRadar, type DecisaoReferencia, type EntradaReferencia, type RespostaReferencia, type SinaisReferencia } from "@/lib/radar/referencia";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15c/radar-referencia");
const CACHE = path.join(PASTA, "respostas.json");
const TAREFA = "radar-criterios-ocre";
const TETO_USD = 0.5;

interface Avaliacao { n: number; id: string; origem: string; repeticao?: boolean; usuario: string; nicho: string; formato: string; multiplo: number | null; balde: string | null; nota: number | null; frase: string | null }
interface Texto { id: string; formato: string; multiplo: number | null; legenda: string | null; laminas: string[] | null }
interface Ficha { id: string; tipo_de_conta?: string; serve_de_referencia?: boolean }
interface Dna { dna?: { laminas?: { imagem?: { quem?: string } }[]; exige?: string[] } | null }
interface Midia { id: string; arquivos: string[] }

const ler = <T>(p: string): T => JSON.parse(readFileSync(path.join(RAIZ, p), "utf8")) as T;
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O que as frases do Bruno dizem de cada critério (a verdade da conferência). */
const VERDADE: Record<Exclude<CodigoRadar, "R6"> | "R6", RegExp> = {
  R1: /pessoa famosa/,
  R2: /tempor/,
  R3: /historia de duas pessoas|apenas historia/,
  R4: /feito por ia|muito ia|cara de ia/,
  R6: /depende de fotos|mandar as fotos/,
};

const gastoAte = () => gastoDaTarefa(TAREFA);

interface Linha {
  n: number; usuario: string; frase: string; balde: string | null;
  sinais: SinaisReferencia; codigo: DecisaoReferencia; modelo: RespostaReferencia | null; final: DecisaoReferencia;
  verdade: Record<CodigoRadar, boolean>;
}

async function main() {
  const comModelo = process.argv.includes("--modelo");
  const avaliacoes = ler<{ avaliacoes: Avaliacao[] }>("data/referencias-bruno/avaliacoes-bruno.json").avaliacoes.filter((a) => a.origem === "instagram" && !a.repeticao);
  const textos = new Map(ler<{ textos: Texto[] }>("data/acervo/corpus.json").textos.map((t) => [t.id, t]));
  const fichas = new Map(ler<{ fichas: Ficha[] }>("data/acervo/fichas.json").fichas.map((f) => [f.id, f]));
  const dnas = ler<Record<string, Dna>>("data/radar/dna/indice.json");
  const indice = new Map(ler<Midia[]>(".radar-midia/indice.json").map((m) => [m.id, m]));
  mkdirSync(PASTA, { recursive: true });
  const cache: Record<string, unknown> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};

  const linhas: Linha[] = [];
  for (const a of avaliacoes) {
    const id = a.id.replace(/^ig-/, "");
    const t = textos.get(id);
    const f = fichas.get(id);
    if (!t || !f) continue;
    const dna = dnas[id]?.dna ?? null;
    const entrada: EntradaReferencia = {
      formato: t.formato,
      multiplo: t.multiplo,
      legenda: t.legenda,
      textosDaArte: t.laminas ?? [],
      quemNaImagem: (dna?.laminas ?? []).map((l) => l.imagem?.quem),
      tipoDeConta: f.tipo_de_conta,
      exige: dna?.exige ?? [],
    };
    const sinais = sinaisDeReferencia(entrada);
    if (comModelo && !(id in cache)) {
      if (gastoAte() >= TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} atingido.`);
      try {
        const r = await perguntarReferencia({ nicho: a.nicho, usuario: a.usuario, formato: t.formato, legenda: t.legenda, laminas: t.laminas }, indice.get(id)?.arquivos ?? []);
        anotarGasto(TAREFA, `#${a.n}`, r.dolares);
        cache[id] = r.bruto;
        writeFileSync(CACHE, JSON.stringify(cache, null, 1));
        process.stdout.write(".");
      } catch (e) {
        console.error(`\n#${a.n}: ${e instanceof Error ? e.message : e}`);
      }
    }
    const modelo = lerRespostaReferencia(cache[id]);
    const frase = semAcento(a.frase ?? "");
    linhas.push({
      n: a.n, usuario: a.usuario, frase: a.frase ?? "", balde: a.balde,
      sinais, codigo: decidirReferencia(sinais, null), modelo, final: decidirReferencia(sinais, modelo),
      verdade: Object.fromEntries(Object.entries(VERDADE).map(([c, re]) => [c, re.test(frase)])) as Record<CodigoRadar, boolean>,
    });
  }
  writeFileSync(path.join(PASTA, "linhas.json"), JSON.stringify(linhas, null, 1));
  console.log(`\n${linhas.length} posts reais, ${linhas.filter((l) => l.frase.trim()).length} com frase. Gasto desta tarefa: US$ ${gastoAte().toFixed(4)}.`);

  const tem = (d: DecisaoReferencia, c: CodigoRadar) => d.motivos.some((m) => m.codigo === c);
  const conferir = (rotulo: string, marcou: (l: Linha) => boolean, c: CodigoRadar) => {
    const comFrase = linhas.filter((l) => l.frase.trim());
    const tp = comFrase.filter((l) => marcou(l) && l.verdade[c]).map((l) => l.n);
    const fp = comFrase.filter((l) => marcou(l) && !l.verdade[c]).map((l) => l.n);
    const fn = comFrase.filter((l) => !marcou(l) && l.verdade[c]).map((l) => l.n);
    const semFrase = linhas.filter((l) => !l.frase.trim() && marcou(l)).map((l) => l.n);
    console.log(`${c} ${rotulo}: tira ${linhas.filter(marcou).length} de ${linhas.length} | acertos ${tp.length} [${tp}] | falsos positivos ${fp.length} [${fp}] | falsos negativos ${fn.length} [${fn}] | sem frase ${semFrase.length} [${semFrase}]`);
  };
  const gosta = (l: Linha) => l.balde === "postaria" || /^\s*(gosto|bom)/i.test(l.frase);
  for (const [rotulo, d] of [["só código", (l: Linha) => l.codigo], ["final", (l: Linha) => l.final]] as const) {
    const semTexto = linhas.filter((l) => !d(l).serve.texto);
    const semDesign = linhas.filter((l) => !d(l).serve.design);
    console.log(`${rotulo}: sem texto ${semTexto.length}, sem design ${semDesign.length}; aprovados pelo Bruno que perdem o texto: [${semTexto.filter(gosta).map((l) => l.n)}]; que perdem o design: [${semDesign.filter(gosta).map((l) => l.n)}]`);
  }
  for (const c of ["R1", "R2", "R3", "R4", "R6"] as CodigoRadar[]) {
    if (c === "R1") conferir("sinal do código (suspeita)", (l) => !!l.sinais.evento_pessoal || l.sinais.celebridade || (l.sinais.arte_sem_texto && (l.sinais.perfil_pessoal || l.sinais.multiplo_alto)), c);
    conferir("só código", (l) => tem(l.codigo, c), c);
    if (comModelo) conferir("final (modelo confirma)", (l) => tem(l.final, c), c);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
