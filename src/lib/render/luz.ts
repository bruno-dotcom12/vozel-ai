// R18 (Vitral, notas de arte do Bruno: "texto e legenda brancos sobre parede branca ficaram ilegíveis"; "o contador embaixo é igual em
// todos"): a arte mede a LUZ da foto na área do texto e do contador, e escurece o véu ou troca a cor até ler. Aqui, a conta (pura,
// sem Node nem sharp: o editor também importa partes da arte). A medição da imagem mora em luz-servidor.ts.
import { luminance } from "@/lib/color";

/** A luz de uma foto: a luminância relativa (0 a 1, WCAG) de cada célula de uma grade sobre o recorte VISÍVEL na lâmina, linha a linha. */
export interface LuzDaFoto {
  colunas: number;
  linhas: number;
  lum: number[];
}

/**
 * O contraste que o texto branco sobre foto tem de ter com o fundo (R18): 4, entre os 3 da letra grande (WCAG) e os 4,5 do texto
 * comum. Com 4,5 o véu escurecia fotos que o Bruno já gostava; com 3 a parede branca dos serviços locais seguia difícil de ler.
 */
export const CONTRASTE_SOBRE_FOTO = 4;

/**
 * A luz de uma faixa da lâmina (de `de` a `ate`, frações da altura, de cima para baixo; `colunas` limita a largura, também em
 * frações, para o contador medir só o canto dele): a média e o p85 (o canto claro que faz o texto branco sumir).
 */
export function luzNaFaixa(l: LuzDaFoto, de: number, ate: number, colunas: [number, number] = [0, 1]): { media: number; p85: number } {
  const a = Math.max(0, Math.min(l.linhas - 1, Math.floor(Math.min(de, ate) * l.linhas)));
  const b = Math.max(a, Math.min(l.linhas - 1, Math.ceil(Math.max(de, ate) * l.linhas) - 1));
  const c0 = Math.max(0, Math.min(l.colunas - 1, Math.floor(Math.min(...colunas) * l.colunas)));
  const c1 = Math.max(c0, Math.min(l.colunas - 1, Math.ceil(Math.max(...colunas) * l.colunas) - 1));
  const vals: number[] = [];
  for (let r = a; r <= b; r++) for (let c = c0; c <= c1; c++) vals.push(l.lum[r * l.colunas + c]);
  vals.sort((x, y) => x - y);
  if (!vals.length) return { media: 0, p85: 0 };
  return { media: vals.reduce((s, v) => s + v, 0) / vals.length, p85: vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.85))] };
}

/** O véu (alfa, 0 a 1) mais forte que o de antes que o texto precisa para ler sobre uma foto dessa luz. */
export const VEU_MAXIMO = 0.85;

/**
 * O MENOR véu (da cor de luminância `luzVeu`) para o texto de luminância `luzTinta` ler com contraste `minimo` sobre uma foto de luz
 * `luzFoto`: nunca abaixo de `base` (o véu de antes, que mantém o desenho das fotos escuras) nem acima de `teto` (a foto continua
 * aparecendo). A mistura é feita na luminância (a mesma aproximação que o contraste da WCAG usa para o resultado).
 */
export function alfaDoVeuParaLer(luzFoto: number, luzVeu: number, luzTinta: number, op: { base: number; minimo?: number; teto?: number }): number {
  const minimo = op.minimo ?? 4.5;
  const teto = op.teto ?? VEU_MAXIMO;
  let alfa = op.base;
  if (luzTinta > luzVeu) {
    // Texto claro sobre véu escuro: a luz do fundo tem de ficar abaixo do limite.
    const limite = (luzTinta + 0.05) / minimo - 0.05;
    if (luzFoto > limite && luzFoto > luzVeu) alfa = Math.max(alfa, (luzFoto - limite) / (luzFoto - luzVeu));
  } else {
    // Texto escuro sobre véu claro: a luz do fundo tem de ficar acima do limite.
    const limite = minimo * (luzTinta + 0.05) - 0.05;
    if (luzFoto < limite && luzFoto < luzVeu) alfa = Math.max(alfa, (limite - luzFoto) / (luzVeu - luzFoto));
  }
  return Math.min(teto, Math.max(op.base, alfa));
}

/** O cinza (hex) de uma luminância relativa: o fundo "médio" que o contador enxerga, para o contraste medir contra ele. */
export function cinzaDaLuminancia(L: number): string {
  const c = Math.max(0, Math.min(1, L));
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  const h = Math.round(v * 255).toString(16).padStart(2, "0");
  return `#${h}${h}${h}`;
}

/** Luminância relativa de uma cor (reexportada para quem mede só com este módulo). */
export const luzDaCor = luminance;
