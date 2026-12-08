// Rodada 14: a arte de um post que tem o DNA do viral de origem. Planta (estrutura do viral + identidade da marca),
// diagrama da lâmina pedida e o desenho. Sem DNA, o roteador (templates.tsx) segue com o desenho de antes.
import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
import { fotoAjudaNaCena } from "../foto-cena";
import { focoDoRecorte } from "@/lib/midias/contrato";
import type { DnaVisual } from "@/lib/radar/dna-contrato";
import type { BrandProfile, PostGerado } from "@/lib/types";
import { marcaDoBrand, plantaDoPost, type AutorPost, type MarcaDaPlanta, type Planta, type PostDaPlanta } from "../planta";
import type { ArteProps, FotoInfoArte } from "../templates";
import { Desenho } from "./Desenho";
import type { Diagrama } from "./diagrama";
import { identidadeSchema } from "../identidade";
import { medidasDaImagem } from "../medidas-imagem";
import { comCorpoUnico, diagramaDaLamina } from "./lamina";
import { auditarLegibilidade, frasesDaAuditoria } from "./legibilidade";

/**
 * A marca da planta. `cor`: a primária trocada pelo founder no cartão (`?cor=`, já no tema): vale aqui como no editor
 * (cenaDoDna), para a arte, o editor e a publicação mostrarem a mesma cor (auditoria A2).
 */
export function marcaDaArte(brand: BrandProfile, post: Pick<PostGerado, "rede_principal">, temLogo: boolean, cor?: string | null): MarcaDaPlanta {
  const b = cor && /^#[0-9a-f]{6}$/i.test(cor) && cor.toLowerCase() !== brand.paleta.primaria.toLowerCase() ? { ...brand, paleta: { ...brand.paleta, primaria: cor } } : brand;
  return marcaDoBrand(b as unknown as Parameters<typeof marcaDoBrand>[0], post.rede_principal, temLogo);
}

/**
 * As imagens da arte por chave: "lamina:<i>", "autor" e "logo". A capa escolhida pelo founder (`foto`, o `?foto=` da
 * rota) GANHA da imagem gerada para a lâmina 0 (auditoria A4); a foto que ele escolheu para outra lâmina já vem em
 * `fotos` no lugar da gerada (fotosDoDna).
 */
export function imagensDaArte(p: Pick<ArteProps, "foto" | "fotos" | "logo">): Record<string, string | null> {
  const out: Record<string, string | null> = { ...(p.fotos ?? {}) };
  if (p.foto) out["lamina:0"] = p.foto;
  if (p.logo) out.logo = p.logo;
  return out;
}

/** Medidas e rosto de cada imagem real (para o recorte não cortar a cabeça): a capa escolhida e as da biblioteca. */
export function infosDaArte(p: Pick<ArteProps, "foto" | "fotoInfo" | "fotosInfo">): Record<string, FotoInfoArte> {
  const out: Record<string, FotoInfoArte> = { ...(p.fotosInfo ?? {}) };
  if (p.foto) {
    delete out["lamina:0"];
    if (p.fotoInfo) out["lamina:0"] = p.fotoInfo;
  }
  return out;
}

/** O foco de cada imagem real pelo rosto e pela caixa em que ela cai (o mesmo cálculo do desenho de antes). */
export function comFocoDoRosto(d: Diagrama, infos: Record<string, FotoInfoArte>): Diagrama {
  if (!Object.keys(infos).length) return d;
  return {
    ...d,
    elementos: d.elementos.map((e) => {
      const info = e.tipo === "imagem" && e.ajuste === "cover" ? infos[e.chave] : undefined;
      if (!info || e.tipo !== "imagem") return e;
      const f = focoDoRecorte({ w: info.largura, h: info.altura }, info, { w: e.w, h: e.h });
      return { ...e, foco: `${Math.round(f.x * 1000) / 10}% ${Math.round(f.y * 1000) / 10}%` };
    }),
  };
}

/** A planta deste post nestas props (testes e o editor usam). */
export function plantaDaArte(p: ArteProps, dna: DnaVisual, autor?: AutorPost | null): Planta {
  const imagens = imagensDaArte(p);
  const infos = infosDaArte(p);
  // As medidas da foto (biblioteca ou o próprio arquivo): a foto pequena demais não vai em foto cheia (R15).
  const medidasDaFoto = (i: number) => {
    const info = infos[`lamina:${i}`];
    return info ? { w: info.largura, h: info.altura } : medidasDaImagem(imagens[`lamina:${i}`]);
  };
  // R19 (A4): com a identidade de foto atrás, a chamada final só de texto usa a foto da capa em véu, em vez de uma lâmina vazia.
  const fechoNaFotoDaCapa = identidadeSchema.safeParse(p.brand.identidade).data?.composicao === "foto_atras" && (!decisoesBrunoR20Ligada() || !fotoAjudaNaCena(p.post.slides.at(-1)));
  return plantaDoPost(p.post as PostDaPlanta, dna, marcaDaArte(p.brand, p.post, !!p.logo, p.tema?.primaria), { temFoto: (i) => !!imagens[`lamina:${i}`], autor, medidasDaFoto, rostoDaFoto: (i) => infos[`lamina:${i}`]?.rosto ?? null, fechoNaFotoDaCapa });
}

export function ArteDna({ p, dna }: { p: ArteProps; dna: DnaVisual }) {
  const imagens = imagensDaArte(p);
  const planta = comCorpoUnico(plantaDaArte(p, dna), p.w, p.h, { tem: (k) => !!imagens[k] });
  const d = comFocoDoRosto(diagramaDaLamina(planta, p.slide, p.w, p.h, { tem: (k) => !!imagens[k] }), infosDaArte(p));
  // Volta final da R15: a auditoria de legibilidade de toda lâmina antes de sair. O desenho já corrigiu o que dava
  // (contraste, bloco colado numa ponta); o que sobra fica no log para a medição.
  const achados = auditarLegibilidade(d, Math.min(p.w, p.h) / 1080);
  if (achados.length) console.warn(`[arte] legibilidade no post ${p.post.id ?? "?"}, lâmina ${p.slide + 1}: ${[...new Set(achados.map(frasesDaAuditoria))].join("; ")}`);
  return <Desenho d={d} imagens={imagens} />;
}
