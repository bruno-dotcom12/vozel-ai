// Rodada 22, Onda 1 (Lente, 11/10): banca cega dos cortes atuais (R15) em vídeo inteiro, render LOCAL com o ffmpeg-static.
// Cada vídeo de teste vira dois braços, com a mesma legenda e o mesmo volume (-14 LUFS):
//   A "cru":  o vídeo inteiro, sem cortes de fala, sem zoom e sem gancho (só cobrir 1080x1920 + legenda + volume);
//   B "R15":  a edição automática de hoje (cortes por silêncio, ritmo do estilo, respiro, punch-in com degrau, gancho literal) com os
//             zooms que o servidor receberia (o renderizarVideo local não os passa; aqui passam, como no VPS).
// O Gemini assiste aos dois inteiros (imagem e áudio), nas duas ordens; vitória só quando as duas concordam (como a banca da R18).
// Nada vai ao R2, ao banco ou à Meta. Gasto no livro data/qualidade/r22/gasto.json (teto da Onda 1: US$ 0,50).
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r22-banca-cortes.ts --preparar [--so slug,slug]
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r22-banca-cortes.ts --julgar [--so slug,slug]
//   npx tsx --tsconfig tsconfig.json scripts/r22-banca-cortes.ts --relatorio
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import path from "node:path";

import { trechosFinais, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { edicaoAutomatica } from "../src/lib/video/edicao-auto";
import { detectarSilencios, infoDoVideo, medirEnergia } from "../src/lib/video/ffmpeg";
import { palavrasFinais } from "../src/lib/video/legenda";
import { renderizarParaArquivo } from "../src/lib/video/tarefa-midia";
import { tarefaDeRender, type VideoDaTarefa } from "../src/lib/video/tarefas";
import { caminhoFfmpeg, transcreverVideo } from "../src/lib/video/transcricao";
import { aplicarPosicaoLivre, medirBandasDoGancho } from "../src/lib/video/zona-livre";
import { apagarVideoGemini, custoGemini, enviarVideoGemini, type ArquivoGemini, type TokensGemini } from "../src/lib/llm/gemini-video";

const RAIZ = process.cwd();
/** Onde ficam os dados e os vídeos de teste (fora do git): o repositório principal, quando o roteiro roda de um worktree. */
export const DADOS = process.env.R22_DADOS ? path.resolve(process.env.R22_DADOS) : RAIZ;
/** Pasta da banca: a dos cortes (Onda 1) ou a que o R22_SAIDA indicar (banca com imagens). */
export const SAIDA = process.env.R22_SAIDA ? path.resolve(process.env.R22_SAIDA) : path.join(DADOS, "data/qualidade/r22/banca-cortes");
const LIVRO = path.join(DADOS, "data/qualidade/r22/gasto.json");
const TETO = Number(process.env.R22_TETO ?? 0.5);
/** Os dois braços da banca: A e B do juiz. Onda 1: "cru" e "r15"; banca com imagens: R22_BRACOS="sem-imagens,com-imagens". */
const NOMES_DOS_BRACOS = (process.env.R22_BRACOS ?? "cru,r15").split(",");
const MODELO = process.env.GEMINI_MODEL_BANCA_VIDEO?.trim() || "gemini-3.8-flash";
const BASE = "https://generativelanguage.googleapis.com";
const FPS_JUIZ = 2;
const FONTES = path.join(RAIZ, "assets", "fonts");

/** Origem de cada vídeo: o acervo guardado do radar (nada baixado da Meta) e os vídeos do próprio Bruno. Detalhe em docs/rodada-22-video/videos-teste.md. */
export const listaDeVideos = (): { slug: string; arquivo: string; nicho?: string; origem: string }[] => [
  ...readdirSync(path.join(DADOS, "video-teste/reels-radar")).filter((f) => f.endsWith(".mp4")).sort().map((f) => ({
    slug: f.replace(/\.mp4$/, ""), arquivo: path.join(DADOS, "video-teste/reels-radar", f), nicho: f.split("-")[0] === "financas" ? "financas-pessoais" : f.split("-")[0], origem: "radar",
  })),
  { slug: "bruno-img2280", arquivo: path.join(DADOS, "video-teste/IMG_2280.MOV"), origem: "bruno" },
  { slug: "bruno-img2613", arquivo: path.join(DADOS, "video-teste/IMG_2613.MOV"), origem: "bruno" },
  { slug: "bruno-img2614", arquivo: path.join(DADOS, "video-teste/IMG_2614 2.MOV"), origem: "bruno" },
  { slug: "bruno-8b50", arquivo: path.join(DADOS, "video-teste/8B50E98B-545C-4310-996E-E9288C11B394.mp4"), origem: "bruno" },
  { slug: "bruno-img2708", arquivo: "/Users/brunoarantes/Downloads/IMG_2708.MOV", origem: "bruno" }, // banca 14: vídeo INÉDITO (talking head cru, 16 s)
  { slug: "bruno-9579", arquivo: path.join(DADOS, "video-teste/957907d9-8dae-4216-b845-0db7d45079f7.mp4"), origem: "bruno" },
];

const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const so = arg("--so")?.split(",");

// ---------- livro de gasto ----------
interface Gasto { tarefa: string; modelo: string; dolares: number; em: string }
export const lerLivro = (): Gasto[] => (existsSync(LIVRO) ? (JSON.parse(readFileSync(LIVRO, "utf8")) as Gasto[]) : []);
export const gastoTotal = () => lerLivro().reduce((s, g) => s + g.dolares, 0);
export function anotar(tarefa: string, modelo: string, dolares: number) {
  mkdirSync(path.dirname(LIVRO), { recursive: true });
  writeFileSync(LIVRO, JSON.stringify([...lerLivro(), { tarefa, modelo, dolares, em: new Date().toISOString() }], null, 1));
}
function conferirTeto(reserva: number) {
  if (gastoTotal() + reserva > TETO) throw new Error(`Teto da Onda 1 (US$ ${TETO}) estouraria: já foram US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------- os dois braços (puro, testável) ----------

/** Braço A: o mesmo vídeo sem nenhum corte de fala, sem gancho e sem apará. A legenda e o estilo visual ficam como no B. */
export function bracoCru(b: EdicaoVideo, duracaoMs: number): EdicaoVideo {
  return {
    ...b,
    trechos: [{ ini_ms: 0, fim_ms: duracaoMs }],
    aparar: { inicio_ms: 0, fim_ms: duracaoMs },
    gancho_tela: { ...b.gancho_tela, texto: "" },
  };
}

function tarefaLocal(edicao: EdicaoVideo, t: Transcricao) {
  const falso = { linkLeitura: () => "https://local/", linkEnvio: () => "https://local/" } as unknown as Parameters<typeof tarefaDeRender>[1];
  const v: VideoDaTarefa = { id: "local", conta_id: "local", r2_key: "local", edicao, transcricao: t };
  return tarefaDeRender(v, falso, { mp4: "local", capa: "local" }, { retorno: "https://local/", segredo: "local" }).render!;
}

// ---------- preparar ----------

async function preparar() {
  mkdirSync(SAIDA, { recursive: true });
  const lista = listaDeVideos().filter((v) => !so || so.includes(v.slug));
  const medidas: Record<string, unknown>[] = [];
  for (const v of lista) {
    const pasta = path.join(SAIDA, v.slug);
    mkdirSync(pasta, { recursive: true });
    const video = path.resolve(v.arquivo);
    const info = await infoDoVideo(video);
    const arqT = path.join(pasta, "transcricao.json");
    let t: Transcricao;
    if (existsSync(arqT)) t = JSON.parse(readFileSync(arqT, "utf8"));
    else {
      conferirTeto(0.02);
      const r = await transcreverVideo(video, { provedor: "whisper-1", idioma: "pt" });
      t = r.transcricao;
      writeFileSync(arqT, JSON.stringify(t, null, 1));
      anotar(`lente:r22:transcricao:${v.slug}`, "whisper-1", r.custo_usd);
      console.log(`${v.slug}: ${t.palavras.length} palavras, US$ ${r.custo_usd.toFixed(4)}`);
    }
    const silencios = await detectarSilencios(video, { duracaoMs: info.duracao_ms });
    const energia = await medirEnergia(video);
    const base = edicaoAutomatica(t, { duracao_s: info.duracao_ms / 1000, marca: { cor: "#7C3AED", fonte: "Montserrat" }, silencios, energia, ...(v.nicho ? { nicho: v.nicho } : {}) });
    // G5: o gancho sai da faixa em que o vídeo de origem já tem texto ou gráfico (só quando mede e o estilo não é escolha do founder).
    const bandas = await medirBandasDoGancho(video, caminhoFfmpeg());
    const b = aplicarPosicaoLivre(base, bandas);
    const a = bracoCru(b, info.duracao_ms);
    const rB = tarefaLocal(b, t);
    const rA = tarefaLocal(a, t);
    const tempos: Record<string, number> = {};
    const luf: Record<string, number | null> = {};
    for (const [braco, r, zooms] of [["A", rA, undefined], ["B", rB, rB.zooms]] as const) {
      const ini = Date.now();
      const tmp = path.join(pasta, `tmp-${braco}`);
      mkdirSync(tmp, { recursive: true });
      const out = await renderizarParaArquivo({ entrada: video, ass: r.ass, trechos: r.trechos, pasta: tmp, fontes: FONTES, zooms, ffmpeg: caminhoFfmpeg() });
      copyFileSync(out.arquivo, path.join(pasta, `${braco}.mp4`));
      tempos[braco] = Date.now() - ini;
      luf[braco] = out.lufs;
    }
    const trB = trechosFinais(b);
    const durB = trB.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
    const palavrasB = palavrasFinais(b, t).length;
    const m = {
      slug: v.slug, origem: v.origem, nicho: v.nicho ?? null, original_s: +(info.duracao_ms / 1000).toFixed(1), palavras: t.palavras.length,
      B: {
        duracao_s: +(durB / 1000).toFixed(1), trechos: trB.length, cortes_por_min: +(((trB.length - 1) * 60000) / Math.max(durB, 1)).toFixed(1),
        palavras_na_legenda: palavrasB, zooms: rB.zooms?.length ?? 0, gancho: b.gancho_tela.texto, estilo_edicao: b.estilo_edicao?.id ?? null, lufs: luf.B, render_s: +(tempos.B / 1000).toFixed(1),
      },
      A: { duracao_s: +(info.duracao_ms / 1000).toFixed(1), lufs: luf.A, render_s: +(tempos.A / 1000).toFixed(1) },
    };
    writeFileSync(path.join(pasta, "edicao-B.json"), JSON.stringify(b, null, 1));
    writeFileSync(path.join(pasta, "medidas.json"), JSON.stringify(m, null, 1));
    medidas.push(m);
    console.log(JSON.stringify(m));
  }
  // Sorteio às cegas: X e Y; a chave fica em coordenacao/ (não é para o juiz nem para o Bruno ver antes).
  const pares = path.join(SAIDA, "pares");
  const coord = path.join(SAIDA, "coordenacao");
  mkdirSync(pares, { recursive: true });
  mkdirSync(coord, { recursive: true });
  const chaveArq = path.join(coord, "chave.json");
  const chave: Record<string, { A: "A" | "B"; B: "A" | "B" }> = existsSync(chaveArq) ? JSON.parse(readFileSync(chaveArq, "utf8")) : {};
  for (const v of lista) {
    const aleatorio = parseInt(createHash("sha256").update(`r22-cortes-${v.slug}`).digest("hex").slice(0, 4), 16) % 2 === 0;
    chave[v.slug] = aleatorio ? { A: "A", B: "B" } : { A: "B", B: "A" }; // qual braço virou o "A" da banca e qual o "B"
    const lados = chave[v.slug];
    mkdirSync(path.join(pares, v.slug), { recursive: true });
    copyFileSync(path.join(SAIDA, v.slug, `${lados.A}.mp4`), path.join(pares, v.slug, "A.mp4"));
    copyFileSync(path.join(SAIDA, v.slug, `${lados.B}.mp4`), path.join(pares, v.slug, "B.mp4"));
  }
  writeFileSync(chaveArq, JSON.stringify(chave, null, 1));
  writeFileSync(path.join(SAIDA, "medidas.json"), JSON.stringify(medidas, null, 1));
  console.log(`Gasto da Onda 1 até agora: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------- juiz ----------
export type Lado = "A" | "B" | "empate";
export function escolhaParaAB(escolha: string, primeiro: "A" | "B"): Lado {
  if (escolha !== "1" && escolha !== "2") return "empate";
  const segundo = primeiro === "A" ? "B" : "A";
  return escolha === "1" ? primeiro : segundo;
}
export function veredicto(ordemA: Lado, ordemB: Lado): { vencedor: Lado; motivo_do_empate: string | null } {
  if (ordemA !== "empate" && ordemA === ordemB) return { vencedor: ordemA, motivo_do_empate: null };
  if (ordemA === "empate" && ordemB === "empate") return { vencedor: "empate", motivo_do_empate: "as duas ordens viram empate" };
  if (ordemA !== "empate" && ordemB !== "empate") return { vencedor: "empate", motivo_do_empate: "as duas ordens discordam (viés de posição)" };
  return { vencedor: "empate", motivo_do_empate: "só uma das ordens escolheu um vídeo" };
}
const PERGUNTAS = ["viral", "humano", "marca", "clareza", "menos_ia"] as const;

const SISTEMA = `Você é um avaliador de vídeos curtos de Instagram (Reels) para pequenos negócios brasileiros e julga como o Bruno, o dono do produto. Ele escolhe o vídeo por cinco perguntas:

1. MAIOR POTENCIAL VIRAL: qual dos dois tem mais chance de prender a pessoa que rola o feed, passar dos primeiros segundos, ser assistido até o fim, salvo ou mandado para alguém? Pense no gancho de abertura, no ritmo dos cortes, no motivo para continuar assistindo.
2. MAIS HUMANO: qual parece feito por uma pessoa de verdade para outra pessoa, com a presença de quem fala, natural, sem cara de máquina ou de propaganda montada? Um corte que come o jeito de falar da pessoa ou que soa picotado conta contra.
3. MELHOR CONTEXTO DA MARCA: qual deixa mais claro o assunto e o que a pessoa oferece ou defende?
4. MAIS CLARO: qual dá para entender de primeira, sem se perder, com a fala e a legenda dizendo a mesma coisa?
5. MENOS CARA DE IA OU DE TEMPLATE: qual parece editado por um editor humano, no estilo CapCut e Reels nativo, e qual parece feito por IA ou por um modelo pronto de animação? Edição humana: cortes e zooms que seguem o ritmo da fala, elementos que entram na hora da palavra e saem logo, formas e cores simples e consistentes com a marca, um efeito por ideia, imagens que mostram o que a pessoa diz. Cara de IA ou de template: o mesmo cartão ou animação genérica em qualquer vídeo, brilho, partículas, gradiente, vidro, sombra pesada, vários efeitos ao mesmo tempo, imagens genéricas que não têm a ver com a frase.

Assista e ouça os dois vídeos inteiros (imagem e áudio). Eles são a mesma gravação: julgue cada versão inteira como a pessoa que rola o feed a veria, não por detalhe técnico. Não prefira um vídeo pela ordem em que ele aparece nem por ser mais longo ou mais curto. Responda "empate" só quando de fato não dá para dizer qual é melhor naquela pergunta.`;
const PEDIDO = `Os dois vídeos estão acima: o Vídeo 1 e o Vídeo 2. Responda as cinco perguntas, uma escolha para cada.
Responda só com o JSON: {"viral": {"escolha": "1" | "2" | "empate", "motivo": "até duas frases curtas, dizendo o que você viu ou ouviu"}, "humano": {...}, "marca": {...}, "clareza": {...}, "menos_ia": {...}}`;
const SCHEMA = {
  type: "OBJECT",
  properties: Object.fromEntries(PERGUNTAS.map((p) => [p, { type: "OBJECT", properties: { escolha: { type: "STRING", enum: ["1", "2", "empate"] }, motivo: { type: "STRING" } }, required: ["escolha", "motivo"] }])),
  required: [...PERGUNTAS],
};

interface Ordem { primeiro: "A" | "B"; respostas: Record<string, { escolha: string; motivo: string }>; tokens: TokensGemini; dolares: number }

async function perguntar(chave: string, primeiro: ArquivoGemini, segundo: ArquivoGemini, quem: "A" | "B"): Promise<Ordem> {
  const corpo = {
    systemInstruction: { parts: [{ text: SISTEMA }] },
    contents: [{ role: "user", parts: [
      { text: "Vídeo 1:" }, { fileData: { mimeType: "video/mp4", fileUri: primeiro.uri }, videoMetadata: { fps: FPS_JUIZ } },
      { text: "Vídeo 2:" }, { fileData: { mimeType: "video/mp4", fileUri: segundo.uri }, videoMetadata: { fps: FPS_JUIZ } },
      { text: PEDIDO },
    ] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0, maxOutputTokens: 4000, thinkingConfig: { thinkingLevel: "low" } },
  };
  let ultimo = "";
  for (let i = 0; i < 2; i++) {
    const res = await fetch(`${BASE}/v1beta/models/${MODELO}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": chave }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(240_000) });
    if (!res.ok) { ultimo = `HTTP ${res.status}`; await new Promise((r) => setTimeout(r, 4000)); continue; }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } };
    const texto = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
    const u = data.usageMetadata ?? {};
    const tokens = { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    const dolares = custoGemini(MODELO, tokens);
    anotar(`lente:r22:juiz:${quem}-primeiro`, MODELO, dolares);
    try {
      const j = JSON.parse(texto) as Record<string, { escolha?: unknown; motivo?: unknown }>;
      return { primeiro: quem, respostas: Object.fromEntries(PERGUNTAS.map((p) => [p, { escolha: String(j[p]?.escolha ?? "empate"), motivo: String(j[p]?.motivo ?? "").trim() }])), tokens, dolares };
    } catch { ultimo = "resposta fora do JSON"; }
  }
  throw new Error(`Gemini não respondeu (${ultimo}).`);
}

async function julgar() {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) throw new Error("Sem GEMINI_API_KEY (use --env-file=.env.local).");
  const lista = readdirSync(path.join(SAIDA, "pares")).filter((s) => !so || so.includes(s));
  mkdirSync(path.join(SAIDA, "juiz"), { recursive: true });
  for (const slug of lista) {
    const arqJ = path.join(SAIDA, "juiz", `${slug}.json`);
    if (existsSync(arqJ)) { console.log(`${slug}: já julgado.`); continue; }
    conferirTeto(0.08);
    const subidos = {} as Record<"A" | "B", ArquivoGemini>;
    try {
      for (const lado of ["A", "B"] as const) subidos[lado] = await enviarVideoGemini(readFileSync(path.join(SAIDA, "pares", slug, `${lado}.mp4`)), "video/mp4", `r22-${slug}-${lado}`, { chave });
      const ordens: Ordem[] = [];
      for (const primeiro of ["A", "B"] as const) ordens.push(await perguntar(chave, subidos[primeiro], subidos[primeiro === "A" ? "B" : "A"], primeiro));
      const porPergunta = Object.fromEntries(PERGUNTAS.map((p) => {
        const a = escolhaParaAB(ordens[0].respostas[p].escolha, "A");
        const b = escolhaParaAB(ordens[1].respostas[p].escolha, "B");
        return [p, { ...veredicto(a, b), ordem_A_primeiro: { escolha: a, motivo: ordens[0].respostas[p].motivo }, ordem_B_primeiro: { escolha: b, motivo: ordens[1].respostas[p].motivo } }];
      }));
      writeFileSync(arqJ, JSON.stringify({ slug, modelo: MODELO, fps: FPS_JUIZ, perguntas: porPergunta, dolares: ordens.reduce((s, o) => s + o.dolares, 0) }, null, 1));
      console.log(`${slug}: ${PERGUNTAS.map((p) => `${p}=${(porPergunta[p] as { vencedor: string }).vencedor}`).join(" ")} US$ ${(ordens[0].dolares + ordens[1].dolares).toFixed(4)}`);
    } finally {
      for (const lado of ["A", "B"] as const) if (subidos[lado]) await apagarVideoGemini(subidos[lado].name, { chave });
    }
  }
  console.log(`Gasto da Onda 1: US$ ${gastoTotal().toFixed(4)} de US$ ${TETO}.`);
}

// ---------- relatório ----------
function relatorio() {
  const chave = JSON.parse(readFileSync(path.join(SAIDA, "coordenacao/chave.json"), "utf8")) as Record<string, { A: "A" | "B"; B: "A" | "B" }>;
  const linhas: string[] = [];
  const placar: Record<string, Record<string, number>> = Object.fromEntries(PERGUNTAS.map((p) => [p, { [NOMES_DOS_BRACOS[0]]: 0, [NOMES_DOS_BRACOS[1]]: 0, empate: 0 }]));
  const apertos: { slug: string; pontos: number }[] = [];
  for (const slug of Object.keys(chave)) {
    const arq = path.join(SAIDA, "juiz", `${slug}.json`);
    if (!existsSync(arq)) continue;
    const j = JSON.parse(readFileSync(arq, "utf8")) as { perguntas: Record<string, { vencedor: Lado; motivo_do_empate: string | null }> };
    let aperto = 0;
    const cel: string[] = [];
    for (const p of PERGUNTAS) {
      const v = j.perguntas[p].vencedor;
      const braco = v === "empate" ? "empate" : chave[slug][v] === "A" ? NOMES_DOS_BRACOS[0] : NOMES_DOS_BRACOS[1]; // chave[slug][lado] = braço (A = o primeiro nome, B = o segundo)
      placar[p][braco]++;
      if (braco === "empate") aperto += j.perguntas[p].motivo_do_empate?.includes("discordam") ? 2 : 1;
      cel.push(braco);
    }
    apertos.push({ slug, pontos: aperto });
    linhas.push(`| ${slug} | ${cel.join(" | ")} |`);
  }
  const m = JSON.parse(readFileSync(path.join(SAIDA, "medidas.json"), "utf8")) as { slug: string; original_s: number; B: { duracao_s: number; cortes_por_min: number; zooms: number } }[];
  const md = [
    `| vídeo | ${PERGUNTAS.join(" | ")} |`, `|---|${PERGUNTAS.map(() => "---").join("|")}|`, ...linhas, "",
    "Placar (vídeos): " + PERGUNTAS.map((p) => `${p}: ${NOMES_DOS_BRACOS[1]} ${placar[p][NOMES_DOS_BRACOS[1]]}, ${NOMES_DOS_BRACOS[0]} ${placar[p][NOMES_DOS_BRACOS[0]]}, empate ${placar[p].empate}`).join("; "), "",
    "Medidas do B (R15): " + m.map((x) => `${x.slug} ${x.original_s}s→${x.B.duracao_s}s, ${x.B.cortes_por_min} cortes/min, ${x.B.zooms} zooms`).join("; "), "",
    "Mais apertados (para o Bruno): " + apertos.sort((a, b) => b.pontos - a.pontos).slice(0, 3).map((x) => x.slug).join(", "),
  ].join("\n");
  writeFileSync(path.join(SAIDA, "relatorio.md"), md);
  console.log(md);
}

if (process.argv[1]?.endsWith("r22-banca-cortes.ts")) {
  const f = process.argv.includes("--preparar") ? preparar : process.argv.includes("--julgar") ? julgar : process.argv.includes("--relatorio") ? () => relatorio() : null;
  if (!f) console.log("Use --preparar, --julgar ou --relatorio.");
  else void Promise.resolve(f()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
void statSync;
