// Rodada 22, banca 14 (Bruno, 13/10): imagem com marca d'água, @ ou crédito escrito NÃO entra (nada de "Foto: fulano / CC BY" nem "@perfil" no quadro). A detecção é por OCR local
// (caixas de texto 0..1); aqui só a decisão, pura e testável. Imagem que exige crédito (CC BY, CC BY-SA...) também é descartada: só entra o que não pede crédito (CC0, domínio público, Pixabay).
export interface CaixaDeTexto { t: string; x: number; y: number; w: number; h: number; c?: number }

const SINAL_DE_CREDITO = /@\s?\w|©|\bfoto\s*:|\bphoto\s*:|\bcr[eé]dito|\bcredit\b|www\.|\.com\b|\.br\b|cc\s*by|shutterstock|getty|istock|alamy/i;

/** Texto legível o bastante para ser marca d'água, crédito ou legenda embutida: 3+ letras/dígitos com confiança razoável, ou um sinal de crédito (@, ©, "Foto:", site). */
export function temMarcaDagua(caixas: readonly CaixaDeTexto[]): { tem: boolean; texto: string } {
  const ruins = caixas.filter((c) => {
    const limpo = c.t.replace(/[^\p{L}\p{N}@©]/gu, "");
    if (SINAL_DE_CREDITO.test(c.t)) return limpo.length >= 2;
    return limpo.length >= 3 && (c.c ?? 1) >= 0.45;
  });
  return { tem: ruins.length > 0, texto: ruins.map((c) => c.t).join(" | ").slice(0, 120) };
}

/** Só licença que NÃO exige crédito passa (CC0, domínio público, licença da Pixabay). CC BY e CC BY-SA exigem autor: descartadas. */
export const LICENCA_SEM_CREDITO = /^(CC0.*|Public domain.*|PD.*|Domínio público.*|Pixabay.*)$/i;
