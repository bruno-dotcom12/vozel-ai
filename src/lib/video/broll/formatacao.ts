// Rodada 22, banca 6 (notas do Bruno: "analise a formatação, se a fonte está legal, se o tamanho está legal"): cada elemento é conferido por código antes de entrar no vídeo.
// Área segura do Reels, escala mínima (o elemento é desenhado no tamanho natural e encolhido por inteiro), tamanho efetivo da fonte, contraste do texto e do destaque, e quantidade de palavras.
import { AREA_ELEMENTOS_CHEIO, AREA_SEGURA_REELS } from "../layout-rosto";
import { ajusteDoTexto, contraste, textoSobre, tamanhoDoElemento, type ElementoDeTela, type EstiloDeElemento, type Retangulo } from "./elementos";

/** A menor escala em que o elemento ainda se lê (a 1080 de largura): abaixo disso, descarta. */
export const ESCALA_MINIMA = 0.6;
/** Tamanho da fonte principal de cada modelo na escala natural (px a 1080 de largura), do CSS dos elementos. */
export const FONTE_NATURAL: Record<string, number> = {
  comentarios: 46, entidade: 96, item: 72, interrogacao: 220, busca: 44, numero_sobe: 210, grafico: 0, check: 50, seta: 0, notificacao: 44, icone: 0, lista: 52, palavra_chave: 130, antes_depois: 54, riscado: 130, numeral: 72, chips: 72, indice: 72, trilha: 72, tela_cheia: 104, cartao: 52,
};
/** Tamanho mínimo efetivo (px), da auditoria da Prisma (1 pt ≈ 2,77 px no celular): palavra de destaque 96, nada de texto abaixo de 44 px (16 pt). */
export const FONTE_MINIMA = { destaque: 60, texto: 40 } as const; // banca 11: 96 → 60 (análise de legendas: elementos na metade da área; mínimo de 40 px nas palavras miúdas)
const DESTAQUES = new Set(["palavra_chave", "riscado", "numero_sobe", "interrogacao", "entidade"]);
const TINTA = "#16130f";
const MAX_PALAVRAS = 8;

const textoDe = (e: ElementoDeTela): string => [e.texto, ...(e.itens ?? [])].filter(Boolean).join(" ");

/** Cores de texto e fundo de cada estilo (as mesmas de cssDosElementos). */
function pares(estilo: EstiloDeElemento, marca: { cor: string }): { texto: string; fundo: string; destaque: string }[] {
  if (estilo === "app") return [{ texto: "#15151c", fundo: "#ffffff", destaque: contraste(marca.cor, "#ffffff") >= 3 ? marca.cor : TINTA }];
  if (estilo === "vidro") return [{ texto: "#ffffff", fundo: "#15151c", destaque: contraste(marca.cor, "#0e0e16") >= 3 ? marca.cor : "#ffffff" }];
  return [{ texto: textoSobre(marca.cor), fundo: marca.cor, destaque: textoSobre(marca.cor) }];
}

export interface ResultadoFormatacao { ok: boolean; motivos: string[]; escala: number; fonte_px: number }

/** Banca 8: o elemento NUNCA fica sobre a legenda no tempo dela (verificação automática, usada no planejador e na auditoria do render). */
export function sobreposicoesComALegenda(elementos: readonly { ini_ms: number; fim_ms: number; rect: Retangulo; sobre_imagem?: boolean }[], bandas: readonly { ini_ms: number; fim_ms: number; x: number; y: number; w: number; h: number }[]): { indice: number; banda: number }[] {
  const out: { indice: number; banda: number }[] = [];
  elementos.forEach((e, i) => {
    if (e.rect.w >= 1080 && e.rect.h >= 1920) return;
    bandas.forEach((b, k) => { if (b.ini_ms < e.fim_ms && b.fim_ms > e.ini_ms && e.rect.x < b.x + b.w && e.rect.x + e.rect.w > b.x && e.rect.y < b.y + b.h && e.rect.y + e.rect.h > b.y) out.push({ indice: i, banda: k }); });
  });
  return out;
}

/**
 * Banca 12 (decisão do Bruno após a banca 11): mínimos de leitura. Ícone >= 240 px (22% da largura); elemento de texto com caixa >= 45% da largura (486 px) e no máximo 60% (648 px), letra >= 72 px (piso duro; alvo 109 px = 5,7% da altura, auditoria dos virais). Se não cabe, NÃO entra (não se reduz o elemento para caber).
 */
export const MINIMOS_BANCA12 = { icone_px: 240, caixa_texto_px: 486, caixa_texto_max_px: 648, letra_px: 72, letra_alvo_px: 109 } as const;
const SEM_CAIXA_DE_TEXTO = new Set(["icone", "interrogacao", "seta", "grafico", "tela_cheia"]);

export function conferirFormatacao(e: ElementoDeTela, rect: Retangulo, estilo: EstiloDeElemento, marca: { cor: string; fonte: string }, op: { minimos?: boolean } = {}): ResultadoFormatacao {
  const motivos: string[] = [];
  const nat = tamanhoDoElemento(e);
  const escala = Math.min(1, rect.w / nat.w);
  const base = FONTE_NATURAL[e.modelo] ?? 0;
  const ajuste = ajusteDoTexto(e);
  const fonte_px = Math.round((ajuste.fonte || base) * escala);
  const a = op.minimos ? AREA_ELEMENTOS_CHEIO : AREA_SEGURA_REELS;
  const cheio = rect.w >= 1080 && rect.h >= 1920;
  if (!cheio && (rect.x < a.x || rect.y < a.y || rect.x + rect.w > a.x + a.w || rect.y + rect.h > a.y + a.h)) motivos.push("fora_da_area_segura");
  if (escala < ESCALA_MINIMA) motivos.push(`escala_${escala.toFixed(2)}_abaixo_de_${ESCALA_MINIMA}`);
  // Banca 8 (Bruno: barra digitada TRUNCADA): o texto tem de caber inteiro na caixa do elemento
  if (!ajuste.cabe) motivos.push("texto_nao_cabe");
  // CTA e selo de data (entidade com o símbolo ao lado) são texto de apoio ao ícone: valem o mínimo de texto (44 px), não o de destaque
  const comIcone = e.modelo === "entidade" && !!e.logo && !e.retrato;
  if (base > 0 && fonte_px < (DESTAQUES.has(e.modelo) && !comIcone ? FONTE_MINIMA.destaque : FONTE_MINIMA.texto)) motivos.push(`fonte_${fonte_px}px_pequena`);
  if (op.minimos && !cheio) {
    const M = MINIMOS_BANCA12;
    if (e.modelo === "icone" && rect.w < M.icone_px) motivos.push(`icone_${Math.round(rect.w)}px_abaixo_de_${M.icone_px}`);
    if (!SEM_CAIXA_DE_TEXTO.has(e.modelo) && rect.w < M.caixa_texto_px) motivos.push(`caixa_${Math.round(rect.w)}px_abaixo_de_${M.caixa_texto_px}`);
    if (!SEM_CAIXA_DE_TEXTO.has(e.modelo) && rect.w > M.caixa_texto_max_px) motivos.push(`caixa_${Math.round(rect.w)}px_acima_de_${M.caixa_texto_max_px}`);
    // decisão do Bruno: a letra mínima vale para TODOS os modelos com texto (busca, check, lista, trilha, comentários...); se não cabe, não entra
    if (fonte_px > 0) {
      if (fonte_px < M.letra_px) motivos.push(`letra_${fonte_px}px_abaixo_de_${M.letra_px}`);
    }
  }
  const palavras = textoDe(e).split(/\s+/).filter(Boolean).length;
  if (palavras > MAX_PALAVRAS) motivos.push(`${palavras}_palavras`);
  for (const p of pares(estilo, marca)) {
    if (contraste(p.texto, p.fundo) < 4.5) motivos.push("contraste_do_texto_baixo");
    if (contraste(p.destaque, p.fundo) < 3 && p.destaque !== p.texto) motivos.push("contraste_do_destaque_baixo");
  }
  return { ok: motivos.length === 0, motivos, escala: Math.round(escala * 100) / 100, fonte_px };
}
