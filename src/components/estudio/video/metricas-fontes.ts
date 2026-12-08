// Quanto do Fontsize do render vira "em" em cada fonte da marca (assets/fonts): o libass faz a altura OS/2 win
// (usWinAscent + usWinDescent) igual ao Fontsize, e o navegador mede a letra pelo em. A prévia multiplica o tamanho da
// tabela por este número para a letra sair do tamanho do MP4 (Montserrat 900: "Funciona" a 10,5 cqw = 31,7% da
// largura na capa do render, medido). Gerado dos arquivos com fontTools (unitsPerEm / (winAscent + winDescent)).
export const EM_POR_FONTSIZE: Record<string, number> = {
  // Letras do gancho no estilo do viral (Rodada 15, mesma conta nos arquivos de assets/fonts).
  "Anton": 0.577,
  "Oswald": 0.588,
  "Caveat": 0.776,
  "Caveat Brush": 0.794,
  "Courier Prime": 0.759,
  "Playfair Display": 0.709,
  "Fraunces ExtraBold": 0.678,
  // Pares de fonte da arte (Rodada 15).
  "Barlow Condensed": 0.741,
  "Schibsted Grotesk": 0.667,
  "Newsreader": 0.7,
  "Instrument Serif": 0.769,
  "Instrument Sans": 0.749,
  "Barlow": 0.735,
  "Bricolage Grotesque": 0.641,
  "DM Sans": 0.756,
  "DM Serif Display": 0.729,
  "Fraunces": 0.678,
  "Inter": 0.699,
  "Manrope": 0.732,
  "Montserrat": 0.64,
  "Plus Jakarta Sans": 0.605,
  "Poppins": 0.568,
  "Poppins SemiBold": 0.568,
  "Raleway": 0.72,
  "Sora": 0.649,
  "Source Serif 4": 0.75,
  "Space Grotesk": 0.693,
  "Space Mono": 0.675,
  "Syne": 0.69,
  "Unbounded": 0.646,
};

/** Fonte fora da tabela (a prévia caiu na fonte do site): a média das fontes da marca. */
export const EM_POR_FONTSIZE_PADRAO = 0.68;

export const emPorFontsize = (familia: string) => EM_POR_FONTSIZE[familia.trim()] ?? EM_POR_FONTSIZE_PADRAO;
