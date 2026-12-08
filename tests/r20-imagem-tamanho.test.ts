// R20 (auditoria 08/10, frente B2): o tamanho da imagem segue o uso dela na arte. A foto que fica atrás da lâmina
// inteira (post 4:5) sai em retrato; paisagem só quando a foto é uma faixa deitada (faixa do meio, meme, anexo do tweet).
import { afterEach, describe, expect, it, vi } from "vitest";
import { criarImagemDoPost, criarImagensDoPost, hashImagem, type EntradaImagens } from "@/lib/imagem";
import { montarPromptDna, planejarImagens, planoSemDna, qualidadeDaFoto, tamanhoSemDna, TAMANHO_PAISAGEM, TAMANHO_RETRATO, type ItemPlano, type PostDoPlano } from "@/lib/imagem/dna";
import { montarPromptImagem, type EntradaImagem } from "@/lib/imagem/direcao";
import { identidadeDaMarca } from "@/lib/render/identidade";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";

afterEach(() => vi.unstubAllEnvs());

const marca = { nome: "Erva & Cuia", dominio: "ervaecuia.com.br", paleta: { primaria: "#2F4A2B", secundaria: "#C8A24A", destaque: "#F3EBDD", fundo: "#f7f6f2", texto: "#16130f" } };
const comComposicao = (composicao: "foto_atras" | "foto_faixa") => ({ ...identidadeDaMarca(marca), composicao });

const slides = (n: number) => Array.from({ length: n }, (_, k) => ({ titulo: `Lâmina ${k + 1}`, texto: `texto da lâmina ${k + 1}` }));

function postSemDna(extra: Record<string, unknown> = {}, n = 5) {
  return { id: "p1", gancho: "Quem plantou a erva que você toma?", slides: slides(n), formato: "carrossel", rede_principal: "instagram", template: "capa-gancho", ...extra } as never;
}

function lamina(n: number, composicao: LaminaDna["composicao"]): LaminaDna {
  return {
    n,
    papel: n === 1 ? "capa" : "miolo",
    composicao,
    texto: { posicao: "base", alinhamento: "centro", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
    imagem: { tipo: "lugar", quem: "ninguem", enquadramento: "plano-aberto", ocupa: "metade", descricao: "a varanda de manhã" },
    proporcao: "mais-imagem",
    funcao: "mostra o lugar",
    texto_visivel: "",
  };
}

function dna(laminas: LaminaDna[], quadro: DnaVisual["quadro"] = "4:5"): DnaVisual {
  return {
    versao: 1,
    quadro,
    identidade: { cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null }, tom_fundo: "claro", cores_fortes: 2, fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
    moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
    motivo_recorrente: null,
    laminas,
    ritmo: "",
    exige: [],
  };
}

const postDna = (d: DnaVisual, n = d.laminas.length) => postSemDna({ viral_origem: { id: "1", nicho: "cafe", dna: d } }, n) as PostDoPlano & EntradaImagens["post"];
const gerar = (itens: ItemPlano[]) => itens.filter((x): x is Extract<ItemPlano, { fonte: "gerar" }> => x.fonte === "gerar");

describe("tamanho pelo uso na arte, sem DNA (templates.tsx)", () => {
  it("capa do carrossel: a foto cobre a lâmina, então retrato", () => {
    expect(tamanhoSemDna(postSemDna(), 0)).toEqual(TAMANHO_RETRATO);
  });

  it("lâmina do meio: faixa deitada na identidade de faixa; retrato com a foto atrás", () => {
    expect(tamanhoSemDna(postSemDna(), 2)).toEqual(TAMANHO_PAISAGEM);
    expect(tamanhoSemDna(postSemDna(), 2, comComposicao("foto_faixa"))).toEqual(TAMANHO_PAISAGEM);
    expect(tamanhoSemDna(postSemDna(), 2, comComposicao("foto_atras"))).toEqual(TAMANHO_RETRATO);
    // A forma aprovada do post manda sobre a identidade.
    expect(tamanhoSemDna(postSemDna({ forma: "frase_sobre_foto" }), 2, comComposicao("foto_faixa"))).toEqual(TAMANHO_RETRATO);
    expect(tamanhoSemDna(postSemDna({ forma: "emocao_em_serie" }), 2)).toEqual(TAMANHO_RETRATO);
  });

  it("meme: a foto é a faixa de baixo, deitada, também na capa", () => {
    expect(tamanhoSemDna(postSemDna({ forma: "cena_do_grupo_meme" }), 0, comComposicao("foto_atras"))).toEqual(TAMANHO_PAISAGEM);
    expect(tamanhoSemDna(postSemDna({ forma: "cena_do_grupo_meme" }), 3, comComposicao("foto_atras"))).toEqual(TAMANHO_PAISAGEM);
  });

  it("imagem única: print fica sobre a foto inteira; citação e dado só com a foto atrás; lista e bastidor em faixa", () => {
    const um = (template: string, extra: Record<string, unknown> = {}) => postSemDna({ template, formato: "imagem-unica", ...extra }, 1);
    expect(tamanhoSemDna(um("print-x"), 0)).toEqual(TAMANHO_RETRATO);
    expect(tamanhoSemDna(um("citacao"), 0)).toEqual(TAMANHO_PAISAGEM);
    expect(tamanhoSemDna(um("citacao"), 0, comComposicao("foto_atras"))).toEqual(TAMANHO_RETRATO);
    expect(tamanhoSemDna(um("dado-impacto", { forma: "frase_sobre_foto" }), 0)).toEqual(TAMANHO_RETRATO);
    expect(tamanhoSemDna(um("lista"), 0)).toEqual(TAMANHO_PAISAGEM);
    expect(tamanhoSemDna(um("bastidor"), 0)).toEqual(TAMANHO_PAISAGEM);
  });

  it("quadro deitado (LinkedIn, X): a foto é a metade esquerda, em pé", () => {
    expect(tamanhoSemDna(postSemDna({ template: "citacao", formato: "imagem-unica", rede_principal: "linkedin" }, 1), 0)).toEqual(TAMANHO_RETRATO);
  });
});

describe("plano das imagens", () => {
  it("sem DNA: a capa em retrato; as internas seguem a identidade", () => {
    const faixa = gerar(planoSemDna(postSemDna(), {}, 6)!.itens);
    expect(faixa.find((x) => x.i === 0)!.tamanho).toEqual(TAMANHO_RETRATO);
    expect(faixa.filter((x) => x.i > 0).every((x) => x.tamanho.openai === TAMANHO_PAISAGEM.openai)).toBe(true);
    const atras = gerar(planoSemDna(postSemDna(), {}, 6, comComposicao("foto_atras"))!.itens);
    expect(atras.length).toBeGreaterThan(1);
    expect(atras.every((x) => x.tamanho.openai === TAMANHO_RETRATO.openai)).toBe(true);
    const meme = gerar(planoSemDna(postSemDna({ forma: "cena_do_grupo_meme" }), {}, 6, comComposicao("foto_atras"))!.itens);
    expect(meme.every((x) => x.tamanho.openai === TAMANHO_PAISAGEM.openai)).toBe(true);
  });

  it("com DNA: a capa com foto vira fundo inteiro na arte (planta.ts), então retrato mesmo se o viral tinha foto em cima", () => {
    const p = postDna(dna([lamina(1, "foto-topo-texto-base"), lamina(2, "foto-topo-texto-base"), lamina(3, "foto-topo-texto-base"), lamina(4, "lista")]));
    const itens = gerar(planejarImagens(p, {}, 6)!.itens);
    expect(itens.find((x) => x.i === 0)!.tamanho).toMatchObject({ openai: TAMANHO_RETRATO.openai, pelaArte: true });
    // A interna com a foto em cima segue deitada, como o viral.
    expect(itens.find((x) => x.i === 1)!.tamanho).toEqual(TAMANHO_PAISAGEM);
  });

  it("com DNA quadrado, a capa cheia é quadrada", () => {
    const p = postDna(dna([lamina(1, "texto-sobre-foto"), lamina(2, "lista")], "1:1"));
    expect(gerar(planejarImagens(p, {}, 6)!.itens).find((x) => x.i === 0)!.tamanho.openai).toBe("1024x1024");
  });

  it("o fio segue deitado: a imagem é anexada embaixo do texto do tweet", () => {
    const p = postSemDna({ template: "print-x", fio: true }, 3) as PostDoPlano;
    const itens = gerar(planejarImagens(p, {}, 6)!.itens);
    expect(itens.length).toBe(3);
    expect(itens.every((x) => x.tamanho.openai === TAMANHO_PAISAGEM.openai)).toBe(true);
  });
});

describe("prompt e cache", () => {
  const e: EntradaImagem = { post: postSemDna(), brand: marca };
  const d = { estilo: "fotografia" as const, cena: "A wooden porch at sunrise with a gourd of mate on the rail", origem: "regra" as const };

  it("o prompt da capa diz o formato pedido", () => {
    expect(montarPromptImagem(e, d)).toMatch(/^Horizontal /);
    const retrato = montarPromptImagem(e, d, TAMANHO_RETRATO);
    expect(retrato).toMatch(/^Vertical /);
    expect(retrato).toMatch(/4:5/);
    expect(retrato).not.toMatch(/wide horizontal frame/);
  });

  it("o hash da capa em paisagem é o de antes (o cache vale); em retrato, outro arquivo", () => {
    const antes = hashImagem(e, d, "gpt-image-2", "low");
    expect(hashImagem(e, d, "gpt-image-2", "low", TAMANHO_PAISAGEM.openai)).toBe(antes);
    expect(hashImagem(e, d, "gpt-image-2", "low", TAMANHO_RETRATO.openai)).not.toBe(antes);
  });

  it("a capa que virou fundo pede o texto na base no prompt do DNA", () => {
    const p = postDna(dna([lamina(1, "foto-topo-texto-base"), lamina(2, "lista")]));
    const capa = gerar(planejarImagens(p, {}, 6)!.itens).find((x) => x.i === 0)!;
    const prompt = montarPromptDna({ post: p, brand: marca }, capa, d, false);
    expect(prompt).toMatch(/\(4:5 frame\)/);
    expect(prompt).toMatch(/bottom area of the frame calm/);
  });
});

describe("criação: o tamanho chega ao gerador", () => {
  const imagem = { bytes: Buffer.from([0xff, 0xd8, 0xff, 1]), tipo: "image/jpeg" as const, uso: { entrada: 1, saida: 1 } };
  const arm = () => ({ urlPublica: (c: string) => `https://cdn/${c}`, existe: async () => false, subir: async () => {} });

  it("capa de imagem única: retrato quando a foto cobre a lâmina, paisagem na faixa", async () => {
    const openai = vi.fn(async () => imagem);
    const deps = { llm: null, conferidor: null, armazenamento: arm(), chaveOpenAI: "k", reserva: null, geradores: { openai } };
    await criarImagemDoPost({ post: postSemDna({ template: "print-x", formato: "imagem-unica" }, 1), brand: marca }, deps);
    expect(openai).toHaveBeenLastCalledWith(expect.stringMatching(/^Vertical /), expect.objectContaining({ tamanho: TAMANHO_RETRATO.openai }));
    await criarImagemDoPost({ post: postSemDna({ template: "lista", formato: "imagem-unica" }, 1), brand: marca }, deps);
    expect(openai).toHaveBeenLastCalledWith(expect.stringMatching(/^Horizontal /), expect.objectContaining({ tamanho: TAMANHO_PAISAGEM.openai }));
  });

  it("carrossel sem DNA com a identidade de foto atrás: capa e internas em retrato", async () => {
    const tamanhos: string[] = [];
    const openai = vi.fn(async (_p: string, op: { tamanho?: string }) => (tamanhos.push(op.tamanho ?? ""), imagem));
    await criarImagensDoPost({ post: postSemDna() as never, brand: { ...marca, identidade: comComposicao("foto_atras") } }, { llm: null, conferidor: null, armazenamento: arm(), chaveOpenAI: "k", reserva: null, geradores: { openai }, maxInternas: 2 });
    expect(tamanhos.length).toBe(3);
    expect(new Set(tamanhos)).toEqual(new Set([TAMANHO_RETRATO.openai]));
  });
});

describe("qualidade da foto cheia (IMAGEM_QUALIDADE_CHEIA)", () => {
  it("sem a variável, a de sempre", () => {
    expect(qualidadeDaFoto("low", TAMANHO_RETRATO, {})).toBe("low");
    expect(qualidadeDaFoto("medium", TAMANHO_RETRATO, {})).toBe("medium");
  });

  it("com ela, só a foto cheia sobe; nunca desce, e a faixa fica", () => {
    const env = { IMAGEM_QUALIDADE_CHEIA: "medium" };
    expect(qualidadeDaFoto("low", TAMANHO_RETRATO, env)).toBe("medium");
    expect(qualidadeDaFoto("high", TAMANHO_RETRATO, env)).toBe("high");
    expect(qualidadeDaFoto("low", TAMANHO_PAISAGEM, env)).toBe("low");
    expect(qualidadeDaFoto("low", TAMANHO_RETRATO, { IMAGEM_QUALIDADE_CHEIA: "ultra" })).toBe("low");
  });
});
