// Rodada 18, Frente D (Prisma, pedido da Lente via Maestro, 07/10): banca cega do vídeo de hoje contra o mesmo vídeo com B-roll. Cada par tem
// A.mp4 e B.mp4 (sorteados, sem metadado; a chave de quem é quem fica com a Lente). O Gemini assiste aos dois vídeos inteiros, imagem e áudio, e
// responde as três perguntas do Bruno (maior potencial viral, mais humano, melhor contexto da marca), nas duas ordens (A primeiro e B primeiro);
// a vitória só vale quando as duas ordens concordam, como no juiz de posts (compararPosts). O cliente é o de gemini-video.ts (File API, o vídeo é
// apagado do Gemini no fim); modelo gemini-3.8-flash, temperatura 0 e raciocínio baixo, como o resto do Gemini do motor. Fora do provedor do motor.
//
//   npx tsx --tsconfig tsconfig.json scripts/r18-banca-video.ts --plano
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r18-banca-video.ts --rodar [--pares par-muitas,par-poucas,par-video-no-video]
//
// Gasto anotado como "prisma:banca-video:<par>:<ordem>" no livro da R18.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { apagarVideoGemini, custoGemini, enviarVideoGemini, type ArquivoGemini, type TokensGemini } from "@/lib/llm/gemini-video";

const PASTA_DOS_PARES = process.env.R18_VIDEO_PARES ?? "/Users/brunoarantes/Hackton-Ai/r18-video/data/qualidade/r18/video-broll/599f0c4f/banca";
const SAIDA = path.join(process.cwd(), "data/qualidade/r18/video-broll");
const MODELO = process.env.GEMINI_MODEL_BANCA_VIDEO?.trim() || "gemini-3.8-flash";
const BASE = "https://generativelanguage.googleapis.com";
/** Quadros por segundo que o Gemini amostra: 2 (o padrão é 1) para ver os cortes do B-roll. */
const DESCREVE = process.argv.includes("--leitura2");
const FPS = DESCREVE ? 1 : 2;
const PARES = ["par-muitas", "par-poucas", "par-video-no-video"];
export const PERGUNTAS = ["viral", "humano", "marca"] as const;
/** A quarta pergunta, só quando a Lente a pede (--quarta): as imagens de apoio parecem foto do dia a dia da pessoa ou de banco de imagem? */
const QUARTA = process.argv.includes("--quarta");
const PERGUNTAS_DA_RODADA = QUARTA ? ([...PERGUNTAS, "cotidiano"] as const) : PERGUNTAS;
export type Pergunta = (typeof PERGUNTAS)[number] | "cotidiano";
/** Teto da banca de vídeo (a Prisma na rodada tem US$ 3,50; esta banca é pequena). */
const TETO_DA_BANCA = 0.4;
const TETO_DA_PRISMA = 3.5;
const RESERVA_CHAMADA = 0.05;

// ---------- A decisão (pura) ----------

export type Lado = "A" | "B" | "empate";

/** O "vídeo 1" ou "vídeo 2" que o juiz escolheu, no A e B dos pares: `primeiro` diz qual deles foi mostrado primeiro naquela ordem. */
export function escolhaParaAB(escolha: string, primeiro: "A" | "B"): Lado {
  if (escolha !== "1" && escolha !== "2") return "empate";
  const segundo = primeiro === "A" ? "B" : "A";
  return escolha === "1" ? primeiro : segundo;
}

/** Vitória só quando as duas ordens apontam o mesmo vídeo. */
export function veredictoDaPergunta(ordemA: Lado, ordemB: Lado): { vencedor: Lado; motivo_do_empate: string | null } {
  if (ordemA !== "empate" && ordemA === ordemB) return { vencedor: ordemA, motivo_do_empate: null };
  if (ordemA === "empate" && ordemB === "empate") return { vencedor: "empate", motivo_do_empate: "as duas ordens viram empate" };
  if (ordemA !== "empate" && ordemB !== "empate") return { vencedor: "empate", motivo_do_empate: "as duas ordens discordam (viés de posição)" };
  return { vencedor: "empate", motivo_do_empate: "só uma das ordens escolheu um vídeo" };
}

// ---------- O pedido ----------

const SISTEMA = `Você é um avaliador de vídeos curtos de Instagram (Reels) para pequenos negócios brasileiros e julga como o Bruno, o dono do produto. Ele escolhe o vídeo por três perguntas:

1. MAIOR POTENCIAL VIRAL: qual dos dois tem mais chance de prender a pessoa que rola o feed, passar dos primeiros segundos, ser assistido até o fim, salvo ou mandado para alguém? Pense no gancho de abertura, no ritmo, no motivo para continuar assistindo e em se o que aparece na tela mantém a atenção ou a dispersa.
2. MAIS HUMANO: qual parece feito por uma pessoa de verdade para outra pessoa, com a presença de quem fala, sem cara de IA, de banco de imagem ou de propaganda montada? O que aparece na tela ajuda a sentir a pessoa ou a afasta dela?
3. MELHOR CONTEXTO DA MARCA: qual deixa mais claro o assunto e o que a marca oferece (a pessoa que fala e o produto ou o guia de que ela fala), com imagem e fala dizendo a mesma coisa? Cena que não tem a ver com o que a pessoa diz, ou que desvia do assunto, conta contra.

Assista e ouça os dois vídeos inteiros (imagem e áudio). Eles são da mesma fala e do mesmo roteiro: julgue cada versão inteira como a pessoa que rola o feed a veria, não por detalhe técnico. Não prefira um vídeo pela ordem em que ele aparece. Responda "empate" só quando de fato não dá para dizer qual é melhor naquela pergunta.`;

const PEDIDO_DIRETO = `Os dois vídeos estão acima: o Vídeo 1 e o Vídeo 2. Responda as três perguntas, uma escolha para cada.
Responda só com o JSON: {"viral": {"escolha": "1" | "2" | "empate", "motivo": "até duas frases curtas, dizendo o que você viu ou ouviu"}, "humano": {"escolha": "1" | "2" | "empate", "motivo": "..."}, "marca": {"escolha": "1" | "2" | "empate", "motivo": "..."}}`;

/** A segunda leitura (--leitura2): o juiz descreve primeiro o que difere entre os dois vídeos (só o que vê e ouve), depois responde. */
const PEDIDO_DESCREVE = `Os dois vídeos estão acima: o Vídeo 1 e o Vídeo 2. Primeiro, em "diferencas", descreva em até quatro frases o que muda entre eles no que se vê e no que se ouve (quanto tempo a pessoa fica em tela, quais cenas aparecem no lugar dela, se o áudio e a fala são os mesmos), sem julgar. Depois responda as três perguntas, uma escolha para cada.
Responda só com o JSON: {"diferencas": "...", "viral": {"escolha": "1" | "2" | "empate", "motivo": "até duas frases curtas"}, "humano": {"escolha": "1" | "2" | "empate", "motivo": "..."}, "marca": {"escolha": "1" | "2" | "empate", "motivo": "..."}}`;
const QUARTA_NO_PEDIDO = ` Há uma quarta pergunta, "cotidiano": em qual dos dois vídeos as imagens de apoio parecem mais foto do dia a dia da própria pessoa (feita por ela, com o celular, na vida real), e não foto de banco de imagem ou imagem produzida? A escolha é o vídeo cujas imagens parecem mais do dia a dia; se um dos vídeos quase não tem imagens de apoio ou os dois parecem iguais nisso, empate. Acrescente ao JSON a chave "cotidiano": {"escolha": "1" | "2" | "empate", "motivo": "até duas frases curtas"}.`;
const PEDIDO = (DESCREVE ? PEDIDO_DESCREVE : PEDIDO_DIRETO) + (QUARTA ? QUARTA_NO_PEDIDO : "");

const SCHEMA = {
  type: "OBJECT",
  properties: { ...(DESCREVE ? { diferencas: { type: "STRING" } } : {}), ...Object.fromEntries(PERGUNTAS_DA_RODADA.map((p) => [p, { type: "OBJECT", properties: { escolha: { type: "STRING", enum: ["1", "2", "empate"] }, motivo: { type: "STRING" } }, required: ["escolha", "motivo"] }])) },
  required: [...(DESCREVE ? ["diferencas"] : []), ...PERGUNTAS_DA_RODADA],
};

interface RespostaDaOrdem {
  primeiro: "A" | "B";
  respostas: Partial<Record<Pergunta, { escolha: string; motivo: string }>>;
  diferencas?: string;
  tokens: TokensGemini;
  dolares: number;
  ms: number;
}

async function perguntarNaOrdem(chave: string, primeiro: ArquivoGemini, segundo: ArquivoGemini, quemPrimeiro: "A" | "B"): Promise<RespostaDaOrdem> {
  const t0 = Date.now();
  const corpo = {
    systemInstruction: { parts: [{ text: SISTEMA }] },
    contents: [
      {
        role: "user",
        parts: [
          { text: "Vídeo 1:" },
          { fileData: { mimeType: "video/mp4", fileUri: primeiro.uri }, videoMetadata: { fps: FPS } },
          { text: "Vídeo 2:" },
          { fileData: { mimeType: "video/mp4", fileUri: segundo.uri }, videoMetadata: { fps: FPS } },
          { text: PEDIDO },
        ],
      },
    ],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0, maxOutputTokens: 4000, thinkingConfig: { thinkingLevel: "low" } },
  };
  let ultimo = "";
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const res = await fetch(`${BASE}/v1beta/models/${MODELO}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": chave }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(300_000) });
    if (!res.ok) {
      ultimo = `HTTP ${res.status}`;
      await new Promise((r) => setTimeout(r, 4000));
      continue;
    }
    const data = (await res.json()) as {
      candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    const texto = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
    const u = data.usageMetadata ?? {};
    const tokens: TokensGemini = { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    const dolares = custoGemini(MODELO, tokens);
    let json: Record<string, { escolha?: unknown; motivo?: unknown }> & { diferencas?: unknown };
    try {
      json = JSON.parse(texto);
    } catch {
      ultimo = `resposta fora do JSON (${data.candidates?.[0]?.finishReason ?? "?"})`;
      anotarR18(`prisma:banca-video:falha:${quemPrimeiro}`, "google", MODELO, dolares);
      continue;
    }
    const respostas = Object.fromEntries(PERGUNTAS_DA_RODADA.map((p) => [p, { escolha: String(json[p]?.escolha ?? "empate"), motivo: String(json[p]?.motivo ?? "").trim() }])) as RespostaDaOrdem["respostas"];
    return { primeiro: quemPrimeiro, respostas, ...(DESCREVE ? { diferencas: String((json as { diferencas?: unknown }).diferencas ?? "") } : {}), tokens, dolares, ms: Date.now() - t0 };
  }
  throw new Error(`Gemini não respondeu (${ultimo}).`);
}

// ---------- A banca ----------

async function rodar(pares: string[]) {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) throw new Error("Sem GEMINI_API_KEY (use --env-file=.env.local).");
  mkdirSync(SAIDA, { recursive: true });
  const resumo: Record<string, unknown>[] = [];
  for (const par of pares) {
    conferirTetoR18("prisma:banca-video", TETO_DA_BANCA, RESERVA_CHAMADA * 2);
    conferirTetoR18("prisma", TETO_DA_PRISMA, RESERVA_CHAMADA * 2);
    const pasta = path.join(PASTA_DOS_PARES, par);
    const subidos: Record<"A" | "B", ArquivoGemini> = {} as never;
    try {
      for (const lado of ["A", "B"] as const) subidos[lado] = await enviarVideoGemini(readFileSync(path.join(pasta, `${lado}.mp4`)), "video/mp4", `banca-${par}-${lado}`, { chave });
      const ordens: RespostaDaOrdem[] = [];
      for (const primeiro of ["A", "B"] as const) {
        const segundo = primeiro === "A" ? "B" : "A";
        const r = await perguntarNaOrdem(chave, subidos[primeiro], subidos[segundo], primeiro);
        anotarR18(`prisma:banca-video:${par}:${DESCREVE ? "leitura2:" : ""}${primeiro}-primeiro`, "google", MODELO, r.dolares);
        ordens.push(r);
        console.log(`  ${par} (${primeiro} primeiro): US$ ${r.dolares.toFixed(4)}, ${(r.ms / 1000).toFixed(0)} s, ${r.tokens.entrada} tokens de entrada`);
      }
      const porPergunta = Object.fromEntries(
        PERGUNTAS_DA_RODADA.map((p) => {
          const r0 = ordens[0].respostas[p] ?? { escolha: "empate", motivo: "" };
          const r1 = ordens[1].respostas[p] ?? { escolha: "empate", motivo: "" };
          const a = escolhaParaAB(r0.escolha, "A");
          const b = escolhaParaAB(r1.escolha, "B");
          const v = veredictoDaPergunta(a, b);
          return [p, { ...v, ordem_A_primeiro: { escolha: a, motivo: r0.motivo }, ordem_B_primeiro: { escolha: b, motivo: r1.motivo } }];
        }),
      );
      const saida = { par, leitura: DESCREVE ? 2 : 1, modelo: MODELO, fps: FPS, ...(DESCREVE ? { diferencas_vistas: { A_primeiro: ordens[0].diferencas, B_primeiro: ordens[1].diferencas } } : {}), tamanhos_mb: { A: +(statSync(path.join(pasta, "A.mp4")).size / 1e6).toFixed(1), B: +(statSync(path.join(pasta, "B.mp4")).size / 1e6).toFixed(1) }, perguntas: porPergunta, dolares: +(ordens[0].dolares + ordens[1].dolares).toFixed(5) };
      writeFileSync(path.join(SAIDA, `juiz-${par}${DESCREVE ? "-leitura2" : ""}.json`), JSON.stringify(saida, null, 1));
      resumo.push(saida);
      for (const p of PERGUNTAS_DA_RODADA) console.log(`  ${par} / ${p}: ${(porPergunta[p] as { vencedor: string }).vencedor}`);
    } finally {
      for (const lado of ["A", "B"] as const) if (subidos[lado]) await apagarVideoGemini(subidos[lado].name, { chave });
    }
  }
  writeFileSync(path.join(SAIDA, `juiz-resumo${DESCREVE ? "-leitura2" : ""}.json`), JSON.stringify(resumo, null, 1));
  console.log(`Banca de vídeo: US$ ${gastoR18("prisma:banca-video").toFixed(4)} no livro.`);
}

async function main() {
  const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
  if (process.argv.includes("--plano")) {
    for (const par of PARES) {
      const t = (l: string) => `${(statSync(path.join(PASTA_DOS_PARES, par, `${l}.mp4`)).size / 1e6).toFixed(1)} MB`;
      console.log(`${par}: A ${t("A")}, B ${t("B")}`);
    }
    console.log(`Modelo ${MODELO}, ${FPS} quadros por segundo; estimativa ~US$ 0,03 por chamada (2 por par). Banca de vídeo até agora: US$ ${gastoR18("prisma:banca-video").toFixed(4)}.`);
  } else if (process.argv.includes("--rodar")) {
    await rodar((arg("--pares") ?? PARES.join(",")).split(","));
  } else console.log("Use --plano ou --rodar [--pares a,b].");
}

if (process.argv[1]?.endsWith("r18-banca-video.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
