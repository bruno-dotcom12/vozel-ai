// Imagens que já existem fora da conta: as do site da empresa (og:image e fotos grandes da página) e as dos posts
// públicos do Instagram. Aqui só a escolha dos endereços (pura); baixar e guardar é do serviço.
import * as cheerio from "cheerio";

/** Imagens por importação: o site costuma ter dezenas de ícones e só algumas fotos. */
export const MAX_IMAGENS_SITE = 8;
export const MAX_IMAGENS_INSTAGRAM = 9;
/** Lado mínimo de uma imagem importada: menor que isso é ícone, selo ou miniatura. */
export const LADO_MINIMO_IMPORTADA = 400;

const NAO_E_FOTO = /(logo|icon|favicon|sprite|avatar|badge|flag|pixel|tracking|spinner|loader|placeholder|emoji|seal|selo|bandeira|payment|pagamento|\.svg|\.gif)(\b|_|-|\.|$)/i;

/** Maior candidato de um srcset ("a.jpg 480w, b.jpg 1200w" → b.jpg). */
export function maiorDoSrcset(srcset: string): string | null {
  let melhor: { url: string; n: number } | null = null;
  for (const parte of srcset.split(",")) {
    const [url, tam] = parte.trim().split(/\s+/);
    if (!url) continue;
    const n = Number.parseFloat(tam ?? "1") || 1;
    if (!melhor || n > melhor.n) melhor = { url, n };
  }
  return melhor?.url ?? null;
}

/**
 * Endereços de fotos da página, na ordem em que valem mais: og:image e twitter:image, depois as imagens grandes do
 * corpo. Sem ícone, logo, SVG, GIF e imagem declarada pequena. Absolutos, só https/http, sem repetir.
 */
export function imagensDoHtml(html: string, base: string, limite = MAX_IMAGENS_SITE): string[] {
  const $ = cheerio.load(html);
  const brutos: string[] = [];
  for (const k of ["og:image", "og:image:url", "og:image:secure_url", "twitter:image"]) {
    const v = $(`meta[property="${k}"]`).attr("content") || $(`meta[name="${k}"]`).attr("content");
    if (v) brutos.push(v);
  }
  $("img, source").each((_, el) => {
    const e = $(el);
    const w = Number(e.attr("width")), h = Number(e.attr("height"));
    if ((w && w < 300) || (h && h < 300)) return;
    const srcset = e.attr("srcset") || e.attr("data-srcset");
    const src = (srcset && maiorDoSrcset(srcset)) || e.attr("data-src") || e.attr("data-lazy-src") || e.attr("src");
    if (src) brutos.push(src);
  });
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const b of brutos) {
    if (!b || b.startsWith("data:")) continue;
    let u: URL;
    try {
      u = new URL(b.trim(), base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || NAO_E_FOTO.test(u.pathname)) continue;
    const chave = u.toString();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(chave);
    if (out.length >= limite) break;
  }
  return out;
}
