// Caixa de entrada (Rodada 8, onda B): o que chega da Zernio no nosso formato. Puro, sem banco e sem rede.
// Webhook (docs.zernio.com/webhooks/inbox): comment.received traz comment{ id, postId, platformPostId, platform, text,
// author{ id, username, name, isOwnAccount }, createdAt, parentCommentId }, post{ id, platformPostId, content, permalink }
// e account{ id, accountId }; message.received traz message{ id, conversationId, platform, platformMessageId, direction,
// text, attachments, sender{ id, name, username }, sentAt }, conversation{ id, participantName, participantUsername } e
// account{ accountId }. A leitura da caixa (GET /v1/inbox/comments e /conversations) dá os mesmos dados com outros nomes.
// O que a própria conta escreveu (isOwnAccount, direction outgoing, from.isOwner) nunca entra.
import type { ComentarioZernio, MensagemZernio, PostComComentarios } from "@/lib/publicacao/zernio";

export type RedeDaCaixa = "instagram" | "linkedin";
export type TipoDaCaixa = "comentario" | "dm";

/** Uma mensagem recebida, pronta para guardar_mensagens_caixa. */
export interface MensagemRecebida {
  conta_id: string;
  rede: RedeDaCaixa;
  tipo: TipoDaCaixa;
  id_externo: string;
  conversa_id: string | null;
  pai_id_externo: string | null;
  post_id_externo: string | null;
  zernio_post_id: string | null;
  post_link: string | null;
  post_legenda: string | null;
  autor_nome: string | null;
  autor_usuario: string | null;
  autor_id_externo: string | null;
  texto: string;
  recebida_em: string;
}

const MAX_TEXTO = 4000;

const texto = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const link = (v: unknown): string | null => {
  const t = texto(v, 2000);
  return t && /^https:\/\//.test(t) ? t : null;
};
const data = (v: unknown): string => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString();
};
const redeDa = (v: unknown): RedeDaCaixa | null => (v === "instagram" || v === "linkedin" ? v : null);
/** @ sem o "@". */
const usuario = (v: unknown): string | null => texto(v)?.replace(/^@/, "") ?? null;

/**
 * DM sem texto (só anexo): uma descrição em português para o founder e para a classificação saberem o que chegou.
 * Menção nos stories e post compartilhado costumam ser contato quente.
 */
export function descreverAnexo(anexos: unknown): string | null {
  const lista = Array.isArray(anexos) ? anexos.map(obj) : [];
  if (!lista.length) return null;
  const a = lista[0];
  if (a.originalType === "story_mention") return "(mencionou você nos stories)";
  if (a.originalType === "ig_story" || a.originalType === "story") return "(respondeu aos seus stories)";
  if (a.originalType === "ig_reel" || a.originalType === "reel") return "(mandou um Reels)";
  if (a.originalType === "ig_post" || a.originalType === "post" || a.type === "share") return "(compartilhou um post)";
  if (a.type === "audio") return "(mandou um áudio)";
  if (a.type === "video") return "(mandou um vídeo)";
  if (a.type === "image") return "(mandou uma imagem)";
  if (a.type === "sticker") return "(mandou uma figurinha)";
  return "(mandou um anexo)";
}

/** comment.received do webhook. null: não é para a caixa (da própria conta, sem texto, outra rede). */
export function comentarioDoWebhook(evento: unknown): MensagemRecebida | null {
  const e = obj(evento);
  const c = obj(e.comment);
  const autor = obj(c.author);
  const post = obj(e.post);
  const conta = obj(e.account);
  const rede = redeDa(c.platform ?? conta.platform);
  const contaId = texto(conta.accountId, 100) ?? texto(conta.id, 100);
  const id = texto(c.id);
  const corpo = texto(c.text, MAX_TEXTO);
  if (!rede || !contaId || !id || !corpo || autor.isOwnAccount === true) return null;
  return {
    conta_id: contaId, rede, tipo: "comentario", id_externo: id, conversa_id: null,
    pai_id_externo: texto(c.parentCommentId), post_id_externo: texto(c.platformPostId) ?? texto(post.platformPostId),
    zernio_post_id: texto(c.postId, 100) ?? texto(post.id, 100), post_link: link(post.permalink), post_legenda: texto(post.content, 4000),
    autor_nome: texto(autor.name), autor_usuario: usuario(autor.username), autor_id_externo: texto(autor.id),
    texto: corpo, recebida_em: data(c.createdAt ?? e.timestamp),
  };
}

/** message.received do webhook. null: enviada pela conta, sem texto nem anexo, ou de outra rede. */
export function dmDoWebhook(evento: unknown): MensagemRecebida | null {
  const e = obj(evento);
  const m = obj(e.message);
  const remetente = obj(m.sender);
  const conversa = obj(e.conversation);
  const conta = obj(e.account);
  const rede = redeDa(m.platform ?? conta.platform);
  const contaId = texto(conta.accountId, 100) ?? texto(conta.id, 100);
  const id = texto(m.platformMessageId) ?? texto(m.id);
  const conversaId = texto(m.conversationId) ?? texto(conversa.id);
  const corpo = texto(m.text, MAX_TEXTO) ?? descreverAnexo(m.attachments);
  if (!rede || !contaId || !id || !conversaId || !corpo || m.direction === "outgoing") return null;
  return {
    conta_id: contaId, rede, tipo: "dm", id_externo: id, conversa_id: conversaId, pai_id_externo: null,
    post_id_externo: null, zernio_post_id: null, post_link: null, post_legenda: null,
    autor_nome: texto(remetente.name) ?? texto(conversa.participantName), autor_usuario: usuario(remetente.username ?? conversa.participantUsername),
    autor_id_externo: texto(remetente.id), texto: corpo, recebida_em: data(m.sentAt ?? e.timestamp),
  };
}

/** Os eventos da caixa que o webhook trata. */
export function ehEventoDaCaixa(evento: unknown): boolean {
  const t = obj(evento).event;
  return t === "comment.received" || t === "message.received";
}

/** Um evento da caixa no nosso formato (ou null). */
export function mensagemDoEvento(evento: unknown): MensagemRecebida | null {
  const t = obj(evento).event;
  if (t === "comment.received") return comentarioDoWebhook(evento);
  if (t === "message.received") return dmDoWebhook(evento);
  return null;
}

/**
 * account.disconnected / account.connected: a conta e a situação nova ("reconectar" só quando a queda não foi o
 * founder que pediu). null: outro evento.
 */
export function situacaoDoEvento(evento: unknown): { contaId: string; situacao: "ativa" | "reconectar"; motivo: string | null } | null {
  const e = obj(evento);
  const conta = obj(e.account);
  const contaId = texto(conta.accountId, 100) ?? texto(conta.id, 100);
  if (!contaId) return null;
  if (e.event === "account.connected") return { contaId, situacao: "ativa", motivo: null };
  if (e.event !== "account.disconnected") return null;
  // Desconexão pedida pelo founder (ele mesmo tirou a conta): não é para pedir que reconecte.
  if (conta.disconnectionType === "intentional") return null;
  return { contaId, situacao: "reconectar", motivo: "A rede desconectou a conta (acesso vencido ou revogado). Conecte de novo em Suas redes." };
}

/** Comentários lidos da caixa (GET), com as respostas de cada um, menos os da própria conta. */
export function comentariosDaLeitura(contaId: string, rede: RedeDaCaixa, post: Pick<PostComComentarios, "id" | "content" | "permalink">, lista: ComentarioZernio[]): MensagemRecebida[] {
  const out: MensagemRecebida[] = [];
  const um = (c: ComentarioZernio, pai: string | null) => {
    const corpo = texto(c.message, MAX_TEXTO);
    if (!corpo || c.from?.isOwner === true) return;
    out.push({
      conta_id: contaId, rede, tipo: "comentario", id_externo: c.id, conversa_id: null, pai_id_externo: texto(c.parentId) ?? pai,
      post_id_externo: post.id, zernio_post_id: null, post_link: link(post.permalink), post_legenda: texto(post.content, 4000),
      autor_nome: texto(c.from?.name), autor_usuario: usuario(c.from?.username), autor_id_externo: texto(c.from?.id),
      texto: corpo, recebida_em: data(c.createdTime),
    });
  };
  for (const c of lista) {
    um(c, null);
    for (const r of c.replies ?? []) if (r && typeof r.id === "string") um(r, c.id);
  }
  return out;
}

/** DMs recebidas de uma conversa lida da caixa (GET). */
export function dmsDaLeitura(contaId: string, conversaId: string, lista: MensagemZernio[], participante: string | null): MensagemRecebida[] {
  return lista.flatMap((m) => {
    const corpo = texto(m.message, MAX_TEXTO);
    if (!corpo || m.direction !== "incoming") return [];
    return [{
      conta_id: contaId, rede: "instagram" as const, tipo: "dm" as const, id_externo: m.id, conversa_id: conversaId, pai_id_externo: null,
      post_id_externo: null, zernio_post_id: null, post_link: null, post_legenda: null,
      autor_nome: texto(m.senderName) ?? participante, autor_usuario: null, autor_id_externo: texto(m.senderId),
      texto: corpo, recebida_em: data(m.createdAt),
    }];
  });
}
