// As imagens de um post para publicar: a cena salva no editor ou, sem ela, a cena do modelo no tamanho da rede de
// destino (um fato, vários formatos), uma imagem por lâmina (até 10). JPEG; com foto do founder criada por IA, PNG com
// o metadado de imagem criada por IA (o aviso vai junto para a rede). O Instagram só aceita de 0,5625:1 a 1,91:1: a
// arte editada fora disso ganha a margem mínima, sem cortar nada.
import sharp from "sharp";
import type { Scope } from "@/lib/assinatura/contrato";
import { carregarCena, marcaDoPost } from "@/lib/editor/cenas";
import type { Cena } from "@/lib/editor/cena";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { comFotosDasLaminas } from "@/lib/imagem/chave-lamina";
import { pngDaLamina } from "@/lib/editor/desenhar";
import { buscarMidia, dataUriDaMidia } from "@/lib/midias";
import { pngComMetadadoIA } from "@/lib/rosto/provedor";
import type { Analise, PostGerado, TemplateId } from "@/lib/types";
import { tamanhoPadrao, type Tamanho } from "@/lib/render/tema";
import { MAX_IMAGENS } from "./regras";
import { MAX_TEXTO_ALTERNATIVO, type RedeZernio } from "./zernio";

export interface PersonalizacaoDaArte {
  cor?: string | null;
  template?: string | null;
  foto?: string | null;
  /** R18: a foto de cada lâmina (posição → URL ou "midia:<id>") e a chave do texto de cada uma; vêm da personalização do post. */
  fotos_laminas?: Record<string, string> | null;
  chaves_laminas?: Record<string, string> | null;
}

export interface ImagemPronta {
  bytes: Uint8Array;
  tipo: "image/jpeg" | "image/png";
}

/** O tamanho da arte do modelo na rede de destino (carrossel é vertical nas duas). */
export function tamanhoDaPeca(rede: RedeZernio, template: TemplateId): Tamanho {
  return tamanhoPadrao(rede, template === "capa-gancho");
}

/**
 * A cena do post: a salva no editor, senão a do modelo com a cor, o modelo e a foto que o founder escolheu, no tamanho
 * da rede de destino (sem rede, o da rede principal do post).
 */
export async function cenaParaPublicar(scope: Scope, analise: Analise, post: PostGerado, pers: PersonalizacaoDaArte | null, rede?: RedeZernio): Promise<Cena> {
  const salva = await carregarCena(scope, analise.id, post.id).catch(() => null);
  if (salva) return salva.cena;
  // Foto da biblioteca: com as medidas e o rosto, o recorte sai igual ao do cartão.
  const idMidia = pers?.foto?.startsWith("midia:") ? pers.foto.slice(6) : null;
  const m = idMidia ? await buscarMidia(scope, idMidia).catch(() => null) : null;
  const fotoInfo = m ? { largura: m.largura, altura: m.altura, rosto: m.analise?.rosto ?? null, foco: m.analise?.foco ?? { x: 0.5, y: 0.5 } } : null;
  const template = (pers?.template as TemplateId | null) ?? post.template;
  // R18: as fotos de todas as lâminas, não só a da capa, cada uma na lâmina do texto para o qual foi gerada.
  return cenaDoModelo(comFotosDasLaminas(post, pers), analise.brand, template, rede ? tamanhoDaPeca(rede, template) : undefined, pers?.foto ?? null, { cor: pers?.cor ?? undefined, fotoInfo });
}

/** Quantas imagens a peça leva (as lâminas da cena, até 10). */
export function laminasDaCena(cena: Cena): number {
  return Math.min(MAX_IMAGENS, cena.laminas.length);
}

/**
 * Rodada 8: o texto alternativo de cada lâmina (acessibilidade e busca no Instagram), feito do próprio texto da arte, de
 * cima para baixo. Lâmina sem texto: null (vai sem altText). Até 1.000 caracteres.
 */
export function textosAlternativos(cena: Cena): (string | null)[] {
  const n = laminasDaCena(cena);
  return cena.laminas.slice(0, n).map((l, i) => {
    const textos = l.camadas
      .flatMap((c) => (c.tipo === "texto" ? [c] : []))
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((c) => c.texto.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (!textos.length) return null;
    const corpo = textos.map((t) => (/[.!?:…]$/.test(t) ? t : `${t}.`)).join(" ");
    return `${n > 1 ? `Lâmina ${i + 1} de ${n}. ` : ""}${corpo}`.slice(0, MAX_TEXTO_ALTERNATIVO);
  });
}

/** Proporções que o Instagram aceita no feed (largura / altura). */
const PROPORCAO_INSTAGRAM = { min: 0.5625, max: 1.91 };

/** No Instagram, a imagem fora da faixa ganha a margem mínima (na cor média da arte) até caber; no resto, segue igual. */
export async function caberNaRede(img: ImagemPronta, rede: RedeZernio): Promise<ImagemPronta> {
  if (rede !== "instagram") return img;
  const { width: w = 0, height: h = 0 } = await sharp(Buffer.from(img.bytes)).metadata();
  if (!w || !h) return img;
  const r = w / h;
  if (r >= PROPORCAO_INSTAGRAM.min && r <= PROPORCAO_INSTAGRAM.max) return img;
  const extra = r > PROPORCAO_INSTAGRAM.max ? { h: Math.ceil(w / PROPORCAO_INSTAGRAM.max) - h, w: 0 } : { w: Math.ceil(h * PROPORCAO_INSTAGRAM.min) - w, h: 0 };
  const { channels: c } = await sharp(Buffer.from(img.bytes)).stats();
  const borda = { r: Math.round(c[0]?.mean ?? 255), g: Math.round(c[1]?.mean ?? c[0]?.mean ?? 255), b: Math.round(c[2]?.mean ?? c[0]?.mean ?? 255) };
  const base = sharp(Buffer.from(img.bytes)).extend({
    top: Math.floor(extra.h / 2), bottom: Math.ceil(extra.h / 2), left: Math.floor(extra.w / 2), right: Math.ceil(extra.w / 2), background: borda,
  });
  const bytes = img.tipo === "image/png" ? await base.png().toBuffer() : await base.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  return { bytes: new Uint8Array(bytes), tipo: img.tipo };
}

/** Uma imagem por lâmina, na largura real do tamanho da cena, dentro da proporção que a rede aceita. */
export async function imagensDaCena(scope: Scope, analiseId: string, postId: string, cena: Cena, rede?: RedeZernio): Promise<ImagemPronta[]> {
  let t = Date.now();
  const marca = await marcaDoPost(analiseId, postId);
  const ms = { marca: Date.now() - t, foto: 0, desenho: 0, converter: 0 };
  const out: ImagemPronta[] = [];
  for (let i = 0; i < laminasDaCena(cena); i++) {
    let comFotoIA = false;
    t = Date.now();
    let foto = 0;
    const png = await pngDaLamina(cena, i, marca, {
      midia: async (id) => {
        const t0 = Date.now();
        const d = await dataUriDaMidia(scope, id);
        foto += Date.now() - t0;
        if (d?.gerada_ia) comFotoIA = true;
        return d?.uri ?? null;
      },
    });
    ms.foto += foto;
    ms.desenho += Date.now() - t - foto;
    t = Date.now();
    // A margem vem antes do metadado de IA (hoje desligado, ROTULAR_ARQUIVO_COMO_IA), que o sharp não preservaria.
    const cabe = rede ? (await caberNaRede({ bytes: new Uint8Array(png), tipo: "image/png" }, rede)).bytes : new Uint8Array(png);
    out.push(
      comFotoIA
        ? { bytes: new Uint8Array(await pngComMetadadoIA(Buffer.from(cabe))), tipo: "image/png" }
        : { bytes: new Uint8Array(await sharp(Buffer.from(cabe)).flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer()), tipo: "image/jpeg" },
    );
    ms.converter += Date.now() - t;
  }
  console.log(`[publicacao] arte ${cena.tamanho}: marca ${ms.marca}ms, foto ${ms.foto}ms, desenho ${ms.desenho}ms, converter ${ms.converter}ms`);
  return out;
}
