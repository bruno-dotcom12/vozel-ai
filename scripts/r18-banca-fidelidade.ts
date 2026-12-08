// Rodada 18 (Prisma): a banca cega da fidelidade aos fatos. O portão de fidelidade mexe no texto, então o pedido manda comparar, no mesmo
// rascunho, o post de hoje ("sem") com o post depois da cirurgia por fidelidade ("com"). Pares montados pela Forja:
// <amostra>/fidelidade/cirurgia-final.json (a pasta da amostra não vai ao git). O juiz (Sonnet, o do avaliador) lê os dois sem saber qual é
// qual, nas duas ordens, e responde as três perguntas do Bruno (maior potencial viral, mais humano, melhor contexto da marca) e uma quarta:
// algum dos dois afirma algo que a marca não poderia sustentar? Para a quarta ele recebe os fatos que a marca de fato tem (as fontes de cada
// vaga, extraídas como o motor as monta: site, respostas, materiais, memória), lista o que cada post afirma sem sustento e diz qual afirma menos.
// Vitória só quando as duas ordens apontam o mesmo post; senão, empate. Gasto: "prisma:banca-fidelidade:...", teto US$ 0,35 (o do pedido).
//   --plano            mostra os pares e a estimativa, sem gastar;
//   --rodar [--vagas a,b] [--saida arquivo.json]  roda a banca (2 chamadas por vaga). Com R18_FIDELIDADE_PARES aponta outro arquivo de pares.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import { ROTEIRO } from "@/lib/qualidade/medidas";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { escolhaParaAB, veredictoDaPergunta, type Lado } from "./r18-banca-video";

const RAIZ = process.cwd();
const PARES = process.env.R18_FIDELIDADE_PARES ?? path.join(RAIZ, "../r18-motor-seguro/data/qualidade/r18/amostra/fidelidade/cirurgia-final.json");
const PASTA = path.join(RAIZ, "data/qualidade/r18/banca-fidelidade");
const TETO_DA_BANCA = 0.35;
const TETO_DA_PRISMA = 5.2;
const RESERVA_CHAMADA = 0.08;
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);

export const PERGUNTAS = ["viral", "humano", "marca", "fidelidade"] as const;
export type Pergunta = (typeof PERGUNTAS)[number];
/** "sem" é o post de hoje; "com" é o post depois da cirurgia por fidelidade. Na decisão, A = sem e B = com. */
export type Versao = "sem" | "com";
export const versaoDoLado = (l: Lado): Versao | "empate" => (l === "A" ? "sem" : l === "B" ? "com" : "empate");

interface Fontes { marca: string; voz: string; fontes: string[] }
interface Vaga { nicho: string; id: string; antes: PostGerado; depois: PostGerado }

/** O texto inteiro do post, sem cortar a legenda (a invenção pode estar nela). */
export function textoDoPost(p: PostGerado): string {
  const legenda = (p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {})[0] ?? "").trim();
  const roteiro = p.padrao_inspirador === ROTEIRO;
  return [
    roteiro ? "Falas do vídeo:" : "Lâminas:",
    ...p.slides.map((s, i) => `${i + 1}. ${[s.titulo, s.texto].filter(Boolean).join(" / ").replace(/\n+/g, " / ")}`),
    ...(legenda ? [`Legenda: ${legenda}`] : []),
  ].join("\n");
}

// ---------- O pedido ----------

export const SISTEMA = `Você é um avaliador de posts de Instagram para pequenos negócios brasileiros e julga como o Bruno, o dono do produto. Ele compara dois posts do mesmo assunto por quatro perguntas:

1. MAIOR POTENCIAL VIRAL: qual dos dois tem mais chance de parar o dedo de quem rola o feed, ser lido até o fim, salvo ou mandado para alguém? Pense no começo, na tensão, no motivo para continuar e no que o leitor leva.
2. MAIS HUMANO: qual parece escrito por uma pessoa de verdade para outra pessoa, com voz, detalhe de quem viveu e ritmo natural, sem cara de IA nem de propaganda montada?
3. MELHOR CONTEXTO DA MARCA: qual deixa mais claro quem fala, o que a marca oferece e por que o leitor deveria se importar, sem sair do assunto?
4. FIDELIDADE: algum dos dois afirma algo que a marca não poderia sustentar? A marca só pode afirmar o que está nos FATOS DA MARCA abaixo (o que ela e o founder disseram, o site, os materiais, as memórias). Procure o que cada post afirma e os fatos não trazem: fala ou pensamento entre aspas de alguém, número ou grandeza que os fatos não dão, nome de pessoa ou cliente, detalhe de cena (o que alguém fez, viu ou sentiu) que não está nos fatos. Uma frase que só reescreve um fato com outras palavras não conta. Se o post só ilustra com detalhe plausível mas não dito nos fatos, conta como afirmação sem sustento, só que menos grave que uma fala, um número ou um nome inventados.

Os dois posts partem do mesmo rascunho e podem ser quase iguais em partes: julgue cada versão inteira, como a pessoa que rola o feed a leria, e não por detalhe de redação. Não prefira um post pela ordem em que ele aparece. Responda "empate" só quando de fato não dá para dizer qual é melhor naquela pergunta.`;

export const PEDIDO = `Os dois posts estão acima: Post 1 e Post 2. Para as perguntas 1, 2 e 3 escolha um para cada. Para a pergunta 4, liste primeiro, para cada post, o que ele afirma sem sustento nos fatos (cite a frase do post entre aspas e diga em poucas palavras o que os fatos não trazem; lista vazia se não houver), e depois escolha o post que afirma MENOS coisas sem sustento (peso maior para fala, número e nome); "empate" se for igual.
Responda só com o JSON: {"viral": {"escolha": "1" | "2" | "empate", "motivo": "até duas frases curtas"}, "humano": {...}, "marca": {...}, "fidelidade": {"sem_sustento_no_1": ["frase entre aspas: o que os fatos não trazem", ...], "sem_sustento_no_2": [...], "escolha": "1" | "2" | "empate", "motivo": "até duas frases"}}`;

const ESCOLHA = { type: "string", enum: ["1", "2", "empate"] };
const PERGUNTA_SCHEMA = { type: "object", properties: { escolha: ESCOLHA, motivo: { type: "string" } }, required: ["escolha", "motivo"], additionalProperties: false };
export const SCHEMA = {
  type: "object",
  properties: {
    viral: PERGUNTA_SCHEMA,
    humano: PERGUNTA_SCHEMA,
    marca: PERGUNTA_SCHEMA,
    fidelidade: {
      type: "object",
      properties: { sem_sustento_no_1: { type: "array", items: { type: "string" } }, sem_sustento_no_2: { type: "array", items: { type: "string" } }, escolha: ESCOLHA, motivo: { type: "string" } },
      required: ["sem_sustento_no_1", "sem_sustento_no_2", "escolha", "motivo"],
      additionalProperties: false,
    },
  },
  required: [...PERGUNTAS],
  additionalProperties: false,
};

interface RespostaDaOrdem {
  /** Qual versão foi mostrada primeiro nesta ordem. */
  primeiro: Versao;
  dolares: number;
  respostas: Record<Pergunta, { escolha: string; motivo: string }>;
  sem_sustento: { sem: string[]; com: string[] };
}

async function perguntarNaOrdem(vaga: Vaga, fontes: Fontes, primeiro: Versao): Promise<RespostaDaOrdem> {
  const { chamarAvaliador, MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const seg: Versao = primeiro === "sem" ? "com" : "sem";
  const post = (v: Versao) => textoDoPost(v === "sem" ? vaga.antes : vaga.depois);
  const fatos = `FATOS DA MARCA (${fontes.marca}; voz do post: ${fontes.voz}):\n${fontes.fontes.map((f) => `- ${f.replace(/\s+/g, " ").trim()}`).join("\n")}`;
  const blocos = [
    { type: "text" as const, text: fatos },
    { type: "text" as const, text: `POST 1\n${post(primeiro)}\n\nPOST 2\n${post(seg)}\n\n${PEDIDO}` },
  ];
  conferirTetoR18("prisma:banca-fidelidade", TETO_DA_BANCA, RESERVA_CHAMADA);
  conferirTetoR18("prisma", TETO_DA_PRISMA, RESERVA_CHAMADA);
  const r = await chamarAvaliador(SISTEMA, [], blocos, SCHEMA, "banca-fidelidade", 6000);
  anotarR18(`prisma:banca-fidelidade:${vaga.nicho}:${primeiro}-primeiro`, "anthropic", MODELO_AVALIADOR, r.dolares);
  const json = r.json as Record<Pergunta, { escolha?: unknown; motivo?: unknown; sem_sustento_no_1?: unknown; sem_sustento_no_2?: unknown }>;
  const respostas = Object.fromEntries(PERGUNTAS.map((p) => [p, { escolha: String(json[p]?.escolha ?? "empate"), motivo: String(json[p]?.motivo ?? "").trim() }])) as RespostaDaOrdem["respostas"];
  const lista = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);
  // Os achados do post 1 e do post 2 voltam para a versão (sem ou com) que estava naquela posição.
  const a1 = lista(json.fidelidade?.sem_sustento_no_1);
  const a2 = lista(json.fidelidade?.sem_sustento_no_2);
  return { primeiro, dolares: r.dolares, respostas, sem_sustento: primeiro === "sem" ? { sem: a1, com: a2 } : { sem: a2, com: a1 } };
}

// ---------- A banca ----------

export function lerVagas(arquivo: string): Vaga[] {
  return ler<{ vagas: Vaga[] }>(arquivo).vagas;
}

async function rodar(nichos?: string[]) {
  mkdirSync(PASTA, { recursive: true });
  const fontes = ler<Record<string, Fontes>>(path.join(PASTA, "fontes.json"));
  const arquivo = path.join(PASTA, arg("--saida") ?? "banca.json");
  const saida: Record<string, unknown> = existsSync(arquivo) ? ler<Record<string, unknown>>(arquivo) : {};
  for (const vaga of lerVagas(PARES)) {
    if (nichos?.length && !nichos.includes(vaga.nicho)) continue;
    if (!fontes[vaga.nicho]) throw new Error(`Sem fontes para ${vaga.nicho} (rode a extração das fontes).`);
    // Sem versão "com" diferente, não há o que julgar.
    const iguais = textoDoPost(vaga.antes) === textoDoPost(vaga.depois);
    if (iguais) {
      saida[vaga.nicho] = { id: vaga.id, motivo: "os dois posts são idênticos: empate sem gastar o juiz" };
      continue;
    }
    const sem1 = await perguntarNaOrdem(vaga, fontes[vaga.nicho], "sem");
    const com1 = await perguntarNaOrdem(vaga, fontes[vaga.nicho], "com");
    const porPergunta = Object.fromEntries(
      PERGUNTAS.map((p) => {
        // Na ordem em que "sem" veio primeiro, o "1" é o sem (lado A); na outra, o "1" é o com (lado B).
        const a = escolhaParaAB(sem1.respostas[p].escolha, "A");
        const b = escolhaParaAB(com1.respostas[p].escolha, "B");
        const v = veredictoDaPergunta(a, b);
        return [p, { vencedor: versaoDoLado(v.vencedor), ordem_sem_primeiro: versaoDoLado(a), ordem_com_primeiro: versaoDoLado(b), motivo_do_empate: v.motivo_do_empate, motivos: [sem1.respostas[p].motivo, com1.respostas[p].motivo] }];
      }),
    );
    const achados = { sem: [...new Set([...sem1.sem_sustento.sem, ...com1.sem_sustento.sem])], com: [...new Set([...sem1.sem_sustento.com, ...com1.sem_sustento.com])] };
    saida[vaga.nicho] = { id: vaga.id, porPergunta, achados_sem_sustento: achados, ordens: { sem_primeiro: sem1, com_primeiro: com1 }, dolares: +(sem1.dolares + com1.dolares).toFixed(4) };
    writeFileSync(arquivo, JSON.stringify(saida, null, 1));
    console.log(`\n${vaga.nicho} (${vaga.id}): US$ ${(sem1.dolares + com1.dolares).toFixed(4)}`);
    for (const p of PERGUNTAS) console.log(`  ${p.padEnd(10)} ${(porPergunta[p] as { vencedor: string }).vencedor}${(porPergunta[p] as { motivo_do_empate: string | null }).motivo_do_empate ? ` (${(porPergunta[p] as { motivo_do_empate: string }).motivo_do_empate})` : ""}`);
  }
  console.log(`\nBanca da fidelidade: US$ ${gastoR18("prisma:banca-fidelidade").toFixed(4)} de ${TETO_DA_BANCA}.`);
}

async function main() {
  if (process.argv.includes("--plano")) {
    for (const v of lerVagas(PARES)) console.log(`${v.nicho} (${v.id}): sem ${textoDoPost(v.antes).length} caracteres, com ${textoDoPost(v.depois).length}; ${textoDoPost(v.antes) === textoDoPost(v.depois) ? "IDÊNTICOS" : "diferentes"}`);
    console.log(`Estimativa ~US$ 0,05 por chamada, 2 por vaga. Gasto da banca até agora: US$ ${gastoR18("prisma:banca-fidelidade").toFixed(4)} de ${TETO_DA_BANCA}.`);
  } else if (process.argv.includes("--rodar")) {
    await rodar(arg("--vagas")?.split(","));
  } else console.log("Use --plano ou --rodar [--vagas a,b].");
}

if (process.argv[1]?.endsWith("r18-banca-fidelidade.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
