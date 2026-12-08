// Rodada 15B, H: identidade visual por marca (paleta, fonte de título, elemento de assinatura), gerada pelo nicho e pelas
// cores e gravada na marca; a marca sem identidade gravada fica com o desenho de antes.
import React from "react";
import { describe, expect, it } from "vitest";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { contrastRatio } from "@/lib/color";
import { ASSINATURAS, CAPAS, DISTANCIA_MINIMA, FONTES_POR_TOM, afastadasEntreSi, comIdentidade, distancia, gerarIdentidade, identidadeDaMarca, identidadeSchema, tomVisualDoNicho, type IdentidadeVisual } from "@/lib/render/identidade";
import { FONTES_DE_TITULO, familiaDoTitulo } from "@/lib/render/familia";
import { FONTES_EMBUTIDAS, fontesDaMarca } from "@/lib/render/fonts";
import { doPayload, payloadSchema } from "@/lib/render/payload";
import { Arte, visualDaMarca } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const marca = (dominio: string, primaria = "#1f4b3f", secundaria = "#f2b84b"): BrandProfile =>
  ({ ...DEMOS[0].brand, nome: dominio, dominio, paleta: { primaria, secundaria, destaque: "#fbf6ec", fundo: "#f7f6f2", texto: "#16130f", todas: [] }, fontes: { titulo: "Inter", corpo: "Inter", encontradas: [], sugeridas: true }, identidade: undefined }) as BrandProfile;

describe("identidade gerada", () => {
  it("é estável (o mesmo domínio dá a mesma) e válida", () => {
    const a = gerarIdentidade(marca("conciliai.com.br"), "saas-b2b");
    expect(gerarIdentidade(marca("www.conciliai.com.br"), "saas-b2b")).toEqual(a);
    expect(identidadeSchema.safeParse(a).success).toBe(true);
    expect(a.origem).toBe("gerada");
  });

  it("nunca repete o desenho de antes (faixa com barra, seta sozinha ou DESLIZE)", () => {
    for (let k = 0; k < 60; k++) {
      const id = gerarIdentidade(marca(`marca-${k}.com.br`), "fitness");
      expect(id.assinatura).not.toBe("barra");
      expect(["→", "DESLIZE →"]).not.toContain(id.chamada);
    }
  });

  it("R15C: marcas do mesmo nicho criadas uma depois da outra ficam a pelo menos 3 campos de cada anterior", () => {
    const feitas: IdentidadeVisual[] = [];
    for (let k = 0; k < 12; k++) {
      const id = gerarIdentidade(marca(`cliente-${k}.com.br`, "#2f5d50"), "saas-b2b", feitas);
      for (const anterior of feitas) {
        expect(distancia(id, anterior), `cliente ${k}`).toBeGreaterThanOrEqual(DISTANCIA_MINIMA);
        // Um dos campos diferentes se vê de longe (fonte, grifo ou composição).
        expect(afastadasEntreSi(id, anterior), `cliente ${k}`).toBe(true);
      }
      feitas.push(id);
    }
  });

  it("a fonte é a da marca quando ela tem uma de verdade; genérica, a da ficha compatível, sempre embutida", () => {
    expect(gerarIdentidade({ ...marca("x.com"), fontes: { titulo: "Montserrat" } }, "pets").fonte_titulo).toBe("Montserrat");
    for (const nicho of ["psicologia", "imobiliario", "saas-b2b", "pets", "fitness", "ecommerce-dtc", "marketing-agencias"]) {
      const f = gerarIdentidade(marca(`${nicho}.com`), nicho).fonte_titulo;
      expect(FONTES_DE_TITULO, `${nicho}: ${f}`).toContain(f as never);
      expect(FONTES_EMBUTIDAS[f], f).toBeTruthy();
    }
    for (const lista of Object.values(FONTES_POR_TOM)) for (const f of lista) expect(FONTES_EMBUTIDAS[f], f).toBeTruthy();
    for (const f of FONTES_DE_TITULO) expect(FONTES_EMBUTIDAS[f], f).toBeTruthy();
    expect(tomVisualDoNicho("psicologia")).toBe("editorial");
    expect(tomVisualDoNicho("pets")).toBe("caloroso");
    expect(tomVisualDoNicho(undefined)).toBe("forte");
  });

  it("gravada: comIdentidade guarda a que existe e atualiza só a paleta da gerada (cor nova do contexto vale)", () => {
    const b = comIdentidade(marca("casacerta.com.br"), "imobiliario");
    const outraCor = comIdentidade({ ...b, paleta: { ...b.paleta, primaria: "#7c3a1d" } }, "imobiliario");
    expect(outraCor.identidade).toMatchObject({ ...b.identidade, paleta: { ...b.identidade.paleta, primaria: "#7c3a1d" } });
    const daMarca: IdentidadeVisual = { ...b.identidade, origem: "marca", assinatura: "canto" };
    expect(comIdentidade({ ...b, identidade: daMarca }, "pets").identidade).toEqual(daMarca);
    expect(identidadeDaMarca({ ...b, identidade: { quebrada: true } }, "imobiliario")).toEqual(gerarIdentidade(b, "imobiliario"));
  });
});

describe("a arte com a identidade", () => {
  it("sem identidade gravada, o desenho de antes (nada muda nas análises antigas, demos e banca)", () => {
    expect(visualDaMarca(DEMOS[0].brand)).toEqual({ assinatura: "barra", chamada: "DESLIZE →", base: "claro", capa: "cor", grifo: "marcador", composicao: "foto_faixa", alinhamento: "esquerda" });
    expect(familiaDoTitulo("Inter", "")).toBe("Schibsted Grotesk");
  });

  it("a fonte da identidade entra no título quando a da marca é genérica", () => {
    expect(familiaDoTitulo("Inter", "", { fonte_titulo: "Fraunces" })).toBe("Fraunces");
    expect(familiaDoTitulo("Montserrat", "", { fonte_titulo: "Fraunces" })).toBe("Montserrat");
  });

  it("o payload da arte leva a identidade; quebrada, sai sem ela", () => {
    const b = comIdentidade(marca("conciliai.com.br"), "saas-b2b");
    const post = { id: "p", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", slides: [{ titulo: "a" }] };
    const ok = payloadSchema.parse({ post, brand: { nome: "C", paleta: b.paleta, identidade: b.identidade } });
    expect(doPayload(ok).brand.identidade).toEqual(b.identidade);
    expect(payloadSchema.parse({ post, brand: { nome: "C", paleta: b.paleta, identidade: { assinatura: "x" } } }).brand.identidade).toBeUndefined();
  });

  it("base escura: o papel é escuro e todo texto continua legível", () => {
    for (const primaria of ["#1f4b3f", "#2448e8", "#e11d48", "#f5c542", "#0f172a"]) {
      const b = { ...marca("x.com", primaria), identidade: { ...gerarIdentidade(marca("x.com", primaria), "saas-b2b"), base: "escuro" as const } };
      const t = temaDaMarca(b);
      expect(contrastRatio("#ffffff", t.papel), primaria).toBeGreaterThanOrEqual(12);
      expect(contrastRatio(t.tintaNoPapel, t.papel), primaria).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.mutedNoPapel, t.papel), primaria).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.tintaNoPapel, t.marcaTexto), primaria).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.primariaNoPapel, t.papel), primaria).toBeGreaterThanOrEqual(3);
    }
  });

  it("capa secundária só quando o texto lê nela", () => {
    // R19 (A2): a paleta tem de ser da marca (as cores que a leitura do site achou); com `todas` vazia ela é a sugerida do nicho e a secundária não vira capa.
    const capas = (sec: string) =>
      new Set(Array.from({ length: 30 }, (_, k) => { const m = marca(`m${k}.com`, "#1f4b3f", sec); return gerarIdentidade({ ...m, paleta: { ...m.paleta, todas: [{ hex: "#1f4b3f", peso: 1 }] } } as BrandProfile, "saas-b2b").capa; }));
    expect(capas("#2ec4b6").has("secundaria")).toBe(true);
    // R19 (A2, nota do Bruno no B1): amarelo, laranja e vermelho vivos nunca viram fundo inteiro de capa.
    expect(capas("#f2b84b").has("secundaria")).toBe(false);
    expect(capas("#fbf6ec").has("secundaria")).toBe(false); // quase branca
    expect(capas("#22543f").has("secundaria")).toBe(false); // quase a primária
    expect(CAPAS).toContain("secundaria");
  });

  it("cada assinatura e cada capa desenham capa, miolo e fim, e saem diferentes do desenho de antes", async () => {
    const { w, h } = TAMANHOS.feed;
    const post = { ...DEMOS[0].posts[0], template: "capa-gancho", gancho: "Ela pagava taxa a mais\nE nem sabia", slides: [{ titulo: "Ela pagava taxa a mais\nE nem sabia", texto: "A história de uma dona de ótica" }, { titulo: "Três óticas e uma suspeita", texto: "Ela tinha certeza." }, { titulo: "Manda para quem tem maquininha", texto: "" }] } as PostGerado;
    const desenhar = async (b: BrandProfile, slide: number) => {
      const fonts = await fontesDaMarca("Inter", "Inter", "", b.identidade);
      const r = new ImageResponse(<Arte post={post} template="capa-gancho" slide={slide} brand={b} tema={temaDaMarca(b)} w={w} h={h} logo={null} foto={null} />, { width: w, height: h, fonts });
      return sharp(Buffer.from(await r.arrayBuffer())).raw().toBuffer();
    };
    const base = marca("conciliai.com.br");
    const antes = await desenhar(base, 0);
    const id = gerarIdentidade(base, "saas-b2b");
    for (const assinatura of ASSINATURAS) {
      for (const capa of CAPAS) {
        const b = { ...base, identidade: { ...id, assinatura, capa } };
        const [c, m, f] = await Promise.all([0, 1, 2].map((s) => desenhar(b, s)));
        expect(c.length && m.length && f.length).toBeTruthy();
        if (assinatura !== "barra" || capa !== "cor") expect(c.equals(antes), `${assinatura} ${capa}`).toBe(false);
      }
    }
  }, 120_000);
});
