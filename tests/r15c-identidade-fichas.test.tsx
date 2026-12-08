// Rodada 15C, Fase 2 (Vitral, itens 2 a 4): a identidade de cada marca nasce das fichas das referências do Bruno, com
// as fontes ampliadas e os tokens de composição (foto atrás do texto, grifo da marca, alinhamento).
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { FICHAS, categoriaDaFonte, compatibilidade, escalaDeLargura, fichasParaMarca, fonteDaFicha, pediuOutraFonte } from "@/lib/render/fichas-design";
import { gerarIdentidade, identidadeSchema, type IdentidadeVisual } from "@/lib/render/identidade";
import { esquecerIdentidades, identidadesExistentes } from "@/lib/render/identidades-existentes";
import { FONTES_DE_TITULO } from "@/lib/render/familia";
import { FONTES_EMBUTIDAS, fontesDaMarca } from "@/lib/render/fonts";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const marca = (dominio: string, primaria = "#1f4b3f", secundaria = "#f2b84b"): BrandProfile =>
  ({ ...DEMOS[0].brand, nome: dominio, dominio, paleta: { primaria, secundaria, destaque: "#fbf6ec", fundo: "#f7f6f2", texto: "#16130f", todas: [] }, fontes: { titulo: "Inter", corpo: "Inter", encontradas: [], sugeridas: true }, identidade: undefined }) as BrandProfile;

describe("as fichas das referências do Bruno", () => {
  it("as 24 estão carregadas, com o que veio da imagem marcado à parte do que ele disse", () => {
    expect(FICHAS).toHaveLength(24);
    const lidas = FICHAS.filter((f) => f.arquetipo);
    expect(lidas.length).toBeGreaterThanOrEqual(23);
    const brutas = FICHAS as unknown as { _origem?: Record<string, string>; _evidencia: Record<string, string> }[];
    for (const f of brutas) for (const campo of Object.keys(f._evidencia)) expect(f._origem?.[campo], campo).toBe("bruno");
  });

  it("compatibilidade: mesmo nicho pesa mais; ilustração fica de fora (um estilo, realista)", () => {
    const pets = FICHAS.find((f) => f.nicho === "pets" && f.arquetipo !== "ilustrado")!;
    expect(compatibilidade(pets, "pets")).toBeGreaterThan(compatibilidade(pets, "advocacia"));
    for (const f of FICHAS.filter((x) => x.arquetipo === "ilustrado")) expect(compatibilidade(f, f.nicho)).toBe(-1);
    for (const nicho of ["pets", "psicologia", "fintech", "imobiliario"]) {
      const fs = fichasParaMarca(nicho, `${nicho}.com`);
      expect(fs.length).toBeGreaterThanOrEqual(2);
      expect(fs.every((f) => f.arquetipo !== "ilustrado")).toBe(true);
    }
  });

  it("a fonte da ficha vira uma fonte embutida do mesmo estilo; a que o Bruno pediu para trocar não empresta a fonte", () => {
    expect(fonteDaFicha({ fonte_titulo: { google_font_parecida: "Bebas Neue" } })).toBe("Bebas Neue");
    expect(fonteDaFicha({ fonte_titulo: { google_font_parecida: "Inter", categoria: "grotesca" } })).toBe("Archivo Black");
    expect(fonteDaFicha({ fonte_titulo: { google_font_parecida: "Alguma Rara", categoria: "condensada" } })).toBe("Oswald");
    expect(fonteDaFicha({ fonte_titulo: null })).toBeNull();
    for (const f of FICHAS) {
      const fonte = fonteDaFicha(f);
      if (fonte) expect(FONTES_EMBUTIDAS[fonte], `${f.usuario}: ${fonte}`).toBeTruthy();
    }
    const cachorro = FICHAS.find((f) => f.usuario === "cachorroverde")!;
    expect(pediuOutraFonte(cachorro)).toBe(true);
    // A marca de pets não herda a fonte do Cachorro Verde (ele pediu para trocar).
    const id = gerarIdentidade(marca("creche.com.br"), "pets");
    expect(id.fonte_titulo).not.toBe(fonteDaFicha(cachorro));
  });

  it("a fonte do título vem dos pares do 04 e das fichas, e a largura dela regula o tamanho", () => {
    for (const f of ["Fraunces", "Instrument Serif", "Space Grotesk", "Archivo Black", "Bricolage Grotesque", "Oswald", "Bebas Neue", "Caveat Brush"]) expect(FONTES_DE_TITULO).toContain(f as never);
    expect(escalaDeLargura("Oswald")).toBeLessThan(0.9);
    expect(escalaDeLargura("Schibsted Grotesk")).toBe(1);
    expect(escalaDeLargura("Fonte Que Não Existe")).toBe(1);
    expect(categoriaDaFonte("Bebas Neue")).toBe("condensada");
    expect(categoriaDaFonte("Caveat Brush")).toBe("manuscrita");
    expect(categoriaDaFonte("Instrument Serif")).toBe("serifa_texto");
  });
});

describe("a identidade nasce das fichas", () => {
  it("versão 2, com as referências, o grifo, a composição e o alinhamento que as fichas mostram", () => {
    const id = gerarIdentidade(marca("casacerta.com.br"), "imobiliario");
    expect(identidadeSchema.safeParse(id).success).toBe(true);
    expect(id.versao).toBe(2);
    expect(id.referencias.length).toBeGreaterThanOrEqual(2);
    for (const r of id.referencias) expect(FICHAS.some((f) => f.ref_id === r)).toBe(true);
    expect(id.assinatura).not.toBe("barra");
    // Foto atrás do texto é o padrão de 15 das 23 fichas lidas: a maioria das marcas nasce com ele.
    const comFotoAtras = ["pets", "psicologia", "fintech", "imobiliario", "fitness", "saas-b2b", "ecommerce-dtc", "marketing-agencias"].filter((n) => gerarIdentidade(marca(`${n}.com`), n).composicao === "foto_atras");
    expect(comFotoAtras.length).toBeGreaterThanOrEqual(5);
  });

  it("a identidade versão 1 gerada (R15B) dá lugar à das fichas; a configurada pela marca fica", async () => {
    const { comIdentidade } = await import("@/lib/render/identidade");
    const v1 = { ...gerarIdentidade(marca("x.com"), "pets"), versao: 1 as const, referencias: [] };
    expect(comIdentidade({ ...marca("x.com"), identidade: v1 }, "pets").identidade.versao).toBe(2);
    const daMarca = { ...v1, origem: "marca" as const };
    expect(comIdentidade({ ...marca("x.com"), identidade: daMarca }, "pets").identidade).toEqual(daMarca);
  });

  it("as identidades das outras marcas vêm do store, sem a do próprio domínio, e falha vira lista vazia", async () => {
    const { store } = await import("@/lib/store");
    const a = gerarIdentidade(marca("a.com"), "pets");
    const b = gerarIdentidade(marca("b.com"), "pets");
    const original = store.listarIdentidades;
    store.listarIdentidades = async () => [{ dominio: "a.com", identidade: a }, { dominio: "www.b.com", identidade: b }, { dominio: "c.com", identidade: { quebrada: true } }];
    esquecerIdentidades();
    expect(await identidadesExistentes("www.a.com")).toEqual([b]);
    store.listarIdentidades = async () => {
      throw new Error("banco fora");
    };
    esquecerIdentidades();
    expect(await identidadesExistentes("a.com")).toEqual([]);
    store.listarIdentidades = original;
    esquecerIdentidades();
  });
});

describe("os tokens de composição na arte", () => {
  const post = (titulo: string) =>
    ({ ...DEMOS[0].posts[0], template: "capa-gancho", destaque: "taxa a mais", gancho: titulo, slides: [{ titulo, texto: "Uma dona de ótica em Betim" }, { titulo: "O que mudou", texto: "Ela parou de conferir no olho" }, { titulo: "Manda para quem cobra", texto: "" }] }) as PostGerado;
  const comId = (extra: Partial<IdentidadeVisual>) => {
    const b = marca("conciliai.com.br");
    return { ...b, identidade: { ...gerarIdentidade(b, "saas-b2b"), ...extra } } as BrandProfile;
  };
  const html = (b: BrandProfile, foto: string | null = null) =>
    renderToStaticMarkup(<Arte post={post("Ela pagava taxa a mais")} template="capa-gancho" slide={0} brand={b} tema={temaDaMarca(b)} w={1080} h={1350} logo={null} foto={foto} />);

  it("o grifo segue o estilo da marca: palavra na cor, caixa invertida, sublinhado ou marcador", () => {
    expect(html(comId({ grifo: "palavra_cor", capa: "papel" }))).toMatch(/>taxa<\/div>/);
    const caixa = html(comId({ grifo: "caixa_invertida", capa: "papel" }));
    const sub = html(comId({ grifo: "sublinhado", capa: "papel" }));
    const marc = html(comId({ grifo: "marcador", capa: "papel" }));
    expect(sub).toMatch(/84%/);
    expect(marc).toMatch(/50%/);
    expect(caixa).not.toBe(marc);
    // Sem identidade gravada: o marca-texto de antes.
    expect(html(marca("conciliai.com.br"))).toMatch(/rgba\(0,0,0,0\) 50%/);
  });

  it("foto atrás do texto: a foto ocupa a capa inteira e o véu é só um degradê que não passa de 62%", async () => {
    const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
    const atras = html(comId({ composicao: "foto_atras" }), foto);
    expect(atras).toMatch(/width:1080px;height:1350px;object-fit:cover/);
    const veu = atras.match(/linear-gradient\(to top,[^;"]*/)?.[0] ?? "";
    expect(veu).not.toBe("");
    const alfas = [...veu.matchAll(/rgba\(\d+, ?\d+, ?\d+, ?(0?\.\d+|0|1)\)/g)].map((m) => Number(m[1]));
    expect(alfas.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...alfas)).toBeLessThanOrEqual(0.62);
    // R16 (Bruno, amostra v2: "a frase com imagem no fundo, como nos outros"): na capa, a foto vai atrás do gancho também
    // na identidade de foto na faixa (a faixa fica para as lâminas do meio).
    expect(html(comId({ composicao: "foto_faixa" }), foto)).toMatch(/width:1080px;height:1350px;object-fit:cover/);
  });

  it("alinhamento ao centro centraliza o título da capa", () => {
    expect(html(comId({ alinhamento: "centro", capa: "cor" }))).toMatch(/justify-content:center/);
  });

  it("toda combinação de fonte das fichas, grifo e composição desenha sem erro", async () => {
    const { w, h } = TAMANHOS.feed;
    const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#aa6633" } }).jpeg().toBuffer()).toString("base64")}`;
    for (const fonte of ["Bebas Neue", "Caveat Brush", "Archivo Black", "Instrument Serif"]) {
      const b = comId({ fonte_titulo: fonte, composicao: "foto_atras", grifo: "caixa_invertida" });
      const fonts = await fontesDaMarca("Inter", "Inter", "", b.identidade);
      const r = new ImageResponse(<Arte post={post("Ela pagava taxa a mais\nE nem sabia")} template="capa-gancho" slide={0} brand={b} tema={temaDaMarca(b)} w={w} h={h} logo={null} foto={foto} />, { width: w, height: h, fonts });
      expect((await r.arrayBuffer()).byteLength, fonte).toBeGreaterThan(1000);
    }
  }, 60_000);
});

describe("Fase 3: a fonte de caneta só em marca de tom leve (decisão do Bruno)", () => {
  it("nunca em imobiliário, advocacia, saúde, finanças nem B2B; pode em pets, comida e educação infantil", async () => {
    const { canetaPermitida } = await import("@/lib/render/fichas-design");
    const proibidos = ["imobiliario", "advocacia", "psicologia", "medicina", "odontologia", "fintech", "financas-pessoais", "contabilidade", "saas-b2b", "consultoria", "marketing-agencias", "arquitetura"];
    for (const nicho of proibidos) {
      expect(canetaPermitida(nicho), nicho).toBe(false);
      // Várias marcas por nicho (a ficha de caneta pode ser a mais compatível): nenhuma sai com letra à mão.
      const feitas: IdentidadeVisual[] = [];
      for (let k = 0; k < 8; k++) {
        const id = gerarIdentidade(marca(`${nicho}-${k}.com.br`), nicho, feitas);
        feitas.push(id);
        expect(categoriaDaFonte(id.fonte_titulo), `${nicho} ${k}: ${id.fonte_titulo}`).not.toBe("manuscrita");
      }
    }
    for (const nicho of ["pets", "alimentacao", "escolas"]) expect(canetaPermitida(nicho), nicho).toBe(true);
    expect(canetaPermitida(undefined)).toBe(false);
    // A fonte que a marca escolheu é dela, mesmo de caneta.
    expect(gerarIdentidade({ ...marca("x.com"), fontes: { titulo: "Caveat Brush" } }, "imobiliario").fonte_titulo).toBe("Caveat Brush");
  });
});
