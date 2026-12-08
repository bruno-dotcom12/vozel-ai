// Rodada 14, frente IMAGEM: a imagem pelo DNA do viral (src/lib/imagem/dna.ts e criarImagensDoPost).
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { LLM } from "@/lib/llm";
import { ErroImagem, configImagemDna, criarImagensDoPost, hashLaminaDna, type EntradaImagens } from "@/lib/imagem";
import { SISTEMA_CONFERIR, SISTEMA_CONFERIR_COM_GENTE, conferirImagem } from "@/lib/imagem/conferir";
import { CAMINHO_RADAR } from "@/lib/imagem/armazenamento";
import {
  caminhoConfirmado,
  caminhoDaLaminaViral,
  cenaPorRegra,
  descricaoSegura,
  luzDaDescricao,
  semNomes,
  lerCenas,
  maxInternas,
  montarPedidoCenas,
  montarPromptDna,
  planejarImagens,
  referenciaPermitida,
  tamanhoDaLamina,
  type ItemPlano,
  type PostDoPlano,
} from "@/lib/imagem/dna";
import { fotosDoFounder } from "@/lib/imagem/gente";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";

// ---------------------------------------------------------------- DNA de teste

function lamina(n: number, imagem: Partial<LaminaDna["imagem"]>, extra: Partial<LaminaDna> = {}): LaminaDna {
  return {
    n,
    papel: n === 1 ? "capa" : "miolo",
    composicao: "texto-sobre-foto",
    texto: { posicao: "base", alinhamento: "centro", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
    imagem: { tipo: "produto", quem: "ninguem", enquadramento: "detalhe", ocupa: "cheia", descricao: "frasco sobre cajus, luz quente", ...imagem },
    proporcao: "mais-imagem",
    funcao: "mostra o produto",
    texto_visivel: "",
    ...extra,
  };
}

function dna(laminas: LaminaDna[]): DnaVisual {
  return {
    versao: 1,
    quadro: "4:5",
    identidade: {
      cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null },
      tom_fundo: "foto",
      cores_fortes: 2,
      fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" },
      fonte_corpo: { estilo: "sans-grotesca", peso: "regular" },
      textura: "foto",
    },
    moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
    motivo_recorrente: null,
    laminas,
    ritmo: "fotos cheias",
    exige: [],
  };
}

/**
 * R15: no máximo metade das lâminas do carrossel ganha IA (tetoDoCarrossel). Os posts de exemplo somam lâminas sem
 * imagem para a metade cobrir as que pedem, sem mudar os índices delas. R16 (opção A): a lâmina só de texto da cena
 * ganha foto; o enchimento é de lista, que fica no desenho dela.
 */
const comTexto = (ls: LaminaDna[]) => [...ls, ...ls.map((_, k) => lamina(ls.length + k + 1, { tipo: "nenhuma" }, { composicao: "lista" }))];

const capaFixa = { layout: "foto-cheia", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "nenhum", fundo: "foto", elementos: [], palavras: 8 };

function post(laminas: LaminaDna[], extra: Partial<PostDoPlano> = {}, nSlides = laminas.length): PostDoPlano & EntradaImagens["post"] {
  return {
    id: "p1",
    gancho: "Quem plantou a erva que você toma?",
    slides: Array.from({ length: nSlides }, (_, k) => ({ titulo: `Lâmina ${k + 1}`, texto: `texto ${k + 1}` })),
    formato: "carrossel",
    rede_principal: "instagram",
    template: "capa-gancho",
    viral_origem: { id: "18006436280996532", nicho: "fotografia", capa: capaFixa, dna: dna(laminas) } as never,
    ...extra,
  } as never;
}

const marca = { nome: "Erva & Cuia", dominio: "ervaecuia.com.br", paleta: { primaria: "#2F4A2B", secundaria: "#C8A24A", destaque: "#F3EBDD", fundo: "#f7f6f2", texto: "#16130f" } };
const FOTO1 = "midia:00000000-0000-4000-8000-000000000001";
const FOTO2 = "midia:00000000-0000-4000-8000-000000000002";
const gerar = (p: ReturnType<typeof planejarImagens>) => p!.itens.filter((x): x is Extract<ItemPlano, { fonte: "gerar" }> => x.fonte === "gerar");


/**
 * R15C (decisão do Bruno: imagem sempre na capa): a capa de prova não mostra a prova por IA. Ou fica sem foto, ou ganha
 * o LUGAR sem ninguém (pedindo a foto real ao founder); nunca o cliente, o resultado ou o bastidor desenhados.
 */
function expectSemIADaProva(item: ItemPlano) {
  if (item.fonte === "sem-foto") return;
  expect(item).toMatchObject({ fonte: "gerar", gente: "nenhuma", referencia: false });
  expect((item as { motivo: string }).motivo).toMatch(/o lugar, sem ninguém/);
}

// ---------------------------------------------------------------- plano

describe("planejarImagens", () => {
  it("sem DNA ou com template sem DNA: null (vale a capa de sempre)", () => {
    expect(planejarImagens({ ...post([lamina(1, {})]), viral_origem: undefined })).toBeNull();
    expect(planejarImagens(post([lamina(1, {})], { template: "lista" }))).toBeNull();
  });

  it("capa sempre e até o teto de internas, as que mais ocupam primeiro", () => {
    const ls = [lamina(1, {}), lamina(2, { ocupa: "terco" }), lamina(3, { ocupa: "cheia" }), lamina(4, { ocupa: "metade" }), lamina(5, { ocupa: "cheia" }), lamina(6, { ocupa: "pequena" }, { papel: "fecho" })];
    const p = planejarImagens(post(ls), {}, 3)!;
    // R15C (decisão do Bruno: alta chance de imagem em todas as lâminas): o teto é o de internas (3 aqui), não mais a
    // metade do carrossel; a capa e as três internas que mais ocupam.
    expect(gerar(p).map((x) => x.i)).toEqual([0, 2, 3, 4]);
    const acima = p.itens.filter((x) => x.fonte === "sem-foto").map((x) => x.i);
    expect(acima).toEqual([1, 5]);
    expect(gerar(planejarImagens(post(comTexto(ls)), {}, 3)!).map((x) => x.i)).toEqual([0, 2, 3, 4]);
    expect(planejarImagens(post(ls), {}, 0)!.itens.filter((x) => x.fonte === "gerar").map((x) => x.i)).toEqual([0]);
  });

  it("print e gráfico ficam com a arte; a lâmina só de texto da cena ganha foto (R16, opção A), a lista não", () => {
    const ls = [lamina(1, {}), lamina(2, { tipo: "nenhuma" }, { composicao: "so-texto" }), lamina(3, { tipo: "print" }, { composicao: "foto-topo-texto-base" }), lamina(4, { tipo: "grafico" }, { composicao: "ilustracao-com-texto" })];
    const p = planejarImagens(post(ls))!;
    expect(p.itens.map((x) => [x.i, x.fonte])).toEqual([[0, "gerar"], [1, "gerar"], [2, "sem-foto"], [3, "sem-foto"]]);
    const comLista = [lamina(1, {}), lamina(2, { tipo: "nenhuma" }, { composicao: "lista" }), lamina(3, { tipo: "nenhuma" }, { composicao: "so-texto" })];
    expect(planejarImagens(post(comLista))!.itens.map((x) => [x.i, x.fonte])).toEqual([[0, "gerar"]]);
  });

  it("perfil do founder no automático: o criador vira a FOTO REAL do founder, uma por lâmina, sem repetir", () => {
    const ls = [lamina(1, { tipo: "pessoa", quem: "criador", enquadramento: "meio-corpo" }), lamina(2, { tipo: "pessoa", quem: "criador" }), lamina(3, { tipo: "pessoa", quem: "criador" })];
    const p = planejarImagens(post(ls, { trilho: "founder" }), { fotosFounder: [{ src: FOTO1 }, { src: FOTO2 }] })!;
    expect(p.itens[0]).toMatchObject({ fonte: "founder", src: FOTO1 });
    expect(p.itens[1]).toMatchObject({ fonte: "founder", src: FOTO2 });
    // Sem mais fotos: nada de rosto inventado no lugar do founder.
    expect(p.itens[2]).toMatchObject({ fonte: "gerar", gente: "sem-rosto", referencia: false });
    expect(p.pedirFoto).toBe(true);
  });

  it("perfil da empresa no automático: gente anônima com rosto (R15C, pedido-pessoas), nunca com a imagem do viral de referência", () => {
    const p = planejarImagens(post([lamina(1, { tipo: "pessoa", quem: "criador" })], { trilho: "empresa" }), { fotosFounder: [{ src: FOTO1 }] })!;
    expect(p.itens[0]).toMatchObject({ fonte: "gerar", gente: "generica", referencia: false });
  });

  it("as escolhas da conta: eu, pessoas genéricas, só objetos", () => {
    const ls = [lamina(1, { tipo: "pessoa", quem: "pessoa-generica" })];
    expect(planejarImagens(post(ls, { trilho: "empresa" }), { preferencia: "eu", fotosFounder: [{ src: FOTO1 }] })!.itens[0]).toMatchObject({ fonte: "founder", src: FOTO1 });
    expect(planejarImagens(post(ls, { trilho: "founder" }), { preferencia: "pessoas", fotosFounder: [{ src: FOTO1 }] })!.itens[0]).toMatchObject({ fonte: "gerar", gente: "generica" });
    expect(planejarImagens(post(ls, { trilho: "founder" }), { preferencia: "objetos", fotosFounder: [{ src: FOTO1 }] })!.itens[0]).toMatchObject({ fonte: "gerar", gente: "nenhuma" });
    const semFoto = planejarImagens(post(ls, { trilho: "empresa" }), { preferencia: "eu" })!;
    expect(semFoto.itens[0]).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
    expect(semFoto.pedirFoto).toBe(true);
  });

  it("IA nunca como prova: cliente, resultado, antes e depois e posts de caso ou bastidor", () => {
    const cliente = lamina(1, { tipo: "pessoa", quem: "cliente" });
    expectSemIADaProva(planejarImagens(post([cliente], { trilho: "empresa" }))!.itens[0]);
    const resultado = lamina(1, { tipo: "produto" }, { funcao: "mostra o resultado depois de 30 dias" });
    expectSemIADaProva(planejarImagens(post([resultado]))!.itens[0]);
    const gente = lamina(1, { tipo: "pessoa", quem: "pessoa-generica" });
    // Em post de caso, gente só SEM ROSTO (mãos, de costas): ninguém identificável no lugar da pessoa real.
    expect(planejarImagens(post([gente], { trilho: "empresa", tipo_pauta: "caso" }))!.itens[0]).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "pessoa", quem: "cliente" })], { trilho: "empresa", tipo_pauta: "caso" }))!.itens[0]);
    // A foto criada com IA (aprovada pelo founder) não entra em caso, prova ou bastidor; a real entra.
    const fundador = lamina(1, { tipo: "pessoa", quem: "criador" });
    const p = planejarImagens(post([fundador], { trilho: "founder", tipo_pauta: "caso" }), { fotosFounder: [{ src: FOTO1, gerada_ia: true }, { src: FOTO2 }] })!;
    expect(p.itens[0]).toMatchObject({ fonte: "founder", src: FOTO2 });
  });

  it("R15C: a capa da prova com DNA nunca fica vazia: foto real do founder ou o lugar sem ninguém, pedindo a foto", () => {
    const cliente = lamina(1, { tipo: "pessoa", quem: "cliente" });
    const semFoto = planejarImagens(post([cliente], { trilho: "empresa", tipo_pauta: "prova" }))!;
    expect(semFoto.itens[0]).toMatchObject({ fonte: "gerar", gente: "nenhuma", referencia: false });
    expect(semFoto.itens[0].lamina.imagem).toMatchObject({ tipo: "lugar", quem: "ninguem" });
    expect(semFoto.pedirFoto).toBe(true);
    // Com foto real do founder (a criada com IA não serve), ela vai na capa de resultado; na do cliente, nunca (prova falsa).
    const resultado = lamina(1, { tipo: "produto" }, { funcao: "mostra o resultado depois de 30 dias" });
    const comFoto = planejarImagens(post([resultado], { trilho: "founder", tipo_pauta: "prova" }), { fotosFounder: [{ src: FOTO1, gerada_ia: true }, { src: FOTO2 }] })!;
    expect(comFoto.itens[0]).toMatchObject({ fonte: "founder", src: FOTO2 });
    expect(planejarImagens(post([cliente], { trilho: "founder", tipo_pauta: "prova" }), { fotosFounder: [{ src: FOTO2 }] })!.itens[0]).toMatchObject({ fonte: "gerar", gente: "nenhuma" });
    // As lâminas do meio da prova seguem sem IA.
    const meio = planejarImagens(post([lamina(1, { tipo: "lugar" }), lamina(2, { tipo: "pessoa", quem: "cliente" })], { tipo_pauta: "prova" }))!;
    expect(meio.itens.find((x) => x.i === 1)).toMatchObject({ fonte: "sem-foto" });
  });

  it("IA nunca como prova, fora das lâminas com gente também (casos da auditoria)", () => {
    // Bastidor sem ninguém (mãos/ambiente de trabalho): nunca gerado.
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "bastidor", quem: "ninguem", enquadramento: "maos" })]))!.itens[0]);
    // Post de caso pode ganhar objeto ou lugar gerados (sem pessoa nem resultado); gente do caso, só real.
    expect(planejarImagens(post([lamina(1, { tipo: "objeto" })], { tipo_pauta: "caso" }))!.itens[0]).toMatchObject({ fonte: "gerar" });
    expect(planejarImagens(post([lamina(1, { tipo: "pessoa", quem: "pessoa-generica", enquadramento: "meio-corpo" })], { tipo_pauta: "caso" }))!.itens[0]).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
    // Pauta de prova ou bastidor: nem objeto nem lugar saem gerados.
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "lugar" })], { template: "bastidor" }))!.itens[0]);
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "lugar" })], { tipo_pauta: "prova" }))!.itens[0]);
    // O template salvo era bastidor ou antes e depois e a tela trocou para capa-gancho: segue prova.
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "objeto" })], { template_salvo: "bastidor" }))!.itens[0]);
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "objeto" })], { template_salvo: "antes-depois" }))!.itens[0]);
    // Lugar, objeto ou documento numa lâmina de resultado, de antes e depois ou de cliente.
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "lugar" }, { funcao: "mostra o resultado da obra" })]))!.itens[0]);
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "documento", descricao: "contrato assinado pelo cliente" })]))!.itens[0]);
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "objeto" }, { funcao: "antes e depois da reforma" })]))!.itens[0]);
    // "depois" sozinho não é prova.
    expect(planejarImagens(post([lamina(1, { tipo: "objeto" }, { funcao: "mostra o que fazer depois do treino" })]))!.itens[0]).toMatchObject({ fonte: "gerar" });
    // Num post de caso, a lâmina do criador usa a foto REAL do founder; só com a criada por IA, sem foto (e pede a foto).
    const criador = lamina(1, { tipo: "pessoa", quem: "criador", enquadramento: "meio-corpo" });
    expect(planejarImagens(post([criador], { trilho: "founder", tipo_pauta: "caso" }), { fotosFounder: [{ src: FOTO1 }] })!.itens[0]).toMatchObject({ fonte: "founder", src: FOTO1 });
    const semFoto = planejarImagens(post([criador], { trilho: "founder", tipo_pauta: "caso" }), { fotosFounder: [{ src: FOTO1, gerada_ia: true }] })!;
    // Sem foto real: a cena sai sem rosto (mãos, de costas) e o founder recebe o pedido da foto.
    expect(semFoto.itens[0]).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
    expect(semFoto.pedirFoto).toBe(true);
    // A criada com IA não entra numa lâmina de resultado, mesmo em post de opinião.
    const resultado = lamina(1, { tipo: "pessoa", quem: "criador" }, { funcao: "mostra o resultado" });
    expect(planejarImagens(post([resultado], { trilho: "founder" }), { fotosFounder: [{ src: FOTO1, gerada_ia: true }, { src: FOTO2 }] })!.itens[0]).toMatchObject({ fonte: "founder", src: FOTO2 });
    // "Eu" nunca põe o founder no lugar do cliente.
    expectSemIADaProva(planejarImagens(post([lamina(1, { tipo: "pessoa", quem: "cliente" })]), { preferencia: "eu", fotosFounder: [{ src: FOTO1 }] })!.itens[0]);
  });

  it("referência só para tipo sem gente, quem = ninguém, enquadramento sem gente e descrição sem ninguém", () => {
    for (const tipo of ["objeto", "produto", "lugar", "documento", "ilustracao", "grafico"] as const) expect(referenciaPermitida(lamina(1, { tipo }))).toBe(true);
    expect(referenciaPermitida(lamina(1, { tipo: "pessoa", quem: "criador" }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "bastidor" }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "lugar", quem: "pessoa-generica" }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "produto", quem: "famoso" }))).toBe(false);
    // Personagem do viral não vai mais (decisão do maestro: só quem = ninguém).
    expect(referenciaPermitida(lamina(1, { tipo: "ilustracao", quem: "personagem" }))).toBe(false);
    // Os casos da auditoria: produto/objeto com mãos ou corpo de gente, mesmo com quem = ninguém.
    for (const enquadramento of ["maos", "meio-corpo", "close-rosto", "corpo-inteiro"] as const) expect(referenciaPermitida(lamina(1, { tipo: "produto", enquadramento }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "produto", enquadramento: null }))).toBe(true);
    expect(referenciaPermitida(lamina(1, { tipo: "produto", enquadramento: "plano-aberto" }))).toBe(true);
    // A descrição denuncia gente que o rótulo não pegou.
    expect(referenciaPermitida(lamina(1, { tipo: "objeto", descricao: "mão segurando cuia sobre mesa de madeira" }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "lugar", descricao: "praia com uma mulher ao fundo" }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "produto", descricao: "frasco no corpo de modelo" }))).toBe(false);
    expect(referenciaPermitida(lamina(1, { tipo: "lugar", descricao: "fachada de loja com bebê no colo" }))).toBe(false);
  });

  it("personagem desenhado: uma pessoa anônima em foto no automático e em 'pessoas' (R15C, nada de desenho); 'eu' sem rosto; só objetos tira", () => {
    const l = lamina(1, { tipo: "ilustracao", quem: "personagem" }, { composicao: "ilustracao-com-texto" });
    expect(planejarImagens(post([l]))!.itens[0]).toMatchObject({ fonte: "gerar", gente: "generica", referencia: false });
    expect(planejarImagens(post([l]), { preferencia: "eu" })!.itens[0]).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
    expect(planejarImagens(post([l]), { preferencia: "pessoas" })!.itens[0]).toMatchObject({ fonte: "gerar", gente: "generica", referencia: false });
    expect(planejarImagens(post([l]), { preferencia: "objetos" })!.itens[0]).toMatchObject({ gente: "nenhuma" });
  });

  it("o tamanho segue o lugar da imagem na lâmina", () => {
    expect(tamanhoDaLamina(lamina(1, {}))).toMatchObject({ openai: "1024x1280", aspecto: "4:5" });
    expect(tamanhoDaLamina(lamina(1, {}, { composicao: "foto-topo-texto-base" }))).toMatchObject({ openai: "1536x1024", aspecto: "3:2" });
    expect(tamanhoDaLamina(lamina(1, {}, { composicao: "foto-lado-texto" }))).toMatchObject({ openai: "1024x1536", aspecto: "2:3" });
  });

  it("teto pelo ambiente", () => {
    // R19 (A4): o padrão subiu de 5 para 6 (as seis lâminas de conteúdo de um carrossel de 8).
    expect(maxInternas({})).toBe(6);
    expect(maxInternas({ IMAGEM_INTERNAS_MAX: "1" })).toBe(1);
    expect(maxInternas({ IMAGEM_INTERNAS_MAX: "99" })).toBe(9);
  });
});

// ---------------------------------------------------------------- cenas e prompt

describe("cena e prompt pelo DNA", () => {
  const e = { post: post(comTexto([lamina(1, {}), lamina(2, { tipo: "lugar", descricao: "janela aberta" })])), brand: marca, contexto: { nicho: "ecommerce-dtc", resumo: "erva-mate de produtor" } };
  const p = planejarImagens(e.post)!;
  const [g0, g1] = gerar(p);

  it("o pedido leva o DNA de cada lâmina, o texto dela e quem pode aparecer", () => {
    const j = JSON.parse(montarPedidoCenas(e as never, [g0, g1]));
    expect(j.laminas[0]).toMatchObject({ i: 0, gente: "nenhuma", viral: { tipo: "produto", descricao: "frasco sobre cajus, luz quente" } });
    expect(j.laminas[1].texto).toContain("Lâmina 2");
    expect(j.empresa.o_que_faz).toContain("erva-mate");
  });

  it("lê as cenas e ignora as curtas", () => {
    const m = lerCenas('{"cenas":[{"i":0,"estilo":"fotografia","cena":"A traditional mate gourd resting on a pile of dried yerba mate leaves, warm window light"},{"i":1,"cena":"curta"}]}');
    expect([...m.keys()]).toEqual([0]);
    // R15B: cena de estúdio ou ilustração fica de fora (a regra cobre); a cena em cinco partes vira foto de celular.
    expect(lerCenas('{"cenas":[{"i":0,"estilo":"ilustracao-flat","cena":"A traditional mate gourd on a seamless green backdrop, soft studio light"}]}').size).toBe(0);
    const p = lerCenas('{"cenas":[{"i":2,"quem":"no one","onde":"a wooden kitchen counter in a house in Porto Alegre","fazendo":"a mate gourd being refilled with hot water from a thermos","luz":"morning light from the window","angulo":"phone held above, looking down"}]}');
    expect(p.get(2)).toMatchObject({ estilo: "fotografia" });
    expect(p.get(2)!.cena).toMatch(/^Candid phone photo: a mate gourd being refilled .*Porto Alegre\. Light: morning light .*Camera: phone held above/);
    expect(lerCenas("nada").size).toBe(0);
  });

  it("sem IA, a regra monta a cena pelo tipo, enquadramento e descrição do viral", () => {
    const d = cenaPorRegra(e as never, g0);
    expect(d.origem).toBe("regra");
    expect(d.cena).toMatch(/product photo, tight detail shot/);
    expect(d.cena).toContain("frasco sobre cajus");
  });

  it("prompt: referência só quando vai a imagem; sem texto; regras de gente", () => {
    const d = { estilo: "fotografia" as const, cena: "A mate gourd on dried leaves", origem: "ia" as const };
    const com = montarPromptDna(e as never, g0, d, true);
    expect(com).toMatch(/Use it ONLY as the reference for composition/);
    expect(com).toMatch(/Do NOT copy its subject/);
    expect(com).toMatch(/Absolutely no text of any kind/);
    expect(com).toMatch(/No people in the image/);
    expect(com).toMatch(/Photorealistic, like a real photo/);
    expect(com).toMatch(/no illustration, no cartoon/);
    expect(montarPromptDna(e as never, g0, d, false)).not.toMatch(/attached image/);
    const pessoa = { ...g0, gente: "generica" as const };
    expect(montarPromptDna(e as never, pessoa, d, false)).toMatch(/invented, anonymous, ordinary Brazilian adult/);
    expect(montarPromptDna(e as never, pessoa, d, false)).toMatch(/Never depict, imitate or resemble a specific real person/);
  });

  it("caminho da lâmina do viral no bucket", () => {
    expect(caminhoDaLaminaViral({ laminas: ["midia/x/1/l1.webp", "midia/x/1/l2.webp"] }, 2)).toBe("midia/x/1/l2.webp");
    expect(caminhoDaLaminaViral(null, 2)).toBeNull();
    // Numerada sem a lâmina n: nada (a posição apontaria para outra lâmina); sem numeração (capa.webp), pela posição.
    expect(caminhoDaLaminaViral({ laminas: ["midia/x/1/l1.webp", "midia/x/1/l2.webp", "midia/x/1/l4.webp"] }, 3)).toBeNull();
    expect(caminhoDaLaminaViral({ laminas: ["midia/x/1/capa.webp"] }, 1)).toBe("midia/x/1/capa.webp");
  });

  it("caminho confirmado: só a mídia do mesmo viral (id e nicho) e sem ..", () => {
    const midia = { laminas: ["midia/fotografia/123/l1.webp"] };
    expect(caminhoConfirmado(midia, 1, { id: "123", nicho: "fotografia" })).toBe("midia/fotografia/123/l1.webp");
    expect(caminhoConfirmado(midia, 1, { id: "999", nicho: "fotografia" })).toBeNull();
    expect(caminhoConfirmado(midia, 1, { id: "123", nicho: "fintech" })).toBeNull();
    expect(caminhoConfirmado({ laminas: ["midia/fotografia/123/../l1.webp"] }, 1, { id: "123", nicho: "fotografia" })).toBeNull();
    expect(caminhoConfirmado(midia, 1, null)).toBeNull();
    expect(CAMINHO_RADAR.test("midia/fotografia/123/l1.webp")).toBe(true);
    for (const ruim of ["midia/fotografia/123/..", "midia/fotografia/123/..webp", "midia/fotografia/123/.l1.webp", "midia/fotografia/123/a..b"]) expect(CAMINHO_RADAR.test(ruim)).toBe(false);
  });

  it("descrição do viral só literal sem pessoa real; de criador, cliente, famoso ou personagem, só estrutura e luz", () => {
    const famoso = lamina(1, { tipo: "pessoa", quem: "famoso", enquadramento: "meio-corpo", descricao: "jogador de camisa 10 comemorando gol, luz de estádio à noite" });
    expect(descricaoSegura(famoso)).toBe("");
    expect(luzDaDescricao(famoso.imagem.descricao)).toBe("luz de estádio à noite");
    const e2 = { ...e, post: post([famoso], { trilho: "empresa" }) };
    const [g] = gerar(planejarImagens(e2.post));
    const pedido = JSON.parse(montarPedidoCenas(e2 as never, [g]));
    expect(pedido.laminas[0].viral).toMatchObject({ tipo: "pessoa", quem: "famoso", enquadramento: "meio-corpo", luz: "luz de estádio à noite" });
    expect(pedido.laminas[0].viral.descricao).toBeUndefined();
    expect(JSON.stringify(pedido)).not.toMatch(/camisa 10|jogador/);
    const regra = cenaPorRegra(e2 as never, g);
    expect(regra.cena).not.toMatch(/camisa 10|jogador/);
    expect(regra.cena).toMatch(/luz de estádio/);
    for (const quem of ["criador", "cliente", "personagem"] as const) expect(descricaoSegura(lamina(1, { tipo: "pessoa", quem, descricao: "rapaz de boné" }))).toBe("");
    // Pessoa sem rótulo (tipo pessoa, quem ninguém) também não vai literal.
    expect(descricaoSegura(lamina(1, { tipo: "pessoa", quem: "ninguem", descricao: "rapaz de boné" }))).toBe("");
    // Pessoa genérica e objeto: literal, sem nomes nem @.
    expect(descricaoSegura(lamina(1, { tipo: "pessoa", quem: "pessoa-generica", descricao: "mulher na cozinha da Ana Maria Braga, @anamaria" }))).toBe("mulher na cozinha da");
    expect(descricaoSegura(lamina(1, {}))).toBe("frasco sobre cajus, luz quente");
    expect(semNomes("Cuia de erva na mesa do Gaúcho")).toBe("Cuia de erva na mesa do");
  });
});

// ---------------------------------------------------------------- criarImagensDoPost

const JPEG = sharp({ create: { width: 16, height: 20, channels: 3, background: "#884400" } }).jpeg().toBuffer();

function armazenamento(existentes = new Set<string>()) {
  const subidos: string[] = [];
  return {
    subidos,
    arm: { urlPublica: (c: string) => `https://cdn/${c}`, existe: vi.fn(async (c: string) => existentes.has(c)), subir: vi.fn(async (c: string) => void subidos.push(c)) },
  };
}

const llmCenas = (): LLM => ({
  nome: "falso",
  gerar: vi.fn(async (_s: string, p: string) => {
    const j = JSON.parse(p) as { laminas: { i: number }[] };
    return JSON.stringify({ cenas: j.laminas.map((l) => ({ i: l.i, estilo: "fotografia", cena: `Scene for slide ${l.i}: a mate gourd on dried yerba mate leaves, warm light` })) });
  }),
});

function geradores() {
  const img = async (..._a: unknown[]) => ({ bytes: await JPEG, tipo: "image/jpeg" as const, uso: { entrada: 1, saida: 1 } });
  return { openai: vi.fn(img), editar: vi.fn(img), gemini: vi.fn(img) };
}

describe("criarImagensDoPost", () => {
  const base = (laminas: LaminaDna[], extra: Partial<PostDoPlano> = {}) => ({ post: post(laminas, extra), brand: marca, contexto: { nicho: "ecommerce-dtc" } }) as EntradaImagens;
  /** O radar do servidor: o mesmo DNA do post e a mídia guardada do viral (midia/fotografia/<id>/l<n>.webp). */
  const ID = "18006436280996532";
  const radar = (laminas: LaminaDna[], midia = laminas.map((l) => `midia/fotografia/${ID}/l${l.n}.webp`)) =>
    vi.fn(async (_id: string) => ({ dna: dna(laminas), video: null, midia: { laminas: midia, video: null } }));

  it("gera a capa e as internas, com referência só onde pode, e devolve fotos_laminas", async () => {
    const { arm, subidos } = armazenamento();
    const g = geradores();
    const ler = vi.fn(async (_caminho: string) => await JPEG);
    const e = base(comTexto([lamina(1, {}), lamina(2, { tipo: "pessoa", quem: "pessoa-generica" }), lamina(3, { tipo: "lugar" })]), { trilho: "empresa" });
    const buscarDna = radar(comTexto([lamina(1, {}), lamina(2, { tipo: "pessoa", quem: "pessoa-generica" }), lamina(3, { tipo: "lugar" })]));
    const r = await criarImagensDoPost(e, { llm: llmCenas(), armazenamento: arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: ler, buscarDna, config: { provedor: "openai", referencia: true }, geradores: g });
    expect(buscarDna).toHaveBeenCalledWith(ID);
    expect(r.novas).toBe(3);
    expect(Object.keys(r.fotos_laminas).sort()).toEqual(["0", "1", "2"]);
    expect(r.capa?.url).toBe(r.fotos_laminas["0"]);
    expect(subidos).toHaveLength(3);
    // Produto e lugar com a lâmina do viral; a pessoa só com o texto (a imagem do viral com gente nunca vai).
    expect(g.editar).toHaveBeenCalledTimes(2);
    expect(g.openai).toHaveBeenCalledTimes(1);
    // R15C (pedido-pessoas): no automático, gente anônima com o rosto natural.
    expect(g.openai.mock.calls[0][0]).toMatch(/anonymous, ordinary Brazilian adult/);
    expect(ler).toHaveBeenCalledTimes(2);
    expect(ler.mock.calls.map((c) => c[0]).sort()).toEqual(["midia/fotografia/18006436280996532/l1.webp", "midia/fotografia/18006436280996532/l3.webp"]);
  });

  it("R16 (decisão do Bruno): a lâmina que mostra bicho sai em qualidade média; as outras internas seguem na baixa", async () => {
    const { arm } = armazenamento();
    const g = geradores();
    const ls = comTexto([lamina(1, {}), lamina(2, { tipo: "lugar" }), lamina(3, { tipo: "lugar" })]);
    const slides = [
      { titulo: "Quem plantou a erva que você toma?", texto: "" },
      { titulo: "O cachorro do sítio dorme do lado do barbaquá", texto: "Ele acompanha a secagem." },
      { titulo: "A erva seca devagar no barbaquá", texto: "Leva três dias." },
      ...[4, 5, 6].map((k) => ({ titulo: `Passo ${k}`, texto: `texto ${k}` })),
    ];
    const e = base(ls, { slides } as never);
    await criarImagensDoPost(e, { llm: llmCenas(), armazenamento: arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: radar(ls), config: { provedor: "openai", referencia: false, qualidadeCapa: "medium" }, geradores: g });
    const porLamina = new Map(g.openai.mock.calls.map((c) => [Number(String(c[0]).match(/slide (\d+) of/)?.[1]), (c[1] as { qualidade: string }).qualidade]));
    expect(porLamina.get(1)).toBe("medium"); // a capa
    expect(porLamina.get(2)).toBe("medium"); // o cachorro
    expect(porLamina.get(3)).toBe("low"); // só a erva
  });

  it("foto real do founder entra sem gerar nada; o que já está no bucket não chama IA", async () => {
    const e = base([lamina(1, { tipo: "pessoa", quem: "criador" }), lamina(2, { tipo: "produto" })], { trilho: "founder" });
    const it1 = gerar(planejarImagens(e.post, { fotosFounder: [{ src: FOTO1 }] }))[0];
    const caminho = `ia/ervaecuia.com.br/${hashLaminaDna(e, it1, "gpt-image-2", "low", true)}.jpg`;
    const { arm } = armazenamento(new Set([caminho]));
    const g = geradores();
    const llm = llmCenas();
    const reservar = vi.fn(() => true);
    const r = await criarImagensDoPost({ ...e, gente: { fotosFounder: [{ src: FOTO1 }] } }, { llm, armazenamento: arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: async () => null, buscarDna: radar([lamina(1, { tipo: "pessoa", quem: "criador" }), lamina(2, { tipo: "produto" })]), config: { provedor: "openai", referencia: true }, geradores: g, reservar });
    expect(r.fotos_laminas).toEqual({ "0": FOTO1, "1": `https://cdn/${caminho}` });
    // Nada gerado: nenhuma reserva, nada a cobrar.
    expect(reservar).not.toHaveBeenCalled();
    expect(r.novas).toBe(0);
    expect(r.capa).toMatchObject({ url: FOTO1, cache: true });
    expect(llm.gerar).not.toHaveBeenCalled();
    expect(g.openai).not.toHaveBeenCalled();
    expect(g.editar).not.toHaveBeenCalled();
  });

  it("capa + internas são UMA ação: uma reserva só; sem vaga, a capa dá 429", async () => {
    const e = base(comTexto([lamina(1, {}), lamina(2, {}), lamina(3, {})]));
    const { arm } = armazenamento();
    const deps = { llm: null, armazenamento: arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: null, geradores: geradores() };
    await expect(criarImagensDoPost(e, { ...deps, reservar: () => false })).rejects.toMatchObject({ status: 429 });
    const reservar = vi.fn(() => true);
    const r = await criarImagensDoPost(e, { ...deps, reservar });
    expect(reservar).toHaveBeenCalledTimes(1);
    expect(Object.keys(r.fotos_laminas).sort()).toEqual(["0", "1", "2"]);
    expect(r.novas).toBe(3);
  });

  it("internas com a capa da biblioteca também passam pela reserva (nunca de graça)", async () => {
    const e = base([lamina(1, { tipo: "pessoa", quem: "criador" }), lamina(2, {})], { trilho: "founder" });
    const gente = { fotosFounder: [{ src: FOTO1 }] };
    const deps = { llm: null, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: null, geradores: geradores() };
    // Sem vaga: a capa (foto real) segue, a interna fica sem foto, sem erro.
    const semVaga = await criarImagensDoPost({ ...e, gente }, { ...deps, armazenamento: armazenamento().arm, reservar: vi.fn(() => false) });
    expect(semVaga.fotos_laminas).toEqual({ "0": FOTO1 });
    expect(semVaga.novas).toBe(0);
    // O limite do dia da conta ou o saldo (que lançam) também seguram a interna.
    const semSaldo = await criarImagensDoPost({ ...e, gente }, { ...deps, armazenamento: armazenamento().arm, reservar: vi.fn(async (): Promise<boolean> => { throw new Error("sem créditos"); }) });
    expect(semSaldo.fotos_laminas).toEqual({ "0": FOTO1 });
    // Com vaga: reserva uma vez e a interna conta como nova (a rota cobra a ação).
    const reservar = vi.fn(() => true);
    const ok = await criarImagensDoPost({ ...e, gente }, { ...deps, armazenamento: armazenamento().arm, reservar });
    expect(reservar).toHaveBeenCalledTimes(1);
    expect(ok.novas).toBe(1);
    expect(Object.keys(ok.fotos_laminas).sort()).toEqual(["0", "1"]);
  });

  it("o servidor não confia no DNA do pedido: o do radar manda, e sem ele nada vai como referência", async () => {
    // O pedido diz produto sem ninguém; o radar diz que a lâmina é o criador em meio corpo.
    const e = base([lamina(1, {})], { trilho: "empresa" });
    const g = geradores();
    const ler = vi.fn(async (_c: string) => await JPEG);
    const deps = { llm: null, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: ler, config: { provedor: "openai" as const, referencia: true }, geradores: g };
    await criarImagensDoPost(e, { ...deps, armazenamento: armazenamento().arm, buscarDna: radar([lamina(1, { tipo: "pessoa", quem: "criador", enquadramento: "meio-corpo" })]) });
    expect(ler).not.toHaveBeenCalled();
    expect(g.editar).not.toHaveBeenCalled();
    expect(g.openai.mock.calls[0][0]).toMatch(/anonymous, ordinary Brazilian adult/);
    // Sem registro no radar: o plano usa o DNA do pedido, mas sem referência.
    await criarImagensDoPost(e, { ...deps, armazenamento: armazenamento().arm, buscarDna: async () => null });
    expect(ler).not.toHaveBeenCalled();
    // A mídia guardada é de outro viral (id ou nicho que não batem): sem referência.
    await criarImagensDoPost(e, { ...deps, armazenamento: armazenamento().arm, buscarDna: radar([lamina(1, {})], ["midia/fintech/999/l1.webp"]) });
    expect(ler).not.toHaveBeenCalled();
    // A mídia do pedido (viral_origem.midia) nunca vale.
    const comMidia = { ...e, post: { ...e.post, viral_origem: { ...(e.post.viral_origem as object), midia: { laminas: [`midia/fotografia/${ID}/l1.webp`] } } } } as unknown as EntradaImagens;
    await criarImagensDoPost(comMidia, { ...deps, armazenamento: armazenamento().arm, buscarDna: async () => null });
    expect(ler).not.toHaveBeenCalled();
    // Tudo batendo: vai a referência do caminho do servidor.
    await criarImagensDoPost(e, { ...deps, armazenamento: armazenamento().arm, buscarDna: radar([lamina(1, {})]) });
    expect(ler).toHaveBeenCalledWith(`midia/fotografia/${ID}/l1.webp`);
  });

  it("a interna que falha não derruba o post; a capa que falha sobe o erro", async () => {
    const e = base([lamina(1, {}), lamina(2, {})]);
    const { arm } = armazenamento();
    const g = geradores();
    let n = 0;
    g.openai.mockImplementation(async () => {
      if (n++ === 1) throw new Error("falhou");
      return { bytes: await JPEG, tipo: "image/jpeg" as const, uso: { entrada: 1, saida: 1 } };
    });
    const r = await criarImagensDoPost(e, { llm: null, armazenamento: arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: null, config: { provedor: "openai", referencia: false }, geradores: g });
    expect(Object.keys(r.fotos_laminas)).toHaveLength(1);
  });

  it("Gemini como provedor: a referência vai como parte do pedido e no formato da lâmina", async () => {
    const { arm } = armazenamento();
    const g = geradores();
    const e = base([lamina(1, {})]);
    await criarImagensDoPost(e, { llm: null, armazenamento: arm, chaveOpenAI: null, conferidor: null, reserva: { modelo: "gemini-3.1-flash-image", chave: "g" }, lerReferencia: async () => await JPEG, buscarDna: radar([lamina(1, {})]), config: { provedor: "gemini", referencia: true }, geradores: g });
    expect(g.gemini).toHaveBeenCalledTimes(1);
    const op = g.gemini.mock.calls[0][1] as unknown as { referencias: Buffer[]; aspecto: string };
    expect(op.referencias).toHaveLength(1);
    expect(op.aspecto).toBe("4:5");
  });

  it("conferência: a regerada é conferida de novo; reprovada duas vezes, a interna fica sem foto e a capa sai recusada", async () => {
    const e = base(comTexto([lamina(1, {}), lamina(2, {})]));
    const g = geradores();
    const sempreRecusa = { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async () => '{"ok": false, "motivo": "texto"}') } as unknown as LLM;
    const r = await criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: sempreRecusa, reserva: null, lerReferencia: null, buscarDna: null, geradores: g });
    expect(g.openai).toHaveBeenCalledTimes(4);
    expect((sempreRecusa.gerarComAnexos as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(4);
    expect(r.fotos_laminas).toEqual({});
    expect(r.capa).toBeNull();
    expect(r.capaRecusada).toBe(true);
    expect(r.novas).toBe(0);
    // Recusa só a primeira: a segunda passa na reconferência e entra.
    let n = 0;
    const recusaUma = { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async () => (n++ === 0 ? '{"ok": false, "motivo": "logo"}' : '{"ok": true}')) } as unknown as LLM;
    const r2 = await criarImagensDoPost(base([lamina(1, {})]), { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: recusaUma, reserva: null, lerReferencia: null, buscarDna: null, geradores: geradores() });
    expect(r2.capa?.url).toBeTruthy();
    expect(r2.capaRecusada).toBeUndefined();
  });

  it("orçamento de tempo: cada chamada leva o tempo que sobra; sem tempo, não tenta de novo nem chama a reserva", async () => {
    const e = base([lamina(1, {})]);
    // Sobram 45 s: a geração leva no máximo 15 s (45 menos a folga de 30).
    const g = geradores();
    await criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: null, geradores: g, prazo: Date.now() + 45_000 });
    const limite = (g.openai.mock.calls[0][1] as unknown as { timeoutMs: number }).timeoutMs;
    expect(limite).toBeGreaterThan(10_000);
    expect(limite).toBeLessThanOrEqual(15_000);
    // Sobram 15 s: nem começa a gerar (504; a tela pede para tentar de novo).
    await expect(criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: null, geradores: geradores(), prazo: Date.now() + 15_000 })).rejects.toMatchObject({ status: 504 });
    // Sobram ~49 s: confere, a conferência recusa e não cabe outra geração (30 s de folga + 40 s): a capa fica de fora.
    const g2 = geradores();
    const recusa = { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async () => '{"ok": false, "motivo": "texto"}') } as unknown as LLM;
    const r = await criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: recusa, reserva: null, lerReferencia: null, buscarDna: null, geradores: g2, prazo: Date.now() + 49_000 });
    expect(g2.openai).toHaveBeenCalledTimes(1);
    expect(r.capaRecusada).toBe(true);
    // A reserva (o outro provedor) não começa sem tempo para uma geração inteira; com tempo, entra.
    const g3 = geradores();
    g3.openai.mockImplementation(async () => {
      throw new ErroImagem("ocupado", 503);
    });
    await expect(
      criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: null, reserva: { modelo: "gm", chave: "g" }, lerReferencia: null, buscarDna: null, geradores: g3, prazo: Date.now() + 60_000 }),
    ).rejects.toMatchObject({ status: 503 });
    expect(g3.gemini).not.toHaveBeenCalled();
    await criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: null, reserva: { modelo: "gm", chave: "g" }, lerReferencia: null, buscarDna: null, geradores: g3 });
    expect(g3.gemini).toHaveBeenCalledTimes(1);
  });

  it("modo ao vivo com DNA: a prévia da capa volta (geração sem referência) e cada lâmina pronta avisa", async () => {
    const e = base(comTexto([lamina(1, {}), lamina(2, {})]));
    const g = geradores();
    const aoLamina = vi.fn();
    await criarImagensDoPost(e, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor: null, reserva: null, lerReferencia: null, buscarDna: null, geradores: g, aoLamina }, vi.fn());
    const ops = g.openai.mock.calls.map((c) => c[1] as unknown as { aoParcial?: unknown });
    expect(ops.filter((o) => typeof o.aoParcial === "function")).toHaveLength(1);
    expect(aoLamina.mock.calls.map((c) => c[0]).sort()).toEqual([0, 1]);
  });

  it("auditoria R15, item 1: a lâmina 'sem rosto' é conferida SEM gente (rosto reprova); a de gente anônima aceita rosto (R15C)", async () => {
    const pessoa = lamina(1, { tipo: "pessoa", quem: "pessoa-generica" });
    const sistemas = async (gente: EntradaImagens["gente"]) => {
      const conferidor = { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async (_s: string) => '{"ok": true, "motivo": ""}') } as unknown as LLM;
      await criarImagensDoPost({ ...base([pessoa], { trilho: "empresa" }), gente }, { llm: null, armazenamento: armazenamento().arm, chaveOpenAI: "k", conferidor, reserva: null, lerReferencia: null, buscarDna: null, geradores: geradores() });
      return (conferidor.gerarComAnexos as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    };
    // "eu" sem foto real do founder: sem rosto, conferida sem gente. Automático e "pessoas": gente anônima com rosto.
    expect(await sistemas({ preferencia: "eu" })).toEqual([SISTEMA_CONFERIR]);
    expect(await sistemas({ preferencia: "automatico" })).toEqual([SISTEMA_CONFERIR_COM_GENTE]);
    expect(await sistemas({ preferencia: "pessoas" })).toEqual([SISTEMA_CONFERIR_COM_GENTE]);
  });

  it("variação muda só a capa", () => {
    const e = base(comTexto([lamina(1, {}), lamina(2, {})]));
    const [c, i2] = gerar(planejarImagens(e.post));
    expect(hashLaminaDna({ ...e, variacao: 1 }, c, "m", "low", true)).not.toBe(hashLaminaDna(e, c, "m", "low", true));
    expect(hashLaminaDna({ ...e, variacao: 1 }, i2, "m", "low", true)).toBe(hashLaminaDna(e, i2, "m", "low", true));
  });
});

// ---------------------------------------------------------------- conta, conferência e ambiente

describe("conta e configuração", () => {
  it("quem_aparece no contrato de preferências", () => {
    expect(preferenciasSchema.parse({ quem_aparece: "eu" }).quem_aparece).toBe("eu");
    expect(preferenciasSchema.parse({}).quem_aparece).toBeUndefined();
    expect(() => preferenciasSchema.parse({ quem_aparece: "todos" })).toThrow();
  });

  it("fotos do founder: só as dele, com rosto, usáveis e não pessoais; melhores primeiro", () => {
    const m = (id: string, x: Record<string, unknown>) => ({
      id,
      origem: "upload" as const,
      status: "analisada" as const,
      marcacao: "founder" as const,
      usada_em: 0,
      analise: { pessoas: "founder", qualidade: 4, rosto: { x: 0.3, y: 0.2, w: 0.3, h: 0.3 }, cena: "negocio", marca_outra: null, ...x } as never,
      ...((x.raiz as object) ?? {}),
    });
    const fotos = fotosDoFounder([
      m("a", { qualidade: 3 }),
      m("b", { qualidade: 5 }),
      m("c", { rosto: null }),
      m("d", { cena: "pessoal" }),
      { ...m("e", {}), marcacao: "equipe" as const },
      { ...m("f", {}), marcacao: "nao_usar" as const },
      { ...m("g", {}), origem: "gerada_ia" as const, marcacao: null },
    ]);
    expect(fotos.map((f) => f.src)).toEqual(["midia:b", "midia:a", "midia:g"]);
    expect(fotos[2]).toMatchObject({ gerada_ia: true });
  });

  it("conferência com gente usa a régua que deixa rosto adulto", async () => {
    const llm = { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async () => '{"ok": true, "motivo": ""}') } as unknown as LLM;
    await conferirImagem(Buffer.from("x"), llm, { comGente: true });
    await conferirImagem(Buffer.from("x"), llm);
    const chamadas = (llm.gerarComAnexos as ReturnType<typeof vi.fn>).mock.calls;
    expect(chamadas[0][0]).toBe(SISTEMA_CONFERIR_COM_GENTE);
    expect(chamadas[1][0]).toBe(SISTEMA_CONFERIR);
  });

  it("provedor e referência pelo ambiente", () => {
    expect(configImagemDna({})).toMatchObject({ referencia: true });
    expect(configImagemDna({})).toMatchObject({ provedor: "openai", qualidadeCapa: "medium" });
    expect(configImagemDna({ IMAGEM_DNA_PROVEDOR: "gemini", IMAGEM_DNA_REFERENCIA: "0", IMAGEM_DNA_QUALIDADE_CAPA: "low" })).toEqual({ provedor: "gemini", referencia: false, qualidadeCapa: "low" });
    expect(configImagemDna({ IMAGEM_DNA_PROVEDOR: "outro" }).provedor).toMatch(/openai|gemini/);
  });
});
