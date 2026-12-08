// Transcrição do áudio que o founder grava no site, trocável por TRANSCRICAO_PROVIDER:
// - "openai" (padrão, OPENAI_API_KEY): gpt-transcribe, o modelo que a doc da OpenAI recomenda hoje para fala gravada
//   no idioma original (os gpt-4o-*-transcribe viraram legado). US$ 0,0045 por minuto: um áudio de 3 min sai por
//   ~US$ 0,014. O gpt-4o-mini-transcribe custa 0,003, mas é legado e não aceita as dicas de termos (keywords), que
//   são o que acerta nome de empresa, produto e cliente. OPENAI_TRANSCRIBE_MODEL troca sem mexer no código.
// - "elevenlabs" (ELEVENLABS_API_KEY): Scribe v2 (scribe_v2), US$ 0,22 por hora mais 0,05 com keyterms.
//   ELEVENLABS_STT_MODEL troca o modelo.
// Os nomes e termos da memória do founder e da empresa vão como vocabulário. Sem chave (ou DEMO_MODE),
// transcrever lança ErroTranscricao "sem_chave" e a tela oferece escrever.
import { registrarLinhaIa } from "@/lib/llm/medidor";

export type NomeProvedorTranscricao = "openai" | "elevenlabs";

export interface EntradaTranscricao {
  audio: Uint8Array;
  /** Tipo base do arquivo (audio/webm, audio/mp4...). */
  mime: string;
  /** Nome com a extensão certa: a OpenAI descobre o formato por ela. */
  nomeArquivo: string;
  /** Nomes e termos que devem sair escritos do jeito certo. */
  vocabulario?: string[];
  /** Frase curta sobre a gravação (quem fala, sobre o quê, a pergunta). */
  contexto?: string;
  /** ISO 639-1. Padrão "pt". */
  idioma?: string;
}

export interface ResultadoTranscricao {
  texto: string;
  provedor: NomeProvedorTranscricao;
  modelo: string;
  /** Duração que o provedor mediu, quando ele informa. */
  segundos: number | null;
}

export class ErroTranscricao extends Error {
  constructor(public readonly codigo: "sem_chave" | "falhou" | "vazia", mensagem: string) {
    super(mensagem);
    this.name = "ErroTranscricao";
  }
}

export interface ProvedorTranscricao {
  nome: NomeProvedorTranscricao;
  modelo: string;
  transcrever(entrada: EntradaTranscricao): Promise<ResultadoTranscricao>;
}

/** Tempo máximo de uma transcrição. Áudio de até 5 minutos volta em poucos segundos. */
const PRAZO_MS = 45_000;
/** Termos por chamada. A OpenAI não publica teto para keywords; a ElevenLabs aceita até 1.000. */
export const MAX_TERMOS = 40;

/** Linha de log no padrão "[ia]" para o ia:custo: modelo, segundos de áudio e tempo, nada do conteúdo. */
export function linhaUsoTranscricao(modelo: string, segundos: number | null, ms: number): string {
  return `[ia] transcricao ${modelo} segundos=${segundos === null ? 0 : Math.round(segundos * 10) / 10} ${ms}ms`;
}

/** Termos limpos: sem repetição, sem vazio, até 50 caracteres cada (limite da ElevenLabs). */
export function limparVocabulario(termos: string[] | undefined): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const t of termos ?? []) {
    const limpo = t.replace(/\s+/g, " ").trim();
    const chave = limpo.toLowerCase();
    if (!limpo || limpo.length > 50 || vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(limpo);
    if (out.length >= MAX_TERMOS) break;
  }
  return out;
}

function arquivo(entrada: EntradaTranscricao): Blob {
  return new Blob([entrada.audio as BlobPart], { type: entrada.mime });
}

function openai(chave: string): ProvedorTranscricao {
  const modelo = process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-transcribe";
  return {
    nome: "openai",
    modelo,
    async transcrever(entrada) {
      const termos = limparVocabulario(entrada.vocabulario);
      const idioma = entrada.idioma ?? "pt";
      const form = new FormData();
      form.append("file", arquivo(entrada), entrada.nomeArquivo);
      form.append("model", modelo);
      form.append("response_format", "json");
      // gpt-transcribe: contexto em prompt, termos literais em keywords e idiomas em languages.
      // Modelos anteriores só conhecem prompt e language: os termos vão no prompt.
      const novo = modelo.startsWith("gpt-transcribe");
      const prompt = [entrada.contexto?.trim(), !novo && termos.length ? `Termos: ${termos.join(", ")}.` : ""].filter(Boolean).join(" ");
      if (prompt) form.append("prompt", prompt.slice(0, 1500));
      if (novo) {
        for (const t of termos) form.append("keywords[]", t);
        form.append("languages[]", idioma);
      } else {
        form.append("language", idioma);
      }
      const inicio = Date.now();
      let res: Response;
      try {
        res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
          method: "POST",
          headers: { authorization: `Bearer ${chave}` },
          body: form,
          signal: AbortSignal.timeout(PRAZO_MS),
        });
      } catch (e) {
        console.error(`[ia] transcricao ${modelo} falhou ${e instanceof Error ? e.name : "erro"} ${Date.now() - inicio}ms`);
        throw new ErroTranscricao("falhou", "A transcrição não respondeu a tempo.");
      }
      // Só o status vai para o log: o corpo pode repetir parte do pedido.
      if (!res.ok) {
        console.error(`[ia] transcricao ${modelo} falhou HTTP ${res.status} ${Date.now() - inicio}ms`);
        throw new ErroTranscricao("falhou", "A transcrição falhou.");
      }
      const data = (await res.json().catch(() => null)) as { text?: unknown; usage?: { type?: string; seconds?: unknown } } | null;
      const segundos = data?.usage?.type === "duration" && typeof data.usage.seconds === "number" ? data.usage.seconds : null;
      registrarLinhaIa(linhaUsoTranscricao(modelo, segundos ?? null, Date.now() - inicio));
      const texto = typeof data?.text === "string" ? data.text.trim() : "";
      if (!texto) throw new ErroTranscricao("vazia", "Não deu para ouvir nada nesse áudio.");
      return { texto, provedor: "openai", modelo, segundos };
    },
  };
}

function elevenlabs(chave: string): ProvedorTranscricao {
  const modelo = process.env.ELEVENLABS_STT_MODEL?.trim() || "scribe_v2";
  return {
    nome: "elevenlabs",
    modelo,
    async transcrever(entrada) {
      const termos = limparVocabulario(entrada.vocabulario);
      const form = new FormData();
      form.append("file", arquivo(entrada), entrada.nomeArquivo);
      form.append("model_id", modelo);
      form.append("language_code", entrada.idioma ?? "pt");
      form.append("tag_audio_events", "false");
      for (const t of termos) form.append("keyterms", t);
      const inicio = Date.now();
      let res: Response;
      try {
        res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
          method: "POST",
          headers: { "xi-api-key": chave },
          body: form,
          signal: AbortSignal.timeout(PRAZO_MS),
        });
      } catch (e) {
        console.error(`[ia] transcricao ${modelo} falhou ${e instanceof Error ? e.name : "erro"} ${Date.now() - inicio}ms`);
        throw new ErroTranscricao("falhou", "A transcrição não respondeu a tempo.");
      }
      // Só o status vai para o log: o corpo pode repetir parte do pedido.
      if (!res.ok) {
        console.error(`[ia] transcricao ${modelo} falhou HTTP ${res.status} ${Date.now() - inicio}ms`);
        throw new ErroTranscricao("falhou", "A transcrição falhou.");
      }
      const data = (await res.json().catch(() => null)) as { text?: unknown; audio_duration_secs?: unknown; words?: { end?: unknown }[] } | null;
      // A duração vem só no modo multicanal; senão, o fim da última palavra.
      const ultima = Array.isArray(data?.words) ? data.words.at(-1)?.end : undefined;
      const segundos = typeof data?.audio_duration_secs === "number" ? data.audio_duration_secs : typeof ultima === "number" ? ultima : null;
      registrarLinhaIa(linhaUsoTranscricao(modelo, segundos, Date.now() - inicio));
      const texto = typeof data?.text === "string" ? data.text.trim() : "";
      if (!texto) throw new ErroTranscricao("vazia", "Não deu para ouvir nada nesse áudio.");
      return { texto, provedor: "elevenlabs", modelo, segundos };
    },
  };
}

/** Provedor configurado, ou null sem chave ou em DEMO_MODE. */
export function provedorTranscricao(): ProvedorTranscricao | null {
  if (process.env.DEMO_MODE === "1" || process.env.DEMO_MODE === "true") return null;
  const escolha = (process.env.TRANSCRICAO_PROVIDER || "openai").trim().toLowerCase();
  if (escolha === "elevenlabs") return process.env.ELEVENLABS_API_KEY ? elevenlabs(process.env.ELEVENLABS_API_KEY) : null;
  return process.env.OPENAI_API_KEY ? openai(process.env.OPENAI_API_KEY) : null;
}

export function transcricaoDisponivel(): boolean {
  return provedorTranscricao() !== null;
}

/** Transcreve com o provedor configurado. Sem provedor: ErroTranscricao "sem_chave". */
export async function transcrever(entrada: EntradaTranscricao): Promise<ResultadoTranscricao> {
  const provedor = provedorTranscricao();
  if (!provedor) throw new ErroTranscricao("sem_chave", "A transcrição de áudio não está ligada agora. Escreva a resposta.");
  return provedor.transcrever(entrada);
}

// ---------- Checagem de qualidade ----------

export type ProblemaTranscricao = "vazia" | "pouca_fala" | "fala_demais" | "repetitiva" | "alucinacao";

/**
 * Frases que modelos de transcrição inventam em trecho de silêncio ou ruído (vêm de legendas de vídeo).
 * Comparadas sem acento, sem pontuação e em minúsculas.
 */
const FRASES_INVENTADAS = [
  "obrigado por assistir", "obrigada por assistir", "obrigado pela atencao", "legendas pela comunidade amara org",
  "legenda adriana zanotto", "legendado por", "transcricao e legendas", "inscreva se no canal", "se inscreva no canal",
  "ative o sininho", "deixe seu like", "ate a proxima", "ate o proximo video", "tchau tchau", "musica", "aplausos", "risos",
];

function normalizar(t: string): string {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ").replace(/\s+/g, " ").trim();
}

/**
 * Sinais de transcrição ruim, sem olhar o sentido: nada de texto, pouquíssimas palavras para a duração (trecho
 * perdido ou áudio mudo), palavras demais (texto inventado), repetição em laço, ou só frases de legenda
 * inventadas. null quando parece fala de verdade. Fala em português fica perto de 2 a 3 palavras por segundo;
 * os limites são folgados para não barrar quem fala devagar ou pensa em voz alta.
 */
export function problemaDaTranscricao(texto: string, segundos: number | null): ProblemaTranscricao | null {
  const limpo = normalizar(texto);
  const palavras = limpo ? limpo.split(" ") : [];
  if (!palavras.length) return "vazia";

  let resto = ` ${limpo} `;
  for (const f of FRASES_INVENTADAS) resto = resto.split(` ${f} `).join(" ");
  if (resto.trim().split(" ").filter(Boolean).length < 3 && resto.trim() !== limpo) return "alucinacao";

  if (segundos !== null && segundos > 0) {
    const porSegundo = palavras.length / segundos;
    if (segundos >= 15 && porSegundo < 0.4) return "pouca_fala";
    if (segundos >= 5 && porSegundo > 7) return "fala_demais";
  }

  let seguidas = 1;
  for (let i = 1; i < palavras.length; i++) {
    seguidas = palavras[i] === palavras[i - 1] ? seguidas + 1 : 1;
    if (seguidas >= 8) return "repetitiva";
  }
  if (palavras.length >= 12 && new Set(palavras).size / palavras.length < 0.2) return "repetitiva";
  const frases = texto.split(/[.!?\n]+/).map(normalizar).filter((f) => f.split(" ").length >= 3);
  if (frases.length >= 4) {
    const contagem = new Map<string, number>();
    for (const f of frases) contagem.set(f, (contagem.get(f) ?? 0) + 1);
    const maior = Math.max(...contagem.values());
    if (maior >= 3 && maior * 2 >= frases.length) return "repetitiva";
  }
  return null;
}

/**
 * Termos para o vocabulário: nomes (empresa, founder, perfis) primeiro, depois palavras da memória que não são
 * comuns: siglas, nomes próprios no meio da frase e palavras com número ou maiúscula no meio (iFood, B2B).
 */
export function termosDoTexto(textos: string[], nomes: string[] = []): string[] {
  const contagem = new Map<string, number>();
  for (const texto of textos) {
    for (const frase of texto.split(/[.!?\n]+/)) {
      const palavras = frase.split(/\s+/).map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
      palavras.forEach((p, i) => {
        const sigla = /^[A-ZÀ-Ý0-9]{2,}$/.test(p) && /[A-Z]/.test(p);
        const mista = /^\p{Ll}+\p{Lu}/u.test(p) || (/\d/.test(p) && /\p{L}/u.test(p));
        const propria = i > 0 && /^\p{Lu}\p{Ll}+/u.test(p) && p.length > 2;
        if (sigla || mista || propria) contagem.set(p, (contagem.get(p) ?? 0) + 1);
      });
    }
  }
  const daMemoria = [...contagem.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
  return limparVocabulario([...nomes, ...daMemoria]);
}
