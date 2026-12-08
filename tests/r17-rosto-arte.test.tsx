// Rodada 17, Frente C (Lente): a arte com o rosto de quem conta. O texto da capa nunca cobre o rosto (0 de 18 capas com
// texto no acervo de founders do Ocre) e a chamada final leva a foto dele cheia (decisão do Bruno, pergunta 2).
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { DEMOS } from "@/lib/engine/demo";
import { fechoComRosto, posicaoLivreDoRosto } from "@/lib/rosto/no-post";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";
import { plantaDoPost, type MarcaDaPlanta, type PostDaPlanta } from "@/lib/render/planta";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import type { BrandProfile, PostGerado } from "@/lib/types";

const rosto = (y: number, h: number, x = 0.3, w = 0.3) => ({ x, y, w, h });

describe("posicaoLivreDoRosto: o texto vai para a faixa que o rosto não ocupa", () => {
  it("rosto na parte de cima: o texto fica embaixo, venha de onde vier; nunca no centro", () => {
    const r = rosto(0.1, 0.25);
    for (const atual of ["base", "topo", "centro"] as const) expect(posicaoLivreDoRosto(r, atual), atual).toBe("base");
  });

  it("rosto na parte de baixo: o texto vai para cima", () => {
    const r = rosto(0.6, 0.3);
    for (const atual of ["base", "topo", "centro"] as const) expect(posicaoLivreDoRosto(r, atual), atual).toBe("topo");
  });

  it("texto ao lado: fica quando o rosto está do outro lado, senão sai para cima ou para baixo", () => {
    expect(posicaoLivreDoRosto(rosto(0.2, 0.3, 0.6, 0.3), "esquerda")).toBe("esquerda");
    expect(posicaoLivreDoRosto(rosto(0.2, 0.3, 0.1, 0.3), "direita")).toBe("direita");
    expect(posicaoLivreDoRosto(rosto(0.2, 0.3, 0.1, 0.3), "esquerda")).toBe("base");
    expect(posicaoLivreDoRosto(rosto(0.6, 0.3, 0.6, 0.3), "direita")).toBe("topo");
  });

  it("sem rosto, fica como está; rosto que ocupa quase tudo, fica a base (não dá para livrar)", () => {
    expect(posicaoLivreDoRosto(null, "centro")).toBe("centro");
    expect(posicaoLivreDoRosto(rosto(0.1, 0.7), "topo")).toBe("base");
  });
});

describe("fechoComRosto: a última lâmina é a foto do rosto da chamada final", () => {
  const ID = "00000000-0000-4000-8000-0000000000bb";
  const post = (extra: object = {}) => ({ slides: [{}, {}, {}], rosto_fecho_midia_id: ID, fotos_laminas: { 2: `midia:${ID}` }, ...extra });

  it("só quando a foto da última lâmina é a atribuída à chamada final", () => {
    expect(fechoComRosto(post(), 2)).toBe(true);
    expect(fechoComRosto(post({ fotos_laminas: { "2": `midia:${ID}` } }), 2)).toBe(true);
    expect(fechoComRosto(post(), 1)).toBe(false);
    expect(fechoComRosto(post({ fotos_laminas: { 2: "https://cdn/cena.jpg" } }), 2)).toBe(false);
    expect(fechoComRosto(post({ rosto_fecho_midia_id: undefined }), 2)).toBe(false);
    expect(fechoComRosto(post({ slides: [{}] }), 0)).toBe(false);
  });
});

// ---------- a planta do viral (DNA) ----------
const marca: MarcaDaPlanta = { nome: "Cobra Fácil Pagamentos", paleta: { primaria: "#0B3C49", secundaria: "#F2A541", destaque: "#F7F3EA", fundo: "#f7f6f2", texto: "#16130f" }, fontes: { titulo: "Inter", corpo: "Inter" }, arroba: "@cobrafacil" };
const lamina = (n: number, papel: LaminaDna["papel"], composicao: LaminaDna["composicao"], posicao: LaminaDna["texto"]["posicao"] = "topo"): LaminaDna => ({
  n, papel, composicao,
  texto: { posicao, alinhamento: "esquerda", tamanho_titulo: "medio", palavras_titulo: 6, palavras_corpo: 20, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
  imagem: { tipo: "pessoa", quem: "criador", enquadramento: null, ocupa: "cheia", descricao: "" },
  proporcao: "mais-imagem", funcao: "", texto_visivel: "",
});
const dna = (laminas: LaminaDna[]): DnaVisual => ({
  versao: 1, quadro: "4:5",
  identidade: { cores: { fundo: "#1b8fd6", texto: "#ffffff", destaque: "#0d2f6e", apoio: "#ffffff" }, tom_fundo: "cor-viva", cores_fortes: 2, fonte_titulo: { estilo: "sans-condensada", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "lisa" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null, laminas, ritmo: "", exige: [],
});
const slides = [{ titulo: "Todo dono adia esta conversa", texto: "E paga caro por isso" }, { titulo: "O meio da história", texto: "Um fato" }, { titulo: "Manda para quem precisa", texto: "Hoje" }];
const comDna = (extra: object = {}) => ({ template: "capa-gancho", gancho: slides[0].titulo, slides, rede_principal: "instagram", viral_origem: { capa: {}, dna: dna([lamina(1, "capa", "texto-sobre-foto", "centro"), lamina(2, "miolo", "so-texto"), lamina(3, "fecho", "so-texto")]) }, ...extra }) as unknown as PostDaPlanta;

describe("plantaDoPost com o rosto de quem conta", () => {
  it("a capa de texto sobre foto não cobre o rosto: o texto vai para a faixa livre", () => {
    const emCima = plantaDoPost(comDna(), comDna().viral_origem!.dna as DnaVisual, marca, { temFoto: (i) => i === 0, rostoDaFoto: () => rosto(0.1, 0.25) });
    expect(emCima.laminas[0].texto.posicao).toBe("base");
    const embaixo = plantaDoPost(comDna(), comDna().viral_origem!.dna as DnaVisual, marca, { temFoto: (i) => i === 0, rostoDaFoto: () => rosto(0.6, 0.3) });
    expect(embaixo.laminas[0].texto.posicao).toBe("topo");
  });

  it("sem informação do rosto, a posição do viral fica", () => {
    const p = plantaDoPost(comDna(), comDna().viral_origem!.dna as DnaVisual, marca, { temFoto: (i) => i === 0 });
    expect(p.laminas[0].texto.posicao).toBe("centro");
  });

  it("a chamada final do viral só de texto vira foto cheia com o texto embaixo quando a foto é a do rosto", () => {
    const post = comDna({ rosto_fecho_midia_id: "00000000-0000-4000-8000-0000000000bb", fotos_laminas: { 2: "midia:00000000-0000-4000-8000-0000000000bb" } });
    const p = plantaDoPost(post, post.viral_origem!.dna as DnaVisual, marca, { temFoto: (i) => i === 2, rostoDaFoto: () => rosto(0.1, 0.25) });
    expect(p.laminas[2].composicao).toBe("texto-sobre-foto");
    expect(p.laminas[2].texto.posicao).toBe("base");
    // Sem a marca do rosto, a foto que estiver ali não muda a composição só de texto.
    const sem = plantaDoPost(comDna(), comDna().viral_origem!.dna as DnaVisual, marca, { temFoto: (i) => i === 2 });
    expect(sem.laminas[2].composicao).not.toBe("texto-sobre-foto");
  });

  it("foto pequena demais para a foto cheia: a chamada final fica como o viral a fez", () => {
    const post = comDna({ rosto_fecho_midia_id: "00000000-0000-4000-8000-0000000000bb", fotos_laminas: { 2: "midia:00000000-0000-4000-8000-0000000000bb" } });
    const p = plantaDoPost(post, post.viral_origem!.dna as DnaVisual, marca, { temFoto: (i) => i === 2, medidasDaFoto: () => ({ w: 492, h: 960 }) });
    expect(p.laminas[2].composicao).not.toBe("texto-sobre-foto");
  });
});

// ---------- o carrossel sem DNA ----------
describe("o carrossel sem DNA: a chamada final com a foto do rosto", () => {
  const ID = "00000000-0000-4000-8000-0000000000bb";
  const b = { ...DEMOS[0].brand, dominio: "conciliai.com.br", fontes: { ...DEMOS[0].brand.fontes, titulo: "Inter" } } as BrandProfile;
  const html = async (extra: object) => {
    const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
    const p = { ...DEMOS[0].posts[0], id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", ...extra } as unknown as PostGerado;
    const markup = renderToStaticMarkup(<Arte post={p} template="capa-gancho" slide={2} brand={b} tema={temaDaMarca(b)} w={1080} h={1350} logo={null} foto={null} fotos={{ "lamina:2": foto }} fotosInfo={{ "lamina:2": { largura: 1024, altura: 1536, rosto: rosto(0.1, 0.25), foco: { x: 0.5, y: 0.3 } } }} />);
    return { foto, markup, texto: markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ") };
  };

  it("com a foto atribuída à chamada final: a foto cobre a lâmina, o texto e a ação seguem por cima", async () => {
    const { foto, markup, texto } = await html({ rosto_fecho_midia_id: ID, fotos_laminas: { 2: `midia:${ID}` } });
    expect(markup).toContain(foto);
    expect(markup).toMatch(/width:1080px;height:1350px;object-fit:cover/);
    expect(texto).toContain("Manda para quem precisa");
    expect(texto).toContain("conciliai.com.br");
  });

  it("o link no texto da chamada final não se repete: a pílula leva o link (com foto cheia e sem ela)", async () => {
    const comLink = [...slides.slice(0, 2), { titulo: "Quer ser ouvido de volta?", texto: "Conheça a NOZ em conciliai.com.br" }];
    const conta = (t: string) => t.split("conciliai.com.br").length - 1;
    for (const extra of [{ slides: comLink, rosto_fecho_midia_id: ID, fotos_laminas: { 2: `midia:${ID}` } }, { slides: comLink }]) {
      const { texto } = await html(extra);
      expect(texto).toContain("Conheça a NOZ");
      expect(conta(texto)).toBe(1);
    }
  });

  it("o véu do topo da foto cheia segura o nome de quem posta sobre fundo claro ou cheio de folhas (banca cega: contraste baixo)", async () => {
    const { markup } = await html({ rosto_fecho_midia_id: ID, fotos_laminas: { 2: `midia:${ID}` } });
    const grad = /linear-gradient\(to top[^"]*/.exec(markup)?.[0] ?? "";
    const topo = /,\s*rgba\([^)]*,\s*(0?\.\d+)\)\s*100%\)/.exec(grad);
    expect(Number(topo?.[1])).toBeGreaterThanOrEqual(0.55);
  });

  it("sem a marca do rosto, a chamada final fica como sempre foi: superfície de cor, sem foto", async () => {
    const { foto, markup, texto } = await html({});
    expect(markup).not.toContain(foto);
    expect(texto).toContain("Manda para quem precisa");
  });
});
