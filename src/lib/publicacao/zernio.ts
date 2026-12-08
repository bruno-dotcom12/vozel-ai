// Cliente da Zernio (https://docs.zernio.com), a API que publica e agenda nas redes. Só no servidor: a chave
// (ZERNIO_API_KEY, "sk_...") vai no Authorization e nunca sai daqui nem aparece em log. Endpoints usados:
// perfis (um por workspace), conexão OAuth por rede, contas conectadas, upload de mídia (URL pré-assinada), posts
// (criar, consultar, cancelar, tentar de novo), analytics e, na Rodada 8, a caixa (comentários e DMs do Instagram:
// ler, responder, apagar a nossa resposta). O fetch é injetável para os testes usarem a API simulada.
import { contaLigada } from "@/lib/auth/conta";

export const ZERNIO_URL_PADRAO = "https://zernio.com/api/v1";
/** Tempo máximo de uma chamada à Zernio (o upload de imagem tem o dele). */
const PRAZO_MS = 20_000;

export type RedeZernio = "linkedin" | "instagram";

/** Publicar depende da conta, da flag e da chave. motivo explica em português por que não, para a tela. */
export function zernioDisponivel(): { disponivel: boolean; motivo?: string } {
  if (!contaLigada()) return { disponivel: false, motivo: "Publicar nas redes precisa da sua conta ligada." };
  if (process.env.ZERNIO_ENABLED !== "1") return { disponivel: false, motivo: "Publicar direto nas redes ainda não está ligado. Por enquanto, copie o texto e publique pelo app da rede." };
  if (!process.env.ZERNIO_API_KEY?.trim()) return { disponivel: false, motivo: "A publicação nas redes está sendo configurada. Por enquanto, copie o texto e publique pelo app da rede." };
  return { disponivel: true };
}

/** Erro da Zernio com o status e o code dela (a mensagem dela não vai para a tela). */
export class ErroZernio extends Error {
  constructor(readonly status: number, readonly code: string | null, readonly tipo: string | null, mensagem: string) {
    super(mensagem);
    this.name = "ErroZernio";
  }
}

type Fetch = typeof fetch;
let fetchZernio: Fetch = (...a) => fetch(...a);
/** Troca o fetch (testes com a API simulada). */
export function definirFetchZernio(f: Fetch | null): void {
  fetchZernio = f ?? ((...a) => fetch(...a));
}

function base(): string {
  return (process.env.ZERNIO_API_URL?.trim() || ZERNIO_URL_PADRAO).replace(/\/+$/, "");
}

async function chamar<T>(metodo: string, caminho: string, op: { corpo?: unknown; idempotencia?: string; chaveIdempotencia?: string; aceitar404?: boolean } = {}): Promise<T> {
  const chave = process.env.ZERNIO_API_KEY?.trim();
  if (!chave) throw new ErroZernio(503, "sem_chave", null, "ZERNIO_API_KEY ausente");
  const sinal = AbortSignal.timeout(PRAZO_MS);
  const r = await fetchZernio(`${base()}${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${chave}`,
      Accept: "application/json",
      ...(op.corpo !== undefined ? { "Content-Type": "application/json" } : {}),
      // Mesmo pedido repetido (rede caiu no meio) não publica duas vezes.
      ...(op.idempotencia ? { "x-request-id": op.idempotencia } : {}),
      // Caixa (Rodada 8): o cabeçalho da Zernio para responder sem duplicar (24 h).
      ...(op.chaveIdempotencia ? { "Idempotency-Key": op.chaveIdempotencia } : {}),
    },
    ...(op.corpo !== undefined ? { body: JSON.stringify(op.corpo) } : {}),
    signal: sinal,
  });
  const texto = await r.text();
  let dados: unknown = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* resposta sem JSON */ }
  if (!r.ok) {
    const d = (dados ?? {}) as { code?: unknown; type?: unknown; error?: unknown };
    throw new ErroZernio(r.status, typeof d.code === "string" ? d.code : null, typeof d.type === "string" ? d.type : null, typeof d.error === "string" ? d.error.slice(0, 300) : `HTTP ${r.status}`);
  }
  return dados as T;
}

// ---------- Perfis e contas ----------

export async function criarPerfil(nome: string): Promise<string> {
  const r = await chamar<{ profile?: { _id?: string } }>("POST", "/profiles", { corpo: { name: nome.slice(0, 100), description: "vozel.ai" } });
  if (!r?.profile?._id) throw new ErroZernio(502, "resposta_invalida", null, "perfil sem _id");
  return r.profile._id;
}

/** URL do OAuth da rede para o perfil; a Zernio volta para `volta` com connected, profileId, accountId e username. */
export async function urlDeConexao(rede: RedeZernio, perfilId: string, volta: string): Promise<string> {
  const q = new URLSearchParams({ profileId: perfilId, redirect_url: volta });
  const r = await chamar<{ authUrl?: string }>("GET", `/connect/${rede}?${q}`);
  if (!r?.authUrl || !/^https:\/\//.test(r.authUrl)) throw new ErroZernio(502, "resposta_invalida", null, "sem authUrl");
  return r.authUrl;
}

export interface ContaZernio {
  _id: string;
  platform: string;
  username?: string;
  displayName?: string;
  profilePicture?: string;
  isActive?: boolean;
  profileId?: string;
}

export async function listarContas(perfilId: string): Promise<ContaZernio[]> {
  const r = await chamar<{ accounts?: ContaZernio[] }>("GET", `/accounts?${new URLSearchParams({ profileId: perfilId })}`);
  return Array.isArray(r?.accounts) ? r.accounts.filter((a) => typeof a?._id === "string") : [];
}

export async function desconectarConta(contaId: string): Promise<void> {
  await chamar("DELETE", `/accounts/${encodeURIComponent(contaId)}`).catch((e: unknown) => {
    // Já desconectada na Zernio: tudo bem.
    if (!(e instanceof ErroZernio && e.status === 404)) throw e;
  });
}

// ---------- Mídia ----------

/** Sobe uma imagem pela URL pré-assinada e devolve a URL pública que o post usa. */
export async function subirImagem(bytes: Uint8Array, nome: string, tipo: "image/jpeg" | "image/png"): Promise<string> {
  return subirArquivo(bytes, nome, tipo);
}

/** Sobe um arquivo (imagem ou o MP4 das provas) pela URL pré-assinada e devolve a URL pública. */
export async function subirArquivo(bytes: Uint8Array, nome: string, tipo: "image/jpeg" | "image/png" | "video/mp4", prazoMs = 60_000): Promise<string> {
  const r = await chamar<{ uploadUrl?: string; publicUrl?: string }>("POST", "/media/presign", { corpo: { filename: nome, contentType: tipo, size: bytes.byteLength } });
  if (!r?.uploadUrl || !r.publicUrl) throw new ErroZernio(502, "resposta_invalida", null, "presign sem URL");
  // O PUT vai direto ao armazenamento, sem a chave da Zernio.
  const put = await fetchZernio(r.uploadUrl, { method: "PUT", headers: { "Content-Type": tipo }, body: bytes as unknown as BodyInit, signal: AbortSignal.timeout(prazoMs) });
  if (!put.ok) throw new ErroZernio(502, "upload_falhou", null, `upload HTTP ${put.status}`);
  return r.publicUrl;
}

// ---------- Posts ----------

export interface PlataformaPost {
  platform: string;
  accountId?: string;
  status?: string;
  platformPostUrl?: string;
  publishedAt?: string;
  errorMessage?: string;
  errorCategory?: string;
}

export interface PostZernio {
  _id: string;
  status: string;
  scheduledFor?: string;
  platforms?: PlataformaPost[];
}

export interface NovoPost {
  texto: string;
  rede: RedeZernio;
  contaId: string;
  imagens: string[];
  /**
   * Rodada 8: o texto alternativo de cada imagem (mesma ordem de `imagens`; null pula). Vai em mediaItems[].altText,
   * até 1.000 caracteres. No Instagram vale para imagem do feed e do carrossel (não para Reels).
   */
  textosAlternativos?: (string | null)[];
  /** Reels (Rodada 7): um vídeo no lugar das imagens, com a capa opcional (JPEG 1080x1920). */
  video?: { url: string; capa?: string | null } | null;
  /**
   * Rodada 8, só Instagram: até 3 coautores (@ de contas públicas Business ou Creator). O contrato está pronto, mas só
   * vai à Zernio com ZERNIO_COLLAB_ENABLED=1 (desligado até a onda F).
   */
  colaboradores?: string[];
  /**
   * Rodada 8, só Reels do Instagram: Trial Reel (mostrado só para quem não segue). MANUAL: o founder gradua no app do
   * Instagram; SS_PERFORMANCE: a Meta gradua sozinha se for bem. A API não gradua nem diz se graduou.
   */
  teste?: { graduacao: "MANUAL" | "SS_PERFORMANCE" } | null;
  /** null: publicar agora. Senão, data e hora locais ("2026-10-02T08:00:00") no fuso. */
  quando: { local: string; fuso: string } | null;
  idempotencia: string;
}

/** Limite do texto alternativo (o mesmo do Instagram e do X). */
export const MAX_TEXTO_ALTERNATIVO = 1000;
/** Coautores por post no Instagram. */
export const MAX_COLABORADORES = 3;

/** O collab do Instagram só vai à Zernio com a flag (desligado nesta rodada). */
export function colaboradoresLigados(): boolean {
  return process.env.ZERNIO_COLLAB_ENABLED === "1";
}

/** @ válidos do Instagram (sem o @, minúsculos, sem repetir), no máximo 3. Inválido fica de fora. */
export function colaboradoresValidos(lista: readonly string[] | undefined): string[] {
  const out: string[] = [];
  for (const bruto of lista ?? []) {
    const u = bruto.trim().replace(/^@/, "").toLowerCase();
    if (/^[a-z0-9._]{1,30}$/.test(u) && !out.includes(u)) out.push(u);
    if (out.length === MAX_COLABORADORES) break;
  }
  return out;
}

/** O que vai em platformSpecificData no Instagram (Reels, Trial Reel, collab). Vazio: nada a mandar. */
function dadosDoInstagram(p: NovoPost): Record<string, unknown> {
  const d: Record<string, unknown> = {};
  if (p.video) {
    // Vídeo único no Instagram sai como Reels; shareToFeed põe também no feed.
    d.shareToFeed = true;
    if (p.video.capa) d.instagramThumbnail = p.video.capa;
    if (p.teste) d.trialParams = { graduationStrategy: p.teste.graduacao };
  }
  const colab = colaboradoresLigados() ? colaboradoresValidos(p.colaboradores) : [];
  if (colab.length) d.collaborators = colab;
  return d;
}

/** Os itens de mídia do post: o vídeo, ou as imagens com o texto alternativo de cada uma (quando houver). */
export function itensDeMidia(p: Pick<NovoPost, "imagens" | "textosAlternativos" | "video">): Record<string, string>[] {
  if (p.video) return [{ type: "video", url: p.video.url }];
  return p.imagens.map((url, i) => {
    const alt = p.textosAlternativos?.[i]?.replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO_ALTERNATIVO);
    const item: Record<string, string> = { type: "image", url };
    if (alt) item.altText = alt;
    return item;
  });
}

export async function criarPost(p: NovoPost): Promise<PostZernio> {
  const ig = p.rede === "instagram" ? dadosDoInstagram(p) : {};
  const corpo = {
    content: p.texto,
    platforms: [{ platform: p.rede, accountId: p.contaId, ...(Object.keys(ig).length ? { platformSpecificData: ig } : {}) }],
    mediaItems: itensDeMidia(p),
    ...(p.quando ? { scheduledFor: p.quando.local, timezone: p.quando.fuso } : { publishNow: true }),
  };
  const r = await chamar<{ post?: PostZernio }>("POST", "/posts", { corpo, idempotencia: p.idempotencia });
  if (!r?.post?._id) throw new ErroZernio(502, "resposta_invalida", null, "post sem _id");
  return r.post;
}

export async function buscarPost(id: string): Promise<PostZernio | null> {
  try {
    const r = await chamar<{ post?: PostZernio } & Partial<PostZernio>>("GET", `/posts/${encodeURIComponent(id)}`);
    return r?.post ?? (r?._id ? (r as PostZernio) : null);
  } catch (e) {
    if (e instanceof ErroZernio && e.status === 404) return null;
    throw e;
  }
}

/** Cancela um post agendado (publicado não se cancela). */
export async function cancelarPost(id: string): Promise<void> {
  await chamar("DELETE", `/posts/${encodeURIComponent(id)}`);
}

/**
 * Muda o horário de um post agendado (PUT /v1/posts/{id} com scheduledFor e timezone; o resto do post fica como está).
 * Data e hora locais no fuso, como no criarPost.
 */
export async function reagendarPost(id: string, quando: { local: string; fuso: string }): Promise<PostZernio | null> {
  const r = await chamar<{ post?: PostZernio } & Partial<PostZernio>>("PUT", `/posts/${encodeURIComponent(id)}`, { corpo: { scheduledFor: quando.local, timezone: quando.fuso } });
  return r?.post ?? (r?._id ? (r as PostZernio) : null);
}

export async function tentarDeNovo(id: string): Promise<PostZernio | null> {
  const r = await chamar<{ post?: PostZernio }>("POST", `/posts/${encodeURIComponent(id)}/retry`);
  return r?.post ?? null;
}

// ---------- Analytics (Rodada 6) ----------

/** Números de um post como a Zernio devolve (PostAnalytics). Métrica que a rede não dá vem 0 ou null. */
export interface AnalyticsZernio {
  impressions?: number;
  reach?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  clicks?: number;
  views?: number;
  follows?: number | null;
  profileViews?: number;
  /** Reels: tempo médio assistido por reprodução, em ms. */
  igReelsAvgWatchTime?: number;
  /** Rodada 8, Reels: tempo total assistido (com replays), em ms. */
  igReelsVideoViewTotalTime?: number;
  /** Rodada 8, Reels: % (0 a 100) de quem pulou nos 3 primeiros segundos. A Meta marca como estimativa. */
  reelsSkipRate?: number;
  /** Rodada 8: reposts (só conta do Instagram ligada pelo login do Facebook; pelo login do Instagram vem sempre 0). */
  reposts?: number;
  /** Rodada 8, Reels: duração do vídeo em segundos (para a retenção aproximada). */
  videoDurationSeconds?: number | null;
  lastUpdated?: string;
}

export interface LeituraAnalytics {
  /** synced: números prontos. pending: a Zernio ainda está lendo da rede (tentar na próxima hora). */
  estado: "synced" | "pending" | "partial" | "unavailable";
  analytics: AnalyticsZernio | null;
  miniatura: string | null;
  tipoMidia: string | null;
  produto: string | null;
}

/**
 * Números de um post publicado pela Zernio (GET /v1/analytics?postId=). 202 = sincronização pendente. null quando o
 * post não existe mais. ErroZernio 402/403 = conta sem o módulo de analytics.
 */
export async function analyticsDoPost(zernioPostId: string): Promise<LeituraAnalytics | null> {
  const chave = process.env.ZERNIO_API_KEY?.trim();
  if (!chave) throw new ErroZernio(503, "sem_chave", null, "ZERNIO_API_KEY ausente");
  const r = await fetchZernio(`${base()}/analytics?${new URLSearchParams({ postId: zernioPostId })}`, {
    headers: { Authorization: `Bearer ${chave}`, Accept: "application/json" },
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  if (r.status === 404) return null;
  const dados = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok && r.status !== 202) {
    const d = (dados ?? {}) as { code?: unknown; type?: unknown; error?: unknown };
    throw new ErroZernio(r.status, typeof d.code === "string" ? d.code : null, typeof d.type === "string" ? d.type : null, `HTTP ${r.status}`);
  }
  const sync = typeof dados?.syncStatus === "string" ? dados.syncStatus : r.status === 202 ? "pending" : "synced";
  const estado = (["synced", "pending", "partial", "unavailable"] as const).find((s) => s === sync) ?? "pending";
  const thumb = typeof dados?.thumbnailUrl === "string" && /^https:\/\//.test(dados.thumbnailUrl) ? dados.thumbnailUrl : null;
  const a = dados?.analytics && typeof dados.analytics === "object" ? (dados.analytics as AnalyticsZernio) : null;
  return {
    estado: r.status === 202 ? "pending" : estado,
    analytics: a,
    miniatura: thumb,
    tipoMidia: typeof dados?.mediaType === "string" ? dados.mediaType : null,
    produto: typeof dados?.mediaProductType === "string" ? dados.mediaProductType : null,
  };
}

export interface HorarioZernio {
  /** 0 = segunda ... 6 = domingo. */
  day_of_week: number;
  /** Hora em UTC. */
  hour: number;
  avg_engagement: number;
  post_count: number;
}

/** Melhores horários da conta pelo histórico (GET /v1/analytics/best-time). */
export async function melhoresHorarios(op: { contaId: string; rede: RedeZernio }): Promise<HorarioZernio[]> {
  const r = await chamar<{ slots?: HorarioZernio[] }>("GET", `/analytics/best-time?${new URLSearchParams({ accountId: op.contaId, platform: op.rede })}`);
  return Array.isArray(r?.slots)
    ? r.slots.filter((s) => Number.isInteger(s?.day_of_week) && Number.isInteger(s?.hour) && typeof s?.avg_engagement === "number")
    : [];
}

// ---------- Caixa: comentários e DMs (Rodada 8) ----------

/** Um post da conta com a contagem de comentários (GET /v1/inbox/comments). Cache de até 10 min na Zernio. */
export interface PostComComentarios {
  id: string;
  platform: string;
  accountId: string;
  content?: string;
  permalink?: string | null;
  createdTime?: string;
  commentCount: number;
}

/** Comentário como o GET /v1/inbox/comments/{postId} devolve. */
export interface ComentarioZernio {
  id: string;
  message?: string;
  createdTime?: string;
  from?: { id?: string; name?: string; username?: string; isOwner?: boolean };
  parentId?: string | null;
  replies?: ComentarioZernio[];
}

/** Posts com comentários da conta, desde `desde` (ISO), mais novos primeiro. Uma página (até 50). */
export async function postsComComentarios(op: { contaId: string; desde?: string; limite?: number }): Promise<PostComComentarios[]> {
  const q = new URLSearchParams({ accountId: op.contaId, minComments: "1", limit: String(op.limite ?? 50), ...(op.desde ? { since: op.desde } : {}) });
  const r = await chamar<{ data?: PostComComentarios[] }>("GET", `/inbox/comments?${q}`);
  return Array.isArray(r?.data) ? r.data.filter((p) => typeof p?.id === "string" && typeof p?.commentCount === "number") : [];
}

/** Comentários de um post (id da Zernio ou da rede), com as respostas de cada um. Uma página (até 100). */
export async function comentariosDoPost(op: { postId: string; contaId: string; limite?: number }): Promise<ComentarioZernio[]> {
  const q = new URLSearchParams({ accountId: op.contaId, limit: String(op.limite ?? 100) });
  const r = await chamar<{ comments?: ComentarioZernio[] }>("GET", `/inbox/comments/${encodeURIComponent(op.postId)}?${q}`);
  return Array.isArray(r?.comments) ? r.comments.filter((c) => typeof c?.id === "string") : [];
}

/**
 * Responde a um comentário (POST /v1/inbox/comments/{postId} com commentId). A chave de idempotência evita resposta
 * dobrada se a rede cair no meio. Devolve o id do nosso comentário na rede (para desfazer).
 */
export async function responderComentario(op: { postId: string; contaId: string; comentarioId: string; texto: string; chave: string }): Promise<string | null> {
  const r = await chamar<{ data?: { commentId?: string } }>("POST", `/inbox/comments/${encodeURIComponent(op.postId)}`, {
    corpo: { accountId: op.contaId, message: op.texto, commentId: op.comentarioId }, chaveIdempotencia: op.chave,
  });
  return typeof r?.data?.commentId === "string" ? r.data.commentId : null;
}

/** Apaga um comentário nosso (o "desfazer"). Já apagado: tudo bem. */
export async function apagarComentario(op: { postId: string; contaId: string; comentarioId: string }): Promise<void> {
  const q = new URLSearchParams({ accountId: op.contaId, commentId: op.comentarioId });
  await chamar("DELETE", `/inbox/comments/${encodeURIComponent(op.postId)}?${q}`).catch((e: unknown) => {
    if (!(e instanceof ErroZernio && e.status === 404)) throw e;
  });
}

/** Manda uma DM numa conversa (POST /v1/inbox/conversations/{id}/messages). Devolve o id da mensagem na rede. */
export async function enviarDM(op: { conversaId: string; contaId: string; texto: string; chave: string }): Promise<string | null> {
  const r = await chamar<{ data?: { messageId?: string } }>("POST", `/inbox/conversations/${encodeURIComponent(op.conversaId)}/messages`, {
    corpo: { accountId: op.contaId, message: op.texto }, chaveIdempotencia: op.chave,
  });
  return typeof r?.data?.messageId === "string" ? r.data.messageId : null;
}

/**
 * Resposta privada a um comentário (Rodada 11, Onda C): a DM que leva o material para quem comentou a palavra
 * (POST /v1/inbox/comments/{postId}/{commentId}/private-reply). Só Instagram e Facebook, uma por comentário e em até
 * 7 dias. Só texto: desde 08/2026 o Instagram recusa botão e anexo para quem não segue a conta (e gasta a única
 * resposta). Devolve o id da mensagem na rede.
 */
export async function respostaPrivada(op: { postId: string; contaId: string; comentarioId: string; texto: string; chave: string }): Promise<string | null> {
  const r = await chamar<{ data?: { messageId?: string; id?: string }; messageId?: string }>(
    "POST",
    `/inbox/comments/${encodeURIComponent(op.postId)}/${encodeURIComponent(op.comentarioId)}/private-reply`,
    { corpo: { accountId: op.contaId, message: op.texto }, chaveIdempotencia: op.chave },
  );
  const id = r?.data?.messageId ?? r?.data?.id ?? r?.messageId;
  return typeof id === "string" ? id : null;
}

/** Conversa de DM (GET /v1/inbox/conversations). */
export interface ConversaZernio {
  id: string;
  accountId?: string;
  participantId?: string;
  participantName?: string;
  updatedTime?: string;
}

/** Mensagem de uma conversa (GET /v1/inbox/conversations/{id}/messages). */
export interface MensagemZernio {
  id: string;
  message?: string;
  senderId?: string;
  senderName?: string | null;
  direction?: "incoming" | "outgoing";
  createdAt?: string;
}

/** Conversas de DM da conta, mais recentes primeiro. Uma página (até 50). */
export async function conversasDaConta(op: { contaId: string; limite?: number }): Promise<ConversaZernio[]> {
  const q = new URLSearchParams({ accountId: op.contaId, limit: String(op.limite ?? 50), sortOrder: "desc" });
  const r = await chamar<{ data?: ConversaZernio[] }>("GET", `/inbox/conversations?${q}`);
  return Array.isArray(r?.data) ? r.data.filter((c) => typeof c?.id === "string") : [];
}

/** Últimas mensagens de uma conversa, mais novas primeiro. */
export async function mensagensDaConversa(op: { conversaId: string; contaId: string; limite?: number }): Promise<MensagemZernio[]> {
  const q = new URLSearchParams({ accountId: op.contaId, limit: String(op.limite ?? 20), sortOrder: "desc" });
  const r = await chamar<{ messages?: MensagemZernio[] }>("GET", `/inbox/conversations/${encodeURIComponent(op.conversaId)}/messages?${q}`);
  return Array.isArray(r?.messages) ? r.messages.filter((m) => typeof m?.id === "string") : [];
}
