// Rodada 22, banca 12: os ids das 11 receitas de legenda do catálogo da Prisma (docs/rodada-22-video/catalogo-legendas-virais.json). Arquivo à parte para o contrato e o catálogo não se importarem em círculo.
export const IDS_DE_RECEITA_DE_LEGENDA = [
  "base-branca-sombra", "pilula-karaoke-caixa-alta", "acende-e-italico-serifado", "hierarquia-de-tamanho", "caixa-alta-extranegrita-amarelo", "editorial-serifa-em-caixa",
  "acumula-relato-intimo", "discreta-miuda", "caixa-cinematografica-lenta", "gigante-cinetica-uma-palavra", "grande-aspiracional-blur",
] as const;
export type IdDaReceitaDeLegenda = (typeof IDS_DE_RECEITA_DE_LEGENDA)[number];
