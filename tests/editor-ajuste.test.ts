import { describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { ajustarCena, aplicarOperacoes, AVISO_TIQUE_CENA, cenaParaModelo, pedeOutraImagem, type InfoMidiaAjuste, type OperacaoCena } from "@/lib/editor/ajuste";
import { focoDoRecorte } from "@/lib/midias/contrato";
import { aplicarPostNaCena, edicaoDosVinculos, postDaCena, textoDoCampo } from "@/lib/editor/vinculos";
import type { CamadaTexto, Cena } from "@/lib/editor/cena";
import type { LLM } from "@/lib/llm";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
const post = cora.posts.find((p) => p.template === "capa-gancho")!;
const cena = cenaDoModelo(post, cora.brand, "capa-gancho");
const MIDIA = "11111111-1111-4111-8111-111111111111";

const textos = (c: Cena, lamina = 0) => c.laminas[lamina].camadas.filter((x): x is CamadaTexto => x.tipo === "texto");
const titulo = (c: Cena) => textos(c).find((t) => t.vinculo === "slides.0.titulo" || t.vinculo === "gancho")!;
const modelo = (...respostas: string[]) => {
  let i = 0;
  return { nome: "falso", gerar: vi.fn(async () => respostas[Math.min(i++, respostas.length - 1)]) } as unknown as LLM & { gerar: ReturnType<typeof vi.fn> };
};
const ok = (operacoes: OperacaoCena[], mudancas = ["Mudei"]) => JSON.stringify({ status: "ok", patch: { operacoes }, mudancas });
const marca = { cores: ["#ff3366"], fontes: cena.fontes };

describe("operações na cena", () => {
  it("texto, estilo com valor fora da faixa, posição, fundo e nova caixa", async () => {
    const t = titulo(cena);
    const r = await aplicarOperacoes(cena, [
      { op: "texto", lamina: "l1", camada: t.id, texto: "Novo título" },
      { op: "estilo_texto", lamina: "l1", camada: t.id, tamanho: 999, cor: "#112233", maiusculas: true },
      { op: "posicao", lamina: "l1", camada: t.id, y: 0.3, w: 5 },
      { op: "fundo_cor", lamina: "l2", cor: "#000000" },
      { op: "nova_caixa_texto", lamina: "l1", texto: "Oi", x: 0.1, y: 0.8, w: 0.5, tamanho: 30, fonte: "Anton", cor: "#ffffff", peso: 700, alinhamento: "centro" },
    ] as OperacaoCena[], { midias: [] });
    expect(r).toMatchObject({ aplicadas: 5, puladas: 0 });
    const novo = r.cena.laminas[0].camadas.find((x) => x.id === t.id) as CamadaTexto;
    expect(novo).toMatchObject({ texto: "Novo título", tamanho: 400, cor: "#112233", maiusculas: true, y: 0.3, w: 2 });
    expect(r.cena.laminas[1].fundo).toEqual({ tipo: "cor", cor: "#000000" });
    expect(textos(r.cena).at(-1)).toMatchObject({ texto: "Oi", fonte: "Anton", vinculo: null });
    // A cena de entrada não muda.
    expect(titulo(cena).texto).not.toBe("Novo título");
  });

  it("imagem: só mídia da lista ou ilustrativa criada; o fundo vira foto com véu", async () => {
    const criar = vi.fn(async () => "https://exemplo.supabase.co/storage/v1/object/public/posts/ia/nova.jpg");
    const r = await aplicarOperacoes(cena, [
      { op: "trocar_imagem", lamina: "l1", camada: "fundo", midia_id: MIDIA },
      { op: "trocar_imagem", lamina: "l2", camada: "fundo", midia_id: "22222222-2222-4222-8222-222222222222" },
      { op: "trocar_imagem", lamina: "l3", camada: "fundo", ilustrativa: { descricao: "A calm empty shop at dawn with plants", estilo: "fotografia" } },
    ], { midias: [{ id: MIDIA, descricao: "Founder na clínica" }], criarIlustrativa: criar });
    expect(r).toMatchObject({ aplicadas: 2, puladas: 1 });
    expect(r.cena.laminas[0].fundo).toMatchObject({ tipo: "imagem", src: `midia:${MIDIA}`, veu: 0.35 });
    expect(r.cena.laminas[2].fundo).toMatchObject({ tipo: "imagem", src: expect.stringContaining("nova.jpg") });
    expect(criar).toHaveBeenCalledWith("A calm empty shop at dawn with plants", "fotografia");
  });

  it("duplicar e apagar camada e lâmina; a cópia não leva vínculo; não apaga a última lâmina", async () => {
    const t = titulo(cena);
    const r = await aplicarOperacoes(cena, [
      { op: "duplicar_camada", lamina: "l1", camada: t.id },
      { op: "nova_lamina", depois_de: "l1", tipo: "duplicar" },
      { op: "nova_lamina", depois_de: "l1", tipo: "em_branco" },
      { op: "apagar_camada", lamina: "l1", camada: "nao-existe" },
    ], { midias: [] });
    expect(r).toMatchObject({ aplicadas: 3, puladas: 1 });
    expect(r.cena.laminas).toHaveLength(cena.laminas.length + 2);
    expect(r.cena.laminas[1].camadas).toEqual([]);
    expect(textos(r.cena, 2).every((x) => x.vinculo === null)).toBe(true);
    expect(textos(r.cena).filter((x) => x.vinculo === t.vinculo)).toHaveLength(1);
    const uma: Cena = { ...cena, laminas: [cena.laminas[0]] };
    expect((await aplicarOperacoes(uma, [{ op: "apagar_lamina", lamina: "l1" }], { midias: [] })).aplicadas).toBe(0);
  });

  it("o modelo vê a lâmina atual inteira e as outras só com os textos", () => {
    const vista = cenaParaModelo(cena, 1);
    expect(vista[1]).toMatchObject({ atual: true, fundo: { tipo: "cor" } });
    expect(Object.keys(vista[0].camadas[0])).toEqual(expect.arrayContaining(["id", "tipo"]));
    expect(vista[0]).not.toHaveProperty("fundo");
  });
});

describe("ajustarCena", () => {
  it("pedido claro: aplica e devolve as mudanças; número sem fonte sai do texto", async () => {
    const t = titulo(cena);
    const m = modelo(ok([{ op: "texto", lamina: "l1", camada: t.id, texto: "Cobre 87 clientes sem virar o chato" }], ["Título novo"]));
    const r = await ajustarCena(cena, 0, "muda o título", { llm: m, marca, midias: [] });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(titulo(r.cena).texto).not.toContain("87");
    expect(r.mudancas).toEqual(["Título novo"]);
    expect(m.gerar.mock.calls[0][1]).toContain("LAMINA_ATUAL: l1");
    const falado = await ajustarCena(cena, 0, "põe 87 clientes no título", { llm: modelo(ok([{ op: "texto", lamina: "l1", camada: t.id, texto: "Cobre 87 clientes" }])), marca, midias: [] });
    expect(falado.status === "ok" && titulo(falado.cena).texto).toBe("Cobre 87 clientes");
  });

  it("pergunta, operação que não acha nada e tique que volta uma vez", async () => {
    expect(await ajustarCena(cena, 0, "muda aquilo", { llm: modelo(JSON.stringify({ status: "pergunta", pergunta: "Qual parte?" })), marca, midias: [] })).toEqual({ status: "pergunta", pergunta: "Qual parte?" });
    const nada = await ajustarCena(cena, 0, "x", { llm: modelo(ok([{ op: "texto", lamina: "l9", camada: "t1", texto: "a" }])), marca, midias: [] });
    expect(nada.status).toBe("pergunta");
    const t = titulo(cena);
    const comTique = ok([{ op: "texto", lamina: "l1", camada: t.id, texto: "Cobrar não é chato, é método" }]);
    const limpo = ok([{ op: "texto", lamina: "l1", camada: t.id, texto: "Cobrar com método" }]);
    const corrigida = await ajustarCena(cena, 0, "título mais forte", { llm: modelo(comTique, limpo), marca, midias: [] });
    expect(corrigida.status === "ok" && titulo(corrigida.cena).texto).toBe("Cobrar com método");
    const teimosa = await ajustarCena(cena, 0, "título mais forte", { llm: modelo(comTique), marca, midias: [] });
    expect(teimosa.status === "ok" && teimosa.mudancas.at(-1)).toContain(AVISO_TIQUE_CENA);
  });
});

describe("vínculos", () => {
  it("aplicarPostNaCena leva o texto do post para as caixas; o slide do meio do carrossel fica sem o número", () => {
    const novoPost = { ...post, slides: post.slides.map((s, i) => (i === 1 ? { ...s, titulo: "1. Combine tudo antes" } : s)) };
    const c = aplicarPostNaCena(cena, novoPost);
    expect(textos(c, 1).find((t) => t.vinculo === "slides.1.titulo")?.texto).toBe("Combine tudo antes");
    expect(aplicarPostNaCena(cena, post)).toBe(cena);
    expect(textoDoCampo(cena, post, "slides.99.titulo")).toBeNull();
  });

  it("edicaoDosVinculos: antes e depois só dos campos que mudaram, com o número do slide de volta", () => {
    const c: Cena = { ...cena, laminas: cena.laminas.map((l, i) => (i === 1 ? { ...l, camadas: l.camadas.map((x) => (x.tipo === "texto" && x.vinculo === "slides.1.titulo" ? { ...x, texto: "Combine tudo" } : x)) } : l)) };
    const e = edicaoDosVinculos(c, post)!;
    expect(Object.keys(e.depois)).toEqual(["slides"]);
    expect(e.depois.slides![1].titulo).toMatch(/^1[.)]\s*Combine tudo$/);
    expect(e.antes.slides![1].titulo).toBe(post.slides[1].titulo);
    expect(edicaoDosVinculos(cena, post)).toBeNull();
    expect(postDaCena(cena, post).slides).toEqual(post.slides);
  });
});

describe("foto da biblioteca: recorte, enquadrar e trocar", () => {
  const FOUNDER = "33333333-3333-4333-8333-333333333333";
  const OUTRA = "44444444-4444-4444-8444-444444444444";
  const info: Record<string, InfoMidiaAjuste> = {
    [FOUNDER]: { largura: 522, altura: 894, rosto: { x: 0.25, y: 0.08, w: 0.4, h: 0.34 }, foco: { x: 0.45, y: 0.25 }, pessoas: "founder", descricao: "Founder sorrindo" },
    [OUTRA]: { largura: 1600, altura: 1067, rosto: null, foco: { x: 0.5, y: 0.5 }, pessoas: "cliente", descricao: "Cliente na loja" },
  };
  const fotoInfo = { largura: 522, altura: 894, rosto: info[FOUNDER].rosto, foco: info[FOUNDER].foco };
  const comFoto = cenaDoModelo(post, cora.brand, "capa-gancho", "feed", `midia:${FOUNDER}`, { fotoInfo });
  const capa = () => comFoto.laminas[0].camadas.find((x) => x.tipo === "imagem")!;
  const ctx = (instrucao: string) => ({ midias: [{ id: OUTRA, descricao: "Cliente na loja", pessoas: "cliente" }], infoMidia: async (id: string) => info[id] ?? null, instrucao });

  it("a cena nasce com o mesmo recorte do cartão (focoDoRecorte na caixa da faixa)", () => {
    const img = capa();
    const esperado = focoDoRecorte({ w: 522, h: 894 }, fotoInfo, { w: 1080 * img.w, h: 1350 * img.h });
    expect(img.foco.x).toBeCloseTo(esperado.x, 2);
    expect(img.foco.y).toBeCloseTo(esperado.y, 2);
    expect(img.foco.y).toBeLessThan(0.2);
  });

  it("enquadrar pelo rosto usa a análise; subir e descer mexem só no foco", async () => {
    const centrada: Cena = { ...comFoto, laminas: [{ ...comFoto.laminas[0], camadas: comFoto.laminas[0].camadas.map((x) => (x.tipo === "imagem" ? { ...x, foco: { x: 0.5, y: 0.5 } } : x)) }, ...comFoto.laminas.slice(1)] };
    const r = await aplicarOperacoes(centrada, [{ op: "enquadrar", lamina: "l1", camada: capa().id, modo: "rosto" }], ctx("mostre o rosto"));
    const img = r.cena.laminas[0].camadas.find((x) => x.tipo === "imagem")!;
    expect(img.tipo === "imagem" && img.src).toBe(`midia:${FOUNDER}`);
    expect(img.tipo === "imagem" && img.foco.y).toBeCloseTo(capa().foco.y, 2);
    const desce = await aplicarOperacoes(centrada, [{ op: "enquadrar", lamina: "l1", camada: capa().id, modo: "abaixo", quanto: 0.2 }], ctx("desce a foto"));
    expect((desce.cena.laminas[0].camadas.find((x) => x.tipo === "imagem") as { foco: { y: number } }).foco.y).toBeCloseTo(0.7, 5);
  });

  it("pedido de rosto não troca a foto: a troca vira enquadrar; troca pedida para outra pessoa é barrada", async () => {
    const semPedir = await aplicarOperacoes(comFoto, [{ op: "trocar_imagem", lamina: "l1", camada: capa().id, midia_id: OUTRA }], ctx("Mostre o rosto na foto da capa"));
    expect((semPedir.cena.laminas[0].camadas.find((x) => x.tipo === "imagem") as { src: string }).src).toBe(`midia:${FOUNDER}`);
    // A foto do modelo já nasce enquadrada no rosto: enquadrar de novo não muda nada, e isso é contado à parte.
    expect(semPedir).toMatchObject({ aplicadas: 0, jaEnquadradas: 1 });
    const outraPessoa = await aplicarOperacoes(comFoto, [{ op: "trocar_imagem", lamina: "l1", camada: capa().id, midia_id: OUTRA }], ctx("troca a foto da capa por outra"));
    expect(outraPessoa).toMatchObject({ aplicadas: 0, barradas: 1 });
    expect(pedeOutraImagem("troca a foto da capa")).toBe(true);
    expect(pedeOutraImagem("usa a foto da loja")).toBe(true);
    expect(pedeOutraImagem("mostre o rosto na foto")).toBe(false);
  });

  it("o modelo vê quem aparece na foto que já está na arte", () => {
    const vista = JSON.stringify(cenaParaModelo(comFoto, 0, new Map([[FOUNDER, info[FOUNDER]]])));
    expect(vista).toContain("quem aparece: founder");
  });
});
