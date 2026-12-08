// R18 (só servidor): a medição da luz de uma foto, com sharp. A conta mora em luz.ts (pura, usada pela arte).
import sharp from "sharp";
import type { LuzDaFoto } from "./luz";

const GRADE = { colunas: 12, linhas: 16 };
const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/**
 * A luz da foto como ela aparece numa lâmina `quadro` com `object-fit: cover` e o foco `pos` (0 a 1, como o object-position): a
 * grade cobre só o recorte visível. Aceita Buffer ou data URI; devolve null para o que não é imagem (nunca lança).
 */
export async function luzDaFoto(origem: Buffer | string, quadro: { w: number; h: number }, pos: { x: number; y: number } = { x: 0.5, y: 0.5 }): Promise<LuzDaFoto | null> {
  try {
    const buf = typeof origem === "string" ? Buffer.from(origem.replace(/^data:image\/[\w+.-]+;base64,/, ""), "base64") : origem;
    if (typeof origem === "string" && !/^data:image\//.test(origem)) return null;
    const { width: W, height: H } = await sharp(buf).metadata();
    if (!W || !H) return null;
    const escala = Math.max(quadro.w / W, quadro.h / H);
    const cw = Math.min(W, Math.max(1, Math.round(quadro.w / escala)));
    const ch = Math.min(H, Math.max(1, Math.round(quadro.h / escala)));
    const left = Math.max(0, Math.min(W - cw, Math.round((W - cw) * pos.x)));
    const top = Math.max(0, Math.min(H - ch, Math.round((H - ch) * pos.y)));
    const { data, info } = await sharp(buf)
      .extract({ left, top, width: cw, height: ch })
      .resize(GRADE.colunas, GRADE.linhas, { fit: "fill" })
      .flatten({ background: "#ffffff" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const lum: number[] = [];
    for (let k = 0; k < info.width * info.height; k++) {
      const [r, g, b] = [data[k * info.channels], data[k * info.channels + 1], data[k * info.channels + 2]];
      lum.push(0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b));
    }
    return { colunas: info.width, linhas: info.height, lum };
  } catch {
    return null;
  }
}
