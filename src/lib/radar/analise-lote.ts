// Rodada 10 (Lente, C2: radar que funciona): o lote que analisa os virais já guardados que ainda não têm análise ok
// (scripts/radar/analisar-pendentes.ts), e o link vencido da Meta. A análise era o gargalo, não a coleta: 44 das 59
// falhas de 01/10 foram o saldo da Anthropic, não o post.
// - Fila: sem análise ok (inclui quem falhou 3 vezes; fora a falha definitiva), nicho com menos modelos primeiro e,
//   dentro dele, o maior múltiplo; a reanálise das versões antigas só no fim.
// - Link vencido: as URLs da CDN da Meta levam a validade no parâmetro oe (segundos em hexadecimal). Vencido, a análise
//   não baixa nem chama a IA nem gasta tentativa: a coleta pede o detalhe do post de novo (precisaMidiaNova) e o cron
//   analisa com a mídia nova. Nenhum script chama a Graph API.
import { VERSAO_ANALISE } from "./analise-contrato";
import { ehVideo, estimativaDoPost, urlsDoPost, type PostPendente } from "./analise";
import type { Nicho } from "@/lib/types";

/** Margem para não começar a baixar um link que vence no meio da análise. */
const FOLGA_LINK_MS = 60 * 60_000;

/** Validade do link da CDN da Meta (ms desde a época), pelo parâmetro oe; sem oe, null. */
export function expiraEm(url: string | null | undefined): number | null {
  if (!url) return null;
  try {
    const oe = new URL(url).searchParams.get("oe");
    if (!oe || !/^[0-9a-f]{6,12}$/i.test(oe)) return null;
    return parseInt(oe, 16) * 1000;
  } catch {
    return null;
  }
}

/** Vencido (ou vence na próxima hora). Sem oe não se sabe: tenta baixar. */
export function linkVencido(url: string | null | undefined, agora: Date = new Date()): boolean {
  const ate = expiraEm(url);
  return ate !== null && ate - FOLGA_LINK_MS <= agora.getTime();
}

/** A análise guardada de um post (colunas de nicho_analises que a fila e a coleta usam). */
export interface AnaliseGuardada {
  status: "ok" | "falhou" | string;
  tentativas: number | null;
  erro: string | null;
  versao?: number | null;
  /** A análise assistiu ao vídeo (coluna video preenchida). */
  video?: boolean | null;
  /** Registro da cobertura (coluna evidencia); null nas análises de antes do registro. */
  evidencia?: unknown;
  /** Serve de modelo (serve_de_modelo e um gatilho de salvar ou de compartilhar). */
  modelo?: boolean | null;
  /** Rodada 13: quantas lâminas a receita da análise tem (coluna receita); null sem receita. */
  receita_laminas?: number | null;
}

/** Tentativas da falha definitiva (post sem ideia legível, sem imagem): sai da fila para sempre. */
const DEFINITIVA = 100;
const FALHA_DE_MIDIA = /^(capa|vídeo) indisponível/;

/**
 * O viral precisa de mídia nova (a coleta pede o detalhe de novo): sem análise ok, sem falha definitiva e com a capa
 * vencida, ou a última análise não conseguiu baixar a capa ou o vídeo.
 */
/**
 * Rodada 11 (Forja): modelo de vídeo analisado só pela capa (o link tinha vencido no lote de 01/10), com o link vencido
 * de novo: a coleta pede a mídia e a fila reanalisa pelo vídeo (videos_pela_capa_para_analisar). Só as análises de antes
 * do registro da cobertura (evidência nula): a reanálise grava a evidência, então cada uma volta uma vez só. Sem o
 * link do vídeo (a Meta não entrega o de alguns Reels), não pede nada: a coleta não traria o vídeo.
 */
export function precisaVideoDeNovo(
  p: Pick<PostPendente, "media_type" | "media_product_type" | "media_url" | "thumbnail_url" | "filhos_urls"> & { analise?: AnaliseGuardada | null },
  agora: Date = new Date(),
): boolean {
  const a = p.analise ?? null;
  if (!a || a.status !== "ok" || a.video !== false || a.evidencia != null || a.modelo !== true || !ehVideo(p)) return false;
  // Sem o link do vídeo a Meta não entregou o vídeo (Reels com música protegida, por exemplo): pedir de novo não traz.
  return !!p.media_url && linkVencido(p.media_url, agora);
}

export function precisaMidiaNova(
  p: Pick<PostPendente, "media_type" | "media_product_type" | "media_url" | "thumbnail_url" | "filhos_urls"> & { analise?: AnaliseGuardada | null },
  agora: Date = new Date(),
): boolean {
  const a = p.analise ?? null;
  if (precisaVideoDeNovo(p, agora)) return true;
  if (a?.status === "ok" || (a?.tentativas ?? 0) >= DEFINITIVA) return false;
  if (a && FALHA_DE_MIDIA.test(a.erro ?? "")) return true;
  const capa = urlsDoPost(p)[0];
  return !!capa && linkVencido(capa, agora);
}

// ---------- Rodada 13: lâminas cortadas (defeito 3 da auditoria da cadeia) ----------

/**
 * O teto antigo da coleta: antes da migração 202610010100, nicho_posts.filhos_urls guardava só 3 lâminas. A análise
 * desses carrosséis viu 3 lâminas e a receita ficou cortada (um carrossel de 10 virou esqueleto de 3).
 */
export const TETO_ANTIGO_LAMINAS = 3;
/** Tentativas da reanálise das lâminas relidas: uma análise ok tem 1; cada falha sobre ela soma 1. */
const TENTATIVAS_REANALISE_LAMINAS = 3;

/**
 * Lâminas cortadas: carrossel com análise ok que é modelo, receita de até 3 lâminas e exatamente 3 lâminas guardadas
 * (o teto antigo), ainda não relido por este critério (laminas_relidas_em, migração 202610020190). A coleta do cron
 * pede o detalhe de novo uma vez (radar_carrosseis_cortados, a mesma regra em SQL) e marca o post, venham mais lâminas
 * ou não: um carrossel que tem mesmo 3 lâminas não volta.
 */
export function laminasCortadas(
  p: Pick<PostPendente, "media_type" | "filhos_urls"> & { laminas_relidas_em?: string | null; analise?: AnaliseGuardada | null },
): boolean {
  const a = p.analise ?? null;
  const receita = a?.receita_laminas ?? null;
  return (
    p.media_type === "CAROUSEL_ALBUM" && !p.laminas_relidas_em && (p.filhos_urls?.length ?? 0) === TETO_ANTIGO_LAMINAS &&
    a?.status === "ok" && a.modelo === true && receita !== null && receita >= 1 && receita <= TETO_ANTIGO_LAMINAS
  );
}

/** Quantas lâminas a análise viu: o total registrado na cobertura; sem cobertura, as lâminas da receita. */
function laminasVistas(a: AnaliseGuardada): number | null {
  const total = (a.evidencia as { imagens?: { total?: unknown } } | null | undefined)?.imagens?.total;
  if (typeof total === "number" && Number.isFinite(total)) return total;
  return a.receita_laminas ?? null;
}

/**
 * A reanálise das lâminas relidas: carrossel modelo com análise ok que viu até 3 lâminas e agora tem mais guardadas
 * (a coleta trouxe todas). Uma vez só: a reanálise grava a cobertura com o total novo, e a análise que viu mais de 3
 * não volta; falhas seguidas sobre a análise ok param em TENTATIVAS_REANALISE_LAMINAS. A mesma regra está em SQL na
 * carrosseis_relidos_para_analisar (fila do cron).
 */
export function precisaReanaliseLaminas(
  p: Pick<PostPendente, "media_type" | "filhos_urls">,
  a: AnaliseGuardada | null | undefined,
): boolean {
  if (!a || a.status !== "ok" || a.modelo !== true || p.media_type !== "CAROUSEL_ALBUM") return false;
  if ((p.filhos_urls?.length ?? 0) <= TETO_ANTIGO_LAMINAS || (a.tentativas ?? 1) >= TENTATIVAS_REANALISE_LAMINAS) return false;
  const vistas = laminasVistas(a);
  return vistas !== null && vistas <= TETO_ANTIGO_LAMINAS;
}

/**
 * Os virais a analisar no lote: sem análise ok (inclui as falhas seguidas, fora a definitiva), nicho com menos modelos
 * primeiro, maior múltiplo dentro do nicho. Com `reanalisar`, as análises ok de versão antiga vão no fim, na mesma ordem.
 */
export function filaDoLote(
  virais: PostPendente[],
  analises: Map<string, AnaliseGuardada>,
  modelosPorNicho: Partial<Record<Nicho, number>>,
  op: { reanalisar: boolean },
): PostPendente[] {
  const ordem = (a: PostPendente, b: PostPendente) =>
    (modelosPorNicho[a.nicho] ?? 0) - (modelosPorNicho[b.nicho] ?? 0) || a.nicho.localeCompare(b.nicho) || (b.multiplo ?? 0) - (a.multiplo ?? 0);
  const pendentes: PostPendente[] = [];
  const relidos: PostPendente[] = [];
  const antigas: PostPendente[] = [];
  for (const p of virais) {
    const a = analises.get(p.id);
    if (!a) pendentes.push(p);
    else if (a.status !== "ok") {
      if ((a.tentativas ?? 0) < DEFINITIVA) pendentes.push(p);
    } else if (precisaReanaliseLaminas(p, a)) relidos.push(p);
    else if (op.reanalisar && (a.versao ?? 1) < VERSAO_ANALISE) antigas.push(p);
  }
  // R13: os carrosséis com as lâminas relidas voltam uma vez (é conserto, não reanálise de versão: entram sempre).
  return [...pendentes.sort(ordem), ...relidos.sort(ordem), ...antigas.sort(ordem)];
}

/**
 * Rodada 13 (Lente, scripts/radar/r13-reanalisar.ts): a fila da reanálise com a receita (versão 8). Primeiro os modelos
 * de versão antiga (são eles que o motor usa como origem; maior múltiplo primeiro), depois os virais sem análise ok
 * (fora a falha definitiva; nicho com menos modelos primeiro, maior múltiplo dentro dele) e, no fim, as outras análises
 * ok de versão antiga. Já na versão atual: fora, menos os carrosséis com as lâminas relidas (precisaReanaliseLaminas),
 * que entram com os modelos.
 */
export function filaDaReanalise(
  virais: PostPendente[],
  analises: Map<string, AnaliseGuardada>,
  modelosPorNicho: Partial<Record<Nicho, number>>,
  op: { nicho?: Nicho | null; limite?: number } = {},
): PostPendente[] {
  const porMultiplo = (a: PostPendente, b: PostPendente) => (b.multiplo ?? 0) - (a.multiplo ?? 0);
  const porNicho = (a: PostPendente, b: PostPendente) =>
    (modelosPorNicho[a.nicho] ?? 0) - (modelosPorNicho[b.nicho] ?? 0) || a.nicho.localeCompare(b.nicho) || porMultiplo(a, b);
  const modelos: PostPendente[] = [];
  const pendentes: PostPendente[] = [];
  const antigas: PostPendente[] = [];
  for (const p of virais) {
    if (op.nicho && p.nicho !== op.nicho) continue;
    const a = analises.get(p.id);
    if (!a) pendentes.push(p);
    else if (a.status !== "ok") {
      if ((a.tentativas ?? 0) < DEFINITIVA) pendentes.push(p);
    } else if (precisaReanaliseLaminas(p, a)) {
      // R13: carrossel que a análise viu com 3 lâminas e que a coleta releu inteiro: junto dos modelos.
      modelos.push(p);
    } else if ((a.versao ?? 1) < VERSAO_ANALISE) {
      // Reels já assistido e sem o link do vídeo agora (a Meta não entrega o de alguns): a reanálise iria pela capa e
      // apagaria a leitura do vídeo. Fica na versão antiga.
      if (a.video === true && ehVideo(p) && !p.media_url) continue;
      (a.modelo ? modelos : antigas).push(p);
    }
  }
  const fila = [...modelos.sort(porMultiplo), ...pendentes.sort(porNicho), ...antigas.sort(porNicho)];
  return op.limite !== undefined && Number.isFinite(op.limite) ? fila.slice(0, Math.max(0, op.limite)) : fila;
}

/** Quanto a fila reserva do teto (as mesmas estimativas da análise); o gasto medido costuma ficar abaixo. */
export function custoEstimadoDaFila(fila: PostPendente[], op: { videoPeloGemini: boolean }): number {
  return fila.reduce((s, p) => s + estimativaDoPost(p, op.videoPeloGemini), 0);
}
