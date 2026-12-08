// Tratamento das fotos da biblioteca: formato pelos primeiros bytes (sem confiar no tipo declarado), rotação pelo
// EXIF, JPEG com lado maior até 2048 e sem metadados (sai o GPS da foto do celular), recorte e miniatura para a IA.
import { createHash } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { LADO_MAXIMO, type Caixa } from "./contrato";

export type FormatoImagem = "jpeg" | "png" | "webp" | "heic";

/** Formato pelos primeiros bytes. null quando não é uma imagem aceita. */
export function formatoDaImagem(b: Uint8Array): FormatoImagem | null {
  if (b.length < 12) return null;
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(1, 3) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "webp";
  if (ascii(4, 4) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif)$/.test(ascii(8, 4))) return "heic";
  return null;
}

export interface ImagemPronta {
  bytes: Buffer;
  largura: number;
  altura: number;
  sha256: string;
  /** Hash perceptual (dHash de 64 bits, 16 hex): a mesma foto em outro tamanho ou formato dá quase o mesmo. */
  dhash: string;
}

/**
 * Distância máxima (bits diferentes em 64) para duas fotos serem candidatas a a mesma: reduzir e recomprimir muda até
 * uns 6; fotos diferentes ficam bem acima. A candidata ainda passa por mesmaImagem (proporção e cor).
 */
export const DISTANCIA_MESMA_FOTO = 10;

/**
 * dHash: a foto em cinza reduzida a 9x8; cada bit diz se o pixel é mais claro que o vizinho da direita. Não muda com
 * tamanho, formato nem compressão; muda com outro enquadramento ou outra foto.
 */
export async function dHash(imagem: Buffer): Promise<string> {
  const px = await sharp(imagem).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let hex = "";
  for (let i = 0; i < 64; i += 4) {
    let nibble = 0;
    for (let k = i; k < i + 4; k++) {
      const x = k % 8, y = Math.floor(k / 8);
      nibble = (nibble << 1) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0);
    }
    hex += nibble.toString(16);
  }
  return hex;
}

/**
 * Confirma que duas imagens são a mesma foto depois que o dHash bateu: mesma proporção (até 4% de diferença) e mesmas
 * cores numa miniatura de 16x16 (diferença média até 14 em 255). O dHash sozinho confunde imagens lisas (sem bordas)
 * de cores diferentes.
 */
export async function mesmaImagem(a: Buffer, b: Buffer): Promise<boolean> {
  const [ma, mb] = await Promise.all([sharp(a).metadata(), sharp(b).metadata()]);
  const ra = (ma.width ?? 1) / (ma.height ?? 1), rb = (mb.width ?? 1) / (mb.height ?? 1);
  if (Math.abs(ra - rb) / Math.max(ra, rb) > 0.04) return false;
  const mini = (x: Buffer) => sharp(x).removeAlpha().resize(16, 16, { fit: "fill" }).raw().toBuffer();
  const [pa, pb] = await Promise.all([mini(a), mini(b)]);
  let soma = 0;
  for (let i = 0; i < pa.length; i++) soma += Math.abs(pa[i] - pb[i]);
  return soma / pa.length <= 14;
}

/** Bits diferentes entre dois dHash (16 hex cada). */
export function distanciaDhash(a: string, b: string): number {
  let n = 0;
  for (let i = 0; i < 16; i++) {
    let x = (parseInt(a[i], 16) ^ parseInt(b[i], 16)) & 15;
    for (; x; x &= x - 1) n++;
  }
  return n;
}

export class ErroImagemMidia extends Error {
  constructor(public codigo: "formato" | "heic" | "pequena" | "ilegivel", mensagem: string) {
    super(mensagem);
  }
}

/** Menor lado aceito: abaixo disso não serve nem para miniatura de capa. */
export const LADO_MINIMO = 200;

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/**
 * Converte qualquer formato aceito em JPEG (lado maior até 2048, sem metadados). HEIC depende do decodificador do
 * sharp do servidor: quando ele não abre, a pessoa recebe o pedido de mandar em JPEG.
 */
export async function prepararImagem(entrada: Uint8Array): Promise<ImagemPronta> {
  const formato = formatoDaImagem(entrada);
  if (!formato) throw new ErroImagemMidia("formato", "Formato não aceito. Envie JPEG, PNG, WebP ou HEIC.");
  let saida: { data: Buffer; info: OutputInfo };
  try {
    saida = await sharp(entrada, { failOn: "none", limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  } catch {
    if (formato === "heic") throw new ErroImagemMidia("heic", "Não deu para abrir esta foto HEIC. Exporte em JPEG e envie de novo.");
    throw new ErroImagemMidia("ilegivel", "Não deu para abrir esta imagem.");
  }
  if (Math.min(saida.info.width, saida.info.height) < LADO_MINIMO)
    throw new ErroImagemMidia("pequena", "Imagem pequena demais. Envie uma com pelo menos 200 px de lado.");
  return { bytes: saida.data, largura: saida.info.width, altura: saida.info.height, sha256: sha(saida.data), dhash: await dHash(saida.data) };
}

/** Recorta a caixa (fração da imagem) e devolve o JPEG novo. */
export async function recortarImagem(jpeg: Buffer, caixa: Caixa): Promise<ImagemPronta> {
  const meta = await sharp(jpeg).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  const left = Math.max(0, Math.round(caixa.x * W));
  const top = Math.max(0, Math.round(caixa.y * H));
  const width = Math.min(W - left, Math.round(caixa.w * W));
  const height = Math.min(H - top, Math.round(caixa.h * H));
  const { data, info } = await sharp(jpeg).extract({ left, top, width, height }).jpeg({ quality: 88, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  return { bytes: data, largura: info.width, altura: info.height, sha256: sha(data), dhash: await dHash(data) };
}

/** Miniatura para a análise por visão: lado maior 1024 (uns 1.500 tokens de imagem). */
export async function miniaturaParaIA(jpeg: Buffer, lado = 1024): Promise<Buffer> {
  return sharp(jpeg).resize({ width: lado, height: lado, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
}

/**
 * A mesma miniatura com uma grade a cada 10% e os números nas bordas: a IA mede rosto, foco e área útil por ela (sem a
 * grade, o modelo de visão erra as coordenadas em até 20%).
 */
export async function comGrade(jpeg: Buffer): Promise<Buffer> {
  const { width: W = 0, height: H = 0 } = await sharp(jpeg).metadata();
  const fonte = Math.max(10, Math.round(Math.min(W, H) / 40));
  const linhas: string[] = [];
  for (let i = 1; i < 10; i++) {
    const x = Math.round((W * i) / 10), y = Math.round((H * i) / 10);
    linhas.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#00ffff" stroke-opacity="0.7" stroke-width="1"/>`);
    linhas.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#00ffff" stroke-opacity="0.7" stroke-width="1"/>`);
    const rotulo = (tx: number, ty: number) =>
      `<text x="${tx}" y="${ty}" font-family="sans-serif" font-size="${fonte}" font-weight="700" fill="#00ffff" stroke="#000" stroke-width="2" paint-order="stroke">${i * 10}</text>`;
    linhas.push(rotulo(x + 2, fonte + 2), rotulo(2, y - 2));
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${linhas.join("")}</svg>`;
  return sharp(jpeg).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 80 }).toBuffer();
}
