// Puro (sem Node): o servidor usa ao desenhar a arte e o editor usa no navegador.

/**
 * Fontes genéricas (de sistema ou neutras demais): deixam o post com cara de template. A MESMA lista vale para o
 * desenho de antes (título genérico vira uma display pelo tom) e para a arte pelo DNA (título genérico dá lugar à fonte
 * curada no estilo do viral). Montserrat e Poppins ficam de fora: quando a marca escolheu uma delas, é a fonte dela, e
 * nenhum dos dois caminhos troca por outra (auditoria da R14, A1).
 */
export const FONTES_GENERICAS = /^(inter|roboto|arial|helvetica( neue)?|system-ui|sans-serif|open sans|lato|segoe ui|-apple-system|noto sans)$/i;
const TOM_EDITORIAL = /sofistic|elegan|premium|luxo|acolhed|cuidad|delicad|sens[ií]vel|institucional|s[ée]ri[oa]|editorial|cl[aá]ssic/i;

/**
 * R15C (04 e fichas das referências do Bruno): as fontes de título que a identidade pode escolher, todas embutidas
 * (assets/fonts). Os pares do 04 (Fraunces, Instrument Serif, Space Grotesk, Archivo Black, Bricolage Grotesque) mais o
 * que as referências mostraram (condensada como Oswald e Bebas Neue, letra à mão como Caveat Brush, geométrica como Sora,
 * Montserrat e Poppins, serifa de display como Playfair). A escolha é da ficha (fichas-design.ts) e fica gravada na
 * identidade da marca.
 */
export const FONTES_DE_TITULO = [
  "Fraunces", "Instrument Serif", "DM Serif Display", "Playfair Display", "Source Serif 4",
  "Archivo Black", "Bricolage Grotesque", "Space Grotesk", "Schibsted Grotesk", "Sora", "Plus Jakarta Sans", "Manrope", "Montserrat", "Poppins",
  "Oswald", "Bebas Neue", "Anton", "Barlow Condensed", "Caveat Brush",
] as const;

/** A fonte é genérica (lista acima)? */
export const fonteGenerica = (familia: string) => FONTES_GENERICAS.test(familia.trim());

/**
 * R16 (Bruno, amostra v2): o piso de personalidade do título. A alimentação (Montserrat 800) e a advocacia (Archivo
 * Black) saíram com "a fonte muito boa"; o pets e a fitness, com o título na serifa de texto média (Newsreader 500),
 * "simples demais". O que separa as duas: o título com personalidade tem traço de cartaz (preto, condensado, display
 * de serifa grossa, geométrico pesado); a serifa de texto, a serifa fina e a sem serifa de interface leem como corpo de
 * texto ampliado. Estas nunca são o título que a identidade escolhe nem o que a arte põe no lugar da fonte genérica (a
 * fonte que o founder configurou para a marca fica: é a dele).
 */
export const FONTES_SEM_PERSONALIDADE = /^(newsreader|instrument serif|instrument sans|source serif 4|source serif pro|dm sans|manrope|raleway|syne|lora|merriweather|pt serif|eb garamond|cormorant garamond|libre baskerville|crimson (text|pro)|space mono|courier prime)$/i;

/** O título tem personalidade (fora das genéricas e da lista acima)? */
export const fonteComPersonalidade = (familia: string) => !!familia.trim() && !fonteGenerica(familia) && !FONTES_SEM_PERSONALIDADE.test(familia.trim());

/**
 * Título do desenho sem DNA: a fonte da marca; genérica, a da identidade visual gravada (R15B); sem ela, o título de um
 * dos pares testados da R15 (planta.ts, PARES_DE_FONTE): a serifa pesada no tom editorial, a manchete sem serifa nos outros.
 */
export function familiaDoTitulo(fonteDaMarca: string, tom = "", identidade?: { fonte_titulo?: string } | null): string {
  if (!fonteGenerica(fonteDaMarca)) return fonteDaMarca;
  // R15B: a fonte da identidade gravada da marca (cada marca a sua), antes do par genérico pelo tom. R16: só a que tem
  // personalidade (a identidade antiga que gravou uma serifa de texto dá lugar ao par pelo tom).
  if (identidade?.fonte_titulo && fonteComPersonalidade(identidade.fonte_titulo)) return identidade.fonte_titulo;
  return TOM_EDITORIAL.test(tom) ? "DM Serif Display" : "Schibsted Grotesk";
}
