// Vídeo por envio no navegador (Rodada 7): o arquivo da galeria vai em partes direto para o R2 (links assinados),
// sem passar pela Vercel; depois a tela acompanha a transcrição, edita e pede o MP4. Tudo atrás da conta
// (NEXT_PUBLIC_CONTA_ENABLED). Rotas e tipos em src/lib/video/contrato.ts.
import {
  EXTENSOES_VIDEO,
  MAX_BYTES_CLIPE,
  MAX_BYTES_VIDEO,
  MAX_DURACAO_CLIPE_S,
  MAX_DURACAO_ENVIO_S,
  TIPOS_VIDEO,
  type EdicaoResposta,
  type EdicaoVideo,
  type EnvioPartes,
  type EnvioResposta,
  type ProntoResposta,
  type PublicarVideoPedido,
  type RenderResposta,
  type TipoVideo,
  type VideoDetalhe,
  type VideoEnvio,
} from "@/lib/video/contrato";
import type { AjusteResposta } from "@/lib/video/ajuste";
import { pedidoComEscolha } from "@/lib/video/ajuste-pergunta";
import { ErroConta, pedirConta } from "./conta";
import { emVoo } from "./em-voo";
import type { Checagem, Publicacao } from "./publicar";

/**
 * Vídeo na tela (deploy da Rodada 7 sai com o envio de vídeo ESCONDIDO). NEXT_PUBLIC_VIDEO_ENABLED=1 mostra; ausente,
 * nada do vídeo aparece. O servidor tem a sua (VIDEO_ENABLED): desligada, as rotas respondem 404 video_desligado.
 */
export const videoNaTela = () => {
  const v = process.env.NEXT_PUBLIC_VIDEO_ENABLED?.trim().toLowerCase();
  return v === "1" || v === "true";
};

/** R22: sugestões de música dos apps na tela do vídeo. NEXT_PUBLIC_VIDEO_MUSICA_APPS=1 mostra; ausente, a tela é a de antes (a trilha própria ainda não está no ar). */
export const videoMusicaAppsNaTela = () => {
  const v = process.env.NEXT_PUBLIC_VIDEO_MUSICA_APPS?.trim().toLowerCase();
  return v === "1" || v === "true";
};

const TIPO_DA_EXTENSAO: Record<(typeof EXTENSOES_VIDEO)[number], TipoVideo> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
  webm: "video/webm",
  "3gp": "video/3gpp",
};

/** O que o `accept` do campo de arquivo aceita: os tipos e as extensões (Android às vezes manda o tipo vazio). */
export const ACEITA_VIDEO = [...TIPOS_VIDEO, ...EXTENSOES_VIDEO.map((e) => `.${e}`)].join(",");

/** Tipo do arquivo pelo que o navegador informou ou, sem isso, pela extensão. HEVC vem dentro de mp4 ou mov. */
export function tipoDoArquivo(arquivo: { name: string; type: string }): TipoVideo | null {
  const tipo = arquivo.type.split(";")[0].trim().toLowerCase();
  if ((TIPOS_VIDEO as readonly string[]).includes(tipo)) return tipo as TipoVideo;
  const ext = arquivo.name.split(".").pop()?.toLowerCase() ?? "";
  return (TIPO_DA_EXTENSAO as Record<string, TipoVideo>)[ext] ?? null;
}

/** "312 MB", "1,2 GB". */
export function tamanhoLegivel(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1).replace(".", ",")} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  return `${mb.toFixed(1).replace(".", ",")} MB`;
}

/** "0:38", "12:05". */
export function tempoLegivel(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** O que impede o envio, em português e com a saída. null: pode enviar. */
export function problemaDoArquivo(arquivo: { name: string; type: string; size: number }, duracao_s: number | null): string | null {
  if (!tipoDoArquivo(arquivo)) return "Este arquivo não é um vídeo que a gente lê. Envie em mp4 ou mov, como sai da câmera do celular.";
  if (arquivo.size <= 0) return "Este arquivo está vazio. Escolha o vídeo de novo na galeria.";
  if (arquivo.size > MAX_BYTES_VIDEO)
    return `Este vídeo tem ${tamanhoLegivel(arquivo.size)} e o limite é 500 MB. Grave em 1080p em vez de 4K, ou corte o vídeo no celular antes de enviar.`;
  if (duracao_s != null && duracao_s > MAX_DURACAO_ENVIO_S)
    return `Este vídeo tem ${Math.ceil(duracao_s / 60)} min e o limite é 10 min. Corte no celular e envie de novo.`;
  return null;
}

/** O que impede o envio de um clipe do negócio (curto e leve), em português e com a saída. null: pode enviar. */
export function problemaDoClipe(arquivo: { name: string; type: string; size: number }, duracao_s: number | null): string | null {
  if (!tipoDoArquivo(arquivo)) return "Este arquivo não é um vídeo que a gente lê. Envie em mp4 ou mov, como sai da câmera do celular.";
  if (arquivo.size <= 0) return "Este arquivo está vazio. Escolha o clipe de novo na galeria.";
  if (arquivo.size > MAX_BYTES_CLIPE) return `Este clipe tem ${tamanhoLegivel(arquivo.size)} e o limite é 200 MB. Grave em 1080p ou corte o clipe no celular.`;
  if (duracao_s != null && duracao_s > MAX_DURACAO_CLIPE_S) return "Este clipe tem mais de 1 min. Corte no celular e envie de novo.";
  return null;
}

export interface Metadados {
  duracao_s: number | null;
  largura: number | null;
  altura: number | null;
}

const SEM_METADADOS: Metadados = { duracao_s: null, largura: null, altura: null };

/**
 * Duração e tamanho lidos pelo próprio navegador, sem baixar o vídeo inteiro. Quando o navegador não abre o formato
 * (HEVC no Chrome do computador), volta tudo null e o servidor confere depois.
 */
export function lerMetadados(arquivo: Blob, esperaMs = 5000): Promise<Metadados> {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") return Promise.resolve(SEM_METADADOS);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivo);
    const video = document.createElement("video");
    let feito = false;
    const fim = (m: Metadados) => {
      if (feito) return;
      feito = true;
      clearTimeout(relogio);
      video.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(m);
    };
    const relogio = setTimeout(() => fim(SEM_METADADOS), esperaMs);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () =>
      fim({
        duracao_s: Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration * 10) / 10 : null,
        largura: video.videoWidth || null,
        altura: video.videoHeight || null,
      });
    video.onerror = () => fim(SEM_METADADOS);
    video.src = url;
  });
}

// ---------- Rotas ----------

const base = (id: string) => `/api/conta/videos/${encodeURIComponent(id)}`;
const json = (method: string, corpo: unknown): RequestInit => ({ method, body: JSON.stringify(corpo) });

export const iniciarEnvio = (pedido: {
  nome: string;
  bytes: number;
  tipo: TipoVideo;
  roteiro_id?: string | null;
  post_id?: string | null;
  finalidade?: "clipe";
} & Metadados) => pedirConta<EnvioResposta>("/api/conta/videos/envio", json("POST", pedido));

/** Links novos só das partes que faltam (retomar ou link vencido). */
export const retomarEnvio = (id: string) => pedirConta<EnvioPartes>(`${base(id)}/envio`);
/** Aborta o envio no R2 e apaga o registro. */
export const cancelarVideo = (id: string) => pedirConta<unknown>(base(id), { method: "DELETE" });
export const marcarPronto = (id: string) => pedirConta<ProntoResposta>(`${base(id)}/pronto`, json("POST", {}));
export const lerVideo = (id: string) => pedirConta<VideoDetalhe>(base(id));
// ---------- Pedir ajuste (voz ou texto) ----------

/** Resposta do POST /ajuste (src/lib/video/ajuste.ts): proposta NÃO salva, pergunta com opções ou `nao_da`. */
export type RespostaAjusteVideo = AjusteResposta;

/** O pedido de ajuste: o que o founder escreveu (ou falou, já transcrito) ou a opção que ele tocou na pergunta. */
export type PedidoDeAjuste = { texto: string } | { escolha: { pedido: string; pergunta: { texto: string; opcoes: string[] }; opcao: string } };

/** O pedido como texto único, como o servidor junta (o exemplo sem servidor usa). */
export const textoDoPedido = (p: PedidoDeAjuste) => ("texto" in p ? p.texto : pedidoComEscolha(p.escolha.pedido, p.escolha.pergunta, p.escolha.opcao));

/**
 * POST /ajuste. `versao`: a edição salva de onde a proposta parte (409 se mudou). A escolha vai separada ({ escolha })
 * e o servidor junta pedido, pergunta e opção; os tamanhos seguem o ajustePedidoSchema.
 */
export function ajustarVideo(id: string, pedido: PedidoDeAjuste, versao: number) {
  const corpo =
    "texto" in pedido
      ? { texto: pedido.texto.trim().slice(0, 1000), versao }
      : {
          escolha: {
            pedido: pedido.escolha.pedido.trim().slice(0, 1000),
            pergunta: { texto: pedido.escolha.pergunta.texto.trim().slice(0, 300), opcoes: pedido.escolha.pergunta.opcoes.slice(0, 6).map((o) => o.trim().slice(0, 120)) },
            opcao: pedido.escolha.opcao.trim().slice(0, 120),
          },
          versao,
        };
  return pedirConta<AjusteResposta>(`${base(id)}/ajuste`, json("POST", corpo));
}

/** Vídeos da conta, mais novos primeiro (sem transcrição nem edição). Os cartões pedem juntos: um pedido só. */
export const listarVideos = () =>
  emVoo("videos-da-conta", () => pedirConta<{ videos?: VideoEnvio[] }>("/api/conta/videos").then((r) => (Array.isArray(r.videos) ? r.videos : [])));
/** Clipes do negócio da conta (até 8), mais novos primeiro. Não entram em `listarVideos`. */
export const listarClipes = () =>
  emVoo("clipes-da-conta", () => pedirConta<{ videos?: VideoEnvio[] }>("/api/conta/videos?finalidade=clipe").then((r) => (Array.isArray(r.videos) ? r.videos : [])));
/** Link que baixa o MP4 com o nome do arquivo (a rota responde com o link assinado do R2). */
export const linkDeBaixar = (id: string) => `${base(id)}/baixar`;
export const lerEdicao = (id: string) => pedirConta<EdicaoResposta>(`${base(id)}/edicao`);
/** 409 (ErroConta status 409): outra aba ou a edição automática gravou uma versão mais nova. */
export const salvarEdicao = (id: string, edicao: EdicaoVideo) => pedirConta<EdicaoResposta>(`${base(id)}/edicao`, json("PUT", edicao));
export const renderizar = (id: string) => pedirConta<RenderResposta>(`${base(id)}/render`, json("POST", {}));
/** Amostra de 10 s com o estilo de edição (Rodada 15): pede; a url chega no GET do vídeo (`amostra.url`). */
export const pedirAmostra = (id: string) => pedirConta<{ amostra: VideoDetalhe["amostra"] }>(`${base(id)}/amostra`, json("POST", {}));
/**
 * Checagem do Reels: a da Rodada 5, mais a publicação ativa (ou a última) deste vídeo, o horário do calendário do
 * roteiro (a sugestão é ele mesmo quando ainda está pela frente). Agenda de 5 min a 90 dias.
 */
export type ChecagemReels = Checagem & { publicacao?: Publicacao | null; calendario_horario?: string | null };

/** Muda o horário de um Reels agendado (PATCH; a Zernio reagenda). 409 nao_agendado se já saiu. */
export const reagendarPublicacao = (id: string, quando: string) =>
  pedirConta<{ publicacao: Publicacao }>(`/api/conta/publicacoes/${encodeURIComponent(id)}`, json("PATCH", { quando })).then((r) => r.publicacao);

/** Checagem da Rodada 5 com a legenda da tela, mais a publicação ativa (ou a última) deste vídeo. */
export const checarReels = (id: string, legenda?: string) =>
  pedirConta<ChecagemReels>(`${base(id)}/publicar${legenda != null ? `?legenda=${encodeURIComponent(legenda.slice(0, 2400))}` : ""}`);
export const publicarReels = (id: string, pedido: PublicarVideoPedido) =>
  pedirConta<{ publicacao: Publicacao }>(`${base(id)}/publicar`, json("POST", pedido)).then((r) => r.publicacao);

// ---------- Envio das partes ----------

/** Erro do PUT de uma parte: link vencido (pedir links novos) ou rede (continuar de onde parou). */
export class ErroEnvio extends Error {
  constructor(public readonly codigo: "link_vencido" | "sem_rede" | "recusado") {
    super(codigo);
  }
}

export type PutParte = (url: string, pedaco: Blob, onBytes: (enviados: number) => void, signal: AbortSignal) => Promise<void>;

const cancelado = () => new DOMException("Envio cancelado.", "AbortError");
export const foiCancelado = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** PUT de uma parte com progresso (fetch não dá progresso de envio; XHR dá). */
export const putPorXhr: PutParte = (url, pedaco, onBytes, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(cancelado());
    const xhr = new XMLHttpRequest();
    const abortar = () => xhr.abort();
    signal.addEventListener("abort", abortar, { once: true });
    const fim = () => signal.removeEventListener("abort", abortar);
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onBytes(e.loaded);
    xhr.onload = () => {
      fim();
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      reject(new ErroEnvio(xhr.status === 403 ? "link_vencido" : "recusado"));
    };
    xhr.onerror = () => {
      fim();
      reject(new ErroEnvio("sem_rede"));
    };
    xhr.onabort = () => {
      fim();
      reject(cancelado());
    };
    xhr.send(pedaco);
  });

const esperar = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), reject(cancelado())), { once: true });
  });

/** Bytes de cada parte: todas têm `tamanho_parte`, menos a última. */
function bytesDaParte(numero: number, tamanho: number, total: number) {
  const ini = (numero - 1) * tamanho;
  return Math.max(0, Math.min(tamanho, total - ini));
}

/**
 * Manda as partes que faltam, até `simultaneas` de uma vez. Uma queda de rede tenta a mesma parte de novo (2x, com
 * espera); link vencido ou queda persistente sobe como ErroEnvio para a tela pedir links novos e continuar.
 * `onProgresso` recebe o total já no R2 (inclusive as partes de um envio anterior).
 */
export async function enviarPartes(
  arquivo: Blob,
  envio: EnvioPartes,
  opcoes: { signal: AbortSignal; onProgresso: (enviados: number) => void; put?: PutParte; simultaneas?: number; esperaMs?: number },
): Promise<void> {
  const { signal, onProgresso, put = putPorXhr, simultaneas = 3, esperaMs = 1500 } = opcoes;
  const total = arquivo.size;
  const tamanho = envio.tamanho_parte;
  const prontos = envio.enviadas.reduce((s, n) => s + bytesDaParte(n, tamanho, total), 0);
  const emCurso = new Map<number, number>();
  let concluidos = prontos;
  const avisar = () => onProgresso(Math.min(total, concluidos + [...emCurso.values()].reduce((s, b) => s + b, 0)));
  avisar();

  const fila = [...envio.partes].sort((a, b) => a.numero - b.numero);
  async function trabalhar() {
    for (let parte = fila.shift(); parte; parte = fila.shift()) {
      const ini = (parte.numero - 1) * tamanho;
      const pedaco = arquivo.slice(ini, ini + tamanho);
      for (let tentativa = 0; ; tentativa++) {
        if (signal.aborted) throw cancelado();
        try {
          await put(parte.url, pedaco, (b) => (emCurso.set(parte.numero, b), avisar()), signal);
          break;
        } catch (e) {
          emCurso.delete(parte.numero);
          if (e instanceof ErroEnvio && e.codigo === "sem_rede" && tentativa < 2) {
            await esperar(esperaMs * (tentativa + 1), signal);
            continue;
          }
          // As outras partes em curso terminam; nenhuma nova começa.
          fila.length = 0;
          throw e;
        }
      }
      emCurso.delete(parte.numero);
      concluidos += pedaco.size;
      avisar();
    }
  }
  const trabalhadores = Array.from({ length: Math.max(1, Math.min(simultaneas, fila.length)) }, trabalhar);
  const resultados = await Promise.allSettled(trabalhadores);
  const falha = resultados.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (falha) throw falha.reason;
}

// ---------- Envio pendente (retomar depois de fechar a aba) ----------

const CHAVE_PENDENTE = "vozel:video-pendente";

interface Pendente {
  id: string;
  nome: string;
  bytes: number;
  modificado: number;
}

/** Mesmo arquivo (nome, tamanho e data) de um envio que parou: continua de onde parou em vez de começar de novo. */
export function envioPendente(arquivo: File): string | null {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_PENDENTE) ?? "null") as Pendente | null;
    return p && p.nome === arquivo.name && p.bytes === arquivo.size && p.modificado === arquivo.lastModified ? p.id : null;
  } catch {
    return null;
  }
}

function guardarPendente(id: string, arquivo: File) {
  try {
    localStorage.setItem(CHAVE_PENDENTE, JSON.stringify({ id, nome: arquivo.name, bytes: arquivo.size, modificado: arquivo.lastModified } satisfies Pendente));
  } catch {
    /* sem armazenamento: o retomar vale só nesta aba */
  }
}

export function esquecerPendente() {
  try {
    localStorage.removeItem(CHAVE_PENDENTE);
  } catch {
    /* sem armazenamento */
  }
}

/**
 * Envio inteiro: confere o arquivo, pede os links (ou retoma o pendente), manda as partes e avisa o servidor.
 * `onId` chega assim que o vídeo existe no servidor (para cancelar). Link vencido no meio: pede links novos uma vez.
 */
export async function enviarVideo(
  arquivo: File,
  opcoes: {
    signal: AbortSignal;
    onProgresso: (enviados: number) => void;
    onId?: (id: string) => void;
    roteiro_id?: string | null;
    post_id?: string | null;
    /** "clipe": vídeo curto do negócio. Mesmas rotas e partes do vídeo principal, com limites próprios e sem retomar pela aba. */
    finalidade?: "clipe";
    metadados?: Metadados;
    put?: PutParte;
    esperaMs?: number;
  },
): Promise<VideoEnvio> {
  const tipo = tipoDoArquivo(arquivo);
  const meta = opcoes.metadados ?? (await lerMetadados(arquivo));
  const clipe = opcoes.finalidade === "clipe";
  const problema = clipe ? problemaDoClipe(arquivo, meta.duracao_s) : problemaDoArquivo(arquivo, meta.duracao_s);
  if (!tipo || problema) throw new ErroConta(400, "arquivo", problema ?? "Envie um vídeo em mp4 ou mov.");

  // O envio pendente guardado na aba é do vídeo principal: clipe nunca lê nem sobrescreve.
  let id = clipe ? null : envioPendente(arquivo);
  let envio: EnvioPartes | null = null;
  if (id) {
    try {
      envio = await retomarEnvio(id);
    } catch {
      esquecerPendente();
      id = null;
    }
  }
  if (!id || !envio) {
    const r = await iniciarEnvio({ nome: arquivo.name, bytes: arquivo.size, tipo, ...meta, roteiro_id: opcoes.roteiro_id ?? null, post_id: opcoes.post_id ?? null, ...(clipe ? { finalidade: "clipe" as const } : {}) });
    id = r.video.id;
    envio = r.envio;
    if (!clipe) guardarPendente(id, arquivo);
  }
  opcoes.onId?.(id);

  const partes = { signal: opcoes.signal, onProgresso: opcoes.onProgresso, put: opcoes.put, esperaMs: opcoes.esperaMs };
  try {
    await enviarPartes(arquivo, envio, partes);
  } catch (e) {
    if (!(e instanceof ErroEnvio && e.codigo === "link_vencido")) throw e;
    await enviarPartes(arquivo, await retomarEnvio(id), partes);
  }
  const { video } = await marcarPronto(id);
  if (!clipe) esquecerPendente();
  return video;
}

/** Mensagem da tela para o erro do envio. */
export function mensagemDoEnvio(e: unknown): string {
  if (e instanceof ErroEnvio)
    return e.codigo === "recusado"
      ? "O armazenamento recusou uma parte do vídeo. Tente continuar; se repetir, escolha o vídeo de novo."
      : "A internet caiu no meio do envio. O que já foi continua salvo: é só continuar de onde parou.";
  if (e instanceof ErroConta) return e.message;
  return "Não deu para enviar agora. Tente de novo.";
}
