import { describe, expect, it, vi } from "vitest";
import { contrastRatio } from "@/lib/color";
import { DEMOS } from "@/lib/engine/demo";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { ajustarCena, type InfoMidiaAjuste, type OperacaoCena } from "@/lib/editor/ajuste";
import { alturaDaCaixa, garantirContraste, laminaComFoto, reorganizarColunas } from "@/lib/editor/arrumar";
import type { CamadaBloco, CamadaTexto, Cena } from "@/lib/editor/cena";
import { aberturaDoGancho, avisosDoPost, corrigirTiques, ganchoNomeiaPublico, ganchoRepetido, repetidasNoLote, termosDoPublico, tiquesDoPost } from "@/lib/aprendizado/tiques";
// Tudo importado no topo: import dentro do teste conta no tempo limite dele, e na suíte inteira (muitos arquivos ao
// mesmo tempo) o primeiro import de um módulo pesado passava dos 5 s.
import { renderToStaticMarkup } from "react-dom/server";
import { entenderEmpresa } from "@/lib/contexto/entender";
import { LaminaCena } from "@/lib/editor/LaminaCena";
import { focoComZoom, zoomMaximo } from "@/lib/editor/zoom";
import { chavesDeHistoria, gruposDoModelo, gruposPorPalavras } from "@/lib/memoria/historias";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { humanizarAnalise, humanizarCampos, semGratuito } from "@/lib/motor/checar-numeros";
import { montarContexto } from "@/lib/motor/contexto";
import type { LLM } from "@/lib/llm";
import type { Analise, PostGerado } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
const post = cora.posts.find((p) => p.template === "capa-gancho")!;
const cena = cenaDoModelo(post, cora.brand, "capa-gancho");
const marca = { cores: ["#ff3366"], fontes: cena.fontes };
const textos = (c: Cena, i = 0) => c.laminas[i].camadas.filter((x): x is CamadaTexto => x.tipo === "texto");
const titulo = (c: Cena) => textos(c).find((t) => t.vinculo === "slides.0.titulo" || t.vinculo === "gancho")!;
const sub = (c: Cena) => textos(c).find((t) => t.vinculo === "slides.0.texto")!;
const progresso = (c: Cena, i = 0) => c.laminas[i].camadas.find((x): x is CamadaBloco => x.tipo === "bloco" && x.bloco === "progresso")!;
const modelo = (...respostas: string[]) => {
  let i = 0;
  return { nome: "falso", gerar: vi.fn(async () => respostas[Math.min(i++, respostas.length - 1)]) } as unknown as LLM & { gerar: ReturnType<typeof vi.fn> };
};
const ok = (operacoes: OperacaoCena[], mudancas = ["Mudei"]) => JSON.stringify({ status: "ok", patch: { operacoes }, mudancas });
const vao = (c: Cena) => sub(c).y - (titulo(c).y + titulo(c).h);

describe("itens 21 e 28: mudar tamanho reorganiza a coluna", () => {
  it("título maior empurra o subtítulo, título menor puxa, com o mesmo espaço do modelo e sem sobrepor", () => {
    const antes = vao(cena);
    for (const fator of [1.3, 0.6]) {
      const mudada = structuredClone(cena);
      titulo(mudada).tamanho = Math.round(titulo(cena).tamanho * fator);
      const r = reorganizarColunas(cena, mudada);
      expect(Math.abs(vao(r) - antes)).toBeLessThan(0.003);
      expect(sub(r).y).toBeGreaterThanOrEqual(titulo(r).y + titulo(r).h - 0.001);
      // Nada passa da barra de progresso.
      expect(sub(r).y + alturaDaCaixa(sub(r), r)).toBeLessThanOrEqual(progresso(r).y + 0.001);
    }
  });

  it("título que não cabe fica no maior tamanho que cabe, sem passar da barra de progresso", () => {
    const mudada = structuredClone(cena);
    titulo(mudada).tamanho = Math.round(titulo(cena).tamanho * 2.5);
    const r = reorganizarColunas(cena, mudada);
    expect(r.reduzidas).toEqual([`l1/${titulo(cena).id}`]);
    expect(titulo(r).tamanho).toBeGreaterThanOrEqual(titulo(cena).tamanho);
    expect(titulo(r).tamanho).toBeLessThan(titulo(mudada).tamanho);
    expect(sub(r).y + alturaDaCaixa(sub(r), r)).toBeLessThanOrEqual(progresso(r).y + 0.002);
  });

  it("caixa que o ajuste posicionou de propósito não anda", () => {
    const mudada = structuredClone(cena);
    titulo(mudada).tamanho = Math.round(titulo(cena).tamanho * 1.5);
    const r = reorganizarColunas(cena, mudada, new Set([sub(cena).id]));
    expect(sub(r).y).toBe(sub(cena).y);
  });

  it("pelo pedido de ajuste: 'título maior' não encosta no subtítulo", async () => {
    const t = titulo(cena);
    const llm = modelo(ok([{ op: "estilo_texto", lamina: "l1", camada: t.id, tamanho: Math.round(t.tamanho * 1.4) }], ["Título maior"]));
    const r = await ajustarCena(cena, 0, "Título maior", { llm, marca, midias: [] });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(sub(r.cena).y).toBeGreaterThan(sub(cena).y);
    expect(Math.abs(vao(r.cena) - vao(cena))).toBeLessThan(0.003);
  });
});

describe("item 27: fundo novo deixa todo texto e bloco legível", () => {
  it("fundo verde: marca, autor, '1 / 6' e 'DESLIZE' passam no contraste", async () => {
    const llm = modelo(ok([{ op: "fundo_cor", lamina: "l2", cor: "#2f6b3a" }], ["Fundo verde"]));
    const r = await ajustarCena(cena, 1, "Fundo verde", { llm, marca, midias: [] });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const l = r.cena.laminas[1];
    for (const c of l.camadas) {
      if (c.tipo === "bloco") expect(contrastRatio(c.cor, "#2f6b3a")).toBeGreaterThanOrEqual(c.bloco === "marca" ? 3 : 4.5);
      if (c.tipo === "texto" && !c.fundo) expect(contrastRatio(c.cor, "#2f6b3a")).toBeGreaterThanOrEqual(c.tamanho >= 48 ? 3 : 4.5);
    }
    // As outras lâminas ficam como estavam.
    expect(r.cena.laminas[2]).toEqual(cena.laminas[2]);
  });

  it("texto em cima de forma é medido contra a forma, não contra o fundo", () => {
    const c: Cena = structuredClone(cena);
    const l = c.laminas[0];
    l.fundo = { tipo: "cor", cor: "#000000" };
    const t = titulo(c);
    t.cor = "#eeeeee";
    l.camadas.unshift({ id: "f99", tipo: "forma", forma: "retangulo", x: 0, y: 0, w: 1, h: 1, rotacao: 0, opacidade: 1, travada: false, cor: "#ffffff", raio: 0, borda: null, sombra: null });
    const r = garantirContraste(c, new Set([l.id]));
    expect(contrastRatio(titulo(r.cena).cor, "#ffffff")).toBeGreaterThanOrEqual(3);
  });
});

describe("item 20: 'troque a foto por uma minha num evento'", () => {
  const FOUNDER = "11111111-1111-4111-8111-111111111111";
  const EVENTO = "22222222-2222-4222-8222-222222222222";
  const comFoto = cenaDoModelo(post, cora.brand, "capa-gancho", undefined, `midia:${FOUNDER}`);
  const info = (pessoas: string, marcaOutra: string | null = null): InfoMidiaAjuste => ({ largura: 1200, altura: 900, rosto: null, foco: { x: 0.5, y: 0.5 }, pessoas, marca: marcaOutra });
  const infoMidia = async (id: string) => (id === FOUNDER ? info("founder") : id === EVENTO ? info("publico", "NOZ") : null);
  const midias = [{ id: EVENTO, descricao: "Palestra num evento com banner", pessoas: "publico", serve: ["evento"], marca: "NOZ" }];

  it("troca (mesmo com o id da camada errado) e avisa da marca e de que a foto não está marcada como sua", async () => {
    const llm = modelo(ok([{ op: "trocar_imagem", lamina: "l1", camada: "i99", midia_id: EVENTO }], ["Troquei a foto da capa"]));
    const r = await ajustarCena(comFoto, 0, "Troque a foto da capa por uma minha num evento", { llm, marca, midias, infoMidia });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const srcs = JSON.stringify(r.cena.laminas[0]);
    expect(srcs).toContain(`midia:${EVENTO}`);
    expect(r.mudancas.join(" ")).toContain("marca NOZ");
    expect(r.mudancas.join(" ")).toContain("não está marcada como sua");
    // A lista de fotos que o modelo vê diz para que serve e a marca.
    expect(llm.gerar.mock.calls[0][1]).toContain("serve para: evento; aparece a marca NOZ");
  });

  it("sem foto que sirva: diz o que não achou e oferece enviar, nunca a pergunta genérica", async () => {
    const llm = modelo(ok([{ op: "trocar_imagem", lamina: "l1", camada: "fundo", midia_id: "33333333-3333-4333-8333-333333333333" }]));
    const r = await ajustarCena(comFoto, 0, "Troque a foto da capa por uma minha num evento", { llm, marca, midias, infoMidia });
    expect(r).toMatchObject({ status: "pergunta" });
    if (r.status !== "pergunta") return;
    expect(r.pergunta).toContain("painel Fotos");
    expect(r.pergunta).not.toContain("Não achei na arte o que mudar");
  });

  it("foto da equipe continua barrada no lugar da foto do founder, com oferta de enviar", async () => {
    const equipe = async (id: string) => (id === FOUNDER ? info("founder") : info("equipe"));
    const llm = modelo(ok([{ op: "trocar_imagem", lamina: "l1", camada: "fundo", midia_id: EVENTO }]));
    const r = await ajustarCena(comFoto, 0, "Troque a foto da capa por uma minha num evento", { llm, marca, midias, infoMidia: equipe });
    expect(r).toMatchObject({ status: "pergunta" });
    if (r.status === "pergunta") expect(r.pergunta).toContain("painel Fotos");
  });
});

const postTexto = (id: string, gancho: string, legenda = "Uma legenda com corpo de verdade, sem nenhum problema aqui.", extra: Partial<PostGerado> = {}): PostGerado =>
  ({ id, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho, slides: [{ titulo: gancho, texto: "Texto do slide." }], legendas: { instagram: legenda, linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "x", por_que: "", ...extra }) as PostGerado;

describe("item 25: 'não é X, é Y' é reescrito, não só sinalizado", () => {
  it("o que o modelo rápido não corrigiu no trecho volta ao modelo de reserva, com o post e a frase exata", async () => {
    const sujo = postTexto("a", "Simplificar não é fazer menos, é fazer o que importa");
    // O rápido só troca a vírgula por ponto: o tique continua, a troca não entra.
    const rapido = modelo(JSON.stringify({ trechos: [{ id: "0|0", texto: "Simplificar não é fazer menos. É fazer o que importa" }] }));
    const reserva = modelo(JSON.stringify({ posts: [{ id: "a", gancho: "Simplificar é fazer o que importa", slides: [{ titulo: "Simplificar é fazer o que importa", texto: "Texto do slide." }] }] }));
    const r = await corrigirTiques([sujo], rapido, { reserva });
    expect(r).toMatchObject({ reprovados: 1, corrigidos: 1 });
    expect(r.posts[0].gancho).toBe("Simplificar é fazer o que importa");
    expect(r.posts[0].precisa_revisao).toBeUndefined();
    expect(rapido.gerar).toHaveBeenCalledTimes(1);
    expect(reserva.gerar.mock.calls[0][1]).toContain("Simplificar não é fazer menos, é fazer o que importa");
  });
});

describe("item 26: aviso ao founder sem jargão", () => {
  it("o aviso de revisão fala português simples", async () => {
    const sujo = postTexto("a", "Não é sorte, é método", "Legenda com — travessão e muito texto para ter corpo aqui.");
    expect(avisosDoPost(sujo)).toEqual(expect.arrayContaining(['frase no formato "não é isso, é aquilo" no gancho', "travessão na legenda do Instagram"]));
    const r = await corrigirTiques([sujo], null);
    const aviso = r.posts[0].precisa_revisao![0];
    expect(aviso).not.toMatch(/legenda instagram|X, é Y|troque por/);
  });

  it("nome técnico e o CONTEXTO viram palavras do founder", () => {
    expect(humanizarCampos("O CONTEXTO não detalha o prazo")).toBe("O que você me passou não detalha o prazo");
    expect(humanizarCampos("Falta o número no CONTEXTO")).toBe("Falta o número no que você me passou");
    expect(humanizarCampos("Confira o dado no legenda instagram")).toBe("Confira o dado na legenda do Instagram");
    expect(humanizarCampos("Revise slides_ou_arte e chamada_final")).toBe("Revise os slides e a chamada final");
    expect(humanizarCampos("Veja campo_novo_qualquer")).toBe("Veja campo novo qualquer");
    expect(humanizarCampos("Siga @joao_silva em site.com/meu_post")).toBe("Siga @joao_silva em site.com/meu_post");
  });
});

describe("item 24: pauta nova não repete ganchos das anteriores", () => {
  const anteriores = ["Simplificar não é fazer menos", "Reparei num padrão estranho", "Ninguém quer saber se seu produto é completo"];

  it("gancho igual, com o mesmo começo ou quase igual volta para ser reescrito", () => {
    expect(ganchoRepetido("Reparei num padrão estranho nos clientes", anteriores)).toBe("Reparei num padrão estranho");
    expect(ganchoRepetido("Ninguém quer saber se o seu produto é completo", anteriores)).toBe("Ninguém quer saber se seu produto é completo");
    expect(ganchoRepetido("Três perguntas antes de contratar", anteriores)).toBeNull();
    const t = tiquesDoPost(postTexto("a", "Reparei num padrão estranho nos clientes"), { ganchosAnteriores: anteriores });
    expect(t.join(" ")).toContain("pauta anterior");
  });

  it("os ganchos das últimas pautas vão para o motor", () => {
    const ctx = montarContexto(cora.brand, null, { aprendizado: { regras: [], exemplos: [], temas_a_evitar: [], ganchos_recentes: anteriores, assinatura: "" } });
    expect(ctx.ganchos_ja_usados).toEqual(anteriores);
  });
});

describe("item 29: uma história por post e sem repetir as das últimas pautas", () => {
  const item = (id: string, texto: string, extra: Record<string, unknown> = {}) =>
    ({ id, perfil: "founder" as const, tipo: "historia" as const, texto, fonte: "entrevista" as const, usado_em_posts: 0, similaridade: 0.8, ...extra });
  const itens = [
    item("a", "Quase lancei um protocolo pra qualquer problema de saúde"),
    item("b", "Se eu tentasse resolver a saúde de todo mundo, não resolveria a de ninguém"),
    item("c", "A primeira cliente chorou quando entendeu o que era a menopausa"),
    item("d", "Toda semana aparece uma tendência prometendo simplificar a rotina"),
    item("e", "Recusei um investidor que queria virar farmácia"),
  ];

  it("o Haiku junta a mesma história com outras palavras; a comparação de palavras soma", async () => {
    const llm = { nome: "x", gerar: vi.fn(async () => JSON.stringify({ grupos: [["a", "b", "zz"]] })) } as unknown as LLM;
    const grupos = await gruposDoModelo(itens, llm);
    expect(grupos).toEqual([["a", "b"]]);
    expect(gruposPorPalavras([item("x", "Recusei um investidor que queria virar farmácia de manipulação"), item("y", "O investidor queria virar farmácia e eu recusei")])).toEqual([["x", "y"]]);
    const chaves = chavesDeHistoria(itens, grupos!);
    expect(chaves.get("a")).toBe(chaves.get("b"));
    expect(new Set(chaves.values()).size).toBe(4);
  });

  it("a pauta reparte histórias: dois itens da mesma história nunca vão a dois posts; as das últimas pautas ficam por último", async () => {
    const memoria = { itens: itens.map((i) => ({ ...i, historia: i.id === "b" ? "h1" : i.id === "a" ? "h1" : `h-${i.id}` })), estilo: {} };
    const ctx = montarContexto(cora.brand, { perfil_alvo: "founder" } as never, {
      memoria, aprendizado: { regras: [], exemplos: [], temas_a_evitar: [], memoria_recente: ["c"], assinatura: "" },
    });
    // A história usada numa pauta recente vai para o fim da fila e sai marcada.
    expect(ctx.memoria_founder!.at(-1)).toMatchObject({ id: "c", usada_em_pauta_recente: true });
    const pauta = pautaDoLote(ctx, 6);
    const donos = new Map<string, number>();
    pauta.forEach((p, i) => p.memoria.forEach((m) => {
      const h = ctx.memoria_founder!.find((x) => x.id === m.id)!.historia!;
      expect(donos.get(h) ?? i).toBe(i);
      donos.set(h, i);
    }));
    const comRecente = pauta.findIndex((p) => p.memoria.some((m) => m.id === "c"));
    if (comRecente >= 0) expect(pedidoDoPost(pauta, comRecente)).toContain('"angulo_novo"');
    expect(pedidoDoPost(pauta, 0)).toContain("nem reconte, com outras palavras, a história deles");
  });

  it("abertura repetida compara as duas primeiras palavras", async () => {
    const r = repetidasNoLote([
      postTexto("p5", "Toda semana aparece uma tendência prometendo simplificar a rotina"),
      postTexto("p6", "Toda semana vejo um vídeo novo prometendo resolver a menopausa"),
    ]);
    expect(r.get("p6")!.join(" ")).toContain('"toda semana"');
    expect(r.has("p5")).toBe(false);
  });
});

describe("item 30: tendência de outro nicho e abertura repetida entre pautas", () => {
  const publico = "Mulheres de 45 a 60 anos na menopausa que buscam alívio natural";

  it("gancho de tendência sem o público na primeira frase volta para ser reescrito", async () => {
    const termos = termosDoPublico(publico);
    expect(termos).toEqual(expect.arrayContaining(["mulhe", "menop"]));
    expect(ganchoNomeiaPublico("Toda semana um ativo novo promete resolver a pele. Eu escolhi resolver uma coisa só.", termos)).toBe(false);
    expect(ganchoNomeiaPublico("Na menopausa, skincare de dez passos não resolve o calor.", termos)).toBe(true);
    const tendencia = { posts: ["p6"], publico };
    expect(tiquesDoPost({ ...postTexto("p6", "Toda semana um ativo novo promete resolver a pele."), id: "p6" } as PostGerado & { id: string }, { tendencia }).join(" ")).toContain("nomeie o público ou a dor");
    // Post fora do tema em alta não é cobrado.
    expect(tiquesDoPost({ ...postTexto("p1", "O frio derruba nossas vendas."), id: "p1" } as PostGerado & { id: string }, { tendencia })).toEqual([]);
  });

  it("abertura igual a um gancho das 2 últimas pautas volta para ser reescrita, e vai ao motor", async () => {
    const anteriores = [aberturaDoGancho("Toda semana aparece uma tendência nova")];
    expect(anteriores).toEqual(["toda semana"]);
    expect(tiquesDoPost(postTexto("p6", "Toda semana um ativo novo promete resolver a pele."), { aberturasAnteriores: anteriores }).join(" ")).toContain('abre com "toda semana"');
    expect(tiquesDoPost(postTexto("p6", "Na menopausa, toda semana aparece um atalho."), { aberturasAnteriores: anteriores })).toEqual([]);
    const ctx = montarContexto(cora.brand, null, { aprendizado: { regras: [], exemplos: [], temas_a_evitar: [], aberturas_recentes: anteriores, assinatura: "" } });
    expect(ctx.aberturas_a_evitar).toEqual(["toda semana"]);
  });
});

describe("item 31: enquadrar que não muda nada é dito ao founder", () => {
  const FOUNDER = "11111111-1111-4111-8111-111111111111";
  const comFoto = cenaDoModelo(post, cora.brand, "capa-gancho", undefined, `midia:${FOUNDER}`);
  const foto = comFoto.laminas[0].camadas.find((x) => x.tipo === "imagem")!;
  // O rosto já está onde o recorte o põe: o foco calculado é o mesmo que a cena já tem.
  const infoMidia = async (): Promise<InfoMidiaAjuste> => ({ largura: 1080, altura: 1080, rosto: null, foco: { x: 0.5, y: 0.5 }, pessoas: "founder" });

  it("sem mudança: diz que já está no rosto e oferece aproximar, em vez de 'ajustei'", async () => {
    const semRosto = structuredClone(comFoto);
    (semRosto.laminas[0].camadas.find((x) => x.id === foto.id) as { foco: { x: number; y: number } }).foco = { x: 0.5, y: 0.5 };
    const llm = modelo(ok([{ op: "enquadrar", lamina: "l1", camada: foto.id, modo: "centro" }], ["Ajustei o enquadramento"]));
    const r = await ajustarCena(semRosto, 0, "Mostre o rosto na foto da capa", { llm, marca, midias: [], infoMidia });
    expect(r).toMatchObject({ status: "pergunta" });
    if (r.status === "pergunta") expect(r.pergunta).toContain("já está enquadrada no rosto");
  });

  it("com outra mudança junto, a frase do enquadramento vira o que aconteceu", async () => {
    const semRosto = structuredClone(comFoto);
    (semRosto.laminas[0].camadas.find((x) => x.id === foto.id) as { foco: { x: number; y: number } }).foco = { x: 0.5, y: 0.5 };
    const t = titulo(semRosto);
    const llm = modelo(ok([
      { op: "enquadrar", lamina: "l1", camada: foto.id, modo: "centro" },
      { op: "estilo_texto", lamina: "l1", camada: t.id, cor: "#111111" },
    ], ["Ajustei o enquadramento", "Título escuro"]));
    const r = await ajustarCena(semRosto, 0, "Mostre o rosto e escureça o título", { llm, marca, midias: [], infoMidia });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.mudancas).not.toContain("Ajustei o enquadramento");
    expect(r.mudancas.join(" ")).toContain("já estava enquadrada no rosto");
  });
});

describe("zoom: aproximar a foto até onde a resolução deixa", () => {
  const FOUNDER = "11111111-1111-4111-8111-111111111111";
  const comFoto = cenaDoModelo(post, cora.brand, "capa-gancho", undefined, `midia:${FOUNDER}`);
  const foto = () => comFoto.laminas[0].camadas.find((x) => x.tipo === "imagem")!;
  // Foto grande com o rosto pequeno no meio: dá para aproximar bastante.
  const grande = async (): Promise<InfoMidiaAjuste> => ({ largura: 3000, altura: 3000, rosto: { x: 0.45, y: 0.3, w: 0.1, h: 0.12 }, foco: { x: 0.5, y: 0.36 }, pessoas: "founder" });

  it("'mostre mais o rosto' vira enquadrar no rosto com zoom, e o rosto continua inteiro", async () => {
    const llm = modelo(ok([{ op: "enquadrar", lamina: "l1", camada: foto().id, modo: "rosto" }], ["Aproximei o rosto"]));
    const r = await ajustarCena(comFoto, 0, "Mostre mais o rosto na foto da capa", { llm, marca, midias: [], infoMidia: grande });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const nova = r.cena.laminas[0].camadas.find((x) => x.id === foto().id) as { zoom?: number; foco: { x: number; y: number } };
    expect(nova.zoom).toBeGreaterThan(1.3);
    expect(nova.foco).toEqual(focoComZoom({ w: 3000, h: 3000 }, await grande(), { w: foto().w * 1080, h: foto().h * 1350 }, nova.zoom!));
    expect(nova.zoom).toBeLessThanOrEqual(zoomMaximo({ w: 3000, h: 3000 }, { w: foto().w * 1080, h: foto().h * 1350 }));
  });

  it("foto pequena: não aproxima além da resolução e diz o limite, oferecendo outra foto", async () => {
    const pequena = async (): Promise<InfoMidiaAjuste> => ({ largura: 600, altura: 600, rosto: { x: 0.45, y: 0.3, w: 0.1, h: 0.12 }, foco: { x: 0.5, y: 0.36 }, pessoas: "founder" });
    const ja = structuredClone(comFoto);
    const f = ja.laminas[0].camadas.find((x) => x.id === foto().id) as { foco: { x: number; y: number } };
    f.foco = focoComZoom({ w: 600, h: 600 }, await pequena(), { w: foto().w * 1080, h: foto().h * 1350 }, 1);
    const llm = modelo(ok([{ op: "enquadrar", lamina: "l1", camada: foto().id, modo: "rosto", aproximar: true }], ["Aproximei"]));
    const r = await ajustarCena(ja, 0, "Aproxime mais", { llm, marca, midias: [], infoMidia: pequena });
    expect(r).toMatchObject({ status: "pergunta" });
    if (r.status === "pergunta") expect(r.pergunta).toMatch(/resolução|cortaria o rosto/);
  });

  it("desenha igual no DOM e no Satori: caixa aproximada, sem borda vazia", async () => {
    const c = structuredClone(comFoto);
    const f = c.laminas[0].camadas.find((x) => x.id === foto().id) as { zoom?: number; foco: { x: number; y: number } };
    f.zoom = 2;
    f.foco = { x: 0.25, y: 0.5 };
    const html = renderToStaticMarkup(LaminaCena({ cena: c, lamina: 0, largura: 540, marca: { nome: "Cora", handle: "@cora", logo: null }, resolverMidia: () => "https://exemplo.com/f.jpg" }));
    const w = foto().w * 540;
    // A imagem tem o dobro da caixa e começa deslocada pelo foco (25% do que sobra), dentro de uma caixa que corta.
    const img = html.match(/<img[^>]*src="https:\/\/exemplo.com\/f.jpg"[^>]*>/)![0];
    expect(Number(img.match(/width="([\d.]+)"/)![1])).toBeCloseTo(w * 2, 1);
    expect(Number(img.match(/left:(-[\d.]+)px/)![1])).toBeCloseTo(-w * 0.25, 1);
    expect(html).toMatch(/overflow:hidden/);
  });
});

describe("laminaComFoto: foto numa lâmina sem espaço de foto", () => {
  it("retrato: foto na metade de cima e o conteúdo abaixo dela, sem sobrepor, com a barra no lugar", async () => {
    const src = "midia:11111111-1111-4111-8111-111111111111";
    const r = laminaComFoto(cena, 0, src);
    const l = r.laminas[0];
    const foto = l.camadas.find((c) => c.tipo === "imagem" && c.src === src)!;
    expect(foto).toMatchObject({ x: 0, y: 0, w: 1, h: 0.5 });
    const conteudo = l.camadas.filter((c) => (c.tipo === "texto" || (c.tipo === "bloco" && c.bloco !== "progresso")));
    for (const c of conteudo) expect(c.y).toBeGreaterThanOrEqual(0.5);
    const barra = progresso(r);
    expect(barra.y).toBe(progresso(cena).y);
    const t = textos(r).sort((a, b) => a.y - b.y);
    for (let i = 1; i < t.length; i++) expect(t[i].y).toBeGreaterThanOrEqual(t[i - 1].y + alturaDaCaixa(t[i - 1], r) - 0.001);
    expect(t.at(-1)!.y + alturaDaCaixa(t.at(-1)!, r)).toBeLessThanOrEqual(barra.y + 0.002);
    // A cena de entrada não muda; lâmina que já tem foto só troca a foto.
    expect(cena.laminas[0].camadas.some((c) => c.tipo === "imagem")).toBe(false);
    const outra = laminaComFoto(r, 0, "midia:22222222-2222-4222-8222-222222222222");
    expect(outra.laminas[0].camadas.filter((c) => c.tipo === "imagem")).toHaveLength(1);
  });

  it("paisagem: foto na coluna da esquerda e o conteúdo à direita", async () => {
    const larga = cenaDoModelo(post, cora.brand, "capa-gancho", "linkedin");
    const r = laminaComFoto(larga, 0, "https://exemplo.com/f.jpg");
    const l = r.laminas[0];
    expect(l.camadas.find((c) => c.tipo === "imagem")).toMatchObject({ x: 0, w: 0.44, h: 1 });
    for (const c of l.camadas.filter((x) => x.tipo === "texto")) expect(c.x).toBeGreaterThan(0.44);
  });
});

describe("reauditoria A10, N3 e N4: texto do motor na tela", () => {
  it("sem grátis, gratuito, free e de graça", async () => {
    expect(semGratuito("App gratuito brasileiro para clínicas")).toBe("App brasileiro para clínicas");
    expect(semGratuito("O teste é grátis por 7 dias.")).toBe("O teste é sem custo por 7 dias.");
    expect(semGratuito("Plano free e aula de graça, gratuitamente.")).toBe("Plano e aula.");
    expect(semGratuito("Freelancer e freezer ficam")).toBe("Freelancer e freezer ficam");
  });

  it("o founder vira você, e CONTEXTO some", () => {
    expect(humanizarCampos("Confirme com o founder os detalhes reais da vaga.")).toBe("Confirme os detalhes reais da vaga.");
    expect(humanizarCampos("O founder precisa gravar a resposta.")).toBe("Você precisa gravar a resposta.");
    expect(humanizarCampos("Pergunte ao founder se o número está certo; o CONTEXTO não detalha.")).toBe("Pergunte a você se o número está certo; o que você me passou não detalha.");
  });

  it("o Resumo do onboarding sai sem gratuito e sem 'o founder'", async () => {
    const r = await entenderEmpresa({ brand: cora.brand, founder: {}, materiais: [] } as never, {
      nome: "x",
      gerar: async () => JSON.stringify({ negocio: "App gratuito brasileiro de cobrança.", segmento: "Fintech", publico: "PJ", nicho: "fintech", evidencias: [], duvidas: ["O founder atende sozinho?"], fonte: "ia" }),
    });
    expect(r.negocio).toBe("App brasileiro de cobrança.");
    expect(r.duvidas).toEqual(["Você atende sozinho?"]);
  });
});

describe("A10/N3 ao ler a pauta guardada", () => {
  it("humanizarAnalise limpa o texto do motor sem mexer no texto dos posts", () => {
    const base = structuredClone(DEMOS[0]) as unknown as Analise;
    const velha = {
      ...base,
      avisos: ["Confirme com o founder os detalhes reais da vaga."],
      pilares: [{ nome: "Bastidor do founder", descricao: "App gratuito para clínicas." }],
      posts: base.posts.map((p, i) => (i === 0
        ? { ...p, gancho: "Nosso teste é grátis", precisa_revisao: ["O CONTEXTO não detalha o prazo."], padrao_referencia: { nome: "Bastidor do founder + História pessoal", fonte_url: "" } }
        : p)),
    } as Analise;
    const limpa = humanizarAnalise(velha);
    expect(limpa.avisos).toEqual(["Confirme os detalhes reais da vaga."]);
    expect(limpa.pilares[0]).toEqual({ nome: "Bastidores", descricao: "App para clínicas." });
    const p0 = limpa.posts[0] as PostGerado & { precisa_revisao?: string[]; padrao_referencia?: { nome: string } };
    expect(p0.precisa_revisao).toEqual(["O que você me passou não detalha o prazo."]);
    expect(p0.padrao_referencia?.nome).toBe("Bastidores + História pessoal");
    // O texto do post é do founder: fica como está.
    expect(p0.gancho).toBe("Nosso teste é grátis");
    // Não regrava: a entrada não muda.
    expect(velha.avisos).toEqual(["Confirme com o founder os detalhes reais da vaga."]);
    expect(humanizarCampos("A história do founder e os bastidores do founder")).toBe("A sua história e os seus bastidores");
  });
});
