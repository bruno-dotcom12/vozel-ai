import { beforeAll, describe, expect, it } from "vitest";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { cenaSchema, type CamadaBloco, type CamadaTexto, type Cena } from "@/lib/editor/cena";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import type { ViralOrigem } from "@/lib/motor/contrato";
import { LAYOUTS_CAPA, type CapaReceita } from "@/lib/radar/analise-contrato";
import { fontesDaMarca } from "@/lib/render/fonts";
import { alturaDoGrupo, posicoesDoGrupo } from "@/lib/render/plano-capa";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { Arte, planoDaArte, type ArteProps } from "@/lib/render/templates";
import type { BrandProfile, PostGerado, TemplateId } from "@/lib/types";

// Rodada 13: a capa pelo desenho do viral de origem, na arte (Satori) e no editor (cena), com o mesmo plano.
const brand = {
  nome: "Clima Certo Refrigeração",
  dominio: "sem-site.social.ai/clima-certo",
  url: "https://sem-site.social.ai/clima-certo",
  logo: null,
  handles: { instagram: "@climacerto" },
  paleta: { primaria: "#0B5C8A", secundaria: "#F2A900", destaque: "#F4F7F9", fundo: "#f7f6f2", texto: "#16130f", todas: [] },
  fontes: { titulo: "Inter", corpo: "Inter" },
} as unknown as BrandProfile;
const base = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "R$ 3.500 na mão ou R$ 220 no recibo",
  destaque: "R$ 220",
  slides: [
    { titulo: "R$ 3.500 na mão ou R$ 220 no recibo", texto: "O aparelho pingava." },
    { titulo: "O problema era o dreno", texto: "A gente limpou o aparelho e trocou a mangueira." },
    { titulo: "Salve e chame a Clima Certo", texto: "" },
  ],
  hashtags: [],
  legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
  padrao_inspirador: "",
  por_que: "",
} as unknown as PostGerado;
const unica = (template: TemplateId): PostGerado => ({
  ...base,
  formato: "imagem-unica",
  template,
  slides: [template === "dado-impacto" ? { titulo: "R$ 11 mil", texto: "Cobrança parada que uma distribuidora recuperou." } : { titulo: "", texto: "Em 2005, um técnico me ensinou: ninguém lembra do conserto." }],
});

const receita = (layout: CapaReceita["layout"], c: Partial<CapaReceita> = {}): CapaReceita => ({ layout, posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "marca-texto", fundo: "foto", elementos: [], palavras: 8, ...c });
const origem = (capa: CapaReceita): ViralOrigem => ({ id: "v1", nicho: "servicos-locais", emprestado: false, formato: "carrossel", capa, numero: "7x o normal do perfil", miniatura: null, publicado_em: null });
const com = (post: PostGerado, capa: CapaReceita): PostGerado => ({ ...post, viral_origem: origem(capa) });
const textos = (c: Cena, i = 0) => c.laminas[i].camadas.filter((x): x is CamadaTexto => x.tipo === "texto");
const FOTO_URL = "https://exemplo.supabase.co/storage/v1/object/public/posts/ia/capa.jpg";

let FOTO = "";
beforeAll(async () => {
  FOTO = `data:image/jpeg;base64,${(await sharp({ create: { width: 90, height: 120, channels: 3, background: "#d8d2c4" } }).jpeg().toBuffer()).toString("base64")}`;
});

function props(post: PostGerado, foto: string | null, extra: Partial<ArteProps> = {}): ArteProps {
  const { w, h } = TAMANHOS.feed;
  return { post, template: post.template, slide: 0, brand, tema: temaDaMarca(brand), w, h, logo: null, foto, ...extra };
}

describe("sem viral de origem, nada muda", () => {
  it("a arte não tem plano e a capa com foto do editor segue metade foto, metade texto", () => {
    expect(planoDaArte(props(base, "x"))).toBeNull();
    const img = cenaDoModelo(base, brand, "capa-gancho", "feed", FOTO_URL).laminas[0].camadas.find((c) => c.tipo === "imagem")!;
    expect(img.h).toBeCloseTo(0.5, 2);
  });

  it("só a capa muda: as lâminas do meio são as mesmas com e sem viral", () => {
    const sem = cenaDoModelo(base, brand, "capa-gancho", "feed");
    const comViral = cenaDoModelo(com(base, receita("so-tipografia", { fundo: "escuro" })), brand, "capa-gancho", "feed");
    expect(comViral.laminas.slice(1)).toEqual(sem.laminas.slice(1));
    expect(comViral.laminas[0]).not.toEqual(sem.laminas[0]);
  });
});

describe("cena da capa pelo viral", () => {
  const casos: [TemplateId, PostGerado][] = [
    ["capa-gancho", base],
    ["citacao", unica("citacao")],
    ["dado-impacto", unica("dado-impacto")],
    ["bastidor", { ...unica("bastidor"), slides: [{ titulo: "Ela já queria fechar. Pedi a matrícula e achei uma penhora.", texto: "Por que ela ficou brava comigo e depois agradeceu." }] }],
    ["print-x", unica("print-x")],
  ];
  for (const [template, post] of casos) {
    for (const layout of LAYOUTS_CAPA) {
      for (const foto of [null, FOTO_URL]) {
        it(`${template}, ${layout}${foto ? ", com foto" : ""}: cena válida e tudo dentro da lâmina`, () => {
          const p = com(post, receita(layout, { fundo: layout === "so-tipografia" || layout === "numero-gigante" ? "escuro" : "foto" }));
          const cena = cenaDoModelo(p, brand, template, "feed", foto);
          expect(cenaSchema.safeParse(cena).success).toBe(true);
          for (const c of cena.laminas[0].camadas) {
            expect(c.y, c.id).toBeGreaterThanOrEqual(0);
            expect(c.y + c.h, c.id).toBeLessThanOrEqual(1.01);
          }
          const plano = planoDaArte({ ...props(p, foto ? "x" : null), template });
          expect(plano).not.toBeNull();
          for (const g of plano!.grupos) {
            const { yGrupo } = posicoesDoGrupo(g);
            expect(yGrupo, `${g.ancora}`).toBeGreaterThanOrEqual(0);
            expect(yGrupo + alturaDoGrupo(g)).toBeLessThanOrEqual(TAMANHOS.feed.h);
          }
        });
      }
    }
  }

  it("foto cheia: a foto é o fundo com o véu subindo da base; título branco, em caixa alta e com destaque em caixa", () => {
    const cena = cenaDoModelo(com(base, receita("foto-cheia", { caixa_alta: true, destaque: "caixa" })), brand, "capa-gancho", "feed", FOTO_URL);
    const fundo = cena.laminas[0].fundo;
    expect(fundo).toMatchObject({ tipo: "imagem", src: FOTO_URL, degrade: { lado: "base" } });
    const titulo = textos(cena).find((t) => t.vinculo === "slides.0.titulo")!;
    expect(titulo).toMatchObject({ cor: "#ffffff", maiusculas: true, destaque: { trecho: "R$ 220", estilo: "caixa" } });
  });

  it("texto no topo: o véu desce do topo", () => {
    const cena = cenaDoModelo(com(base, receita("foto-cheia", { posicao_texto: "topo" })), brand, "capa-gancho", "feed", FOTO_URL);
    expect(cena.laminas[0].fundo).toMatchObject({ degrade: { lado: "topo" } });
  });

  it("tipografia no escuro: fundo escuro da marca, sem foto", () => {
    const cena = cenaDoModelo(com(base, receita("so-tipografia", { fundo: "escuro" })), brand, "capa-gancho", "feed", FOTO_URL);
    expect(cena.laminas[0].fundo).toEqual({ tipo: "cor", cor: temaDaMarca(brand).escuro });
    expect(cena.laminas[0].camadas.some((c) => c.tipo === "imagem")).toBe(false);
  });

  it("pessoa falando com rosto: o texto vai em legenda (fundo por linha)", () => {
    const cena = cenaDoModelo(com(base, receita("pessoa-falando")), brand, "capa-gancho", "feed", FOTO_URL, { fotoInfo: { largura: 900, altura: 1200, rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.3 }, foco: { x: 0.5, y: 0.3 } } });
    expect(textos(cena).find((t) => t.vinculo === "slides.0.titulo")?.legenda).toBe("#ffffff");
  });

  it("número gigante: o número do título sai grande e o resto vira o texto embaixo", () => {
    const cena = cenaDoModelo(com(base, receita("numero-gigante", { fundo: "claro" })), brand, "capa-gancho", "feed");
    const t = textos(cena);
    expect(t[0].texto).toBe("R$ 3.500");
    expect(t[0].tamanho).toBeGreaterThan(150);
    expect(t.some((x) => x.texto === "na mão ou R$ 220 no recibo")).toBe(true);
  });

  it("print: cabeçalho de post de verdade e letra de tamanho real (até 68 na referência de 1080)", () => {
    const cena = cenaDoModelo(com(unica("print-x"), receita("print", { fundo: "claro" })), brand, "print-x", "feed");
    expect(cena.laminas[0].fundo).toEqual({ tipo: "cor", cor: "#ffffff" });
    expect(cena.laminas[0].camadas.some((c) => c.tipo === "bloco" && (c as CamadaBloco).bloco === "cabecalho-print")).toBe(true);
    const texto = textos(cena).find((t) => t.vinculo === "slides.0.texto")!;
    expect(texto.tamanho).toBeLessThanOrEqual(68);
    expect(texto.tamanho).toBeGreaterThanOrEqual(36);
  });
});

describe("arte (Satori) da capa pelo viral", () => {
  const desenhar = async (p: ArteProps) => {
    const fonts = await fontesDaMarca(p.brand.fontes.titulo, p.brand.fontes.corpo, "");
    return Buffer.from(await new ImageResponse(<Arte {...p} />, { width: p.w, height: p.h, fonts }).arrayBuffer());
  };

  for (const layout of LAYOUTS_CAPA) {
    it(`capa ${layout} desenha com e sem foto`, async () => {
      for (const foto of [null, FOTO]) {
        const png = await desenhar(props(com(base, receita(layout, { destaque: "sublinhado", caixa_alta: layout === "so-tipografia" })), foto));
        expect((await sharp(png).metadata()).width).toBe(1080);
      }
    }, 20000);
  }

  it("print-x, citação, dado e bastidor desenham pelo viral", async () => {
    for (const template of ["print-x", "citacao", "dado-impacto", "bastidor"] as TemplateId[]) {
      for (const capa of [receita("print", { fundo: "escuro" }), receita("foto-cheia"), receita("so-tipografia", { fundo: "cor-viva", posicao_texto: "centro" })]) {
        const png = await desenhar({ ...props(com(unica(template), capa), FOTO), template });
        expect(png.length, `${template} ${capa.layout}`).toBeGreaterThan(1000);
      }
    }
  }, 30000);
});
