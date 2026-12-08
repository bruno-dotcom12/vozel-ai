// Rodada 15: as medidas (largura e altura em pixels) de uma imagem em data URI, lidas do cabeçalho do PNG (IHDR) ou do
// JPEG (marcador SOF), sem decodificar a imagem. Puro (sem Node): a arte e o editor usam. null se não der para ler.
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Os primeiros `n` bytes de um base64 (o cabeçalho basta; o resto da imagem não é lido). */
function bytesDoBase64(b64: string, n: number): Uint8Array {
  const limpo = b64.replace(/[^A-Za-z0-9+/]/g, "").slice(0, Math.ceil((n * 4) / 3) + 4);
  const out = new Uint8Array(Math.floor((limpo.length * 3) / 4));
  let k = 0;
  for (let i = 0; i + 3 < limpo.length; i += 4) {
    const v = (B64.indexOf(limpo[i]) << 18) | (B64.indexOf(limpo[i + 1]) << 12) | (B64.indexOf(limpo[i + 2]) << 6) | B64.indexOf(limpo[i + 3]);
    out[k++] = (v >> 16) & 255;
    out[k++] = (v >> 8) & 255;
    out[k++] = v & 255;
  }
  return out.subarray(0, k);
}

export interface Medidas {
  w: number;
  h: number;
}

/** Largura e altura de uma imagem PNG ou JPEG em data URI. */
export function medidasDaImagem(uri: string | null | undefined): Medidas | null {
  const m = uri?.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]*)$/);
  if (!m) return null;
  // Até 256 KB de cabeçalho (o SOF do JPEG vem depois das tabelas e, às vezes, de um EXIF grande).
  const b = bytesDoBase64(m[2], 262_144);
  if (m[1] === "png") {
    if (b.length < 24 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null;
    const w = (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19];
    const h = (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23];
    return w > 0 && h > 0 ? { w, h } : null;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  let orientacao = 1;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const marca = b[i + 1];
    const tam = (b[i + 2] << 8) | b[i + 3];
    // APP1 com EXIF: a orientação (foto de celular de pé guardada deitada).
    if (marca === 0xe1) orientacao = orientacaoExif(b, i + 4, tam - 2) ?? orientacao;
    // SOF0 a SOF15, menos DHT (C4), JPG (C8) e DAC (CC).
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
      const h = (b[i + 5] << 8) | b[i + 6];
      const w = (b[i + 7] << 8) | b[i + 8];
      if (!(w > 0 && h > 0)) return null;
      // Orientação 5 a 8: a imagem é girada 90 graus ao mostrar; largura e altura trocam (auditoria R15).
      return orientacao >= 5 && orientacao <= 8 ? { w: h, h: w } : { w, h };
    }
    i += 2 + tam;
  }
  return null;
}

/** A orientação EXIF (tag 0x0112) de um segmento APP1; null sem EXIF. */
function orientacaoExif(b: Uint8Array, ini: number, tam: number): number | null {
  // "Exif\0\0" e o cabeçalho TIFF (II little endian ou MM big endian).
  if (ini + 14 > b.length || b[ini] !== 0x45 || b[ini + 1] !== 0x78 || b[ini + 2] !== 0x69 || b[ini + 3] !== 0x66) return null;
  const tiff = ini + 6;
  const le = b[tiff] === 0x49;
  const u16 = (o: number) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o: number) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > Math.min(b.length, ini + tam)) return null;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > b.length) return null;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return null;
}

/**
 * A imagem cobre a caixa sem ampliar demais (R15: foto de 720 px esticada para foto cheia de 1080x1350 ficava
 * borrada). Até 1,4 vez de ampliação passa (a JPEG do celular reduzida ainda fica nítida); acima disso, não.
 */
export const AMPLIACAO_MAXIMA = 1.4;
export function resolucaoBasta(m: Medidas | null | undefined, caixa: Medidas): boolean {
  if (!m) return true;
  return Math.max(caixa.w / m.w, caixa.h / m.h) <= AMPLIACAO_MAXIMA;
}
