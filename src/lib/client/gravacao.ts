// Gravação de áudio e entrevista da semana no navegador: envio do áudio, texto para a memória e respostas.
// Tudo passa pela conta (NEXT_PUBLIC_CONTA_ENABLED); sem ela, a tela só oferece escrever.
import { ErroConta } from "./conta";

export type FonteGravacao = "onboarding" | "fala" | "entrevista" | "manual";
export type PerfilGravacao = "founder" | "empresa";

/** Teto do arquivo aceito pelo servidor (o corpo da Vercel para em 4,5 MB). */
export const MAX_BYTES_AUDIO = 4 * 1024 * 1024;
/** Teto de duração aceito pelo servidor. */
export const MAX_SEGUNDOS_AUDIO = 300;

const SEM_REDE = "Sem conexão com o servidor. Confira a internet e tente de novo.";

async function pedir<T>(caminho: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(caminho, { credentials: "same-origin", ...init });
  } catch {
    throw new ErroConta(0, "sem_rede", SEM_REDE);
  }
  let corpo: unknown = null;
  try {
    corpo = await res.json();
  } catch {
    /* resposta sem JSON (tempo esgotado da plataforma) */
  }
  if (!res.ok) {
    const c = (corpo ?? {}) as { erro?: unknown; codigo?: unknown };
    throw new ErroConta(res.status, typeof c.codigo === "string" ? c.codigo : "erro", typeof c.erro === "string" ? c.erro : "Não deu certo agora. Tente de novo.");
  }
  return corpo as T;
}

const json = (corpo: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });

/** Extensão do arquivo pelo tipo que o MediaRecorder gerou. */
export function extensaoDoTipo(mime: string): string {
  const base = mime.split(";")[0].trim().toLowerCase();
  if (base.includes("mp4") || base.includes("m4a") || base.includes("aac")) return "m4a";
  if (base.includes("ogg")) return "ogg";
  if (base.includes("mpeg") || base.includes("mp3")) return "mp3";
  if (base.includes("wav")) return "wav";
  return "webm";
}

export interface CamposGravacao {
  fonte: FonteGravacao;
  perfil?: PerfilGravacao;
  pergunta?: string;
  entrevistaId?: string;
  /** Pergunta da entrevista: o servidor registra a resposta sozinho quando a transcrição termina. */
  perguntaId?: string;
  alimentarMemoria?: boolean;
  duracaoS: number;
}

export type StatusGravacao = "pendente" | "transcrita" | "erro";

export interface SituacaoGravacao {
  id: string;
  status: StatusGravacao;
  /** Código curto do erro ("vazia", "falhou", "qualidade:pouca_fala"...). */
  erro: string | null;
  duracao_s: number | null;
  /** Só quando transcrita. As telas de memória e entrevista não mostram. */
  transcricao: string | null;
}

/**
 * Sobe o áudio. O servidor responde assim que o guarda e registra ("pendente"); a transcrição segue lá, mesmo
 * que a página feche. O navegador monta o multipart (não pôr content-type na mão).
 */
export async function enviarGravacao(audio: Blob, c: CamposGravacao): Promise<{ id: string; status: StatusGravacao; duracao_s: number | null }> {
  const form = new FormData();
  form.append("audio", audio, `gravacao.${extensaoDoTipo(audio.type)}`);
  form.append("fonte", c.fonte);
  if (c.perfil) form.append("perfil", c.perfil);
  if (c.pergunta) form.append("pergunta", c.pergunta.slice(0, 500));
  if (c.entrevistaId) form.append("entrevista_id", c.entrevistaId);
  if (c.entrevistaId && c.perguntaId) form.append("pergunta_id", c.perguntaId);
  form.append("alimentar_memoria", c.alimentarMemoria === false ? "false" : "true");
  form.append("duracao_s", String(Math.min(MAX_SEGUNDOS_AUDIO, Math.round(c.duracaoS * 10) / 10)));
  return pedir("/api/conta/gravacoes", { method: "POST", body: form });
}

/** Situação de uma gravação enviada. */
export async function situacaoGravacao(id: string): Promise<SituacaoGravacao> {
  return (await pedir<{ gravacao: SituacaoGravacao }>(`/api/conta/gravacoes/${encodeURIComponent(id)}`)).gravacao;
}

export interface OpcoesEspera {
  /** Entre uma consulta e outra. Padrão 1,5 s. */
  intervaloMs?: number;
  /** Depois disso, devolve a última situação (ainda "pendente"); o servidor termina sozinho. Padrão 3 min. */
  prazoMs?: number;
  /** Para de consultar (a tela saiu). */
  sinal?: AbortSignal;
  esperar?: (ms: number) => Promise<void>;
  agora?: () => number;
}

/**
 * Consulta a situação até sair de "pendente", o prazo acabar ou o sinal cortar. Falha de rede numa consulta
 * não derruba a espera: tenta de novo na próxima (só sessão expirada ou gravação sumida param na hora).
 */
export async function esperarGravacao(id: string, op: OpcoesEspera = {}): Promise<SituacaoGravacao> {
  const intervalo = op.intervaloMs ?? 1500;
  const agora = op.agora ?? Date.now;
  const esperar = op.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const fim = agora() + (op.prazoMs ?? 180_000);
  let ultima: SituacaoGravacao = { id, status: "pendente", erro: null, duracao_s: null, transcricao: null };
  while (!op.sinal?.aborted) {
    try {
      ultima = await situacaoGravacao(id);
      if (ultima.status !== "pendente") return ultima;
    } catch (e) {
      if (e instanceof ErroConta && (e.status === 401 || e.status === 404)) throw e;
    }
    if (agora() + intervalo > fim) break;
    await esperar(intervalo);
  }
  return ultima;
}

/**
 * Mensagem gentil para gravação que não deu certo no servidor, sem mostrar o texto. `regravar` diz se o melhor é
 * gravar de novo (áudio sem fala clara) em vez de só tentar outra vez.
 */
export function mensagemDoStatus(erro: string | null): { texto: string; regravar: boolean } {
  if (erro === "vazia" || erro?.startsWith("qualidade:"))
    return { texto: "Não conseguimos entender bem esse áudio. Pode gravar de novo, com calma e pertinho do microfone?", regravar: true };
  if (erro === "sem_chave") return { texto: "A transcrição de áudio não está ligada agora. Escreva a resposta, por favor.", regravar: false };
  return { texto: "Guardamos o seu áudio, mas não conseguimos terminar agora. Pode gravar de novo ou escrever a resposta?", regravar: true };
}

/** Texto escrito no lugar do áudio vai para a memória (fonte "manual"). */
export async function enviarTextoMemoria(texto: string, perfil?: PerfilGravacao): Promise<void> {
  await pedir("/api/conta/memoria", json({ texto: texto.slice(0, 6000), ...(perfil ? { perfil } : {}) }));
}

// ---------- Entrevista da semana ----------

export interface PerguntaEntrevista {
  id: string;
  texto: string;
  motivo: string;
}

export interface EntrevistaDaSemana {
  id: string;
  semana: string;
  perguntas: PerguntaEntrevista[];
  respostas: Record<string, { tipo: "gravacao"; gravacao_id: string; em: string } | { tipo: "texto"; texto: string; em: string }>;
  status: "aberta" | "respondida";
}

export async function carregarEntrevista(): Promise<EntrevistaDaSemana> {
  return (await pedir<{ entrevista: EntrevistaDaSemana }>("/api/conta/entrevista")).entrevista;
}

export async function responderEntrevista(
  entrevistaId: string,
  perguntaId: string,
  resposta: { gravacaoId: string } | { texto: string },
): Promise<EntrevistaDaSemana> {
  const corpo = "gravacaoId" in resposta
    ? { entrevista_id: entrevistaId, pergunta_id: perguntaId, gravacao_id: resposta.gravacaoId }
    : { entrevista_id: entrevistaId, pergunta_id: perguntaId, texto: resposta.texto };
  return (await pedir<{ entrevista: EntrevistaDaSemana }>("/api/conta/entrevista", json(corpo))).entrevista;
}

/** Gravação como a lista do servidor devolve (GET /api/conta/gravacoes), só com o que as telas usam. */
export interface GravacaoListada {
  id: string;
  status: StatusGravacao;
  pergunta: string | null;
  entrevista_id: string | null;
  criado_em: string;
}

/** Mesmo corte do servidor: pendente há mais que isso é gravação parada (o segundo plano morreu no meio). */
export const PENDENTE_MAXIMO_MS = 10 * 60_000;

/** Gravações de uma entrevista, mais novas primeiro. */
export async function gravacoesDaEntrevista(entrevistaId: string): Promise<GravacaoListada[]> {
  const q = new URLSearchParams({ fonte: "entrevista", entrevista_id: entrevistaId, limite: "30" });
  const r = await pedir<{ gravacoes?: unknown[] }>(`/api/conta/gravacoes?${q}`);
  return (Array.isArray(r.gravacoes) ? r.gravacoes : []).filter((g): g is GravacaoListada => {
    const x = g as Partial<GravacaoListada> | null;
    return !!x && typeof x.id === "string" && typeof x.status === "string" && typeof x.criado_em === "string";
  });
}

/** O texto da pergunta como a gravação guarda (o envio corta em 500). */
const textoDaPergunta = (t: string | null | undefined) => (t ?? "").trim().slice(0, 500).trim();

/**
 * Perguntas sem resposta cuja gravação mais nova ainda está sendo guardada no servidor (a página recarregou no meio).
 * Devolve { pergunta_id: gravacao_id }. A gravação só guarda o texto da pergunta, então o vínculo é pelo texto.
 */
export function respostasGuardando(e: EntrevistaDaSemana, gravacoes: GravacaoListada[], agora = Date.now()): Record<string, string> {
  const guardando: Record<string, string> = {};
  const maisNovas = [...gravacoes].filter((g) => g.entrevista_id === e.id).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  for (const p of e.perguntas) {
    if (e.respostas[p.id]) continue;
    const g = maisNovas.find((x) => textoDaPergunta(x.pergunta) === textoDaPergunta(p.texto));
    const idade = g ? agora - Date.parse(g.criado_em) : Infinity;
    // Relógio do aparelho um pouco atrasado dá idade negativa: ainda conta como recente.
    if (g?.status === "pendente" && idade <= PENDENTE_MAXIMO_MS) guardando[p.id] = g.id;
  }
  return guardando;
}

/**
 * Mais perguntas quando as da semana acabaram: o servidor acrescenta novas na mesma entrevista (sem repetir) e a
 * devolve aberta. Tem limite por dia (429, codigo "limite_perguntas"). Servidor sem a rota responde 404 ou 503.
 */
export async function maisPerguntas(entrevistaId: string): Promise<EntrevistaDaSemana> {
  return (await pedir<{ entrevista: EntrevistaDaSemana }>("/api/conta/entrevista/mais", json({ entrevista_id: entrevistaId }))).entrevista;
}

/** Resposta de "mais perguntas" que quer dizer "isso ainda não existe aqui": a tela esconde o botão. */
export const semMaisPerguntas = (e: unknown) => e instanceof ErroConta && (e.status === 404 || e.status === 501 || e.status === 503);

/** Texto do erro para a tela, sem jargão. `escrever` diz se vale oferecer "escrever em vez disso". */
export function mensagemDaGravacao(e: unknown): { texto: string; escrever: boolean } {
  if (!(e instanceof ErroConta)) return { texto: "Não deu certo agora. Tente de novo.", escrever: true };
  if (e.codigo === "sem_rede") return { texto: SEM_REDE, escrever: true };
  if (e.status === 401) return { texto: "Sua sessão acabou. Entre de novo na sua conta para gravar.", escrever: false };
  if (e.status === 429) return { texto: "Muitas gravações seguidas. Espere alguns minutos ou escreva a resposta.", escrever: true };
  if (e.codigo === "transcricao_indisponivel" || e.codigo === "conta_disabled") return { texto: e.message, escrever: true };
  if (e.status === 413 || e.status === 415 || e.status === 422 || e.status === 502) return { texto: e.message, escrever: true };
  return { texto: "Não conseguimos salvar agora. Tente de novo ou escreva a resposta.", escrever: true };
}
