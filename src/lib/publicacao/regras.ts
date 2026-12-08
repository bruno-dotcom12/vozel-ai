// Regras de publicar, sem rede e sem banco: a legenda de cada rede, as checagens que bloqueiam antes de publicar,
// a sugestão de horário (janela da rede até haver histórico) e a leitura do estado que a Zernio devolve.
import { createHash } from "node:crypto";
import { avisosDoPost } from "@/lib/aprendizado/tiques";
import { ITEM_PREENCHER, itensDeRevisao, type PecaRevisavel } from "@/lib/motor/revisao";
import type { PostGerado } from "@/lib/types";
import { motivoDoBloqueioFiel } from "@/lib/qualidade/fidelidade-bloqueante";
import { checagensA4, palavrasDeBusca, type CodigoA4 } from "./checagens";
import type { PostZernio, RedeZernio } from "./zernio";

export const REDES_PUBLICAVEIS: RedeZernio[] = ["linkedin", "instagram"];
export const NOME_DA_REDE: Record<RedeZernio, string> = { linkedin: "LinkedIn", instagram: "Instagram" };
export const MAX_HASHTAGS_INSTAGRAM = 5;
export const LIMITE_LEGENDA: Record<RedeZernio, number> = { linkedin: 3000, instagram: 2200 };
/** O carrossel do Instagram aceita até 10 imagens; no LinkedIn usamos o mesmo teto. */
export const MAX_IMAGENS = 10;
export const FUSO = "America/Sao_Paulo";

export type EstadoPublicacao = "agendado" | "publicando" | "publicado" | "falhou" | "cancelado";
export type CodigoProblema =
  | "fidelidade_bloqueada"
  | "nao_aprovado" | "sem_conta" | "sem_arte" | "sem_legenda" | "tique_ia" | "ja_publicado"
  | "hashtags_demais" | "link_no_corpo" | "preencher" | "legenda_longa" | "precisa_revisar"
  // Reels: o MP4 da edição atual ainda não existe (a tela espera o render em segundo plano).
  | "sem_mp4"
  // Rodada 8 (onda A4, checagens.ts): isca de engajamento, primeira linha, marca d'água, terceiro, tema do vídeo.
  | CodigoA4;

export interface ProblemaPublicacao {
  codigo: CodigoProblema;
  mensagem: string;
  bloqueia: boolean;
}

/** O texto que o founder mudou no cartão (a Personalizacao.edicao), que vale sobre o do motor. */
export interface EdicaoDoPost {
  gancho?: string;
  slides?: { titulo: string; texto: string }[];
  legendas?: Partial<Record<string, string>>;
}

/** O post com a edição do cartão aplicada: é o que vai para a rede. */
export function postFinal(post: PostGerado, edicao?: EdicaoDoPost | null): PostGerado {
  if (!edicao) return post;
  return {
    ...post,
    gancho: edicao.gancho ?? post.gancho,
    slides: edicao.slides ?? post.slides,
    legendas: { ...post.legendas, ...Object.fromEntries(Object.entries(edicao.legendas ?? {}).filter(([, v]) => typeof v === "string" && v.trim())) },
  };
}

/**
 * A legenda que vai para a rede, sem nova chamada de IA: a da rede, se o motor escreveu; senão a de outra rede
 * adaptada. No Instagram entram as hashtags do post (até 5) se a legenda não tiver; no LinkedIn, não.
 */
export function legendaDaRede(post: PostGerado, rede: RedeZernio): string {
  const ordem: string[] = rede === "linkedin" ? ["linkedin", "facebook", "instagram", "x"] : ["instagram", "facebook", "linkedin", "x"];
  const legendas = post.legendas as Record<string, string | undefined>;
  let texto = ordem.map((r) => legendas[r]?.trim() ?? "").find(Boolean) ?? "";
  // Veio de outra rede: tira as hashtags dela; as da rede entram abaixo.
  if (!legendas[rede]?.trim()) texto = texto.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "").replace(/[ \t]+\n/g, "\n").trim();
  if (rede === "instagram" && post.hashtags.length && !/(^|\s)#[\p{L}\p{N}_]/u.test(texto)) {
    texto = `${texto}\n\n${post.hashtags.slice(0, MAX_HASHTAGS_INSTAGRAM).map((h) => `#${h.replace(/^#/, "")}`).join(" ")}`.trim();
  }
  return texto;
}

/** Hash do texto (sem diferença de caixa e espaços): "já publicado nesta conta" sem guardar o texto. */
export function hashDoTexto(texto: string): string {
  return createHash("sha256").update(texto.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim()).digest("hex").slice(0, 32);
}

export interface EntradaChecagem {
  post: PostGerado;
  rede: RedeZernio;
  legenda: string;
  aprovado: boolean;
  conta: { id: string; nome: string } | null;
  laminas: number;
  /** O mesmo texto já está publicado ou agendado nesta conta (outro post ou pauta). */
  jaPublicado: boolean;
  /** O founder marcou "Revisei" no cartão (personalização revisado). Só conta para os itens que bloqueiam. */
  revisado?: boolean;
  /**
   * Rodada 8 (A4): o que só quem chama sabe. `publico` liga a checagem da primeira linha no Instagram (com as
   * hashtags do post); `marcaDagua` vem da visão (capa do vídeo ou análise da mídia); `temaBate`, do texto do vídeo.
   */
  a4?: { publico?: string | null; marcaDagua?: string | null; deTerceiro?: boolean; temaBate?: boolean | null };
}

/**
 * Os itens de "precisa revisar" que bloqueiam (nível do Ocre, src/lib/motor/revisao.ts, recalculado com o texto de
 * agora), sem o aviso de [PREENCHER], que tem a checagem própria. Peça antiga, sem nível guardado, deriva pelo mesmo
 * classificador.
 */
export function itensRevisaoQueBloqueiam(post: PostGerado): string[] {
  return itensDeRevisao(post as unknown as PecaRevisavel).filter((i) => i.nivel === "bloqueia" && i.texto !== ITEM_PREENCHER).map((i) => i.texto);
}

/** O que impede publicar, em português, uma frase por problema. Lista vazia: pode publicar. */
export function checarPublicacao(e: EntradaChecagem): ProblemaPublicacao[] {
  const out: ProblemaPublicacao[] = [];
  const rede = NOME_DA_REDE[e.rede];
  const p = (codigo: CodigoProblema, mensagem: string) => out.push({ codigo, mensagem, bloqueia: true });
  const fiel = motivoDoBloqueioFiel(e.post);
  if (fiel) p("fidelidade_bloqueada", `Rascunho bloqueado: ${fiel}`);
  if (!e.aprovado) p("nao_aprovado", "Aprove o post antes de publicar.");
  if (!e.conta) p("sem_conta", `Conecte o seu ${rede} em Sobre você, em Suas redes, para publicar por aqui.`);
  if (e.rede === "instagram" && e.laminas < 1) p("sem_arte", "O Instagram precisa de pelo menos uma imagem. Gere ou escolha a arte do post antes de publicar.");
  if (!e.legenda.trim()) p("sem_legenda", `O post não tem texto para o ${rede}. Escreva a legenda antes de publicar.`);
  const texto = [e.post.gancho, ...e.post.slides.flatMap((s) => [s.titulo, s.texto]), e.legenda].join("\n");
  if (/\[PREENCHER/i.test(texto)) p("preencher", "Ainda tem [PREENCHER] no texto. Complete com o dado certo antes de publicar.");
  const avisos = avisosDoPost({ gancho: e.post.gancho, slides: e.post.slides, legendas: { instagram: "", linkedin: "", x: "", facebook: "", [e.rede]: e.legenda } });
  if (avisos.length) p("tique_ia", `O texto ainda tem marca de texto escrito por IA (${avisos.slice(0, 2).join("; ")}). Ajuste antes de publicar.`);
  // "Precisa revisar antes de postar": só os itens que bloqueiam (Rodada 8.1) travam até o founder marcar "Revisei".
  // As sugestões não travam publicar nem agendar. [PREENCHER] já tem o problema dele, que "Revisei" não libera.
  const pendencias = itensRevisaoQueBloqueiam(e.post);
  if (pendencias.length && !e.revisado) {
    p("precisa_revisar", `Confira antes de publicar: ${pendencias.slice(0, 3).map((x) => x.replace(/[.\s]+$/, "")).join("; ")}. Depois marque "Revisei" no post.`);
  }
  if (e.jaPublicado) p("ja_publicado", `Esse texto já foi publicado ou está agendado no seu ${rede}. Mude o texto para publicar de novo.`);
  if (e.rede === "instagram") {
    const hashtags = e.legenda.match(/(^|\s)#[\p{L}\p{N}_]+/gu)?.length ?? 0;
    if (hashtags > MAX_HASHTAGS_INSTAGRAM) p("hashtags_demais", `A legenda tem ${hashtags} hashtags. No Instagram, use no máximo ${MAX_HASHTAGS_INSTAGRAM}.`);
    if (/https?:\/\/|www\.\S+\.\S+/i.test(e.legenda)) p("link_no_corpo", "No Instagram, link na legenda não abre. Tire o link e escreva \"link no perfil\".");
  }
  if (e.legenda.length > LIMITE_LEGENDA[e.rede]) p("legenda_longa", `A legenda passa do limite do ${rede} (${LIMITE_LEGENDA[e.rede]} caracteres). Encurte antes de publicar.`);
  out.push(...checagensA4({
    rede: e.rede,
    legenda: e.legenda,
    textos: [e.post.gancho, ...e.post.slides.flatMap((s) => [s.titulo, s.texto])],
    palavras: e.a4?.publico !== undefined ? palavrasDeBusca(e.post, e.a4.publico) : undefined,
    marcaDagua: e.a4?.marcaDagua,
    deTerceiro: e.a4?.deTerceiro,
    temaBate: e.a4?.temaBate,
  }));
  return out;
}

// ---------- Horário ----------

/** Brasília não tem horário de verão desde 2019: UTC-3 o ano todo. */
const DESLOCAMENTO_BRASILIA_H = -3;

/** Data e hora de Brasília ("2026-10-02T08:00:00"), o formato que a Zernio lê com timezone. */
export function horaLocal(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + DESLOCAMENTO_BRASILIA_H * 3600e3);
  return d.toISOString().slice(0, 19);
}

/** Instante (ISO UTC) de uma data ("2026-10-02") e hora ("08:00") de Brasília. */
export function deBrasilia(data: string, hora: string): string {
  return new Date(Date.parse(`${data}T${hora.slice(0, 5)}:00.000Z`) - DESLOCAMENTO_BRASILIA_H * 3600e3).toISOString();
}

/** Janela da rede até haver histórico: LinkedIn de terça a quinta às 8h; Instagram de segunda a sexta às 12h. */
const JANELAS: Record<RedeZernio, { dias: number[]; hora: string }> = {
  linkedin: { dias: [2, 3, 4], hora: "08:00" },
  instagram: { dias: [1, 2, 3, 4, 5], hora: "12:00" },
};

/** Um horário preferido (Brasília): dia da semana (0 = domingo) e hora "HH:mm", e de onde veio. */
export interface HorarioPreferido {
  dia: number;
  hora: string;
  fonte: "seu_publico" | "nicho";
}

/** De onde veio a sugestão: o calendário do post, o seu público, o nicho ou a janela fixa da rede. */
export type FonteDoHorario = "calendario" | "seu_publico" | "nicho" | "janela";

/**
 * Sugestão de horário (ISO UTC) e a fonte: o dia e hora do calendário do post, se ainda der tempo e for da mesma
 * rede; senão o primeiro horário preferido que vem (do próprio público, com 8 posts ou mais; ou do nicho, pelos
 * virais do radar); senão a próxima janela da rede. Sempre com pelo menos 1 hora de folga.
 */
export function sugerirHorarioComFonte(
  rede: RedeZernio,
  agora: Date,
  slot?: { data: string; horario: string; rede?: string } | null,
  preferidos: HorarioPreferido[] = [],
): { iso: string; fonte: FonteDoHorario } {
  const folga = agora.getTime() + 3600e3;
  if (slot?.data && /^\d{2}:\d{2}/.test(slot.horario ?? "") && (!slot.rede || slot.rede === rede)) {
    const iso = deBrasilia(slot.data, slot.horario.slice(0, 5));
    if (new Date(iso).getTime() >= folga) return { iso, fonte: "calendario" };
  }
  const hojeLocal = new Date(horaLocal(agora) + "Z").getTime();
  // O preferido mais cedo nos próximos 7 dias (a ordem da lista desempata).
  let melhor: { iso: string; fonte: FonteDoHorario } | null = null;
  for (const p of preferidos) {
    if (!/^\d{2}:\d{2}$/.test(p.hora) || p.dia < 0 || p.dia > 6) continue;
    for (let i = 0; i < 8; i++) {
      const dia = new Date(hojeLocal + i * 86400e3);
      if (dia.getUTCDay() !== p.dia) continue;
      const iso = deBrasilia(dia.toISOString().slice(0, 10), p.hora);
      if (new Date(iso).getTime() < folga) continue;
      if (!melhor || iso < melhor.iso) melhor = { iso, fonte: p.fonte };
      break;
    }
  }
  if (melhor) return melhor;
  const j = JANELAS[rede];
  for (let i = 0; i < 14; i++) {
    const dia = new Date(hojeLocal + i * 86400e3);
    if (!j.dias.includes(dia.getUTCDay())) continue;
    const iso = deBrasilia(dia.toISOString().slice(0, 10), j.hora);
    if (new Date(iso).getTime() >= folga) return { iso, fonte: "janela" };
  }
  return { iso: new Date(folga).toISOString(), fonte: "janela" };
}

/** Publicação de vídeo (Reels): analise_id "video:<id>". */
export const ehVideo = (analiseId: string) => analiseId.startsWith("video:");

const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "qua 07/10 às 19:00" no horário de Brasília, para as mensagens do servidor. */
export function dataCurta(iso: string | Date): string {
  const l = horaLocal(iso);
  const d = new Date(`${l.slice(0, 10)}T00:00:00Z`);
  return `${DIAS_CURTOS[d.getUTCDay()]} ${l.slice(8, 10)}/${l.slice(5, 7)} às ${l.slice(11, 16)}`;
}

/** Só o instante da sugestão (ISO UTC). */
export function sugerirHorario(rede: RedeZernio, agora: Date, slot?: { data: string; horario: string; rede?: string } | null, preferidos: HorarioPreferido[] = []): string {
  return sugerirHorarioComFonte(rede, agora, slot, preferidos).iso;
}

// ---------- Estado da Zernio ----------

/** O motivo da falha em português, pela categoria da Zernio (a mensagem dela não vai para a tela). */
export const MOTIVO_DA_FALHA: Record<string, string> = {
  auth_expired: "A conexão com a rede expirou. Conecte a conta de novo em Sobre você, em Suas redes.",
  user_content: "A rede recusou a arte ou o texto (formato, tamanho ou conteúdo). Confira e tente de novo.",
  user_abuse: "A rede limitou as publicações desta conta agora. Tente de novo mais tarde.",
  platform_rate_limit: "A rede limitou as publicações agora. Tente de novo mais tarde.",
  quota_exhausted: "O limite de publicações do dia acabou. Tente de novo amanhã.",
  account_issue: "A conta da rede precisa de um ajuste (no Instagram, a conta tem que ser profissional). Confira em Suas redes.",
  platform_rejected: "A rede recusou a publicação pelas regras dela. Confira o texto e a arte.",
  platform_error: "A rede ficou fora do ar. Tente de novo em alguns minutos.",
  system_error: "A publicação falhou do nosso lado. Tente de novo em alguns minutos.",
  unknown: "A publicação falhou. Tente de novo em alguns minutos.",
};

export interface EstadoLido {
  estado: EstadoPublicacao;
  link?: string;
  publicado_em?: string;
  motivo?: string | null;
}

/**
 * O link do post publicado vira link clicável na tela: só https (nada de javascript:, data: ou http). Outra coisa vira
 * null e fica no log.
 */
export function linkSeguro(url: unknown): string | null {
  if (typeof url !== "string" || !url) return null;
  try {
    const u = new URL(url);
    if (u.protocol === "https:" && url.length <= 2000) return u.href;
  } catch { /* não é URL */ }
  console.warn(`[zernio] link recusado (não é https): ${String(url).slice(0, 40)}`);
  return null;
}

/** O estado da publicação a partir do post da Zernio, pela entrada da conta (ou a primeira). */
export function estadoDoPost(p: PostZernio, contaId?: string | null): EstadoLido {
  const pl = p.platforms?.find((x) => !contaId || x.accountId === contaId) ?? p.platforms?.[0];
  const s = (pl?.status ?? "").toLowerCase();
  const geral = (p.status ?? "").toLowerCase();
  if (s === "published" || (!pl && geral === "published")) {
    const link = linkSeguro(pl?.platformPostUrl);
    return { estado: "publicado", ...(link ? { link } : {}), publicado_em: pl?.publishedAt ?? new Date().toISOString(), motivo: null };
  }
  if (s === "failed" || (!pl && geral === "failed") || (geral === "failed" && !s)) {
    return { estado: "falhou", motivo: MOTIVO_DA_FALHA[pl?.errorCategory ?? "unknown"] ?? MOTIVO_DA_FALHA.unknown };
  }
  if (s === "cancelled" || geral === "cancelled") return { estado: "cancelado" };
  return { estado: geral === "scheduled" ? "agendado" : "publicando" };
}
