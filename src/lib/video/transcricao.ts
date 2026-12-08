// Transcrição do vídeo enviado, com tempo por palavra (a legenda e os cortes da edição automática dependem dele).
// Fluxo: ffmpeg tira só o áudio (mono, 16 kHz, MP3 ~32 kbps: 10 min viram ~2,4 MB) direto do caminho local ou do
// link assinado do R2 (lê por HTTP com range, sem baixar o vídeo inteiro antes) -> provedor -> palavras em ms.
// Provedor trocável por TRANSCRICAO_VIDEO_PROVEDOR:
// - "whisper-1" (OPENAI_API_KEY): o único modelo da OpenAI com timestamp_granularities=word. US$ 0,006 por minuto.
//   As palavras vêm sem pontuação; ela é copiada do texto corrido para a palavra (a legenda precisa dela).
// - "scribe" (ELEVENLABS_API_KEY): Scribe v2 (ELEVENLABS_STT_MODEL troca), US$ 0,22 por hora mais 0,05 com
//   keyterms. As palavras já vêm com pontuação e com logprob (vira a confiança).
// Padrão: whisper-1 com a chave da OpenAI, senão scribe com a da ElevenLabs, senão indisponível (e em DEMO_MODE).
// Binários: FFMPEG_PATH / FFPROBE_PATH, senão ffmpeg-static / ffprobe-static se estiverem instalados, senão o PATH.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, promises as fs } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { ErroTranscricao, limparVocabulario, linhaUsoTranscricao } from "@/lib/transcricao";
import { PROVEDORES_TRANSCRICAO_VIDEO, type Palavra, type ProvedorTranscricaoVideo, type Transcricao } from "./contrato";
import { registrarLinhaIa } from "@/lib/llm/medidor";

/** Preço por minuto de áudio. whisper-1: US$ 0,006/min. Scribe v2: US$ 0,22/h, mais 0,05/h com keyterms. */
export const PRECO_MINUTO_USD = { "whisper-1": 0.006, scribe: 0.22 / 60, scribe_termos: 0.05 / 60 } as const;
/** Teto de arquivo da OpenAI (25 MB). Em 32 kbps dá mais de 1 h e meia de áudio. */
export const MAX_BYTES_WHISPER = 25 * 1024 * 1024;
/** Prazo padrão de cada etapa (extração e transcrição). Vídeo de 10 min volta bem antes disso. */
export const PRAZO_PADRAO_MS = 180_000;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
/** Variáveis de ambiente (process.env ou um objeto nos testes). */
export type Ambiente = Record<string, string | undefined>;

export interface DepsTranscricaoVideo {
  fetch?: FetchLike;
  /** Pasta do MP3 temporário (padrão os.tmpdir()); os testes usam uma só deles. */
  pastaTemporaria?: string;
  /** Chaves no lugar do process.env (testes e scripts). */
  env?: Ambiente;
}

// ---------------------------------------------------------------------------------------------------------------
// Binários

/** Tenta um pacote opcional sem quebrar quando ele não está instalado (nome em variável: o bundler não o resolve). */
function pacoteOpcional(nome: string): unknown {
  try {
    return createRequire(path.join(process.cwd(), "package.json"))(nome);
  } catch {
    return null;
  }
}

function caminhoDoPacote(m: unknown): string | null {
  if (typeof m === "string") return m;
  if (m && typeof m === "object") {
    const o = m as { path?: unknown; default?: unknown };
    if (typeof o.path === "string") return o.path;
    if (typeof o.default === "string") return o.default;
  }
  return null;
}

/** ffmpeg: FFMPEG_PATH, senão ffmpeg-static, senão "ffmpeg" do PATH. */
export function caminhoFfmpeg(env: Ambiente = process.env): string {
  const doEnv = env.FFMPEG_PATH?.trim();
  if (doEnv) return doEnv;
  const estatico = caminhoDoPacote(pacoteOpcional("ffmpeg-static"));
  // Caminho que só existe no modo local (na Vercel quem roda o ffmpeg é o VPS): sem o comentário, o Next rastreia o
  // projeto inteiro em toda rota que importa este arquivo e o deploy passa do limite de funções.
  if (estatico && existsSync(/*turbopackIgnore: true*/ estatico)) return estatico;
  return "ffmpeg";
}

/** ffprobe: FFPROBE_PATH, senão ffprobe-static, senão o que estiver ao lado do ffmpeg, senão "ffprobe" do PATH. */
export function caminhoFfprobe(env: Ambiente = process.env): string {
  const doEnv = env.FFPROBE_PATH?.trim();
  if (doEnv) return doEnv;
  const estatico = caminhoDoPacote(pacoteOpcional("ffprobe-static"));
  if (estatico && existsSync(/*turbopackIgnore: true*/ estatico)) return estatico;
  const ffmpeg = caminhoFfmpeg(env);
  if (path.isAbsolute(ffmpeg)) {
    const vizinho = path.join(path.dirname(ffmpeg), process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
    if (existsSync(vizinho)) return vizinho;
  }
  return "ffprobe";
}

interface Execucao {
  codigo: number | null;
  stdout: string;
  stderr: string;
}

/** Roda um binário com args em array (sem shell) e mata o processo no prazo. */
function executar(binario: string, args: string[], prazoMs: number): Promise<Execucao> {
  return new Promise((resolve, reject) => {
    const filho = spawn(binario, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let estourou = false;
    const relogio = setTimeout(() => {
      estourou = true;
      filho.kill("SIGKILL");
    }, prazoMs);
    filho.stdout.on("data", (d: Buffer) => { if (stdout.length < 64_000) stdout += d.toString(); });
    filho.stderr.on("data", (d: Buffer) => { if (stderr.length < 64_000) stderr += d.toString(); });
    filho.on("error", (e) => {
      clearTimeout(relogio);
      reject(e);
    });
    filho.on("close", (codigo) => {
      clearTimeout(relogio);
      if (estourou) reject(new ErroTranscricao("falhou", "A extração do áudio passou do tempo."));
      else resolve({ codigo, stdout, stderr });
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Extração do áudio

export interface OpcoesExtracao {
  /** Padrão PRAZO_PADRAO_MS. */
  timeoutMs?: number;
  env?: Ambiente;
}

export interface AudioExtraido {
  caminho: string;
  bytes: number;
  duracao_s: number;
}

/** Caminho novo para o MP3 temporário, em `pasta` (padrão os.tmpdir()). */
export function caminhoAudioTemporario(pasta: string = os.tmpdir()): string {
  return path.join(pasta, `vozel-audio-${randomUUID()}.mp3`);
}

/**
 * Entrada aceita pelo ffmpeg: https (link assinado do R2) ou caminho local absoluto. Outros protocolos do ffmpeg
 * (file:, concat:, http sem TLS...) ficam de fora, e o caminho absoluto impede que um nome com "-" vire opção.
 */
function entradaSegura(entrada: string): { valor: string; remoto: boolean } {
  const t = entrada.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[a-z]:[\\/]/i.test(t)) {
    if (!/^https:\/\//i.test(t)) throw new ErroTranscricao("falhou", "Endereço do vídeo inválido.");
    return { valor: t, remoto: true };
  }
  if (!t) throw new ErroTranscricao("falhou", "Endereço do vídeo inválido.");
  return { valor: path.resolve(t), remoto: false };
}

/** Duração pelo ffprobe; sem ffprobe, pela taxa fixa de 32 kbps do MP3 gerado. */
async function duracaoDoAudio(caminho: string, bytes: number, env: Ambiente): Promise<number> {
  try {
    const r = await executar(
      caminhoFfprobe(env),
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", caminho],
      15_000,
    );
    const s = Number.parseFloat(r.stdout.trim());
    if (r.codigo === 0 && Number.isFinite(s) && s > 0) return s;
  } catch {
    // cai na estimativa
  }
  return (bytes * 8) / 32_000;
}

/**
 * Tira só o áudio (mono, 16 kHz, MP3 32 kbps) de `entrada` (caminho local ou https assinado) para `destino`.
 * O stderr do ffmpeg não vai para o log nem para o erro: ele repete o link assinado.
 */
export async function extrairAudio(entrada: string, destino: string, opcoes: OpcoesExtracao = {}): Promise<AudioExtraido> {
  const env = opcoes.env ?? process.env;
  const { valor, remoto } = entradaSegura(entrada);
  const args = ["-nostdin", "-hide_banner", "-loglevel", "error"];
  // Link do R2: religa se a conexão cair no meio (vídeo grande).
  if (remoto) args.push("-reconnect", "1", "-reconnect_on_network_error", "1", "-reconnect_delay_max", "5");
  args.push("-i", valor, "-vn", "-sn", "-dn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", "-f", "mp3", "-y", destino);
  const inicio = Date.now();
  let r: Execucao;
  try {
    r = await executar(caminhoFfmpeg(env), args, opcoes.timeoutMs ?? PRAZO_PADRAO_MS);
  } catch (e) {
    await fs.rm(destino, { force: true }).catch(() => {});
    if (e instanceof ErroTranscricao) throw e;
    const semBinario = (e as NodeJS.ErrnoException)?.code === "ENOENT";
    console.error(`[video] extracao falhou ${semBinario ? "sem ffmpeg" : "spawn"} ${Date.now() - inicio}ms`);
    throw new ErroTranscricao("falhou", semBinario ? "O ffmpeg não está instalado no servidor." : "Não deu para ler o áudio do vídeo.");
  }
  if (r.codigo !== 0) {
    await fs.rm(destino, { force: true }).catch(() => {});
    const semSom = /does not contain any stream|matches no streams|Output file is empty/i.test(r.stderr);
    console.error(`[video] extracao falhou codigo=${r.codigo}${semSom ? " sem_audio" : ""} ${Date.now() - inicio}ms`);
    if (semSom) throw new ErroTranscricao("vazia", "O vídeo não tem som.");
    throw new ErroTranscricao("falhou", "Não deu para ler o áudio do vídeo.");
  }
  const bytes = (await fs.stat(destino).catch(() => null))?.size ?? 0;
  if (!bytes) {
    await fs.rm(destino, { force: true }).catch(() => {});
    throw new ErroTranscricao("vazia", "O vídeo não tem som.");
  }
  const duracao_s = await duracaoDoAudio(destino, bytes, env);
  return { caminho: destino, bytes, duracao_s };
}

// ---------------------------------------------------------------------------------------------------------------
// Normalização comum

export interface PalavraBruta {
  texto: string;
  /** Segundos. */
  ini: number;
  fim: number;
  confianca?: number;
}

/** Palavras em ordem de início, sem texto vazio ou só de símbolo, em ms inteiros, com fim >= ini e confiança entre 0 e 1. */
export function normalizarPalavras(brutas: PalavraBruta[]): Palavra[] {
  const out: { p: Palavra; i: number }[] = [];
  brutas.forEach((b, i) => {
    const texto = typeof b?.texto === "string" ? b.texto.replace(/\s+/g, " ").trim() : "";
    // Só símbolo ("♪", "-") não é palavra: o whisper marca música assim.
    if (!/[\p{L}\p{N}]/u.test(texto) || !Number.isFinite(b.ini) || !Number.isFinite(b.fim)) return;
    const ini_ms = Math.max(0, Math.round(b.ini * 1000));
    const fim_ms = Math.max(ini_ms, Math.round(b.fim * 1000));
    const p: Palavra = { texto, ini_ms, fim_ms };
    if (typeof b.confianca === "number" && Number.isFinite(b.confianca)) p.confianca = Math.min(1, Math.max(0, b.confianca));
    out.push({ p, i });
  });
  return out.sort((a, b) => a.p.ini_ms - b.p.ini_ms || a.i - b.i).map((x) => x.p);
}

function chave(t: string): string {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * As palavras do whisper-1 vêm sem pontuação e o texto corrido vem com ela: copia a forma do texto ("Olá," em vez
 * de "Olá") quando a palavra bate com o próximo pedaço do texto (olhando até 3 pedaços adiante). O que não bate
 * fica como veio.
 */
export function pontuarPelasFrases(palavras: Palavra[], texto: string): Palavra[] {
  const pedacos = texto.split(/\s+/).filter(Boolean);
  let j = 0;
  return palavras.map((p) => {
    const k = chave(p.texto);
    if (!k) return p;
    for (let d = 0; d < 4 && j + d < pedacos.length; d++) {
      if (chave(pedacos[j + d]) === k) {
        const forma = pedacos[j + d];
        j += d + 1;
        return { ...p, texto: forma };
      }
    }
    return p;
  });
}

function montar(provedor: ProvedorTranscricaoVideo, idioma: string, palavras: Palavra[]): Transcricao {
  if (!palavras.length) throw new ErroTranscricao("vazia", "Não deu para ouvir fala nesse vídeo.");
  return { provedor, idioma: idioma.slice(0, 10), palavras, texto: palavras.map((p) => p.texto).join(" ") };
}

// ---------------------------------------------------------------------------------------------------------------
// Idioma

/** Nomes (whisper: "english") e códigos de 3 letras (Scribe: "eng") para o código curto (ISO 639-1). */
const IDIOMAS: Record<string, string> = {
  portuguese: "pt", por: "pt", english: "en", eng: "en", spanish: "es", spa: "es", french: "fr", fra: "fr", fre: "fr",
  italian: "it", ita: "it", german: "de", deu: "de", ger: "de", dutch: "nl", nld: "nl", japanese: "ja", jpn: "ja",
  chinese: "zh", zho: "zh", chi: "zh", korean: "ko", kor: "ko", russian: "ru", rus: "ru", arabic: "ar", ara: "ar",
  hindi: "hi", hin: "hi", polish: "pl", pol: "pl", turkish: "tr", tur: "tr", catalan: "ca", cat: "ca",
};

/**
 * Código curto do idioma que o provedor detectou ("english" -> "en", "por" -> "pt", "pt-BR" -> "pt"). Sem resposta
 * do provedor, "pt" (o público do vozel.ai); nome desconhecido fica como veio, cortado em 10 letras.
 */
export function codigoDoIdioma(bruto: unknown): string {
  if (typeof bruto !== "string" || !bruto.trim()) return "pt";
  const t = bruto.trim().toLowerCase();
  if (/^[a-z]{2}([-_][a-z]{2,4})?$/.test(t)) return t.slice(0, 2);
  return IDIOMAS[t] ?? (t.replace(/[^a-z-]/g, "").slice(0, 10) || "pt");
}

// ---------------------------------------------------------------------------------------------------------------
// Provedores

export interface EntradaAudioVideo {
  audio: Uint8Array;
  /** Com a extensão certa (a OpenAI descobre o formato por ela). */
  nomeArquivo: string;
  mime: string;
  /** Nomes e termos da conta que devem sair escritos do jeito certo. */
  termos?: string[];
  /**
   * ISO 639-1 para forçar o idioma. Ausente (o normal no vídeo): o provedor detecta sozinho e o idioma detectado vai
   * em transcricao.idioma (decisão do Bruno: o founder pode gravar em inglês).
   */
  idioma?: string;
  /** Duração medida na extração: base do custo quando o provedor não informa. */
  duracao_s?: number | null;
}

export interface ResultadoProvedorVideo {
  transcricao: Transcricao;
  provedor: ProvedorTranscricaoVideo;
  modelo: string;
  custo_usd: number;
  /** Tempo da chamada ao provedor. */
  ms: number;
  /** Duração do áudio usada no custo. */
  segundos: number;
}

export interface OpcoesProvedor {
  timeoutMs?: number;
  deps?: DepsTranscricaoVideo;
}

async function chamar(fetcher: FetchLike, url: string, init: RequestInit, modelo: string): Promise<unknown> {
  const inicio = Date.now();
  let res: Response;
  try {
    res = await fetcher(url, init);
  } catch (e) {
    console.error(`[ia] transcricao ${modelo} falhou ${e instanceof Error ? e.name : "erro"} ${Date.now() - inicio}ms`);
    throw new ErroTranscricao("falhou", "A transcrição não respondeu a tempo.");
  }
  // Só o status vai para o log: o corpo pode repetir parte do pedido.
  if (!res.ok) {
    console.error(`[ia] transcricao ${modelo} falhou HTTP ${res.status} ${Date.now() - inicio}ms`);
    throw new ErroTranscricao("falhou", "A transcrição falhou.");
  }
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== "object") throw new ErroTranscricao("falhou", "A transcrição voltou num formato inesperado.");
  return data;
}

function segundosDe(...candidatos: unknown[]): number {
  for (const c of candidatos) if (typeof c === "number" && Number.isFinite(c) && c > 0) return c;
  return 0;
}

const arredondar = (usd: number) => Math.round(usd * 1e6) / 1e6;

/** whisper-1 com verbose_json e tempo por palavra. */
export async function transcreverWhisper(entrada: EntradaAudioVideo, opcoes: OpcoesProvedor = {}): Promise<ResultadoProvedorVideo> {
  const env = opcoes.deps?.env ?? process.env;
  const chaveApi = env.OPENAI_API_KEY;
  if (!chaveApi) throw new ErroTranscricao("sem_chave", "A transcrição do vídeo não está ligada agora.");
  if (entrada.audio.byteLength > MAX_BYTES_WHISPER) throw new ErroTranscricao("falhou", "O áudio do vídeo passou de 25 MB.");
  const modelo = "whisper-1";
  const termos = limparVocabulario(entrada.termos);
  const form = new FormData();
  form.append("file", new Blob([entrada.audio as BlobPart], { type: entrada.mime }), entrada.nomeArquivo);
  form.append("model", modelo);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  if (entrada.idioma) form.append("language", entrada.idioma);
  // Só os termos, escritos certo, sem palavra de nenhum idioma em volta: o prompt puxa a detecção do idioma.
  if (termos.length) form.append("prompt", `${termos.join(", ")}.`.slice(0, 1000));
  const inicio = Date.now();
  const data = (await chamar(
    opcoes.deps?.fetch ?? fetch,
    "https://api.openai.com/v1/audio/transcriptions",
    { method: "POST", headers: { authorization: `Bearer ${chaveApi}` }, body: form, signal: AbortSignal.timeout(opcoes.timeoutMs ?? PRAZO_PADRAO_MS) },
    modelo,
  )) as { text?: unknown; duration?: unknown; words?: unknown; language?: unknown };
  const idioma = entrada.idioma ?? codigoDoIdioma(data.language);
  const ms = Date.now() - inicio;
  const brutas: PalavraBruta[] = (Array.isArray(data.words) ? (data.words as { word?: unknown; start?: unknown; end?: unknown }[]) : []).map((w) => ({
    texto: typeof w?.word === "string" ? w.word : "",
    ini: typeof w?.start === "number" ? w.start : Number.NaN,
    fim: typeof w?.end === "number" ? w.end : Number.NaN,
  }));
  const texto = typeof data.text === "string" ? data.text : "";
  const palavras = pontuarPelasFrases(normalizarPalavras(brutas), texto);
  const segundos = segundosDe(data.duration, entrada.duracao_s, (palavras.at(-1)?.fim_ms ?? 0) / 1000);
  registrarLinhaIa(linhaUsoTranscricao(modelo, segundos, ms));
  return {
    transcricao: montar("whisper-1", idioma, palavras),
    provedor: "whisper-1",
    modelo,
    custo_usd: arredondar((segundos / 60) * PRECO_MINUTO_USD["whisper-1"]),
    ms,
    segundos,
  };
}

/** ElevenLabs Scribe com tempo por palavra; espaços e eventos de áudio ficam de fora. */
export async function transcreverScribe(entrada: EntradaAudioVideo, opcoes: OpcoesProvedor = {}): Promise<ResultadoProvedorVideo> {
  const env = opcoes.deps?.env ?? process.env;
  const chaveApi = env.ELEVENLABS_API_KEY;
  if (!chaveApi) throw new ErroTranscricao("sem_chave", "A transcrição do vídeo não está ligada agora.");
  const modelo = env.ELEVENLABS_STT_MODEL?.trim() || "scribe_v2";
  const termos = limparVocabulario(entrada.termos);
  const form = new FormData();
  form.append("file", new Blob([entrada.audio as BlobPart], { type: entrada.mime }), entrada.nomeArquivo);
  form.append("model_id", modelo);
  if (entrada.idioma) form.append("language_code", entrada.idioma);
  form.append("timestamps_granularity", "word");
  form.append("tag_audio_events", "false");
  for (const t of termos) form.append("keyterms", t);
  const inicio = Date.now();
  const data = (await chamar(
    opcoes.deps?.fetch ?? fetch,
    "https://api.elevenlabs.io/v1/speech-to-text",
    { method: "POST", headers: { "xi-api-key": chaveApi }, body: form, signal: AbortSignal.timeout(opcoes.timeoutMs ?? PRAZO_PADRAO_MS) },
    modelo,
  )) as { audio_duration_secs?: unknown; words?: unknown; language_code?: unknown };
  const idioma = entrada.idioma ?? codigoDoIdioma(data.language_code);
  const ms = Date.now() - inicio;
  type PalavraScribe = { text?: unknown; start?: unknown; end?: unknown; type?: unknown; logprob?: unknown };
  const brutas: PalavraBruta[] = (Array.isArray(data.words) ? (data.words as PalavraScribe[]) : [])
    .filter((w) => w && typeof w === "object" && (w.type === undefined || w.type === "word"))
    .map((w) => ({
      texto: typeof w.text === "string" ? w.text : "",
      ini: typeof w.start === "number" ? w.start : Number.NaN,
      fim: typeof w.end === "number" ? w.end : Number.NaN,
      confianca: typeof w.logprob === "number" ? Math.exp(w.logprob) : undefined,
    }));
  const palavras = normalizarPalavras(brutas);
  const segundos = segundosDe(data.audio_duration_secs, entrada.duracao_s, (palavras.at(-1)?.fim_ms ?? 0) / 1000);
  registrarLinhaIa(linhaUsoTranscricao(modelo, segundos, ms));
  const porMinuto = PRECO_MINUTO_USD.scribe + (termos.length ? PRECO_MINUTO_USD.scribe_termos : 0);
  return {
    transcricao: montar("scribe", idioma, palavras),
    provedor: "scribe",
    modelo,
    custo_usd: arredondar((segundos / 60) * porMinuto),
    ms,
    segundos,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Escolha do provedor

function ehProvedor(v: string): v is ProvedorTranscricaoVideo {
  return (PROVEDORES_TRANSCRICAO_VIDEO as readonly string[]).includes(v);
}

function temChave(p: ProvedorTranscricaoVideo, env: Ambiente): boolean {
  return Boolean(p === "whisper-1" ? env.OPENAI_API_KEY : env.ELEVENLABS_API_KEY);
}

/**
 * Provedor a usar: o de TRANSCRICAO_VIDEO_PROVEDOR quando a chave dele existe; senão whisper-1 com a chave da
 * OpenAI, scribe com a da ElevenLabs, ou null (sem chave ou DEMO_MODE).
 */
export function provedorTranscricaoVideo(env: Ambiente = process.env): ProvedorTranscricaoVideo | null {
  if (env.DEMO_MODE === "1" || env.DEMO_MODE === "true") return null;
  const escolha = env.TRANSCRICAO_VIDEO_PROVEDOR?.trim().toLowerCase() ?? "";
  if (ehProvedor(escolha) && temChave(escolha, env)) return escolha;
  for (const p of PROVEDORES_TRANSCRICAO_VIDEO) if (temChave(p, env)) return p;
  return null;
}

export function transcricaoVideoDisponivel(env: Ambiente = process.env): boolean {
  return provedorTranscricaoVideo(env) !== null;
}

/** Transcreve um áudio já extraído com o provedor pedido (ou o configurado). */
export async function transcreverAudioVideo(
  entrada: EntradaAudioVideo,
  opcoes: OpcoesProvedor & { provedor?: ProvedorTranscricaoVideo } = {},
): Promise<ResultadoProvedorVideo> {
  const provedor = opcoes.provedor ?? provedorTranscricaoVideo(opcoes.deps?.env ?? process.env);
  if (!provedor) throw new ErroTranscricao("sem_chave", "A transcrição do vídeo não está ligada agora.");
  return provedor === "scribe" ? transcreverScribe(entrada, opcoes) : transcreverWhisper(entrada, opcoes);
}

// ---------------------------------------------------------------------------------------------------------------
// Vídeo inteiro

export interface OpcoesTranscreverVideo {
  provedor?: ProvedorTranscricaoVideo;
  termos?: string[];
  idioma?: string;
  /** Prazo de cada etapa (extração e transcrição). Padrão PRAZO_PADRAO_MS. */
  timeoutMs?: number;
  deps?: DepsTranscricaoVideo;
}

export interface ResultadoTranscricaoVideo {
  transcricao: Transcricao;
  modelo: string;
  custo_usd: number;
  ms_extracao: number;
  ms_transcricao: number;
  bytes_audio: number;
  duracao_s: number;
}

/**
 * Vídeo (caminho local ou link https assinado do R2) -> áudio temporário -> transcrição com tempo por palavra.
 * O áudio temporário é apagado no fim, com erro ou sem.
 */
export async function transcreverVideo(urlOuCaminho: string, opcoes: OpcoesTranscreverVideo = {}): Promise<ResultadoTranscricaoVideo> {
  const env = opcoes.deps?.env ?? process.env;
  const provedor = opcoes.provedor ?? provedorTranscricaoVideo(env);
  if (!provedor) throw new ErroTranscricao("sem_chave", "A transcrição do vídeo não está ligada agora.");
  const destino = caminhoAudioTemporario(opcoes.deps?.pastaTemporaria);
  try {
    const inicio = Date.now();
    const audio = await extrairAudio(urlOuCaminho, destino, { timeoutMs: opcoes.timeoutMs, env });
    const ms_extracao = Date.now() - inicio;
    const bytes = await fs.readFile(/*turbopackIgnore: true*/ audio.caminho);
    const inicioT = Date.now();
    const r = await transcreverAudioVideo(
      {
        audio: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        nomeArquivo: "audio.mp3",
        mime: "audio/mpeg",
        termos: opcoes.termos,
        idioma: opcoes.idioma,
        duracao_s: audio.duracao_s,
      },
      { provedor, timeoutMs: opcoes.timeoutMs, deps: opcoes.deps },
    );
    return {
      transcricao: r.transcricao,
      modelo: r.modelo,
      custo_usd: r.custo_usd,
      ms_extracao,
      ms_transcricao: Date.now() - inicioT,
      bytes_audio: audio.bytes,
      duracao_s: audio.duracao_s,
    };
  } finally {
    await fs.rm(destino, { force: true }).catch(() => {});
  }
}
