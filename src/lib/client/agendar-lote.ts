// Agendar a semana de uma vez (Rodada 8, A2): depois de "Aprovar as prontas", os posts aprovados vão para a fila da
// rede nos horários do calendário, cada um na conta escolhida (empresa ou pessoal) ou na padrão da rede. Rodada 9: a
// mesma peça pode ir às duas contas do Instagram (uma publicação por post, rede e conta, como o servidor aceita). Um
// pedido por post e conta, em sequência: a checagem do servidor vale para cada um e uma falha não derruba as outras.
import type { Analise } from "@/lib/types";
import { ErroConta } from "./conta";
import { contaPadrao, mensagemDoPublicar, publicavel, type ContaDeRede, type Publicacao, type RedePublicavel } from "./publicar";

/** Um post que vai para a fila: rede, conta e o horário do calendário. */
export interface PecaParaAgendar {
  postId: string;
  rede: RedePublicavel;
  conta: ContaDeRede;
  quando: string;
  revisado: boolean;
}

/** Um post aprovado que fica de fora (ou que falhou numa das contas), com o motivo em português. */
export interface Fora {
  postId: string;
  motivo: string;
  /** A conta em que falhou, quando a peça ia a mais de uma. */
  conta?: ContaDeRede;
}

/**
 * Destino escolhido pelo founder para a peça: o id da conta em Suas redes (a rede vem da conta), os ids de duas contas
 * separados por vírgula (a mesma peça nas duas contas do Instagram), ou NAO_AGENDAR.
 */
export type Destinos = Record<string, string | undefined>;

/** Os ids de conta de um destino ("a,b" vira ["a", "b"]). */
export const idsDoDestino = (d: string | undefined): string[] => (d && d !== NAO_AGENDAR ? d.split(",").map((x) => x.trim()).filter(Boolean) : []);

/** O founder quer publicar esta peça à mão: fica fora do lote, sem aviso. */
export const NAO_AGENDAR = "fora";

const CHAVE_DESTINOS = (analiseId: string) => `socialai:destinos:${analiseId}`;

/** Os destinos escolhidos nesta pauta (lembrados neste navegador; o calendário e o cartão do post usam os mesmos). */
export function lerDestinos(analiseId: string): Destinos {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_DESTINOS(analiseId)) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** Guarda o destino de um post e devolve todos. Sem armazenamento, vale só nesta visita. */
export function gravarDestino(analiseId: string, postId: string, conta: string): Destinos {
  const novo = { ...lerDestinos(analiseId), [postId]: conta };
  try {
    localStorage.setItem(CHAVE_DESTINOS(analiseId), JSON.stringify(novo));
  } catch {
    /* sem armazenamento */
  }
  return novo;
}

/** Margem para o horário ainda valer: a rede precisa de alguns minutos para receber o agendamento. */
const MARGEM_MS = 10 * 60_000;

/** "2026-10-07" e "19:00" (hora local) em ISO. Inválido, null. */
export function isoDoCalendario(data: string, horario: string): string | null {
  if (!data || !horario) return null;
  const d = new Date(`${data.slice(0, 10)}T${horario.slice(0, 5)}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** As contas para onde a peça pode ir: as conectadas que publicam (sem as que pedem para reconectar). */
export function contasParaPublicar(contas: ContaDeRede[]): ContaDeRede[] {
  return contas.filter((c) => publicavel(c.rede) && c.situacao !== "reconectar");
}

/**
 * As contas da peça: as escolhidas que ainda estão conectadas (uma ou as duas do Instagram) ou, sem escolha válida, a
 * padrão da rede do calendário.
 */
export function contasDaPeca(contas: ContaDeRede[], rede: string, escolhida?: string): ContaDeRede[] {
  const ok = contasParaPublicar(contas);
  const escolhidas = idsDoDestino(escolhida)
    .map((id) => ok.find((c) => c.id === id))
    .filter((c): c is ContaDeRede => !!c);
  // Duas contas só se forem da mesma rede (as duas do Instagram); outra mistura vale a primeira.
  if (escolhidas.length) return escolhidas.filter((c) => c.rede === escolhidas[0].rede);
  const padrao = publicavel(rede as RedePublicavel) ? contaPadrao(ok, rede as RedePublicavel) : null;
  return padrao ? [padrao] : [];
}

/** A primeira conta da peça (a da linha e do cartão quando vai a uma só). */
export function contaDaPeca(contas: ContaDeRede[], rede: string, escolhida?: string): ContaDeRede | null {
  return contasDaPeca(contas, rede, escolhida)[0] ?? null;
}

/**
 * Separa os posts aprovados em os que vão para a fila e os que ficam de fora (já agendado, horário que passou, rede
 * sem conta). Só posts: vídeo precisa ser gravado e enviado antes.
 */
export function pecasParaAgendar(
  analise: Pick<Analise, "posts" | "calendario">,
  {
    aprovado,
    publicacoes,
    contas,
    destinos = {},
    revisado = () => false,
    agora = Date.now(),
  }: {
    aprovado: (postId: string) => boolean;
    publicacoes: Pick<Publicacao, "post_id" | "estado" | "conta">[];
    contas: ContaDeRede[];
    destinos?: Destinos;
    revisado?: (postId: string) => boolean;
    agora?: number;
  },
): { agendar: PecaParaAgendar[]; fora: Fora[] } {
  const agendar: PecaParaAgendar[] = [];
  const fora: Fora[] = [];
  const ativas = publicacoes.filter((p) => p.estado === "agendado" || p.estado === "publicando" || p.estado === "publicado");
  // Publicação de antes da Rodada 8 (sem conta): vale para o post inteiro, como antes.
  const postTomado = new Set(ativas.filter((p) => !p.conta).map((p) => p.post_id));
  const contaTomada = new Set(ativas.filter((p) => p.conta).map((p) => `${p.post_id}|${p.conta!.id}`));
  for (const c of analise.calendario) {
    if (!aprovado(c.post_id) || postTomado.has(c.post_id) || destinos[c.post_id] === NAO_AGENDAR || !analise.posts.some((p) => p.id === c.post_id)) continue;
    const alvo = contasDaPeca(contas, c.rede, destinos[c.post_id]).filter((x) => !contaTomada.has(`${c.post_id}|${x.id}`));
    // Já está agendado em todas as contas escolhidas: nada a fazer, sem aviso.
    if (!alvo.length && contasDaPeca(contas, c.rede, destinos[c.post_id]).length) continue;
    if (!alvo.length) {
      fora.push({ postId: c.post_id, motivo: publicavel(c.rede) ? `Conecte uma conta do ${c.rede === "linkedin" ? "LinkedIn" : "Instagram"} ou escolha outra rede.` : "Esta rede você publica à mão." });
      continue;
    }
    const quando = isoDoCalendario(c.data, c.horario);
    if (!quando || new Date(quando).getTime() < agora + MARGEM_MS) {
      fora.push({ postId: c.post_id, motivo: "O horário do calendário já passou. Agende pelo cartão do post." });
      continue;
    }
    for (const conta of alvo) agendar.push({ postId: c.post_id, rede: conta.rede, conta, quando, revisado: revisado(c.post_id) });
  }
  return { agendar, fora };
}

/** Avisos do lote para a tela: os sem conta e de mesmo motivo numa linha só, com todos os posts. */
export interface GrupoDeAvisos {
  postIds: string[];
  motivo: string;
  conta?: ContaDeRede;
  /** Falta conectar a rede: a linha leva o botão de conectar. */
  conectar: boolean;
}

/**
 * Junta os avisos de mesmo motivo (auditoria da noite, A9: "Conecte uma conta do Instagram..." saía 6 vezes, uma por
 * post). O aviso de uma conta específica fica na linha dele, porque diz onde falhou.
 */
export function agruparAvisos(avisos: Fora[]): GrupoDeAvisos[] {
  const grupos: GrupoDeAvisos[] = [];
  for (const f of avisos) {
    const junto = !f.conta && grupos.find((g) => !g.conta && g.motivo === f.motivo);
    if (junto) junto.postIds.push(f.postId);
    else grupos.push({ postIds: [f.postId], motivo: f.motivo, ...(f.conta ? { conta: f.conta } : {}), conectar: !f.conta && f.motivo.startsWith("Conecte ") });
  }
  return grupos;
}

/** Agenda um por um. Devolve as publicações criadas e as falhas com a mensagem do servidor em português. */
export async function agendarLote(
  analiseId: string,
  pecas: PecaParaAgendar[],
  publicarUm: (analiseId: string, postId: string, rede: RedePublicavel, quando: string | null, revisado: boolean, conta: string) => Promise<Publicacao>,
  aoAvancar?: (feitas: number) => void,
): Promise<{ feitas: Publicacao[]; falhas: Fora[] }> {
  const feitas: Publicacao[] = [];
  const falhas: Fora[] = [];
  for (const [i, p] of pecas.entries()) {
    try {
      feitas.push(await publicarUm(analiseId, p.postId, p.rede, p.quando, p.revisado, p.conta.id));
    } catch (e) {
      // A checagem do servidor barrou (tique, [PREENCHER], hashtags): no lote não há "acima" para ver, então aponta o post.
      const checagem = e instanceof ErroConta && e.codigo === "checagem";
      falhas.push({ postId: p.postId, conta: p.conta, motivo: checagem ? "A checagem antes de publicar pediu um ajuste. Abra o post para ver." : mensagemDoPublicar(e, p.rede) });
    }
    aoAvancar?.(i + 1);
  }
  return { feitas, falhas };
}
