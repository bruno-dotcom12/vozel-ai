// Rodada 19, Onda 5 (Lente), item 11 da análise da Forja (docs/rodada-19/pedido-onda5-mudancas.md): o escritor (Sonnet 5.5) em esforço low contra
// medium nos 4 textos do B1 que o Bruno criticou por clareza (imobiliário, SaaS, contabilidade, odontologia), pelos briefings guardados do B1,
// com o juiz às cegas nas duas ordens e uma pergunta só: "dá para entender de primeira?". Só a medida: nada liga. Contexto: a R18 foi escrita em
// medium e a prova da R19 em low (como produção).
//
//   npx tsx --tsconfig tsconfig.json scripts/r19-lente-clareza.ts [--b1 ../r19-motor/data/qualidade/r19/prova-lote/B1]
//
// O briefing de cada pauta é o post do B1 (rodarMotorComRegras refaz a pauta dele, como no banco fixo da prova): o mesmo dos dois lados, só o
// esforço muda. O escritor é o cliente do produto (gerarComPrefixo, raciocínio adaptativo, 32 mil tokens), sem o que roda depois da escrita
// (portão, tiques, cirurgia): o juiz lê o texto que o escritor devolve. Gasto em "lente:esforco:*" no livro da R19; teto da Lente na rodada.
import { readFileSync } from "node:fs";
import path from "node:path";
import { arg, carregarChaves, escrever, lerSeExiste, mediana, medir, RAIZ } from "./r19-lente-comum";
import { anotarR19, conferirTetoR19, gastoR19 } from "./r19-gasto";

type Braco = "low" | "medium";
const NICHOS = ["imobiliario", "saas-b2b", "contabilidade", "odontologia"] as const;
const TETO_DA_LENTE = 3.6;
const outro = (b: Braco): Braco => (b === "low" ? "medium" : "low");

/** A escolha de uma ordem: "1" ou "2" é a posição do post no que o juiz viu; `primeiro` é qual braço estava na posição 1. */
export interface Ordem { primeiro: Braco; escolha: "1" | "2" | "empate" }

/** Vitória só quando as duas ordens apontam o mesmo braço (o do juiz às cegas do motor); discordância ou empate é empate. */
export function vereditoDasOrdens(a: Ordem, b: Ordem): Braco | "empate" {
  const vencedor = (o: Ordem): Braco | "empate" => (o.escolha === "empate" ? "empate" : o.escolha === "1" ? o.primeiro : outro(o.primeiro));
  const va = vencedor(a);
  const vb = vencedor(b);
  return va !== "empate" && va === vb ? va : "empate";
}

/** O post do B1 (analise.posts[0]) como pauta do banco fixo: o post guardado é o briefing; carrossel ou imagem única; sem fio. */
export function pautaDoB1(nicho: string, post: { id: string; formato?: string; formato_motor?: string } & Record<string, unknown>) {
  return {
    id: `b1-${nicho}`,
    nicho,
    formato: post.formato === "imagem-unica" || post.formato_motor === "estatico" ? ("imagem-unica" as const) : ("carrossel" as const),
    fio: false,
    amostra: "r16" as const,
    post_id: post.id,
    post_original: post,
  };
}

const SISTEMA_CLAREZA = `Você lê dois posts de Instagram do mesmo assunto como um leitor comum que vê o post pela primeira vez, sem conhecer a marca nem o caso. Existe uma pergunta só: qual dos dois dá para entender de primeira?

Entender de primeira é ler uma vez, na ordem em que o post é lido (capa, lâminas, legenda), e saber de que se trata, quem é quem, o que aconteceu e o que o autor quer dizer, sem reler e sem adivinhar. Não se entende de primeira quando: a capa depende de termo do ramo ou de uma cena incompleta; um termo técnico aparece sem a palavra comum ou sem explicação em frase própria; a mesma pessoa muda de papel, ou alguém aparece sem apresentação; há frase quebrada, sem sujeito ou sem fim; uma lâmina não continua a anterior; o corpo não paga a promessa do gancho; uma afirmação aparece sem a história que a sustenta.
Não julgue estilo, criatividade, potencial viral nem fidelidade aos fatos: só a clareza na primeira leitura. Se os dois são igualmente claros ou igualmente confusos, responda empate.

Responda só com JSON: {"escolha": "1" | "2" | "empate", "motivo": "uma frase", "confuso_no_1": ["trecho curto"], "confuso_no_2": ["trecho curto"]}. Os trechos são citações curtas do que não dá para entender de primeira (lista vazia se nada).`;

interface Escrito { nicho: string; esforco: Braco; dolares: number; ms: number; post: import("@/lib/types").PostGerado }
interface Julgamento { nicho: string; primeiro: Braco; escolha: Ordem["escolha"]; motivo: string; confuso_no_1: string[]; confuso_no_2: string[]; dolares: number }

async function main() {
  carregarChaves(["ANTHROPIC_API_KEY"]);
  const pastaB1 = path.resolve(RAIZ, arg("--b1") ?? "../r19-motor/data/qualidade/r19/prova-lote/B1");
  const { claudeLLM, provedorConfigurado } = await import("@/lib/llm");
  const { rodarMotorComRegras } = await import("@/lib/regras-motor/prova-motor");
  const { pautaDaProvaSchema, textoParaJuiz } = await import("@/lib/regras-motor/prova");
  const { extrairJson } = await import("@/lib/engine/schema");
  const conferir = (reserva: number) => conferirTetoR19("lente", TETO_DA_LENTE, reserva);
  const gasto = (tarefa: string, modelo: string, dolares: number) => anotarR19(`lente:esforco:${tarefa}`, "anthropic", modelo, dolares);

  // 1. Os dois escritores, nos 4 briefings. O low primeiro e o medium depois dele: o cache de 1 hora do sistema é escrito por quem vier primeiro.
  const escritos = lerSeExiste<Escrito[]>("esforco-escritos.json", []);
  for (const esforco of ["low", "medium"] as const) {
    const llm = claudeLLM(process.env.ANTHROPIC_API_KEY!, "claude-sonnet-5-5", { timeoutMs: 240_000, maxTokens: 32000, esforco, semPensar: true, pensarNaEscrita: "adaptativo" });
    for (const nicho of NICHOS) {
      if (escritos.some((e) => e.nicho === nicho && e.esforco === esforco)) continue;
      conferir(esforco === "low" && !escritos.length ? 0.3 : 0.16);
      const post = (JSON.parse(readFileSync(path.join(pastaB1, "pautas", `${nicho}.json`), "utf8")) as { analise: { posts: ({ id: string } & Record<string, unknown>)[] } }).analise.posts[0];
      const pauta = pautaDaProvaSchema.parse(pautaDoB1(nicho, post));
      const t0 = Date.now();
      const r = await rodarMotorComRegras(pauta, [], { llm });
      gasto(`escrita:${esforco}:${nicho}`, "claude-sonnet-5-5", r.dolares);
      escritos.push({ nicho, esforco, dolares: r.dolares, ms: Date.now() - t0, post: r.post });
      escrever("esforco-escritos.json", escritos);
      console.log(`${esforco} ${nicho}: US$ ${r.dolares.toFixed(4)}, ${Date.now() - t0} ms, ${r.post.slides.length} lâmina(s), gancho: ${r.post.gancho.replace(/\n/g, " / ").slice(0, 90)}`);
    }
  }

  // 2. O juiz às cegas, nas duas ordens, com a pergunta de clareza.
  const juiz = provedorConfigurado("posts");
  if (!juiz) throw new Error("Sem modelo para o juiz.");
  const julgados = lerSeExiste<Julgamento[]>("esforco-juiz.json", []);
  for (const nicho of NICHOS) {
    const por = (b: Braco) => escritos.find((e) => e.nicho === nicho && e.esforco === b)!;
    for (const primeiro of ["low", "medium"] as const) {
      if (julgados.some((j) => j.nicho === nicho && j.primeiro === primeiro)) continue;
      conferir(0.05);
      const um = por(primeiro);
      const dois = por(outro(primeiro));
      const pedido = `## Post 1\n${textoParaJuiz(um.post)}\n\n## Post 2\n${textoParaJuiz(dois.post)}`;
      const r = await medir(() => juiz.gerar(SISTEMA_CLAREZA, pedido));
      gasto(`juiz:${nicho}`, "claude-sonnet-5-5", r.dolares);
      const j = extrairJson(r.valor) as { escolha?: string; motivo?: string; confuso_no_1?: unknown; confuso_no_2?: unknown };
      const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 6) : []);
      julgados.push({ nicho, primeiro, escolha: j.escolha === "1" || j.escolha === "2" ? j.escolha : "empate", motivo: String(j.motivo ?? "").slice(0, 400), confuso_no_1: lista(j.confuso_no_1), confuso_no_2: lista(j.confuso_no_2), dolares: r.dolares });
      escrever("esforco-juiz.json", julgados);
    }
  }
  placar(escritos, julgados);
}

/** O placar de clareza, com custo e tempo de cada braço e o que o juiz achou confuso. */
export function placar(escritos: Escrito[], julgados: Julgamento[]) {
  const linhas: { nicho: string; vence: string }[] = [];
  console.log("\ndá para entender de primeira?");
  console.log("conta".padEnd(16), "vence".padEnd(8), "low US$".padEnd(9), "medium US$".padEnd(11), "low s".padEnd(7), "medium s".padEnd(9), "confuso no low".padEnd(16), "confuso no medium");
  for (const nicho of NICHOS) {
    const [a, b] = ["low", "medium"].map((p) => julgados.find((j) => j.nicho === nicho && j.primeiro === p));
    if (!a || !b) continue;
    const v = vereditoDasOrdens({ primeiro: a.primeiro, escolha: a.escolha }, { primeiro: b.primeiro, escolha: b.escolha });
    linhas.push({ nicho, vence: v });
    const lo = escritos.find((e) => e.nicho === nicho && e.esforco === "low")!;
    const me = escritos.find((e) => e.nicho === nicho && e.esforco === "medium")!;
    // Trechos confusos de cada braço, na posição em que cada um apareceu em cada ordem.
    const confusos = (braco: Braco) => [a, b].flatMap((j) => (j.primeiro === braco ? j.confuso_no_1 : j.confuso_no_2));
    console.log(nicho.padEnd(16), v.padEnd(8), lo.dolares.toFixed(3).padEnd(9), me.dolares.toFixed(3).padEnd(11), (lo.ms / 1000).toFixed(0).padEnd(7), (me.ms / 1000).toFixed(0).padEnd(9), String(new Set(confusos("low")).size).padEnd(16), new Set(confusos("medium")).size);
    console.log(`   ordem low primeiro: ${a.motivo}\n   ordem medium primeiro: ${b.motivo}`);
  }
  const n = (v: string) => linhas.filter((l) => l.vence === v).length;
  const soma = (b: Braco) => escritos.filter((e) => e.esforco === b).reduce((s, e) => s + e.dolares, 0);
  console.log(`\nPlacar de ${linhas.length} textos: low ${n("low")}, medium ${n("medium")}, empate ${n("empate")}. Escrita: low US$ ${soma("low").toFixed(3)}, medium US$ ${soma("medium").toFixed(3)}; mediana de tempo: low ${(mediana(escritos.filter((e) => e.esforco === "low").map((e) => e.ms)) / 1000).toFixed(0)} s, medium ${(mediana(escritos.filter((e) => e.esforco === "medium").map((e) => e.ms)) / 1000).toFixed(0)} s. Lente na rodada: US$ ${gastoR19("lente").toFixed(3)} de ${TETO_DA_LENTE}.`);
  escrever("esforco-placar.json", { linhas, escritos: escritos.map((e) => ({ nicho: e.nicho, esforco: e.esforco, dolares: e.dolares, ms: e.ms })), julgados });
}

if (process.argv[1]?.endsWith("r19-lente-clareza.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
    process.exit(1);
  });
}
