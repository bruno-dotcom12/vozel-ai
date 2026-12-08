// Rodada 15C, Fase 2 (Vitral, item 5; decisão do Bruno de 05/10): imagem sempre na capa e com alta chance em todas as
// lâminas, cada imagem ligada ao texto da sua lâmina. O carrossel sem viral de origem também ganha o miolo.
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { cenaPorRegra, planoSemDna, type ItemPlano } from "@/lib/imagem/dna";
import { gerarIdentidade, type IdentidadeVisual } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const slides = [
  { titulo: "Ela pagava taxa a mais\nE nem sabia", texto: "Uma dona de ótica em Betim" },
  { titulo: "Três óticas e uma suspeita", texto: "Ela achava que a maquininha cobrava demais", cena: "Candid phone photo: hands arranging glasses on the counter of a small optical shop. Camera: phone at chest height." },
  { titulo: "O extrato contou outra história", texto: "Cada venda tinha a sua taxa" },
  { titulo: "Ela trocou o plano", texto: "Em um mês a diferença apareceu" },
  { titulo: "Manda para quem tem maquininha", texto: "" },
];
const post = (extra: object = {}) => ({ id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram", ...extra }) as never;
const gerar = (p: ReturnType<typeof planoSemDna>) => p!.itens.filter((x): x is Extract<ItemPlano, { fonte: "gerar" }> => x.fonte === "gerar");

describe("o carrossel sem DNA ganha capa e miolo", () => {
  it("a capa e todas as lâminas do meio até o teto; a chamada final fica sem foto", () => {
    const p = planoSemDna(post())!;
    expect(gerar(p).map((x) => x.i)).toEqual([0, 1, 2, 3]);
    expect(p.itens.some((x) => x.i === 4)).toBe(false);
    expect(p.estilo).toBe("foto_ia_realista");
    expect(gerar(planoSemDna(post(), {}, 1)).map((x) => x.i)).toEqual([0, 1]);
  });

  it("a cena que o escritor gravou na lâmina vai direto; sem ela, a regra parte do texto da lâmina", () => {
    const p = planoSemDna(post())!;
    expect(gerar(p).find((x) => x.i === 1)?.cena).toMatch(/optical shop/);
    const i2 = gerar(p).find((x) => x.i === 2)!;
    expect(i2.cena).toBeUndefined();
    const regra = cenaPorRegra({ post: post(), brand: { nome: "Conciliaí", dominio: "x", paleta: DEMOS[0].brand.paleta }, contexto: { nicho: "saas-b2b" } } as never, i2);
    expect(regra.cena).toContain("O extrato contou outra história");
    expect(regra.cena).toMatch(/^Candid phone photo/);
  });

  it("gente anônima com rosto no automático e em 'pessoas' (R15C, pedido-pessoas); 'eu' e post de caso sem rosto; só objetos tira; prova não ganha IA", () => {
    expect(gerar(planoSemDna(post())).every((x) => x.gente === "generica")).toBe(true);
    expect(gerar(planoSemDna(post(), { preferencia: "eu" })).every((x) => x.gente === "sem-rosto")).toBe(true);
    expect(gerar(planoSemDna(post({ tipo_pauta: "caso" }))).every((x) => x.gente === "sem-rosto")).toBe(true);
    expect(gerar(planoSemDna(post(), { preferencia: "pessoas" })).every((x) => x.gente === "generica")).toBe(true);
    expect(gerar(planoSemDna(post(), { preferencia: "objetos" })).every((x) => x.gente === "nenhuma")).toBe(true);
    // Prova: só a capa, com o lugar sem ninguém (consertos da auditoria da Fase 2, item 6); o meio sem IA.
    expect(gerar(planoSemDna(post({ tipo_pauta: "prova" }))).map((x) => [x.i, x.gente])).toEqual([[0, "nenhuma"]]);
  });

  it("foto real do post na capa; a foto escolhida pelo founder na lâmina fica; post com DNA ou de outro molde: null", () => {
    const p = planoSemDna(post(), { fotoDoPost: "midia:00000000-0000-4000-8000-000000000001" })!;
    expect(p.itens[0]).toMatchObject({ fonte: "real" });
    expect(p.estilo).toBe("foto_real");
    const comFoto = slides.map((s, i) => (i === 2 ? { ...s, visual: { tipo: "foto", midia_id: "00000000-0000-4000-8000-000000000002" } } : s));
    expect(planoSemDna(post({ slides: comFoto }))!.itens.some((x) => x.i === 2)).toBe(false);
    expect(planoSemDna(post({ template: "lista" }))).toBeNull();
  });
});

describe("o miolo desenha a foto da lâmina", () => {
  const marca = (extra: Partial<IdentidadeVisual>) => {
    const b = { ...DEMOS[0].brand, dominio: "conciliai.com.br", fontes: { ...DEMOS[0].brand.fontes, titulo: "Inter" } } as BrandProfile;
    return { ...b, identidade: { ...gerarIdentidade(b, "saas-b2b"), ...extra } } as BrandProfile;
  };
  const html = async (b: BrandProfile) => {
    const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
    const p = { ...DEMOS[0].posts[0], ...(post() as PostGerado), fotos_laminas: { 2: "x" } } as PostGerado;
    return renderToStaticMarkup(<Arte post={p} template="capa-gancho" slide={2} brand={b} tema={temaDaMarca(b)} w={1080} h={1350} logo={null} foto={null} fotos={{ "lamina:2": foto }} />);
  };
  it("foto atrás do texto: a lâmina inteira; foto na faixa: em cima, com o texto embaixo", async () => {
    const atras = await html(marca({ composicao: "foto_atras" }));
    expect(atras).toMatch(/width:1080px;height:1350px;object-fit:cover/);
    expect(atras).toContain(">extrato<");
    expect(atras).toMatch(/>taxa\.?<\/div>/);
    const faixa = await html(marca({ composicao: "foto_faixa" }));
    expect(faixa).toMatch(/object-fit:cover/);
    expect(faixa).not.toMatch(/width:1080px;height:1350px;object-fit:cover/);
  });
});

describe("a rota de render pede a foto da lâmina do carrossel sem DNA", () => {
  it("fotosPedidas devolve lamina:i a partir de fotos_laminas", async () => {
    const rota = await import("@/app/api/render/[postId]/route");
    // A função não é exportada: a prova é pela planta, que a rota usa (fotoGeradaDaLamina).
    const { fotoGeradaDaLamina } = await import("@/lib/render/planta");
    expect(fotoGeradaDaLamina({ fotos_laminas: { 2: "https://cdn/x.jpg" } } as never, 2)).toBe("https://cdn/x.jpg");
    expect(typeof rota.GET).toBe("function");
  });
});

describe("aviso da Forja: o divisor muda o número de lâminas depois do DNA", () => {
  it("a lâmina de continuação (sem cena) ganha a imagem pela frase dela, no DNA e sem DNA", async () => {
    const { planejarImagens, montarPedidoCenas } = await import("@/lib/imagem/dna");
    const lamina = (n: number, papel: "capa" | "miolo" | "fecho") =>
      ({ n, papel, composicao: "foto-topo-texto-base", texto: { posicao: "base", alinhamento: "esquerda", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" }, imagem: { tipo: "lugar", quem: "ninguem", enquadramento: "plano-aberto", ocupa: "metade", descricao: "" }, proporcao: "mais-imagem", funcao: "", texto_visivel: "" });
    // O viral tem 3 lâminas; o post saiu com 6 depois do divisor (a 3 é a continuação da 2, sem cena).
    const dividido = [...slides.slice(0, 2), { titulo: "", texto: "E a maquininha cobrava duas vezes no débito" }, ...slides.slice(2)];
    const dna = { versao: 1, quadro: "4:5", identidade: { cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null }, tom_fundo: "claro", cores_fortes: 1, fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "lisa" }, moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" }, motivo_recorrente: null, laminas: [lamina(1, "capa"), lamina(2, "miolo"), lamina(3, "fecho")], ritmo: "", exige: [] };
    const p = planejarImagens({ ...(post({ slides: dividido }) as object), viral_origem: { id: "1", nicho: "fintech", capa: {}, dna } } as never)!;
    const continuacao = p.itens.find((x) => x.i === 2);
    expect(continuacao).toMatchObject({ fonte: "gerar" });
    expect((continuacao as { cena?: string }).cena).toBeUndefined();
    const pedido = JSON.parse(montarPedidoCenas({ post: post({ slides: dividido }), brand: { nome: "C", dominio: "x", paleta: DEMOS[0].brand.paleta } } as never, [continuacao as never]));
    expect(pedido.laminas[0].texto).toContain("maquininha cobrava duas vezes");
    const semDna = planoSemDna(post({ slides: dividido }))!;
    expect(semDna.itens.find((x) => x.i === 2)).toMatchObject({ fonte: "gerar" });
  });
});
