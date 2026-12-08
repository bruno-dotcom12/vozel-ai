// Rodada 19, Onda 5, T4 (decisão do Bruno, 07/10): o conserto troca por lâmina e só com sinais confiáveis. Na prova da R19 a cirurgia não trocou o
// texto em nenhum dos 24 posts (exigia que TODOS os gatilhos fechassem, e eram perguntas do avaliador que abrem em 15 de 16 posts). Atrás de
// NOTAS_R19=1: texto_confuso, K4, K5 e H11 saem dos gatilhos; cada lâmina entra quando os sinais dela fecham; a nota não veta; o teto de 15 palavras
// por lâmina (o cartão único incluído) vira conserto. Sem a chave tudo como era (tests/r16-cirurgia.test.ts).
import { afterEach, describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import type { ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { alvosDaCirurgia, cirurgiaDoPost, SISTEMA_CIRURGIA, sistemaDaCirurgia } from "@/lib/motor/cirurgia";
import { REGRA_DO_PAPEL_R19 } from "@/lib/motor/notas-r19-texto";
import { REGRA_DO_PAPEL } from "@/lib/motor/regua";
import { portao } from "@/lib/qualidade/portao";

afterEach(() => { delete process.env.NOTAS_R19; });

const POSTS = (): PostGerado =>
  ({
    id: "p1", formato: "carrossel", rede_principal: "instagram", template: "capa-gancho", gancho: "Uma senhora chorou na cadeira",
    slides: [
      { titulo: "Uma senhora chorou na cadeira", texto: "" },
      { titulo: "A estudante tinha pressa", texto: "Ela mal explicou o que ia fazer ali." },
      { titulo: "Combinaram um gesto", texto: "O sinal de pausa é um gesto combinado." },
      { titulo: "Depois da conversa", texto: "A paciente levantou a mão e a dentista parou." },
      { titulo: "Me chama no direct", texto: "Para eu contar como é a conversa." },
    ],
    legendas: { instagram: "Legenda do post." },
  }) as unknown as PostGerado;

const aval = (nota: number, extra: Partial<ResultadoAvaliacao> = {}): ResultadoAvaliacao =>
  ({ nota, criterios: {} as ResultadoAvaliacao["criterios"], descontos: [], zerado: false, reescrever: [], portao: [], dolares: 0.03, respostas: [], ...extra }) as ResultadoAvaliacao;

const resposta = (laminas: Record<number, string>): LLM =>
  ({ nome: "falso", gerar: async () => JSON.stringify({ laminas: Object.entries(laminas).map(([i, texto]) => ({ i: Number(i), titulo: POSTS().slides[Number(i)].titulo, texto })), legenda: "" }) }) as LLM;

const codigo = (codigo: string, laminas: number[]) => ({ codigo, corrigir: `${codigo} na lâmina ${laminas[0] + 1}`, laminas });

describe("os gatilhos sem calibração saem com NOTAS_R19=1", () => {
  const confuso = aval(60, {
    portao: [{ regra: "texto_confuso", motivo: 'A lâmina 2: "Ela mal explicou o que ia fazer ali" não diz quem é ela.' }] as ResultadoAvaliacao["portao"],
    respostas: [{ id: "K4", r: "nao", motivo: 'A lâmina 3: "O sinal de pausa e um gesto combinado" salta da anterior.' }, { id: "K5", r: "nao", motivo: 'A lâmina 4: "A paciente levantou a mão" age sem papel.' }],
  });
  it("sem a chave: texto confuso, K4 e K5 viram gatilho (como sempre)", () => {
    const a = alvosDaCirurgia(POSTS(), confuso, [])!;
    expect(a.gatilhos.map((g) => g.id)).toEqual(expect.arrayContaining(["texto_confuso", "K4", "K5"]));
  });
  it("com a chave: sem outro sinal, não há cirurgia (e não se paga a reescrita)", () => {
    process.env.NOTAS_R19 = "1";
    expect(alvosDaCirurgia(POSTS(), confuso, [])).toBeNull();
  });
  it("com a chave: H11 também sai; voz de IA, fidelidade, U7 e os portões de código continuam", () => {
    process.env.NOTAS_R19 = "1";
    const r = aval(60, {
      portao: [{ regra: "voz_ia", motivo: 'A lâmina 2: "Ela mal explicou o que ia fazer ali" tem ritmo de redação.' }, { regra: "fidelidade", motivo: 'Fato que as fontes não sustentam na lâmina 4: «A paciente levantou a mão e a dentista parou».' }] as ResultadoAvaliacao["portao"],
      respostas: [{ id: "H11", r: "nao", motivo: "A lâmina da causa é manual." }, { id: "U7", r: "nao", motivo: "A chamada não leva ao produto." }],
    });
    const p = { ...POSTS(), slides: POSTS().slides.map((s, k) => (k === 2 ? { ...s, papel: "causa" as const } : s)) } as PostGerado;
    const a = alvosDaCirurgia(p, r, [codigo("termo-sem-explicacao", [2])])!;
    const ids = a.gatilhos.map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(["voz_ia", "fidelidade", "U7", "termo-sem-explicacao"]));
    expect(ids).not.toContain("H11");
  });
});

describe("o teto de 15 palavras por lâmina vira conserto, o cartão único incluído", () => {
  const longa = "Ele pagava a guia todo mês e achava que estava certo porque todo mundo dizia que o melhor era ficar onde estava sem nunca fazer a conta com o número real.";
  const cartao = () => ({ ...POSTS(), formato: "imagem-unica", slides: [{ titulo: "O contador sumiu e a carta da Receita chegou na oficina", texto: longa }] }) as unknown as PostGerado;
  it("sem a chave o cartão único não é medido (a capa nunca é); com a chave a lâmina longa aparece, com o índice dela", () => {
    expect(portao(cartao()).map((r) => r.codigo)).not.toContain("lamina-longa");
    process.env.NOTAS_R19 = "1";
    const achado = portao(cartao()).find((r) => r.codigo === "lamina-longa") as { codigo: string; laminas?: number[]; corrigir: string } | undefined;
    expect(achado).toBeDefined();
    expect(achado!.laminas).toEqual([0]);
    expect(achado!.corrigir).toMatch(/legenda/);
  });
  it("no carrossel, com a chave, cada lâmina longa é um achado com o índice dela; sem a chave, só a primeira", () => {
    const p = { ...POSTS(), slides: POSTS().slides.map((s, k) => (k === 1 || k === 3 ? { ...s, texto: longa } : s)) } as PostGerado;
    const sem = portao(p).filter((r) => r.codigo === "lamina-longa");
    expect(sem).toHaveLength(1);
    process.env.NOTAS_R19 = "1";
    const com = portao(p).filter((r) => r.codigo === "lamina-longa") as { laminas?: number[] }[];
    expect(com.map((c) => c.laminas)).toEqual([[1], [3]]);
  });
  it("a lâmina longa entra nos alvos da cirurgia só com a chave", () => {
    const p = { ...POSTS(), slides: POSTS().slides.map((s, k) => (k === 1 ? { ...s, texto: longa } : s)) } as PostGerado;
    const soLonga = () => portao(p).filter((r) => r.codigo === "lamina-longa");
    expect(alvosDaCirurgia(p, aval(90), soLonga())).toBeNull();
    process.env.NOTAS_R19 = "1";
    const a = alvosDaCirurgia(p, aval(90), soLonga())!;
    expect(a.gatilhos.map((g) => g.id)).toContain("lamina-longa");
    expect(a.laminas).toEqual([1]);
  });
});

describe("a troca por lâmina", () => {
  const novoTexto = "Ela explicou antes de começar.";
  // Original: os portões de código acusam a lâmina 1 (termo) e a 3 (eu na frente). Reescrito: a 1 fecha, a 3 continua.
  const codigos = (p: PostGerado) => {
    const t = p.slides.map((s) => s.texto).join(" ");
    return [
      ...(t.includes(novoTexto) ? [] : [codigo("termo-sem-explicacao", [1])]),
      codigo("eu-na-frente", [3]),
    ];
  };
  const llm = resposta({ 1: novoTexto, 3: "Eu levantei a mão e parei na hora." });

  it("sem a chave: um gatilho aberto e fica o original (como sempre)", async () => {
    const r = await cirurgiaDoPost(POSTS(), aval(70), { llm, avaliar: async () => aval(75), codigos });
    expect(r.registro?.trocou).toBe(false);
    expect(r.post.slides).toEqual(POSTS().slides);
  });

  it("com a chave: a lâmina que fechou entra e a que não fechou fica como era", async () => {
    process.env.NOTAS_R19 = "1";
    let avaliacoes = 0;
    const r = await cirurgiaDoPost(POSTS(), aval(70), { llm, avaliar: async () => (avaliacoes++, aval(75)), codigos });
    expect(r.registro?.trocou).toBe(true);
    expect(r.registro?.adotadas).toEqual([1]);
    expect(r.registro?.abertos).toEqual(["eu-na-frente"]);
    expect(r.post.slides[1].texto).toBe(novoTexto);
    expect(r.post.slides[3]).toEqual(POSTS().slides[3]);
    expect(r.post.slides[0]).toEqual(POSTS().slides[0]);
    // a versão parcial é avaliada de novo (a nota e o aviso gravados são os dela)
    expect(avaliacoes).toBe(2);
  });

  it("com a chave: a nota não veta (cai 50 pontos e a lâmina entra mesmo assim)", async () => {
    process.env.NOTAS_R19 = "1";
    const so1 = (p: PostGerado) => (p.slides.map((s) => s.texto).join(" ").includes(novoTexto) ? [] : [codigo("termo-sem-explicacao", [1])]);
    const r = await cirurgiaDoPost(POSTS(), aval(80), { llm: resposta({ 1: novoTexto }), avaliar: async () => aval(30), codigos: so1 });
    expect(r.registro?.trocou).toBe(true);
    expect(r.registro?.adotadas).toEqual([1]);
    expect(r.registro?.nota_depois).toBe(30);
  });

  it("com a chave: tudo fechou, a troca é a de sempre (o texto reescrito inteiro)", async () => {
    process.env.NOTAS_R19 = "1";
    const nenhum = () => [] as ReturnType<typeof codigo>[];
    const primeiro = (p: PostGerado) => (p.slides[1].texto === novoTexto ? nenhum() : [codigo("termo-sem-explicacao", [1])]);
    const r = await cirurgiaDoPost(POSTS(), aval(70), { llm: resposta({ 1: novoTexto }), avaliar: async () => aval(75), codigos: primeiro });
    expect(r.registro?.trocou).toBe(true);
    expect(r.registro?.adotadas).toEqual([1]);
    expect(r.registro?.abertos).toBeUndefined();
  });

  it("com a chave: versão zerada nunca entra", async () => {
    process.env.NOTAS_R19 = "1";
    const r = await cirurgiaDoPost(POSTS(), aval(70), { llm, avaliar: async () => aval(75, { zerado: true }), codigos });
    expect(r.registro?.trocou).toBe(false);
    expect(r.post.slides).toEqual(POSTS().slides);
  });

  it("com a chave: portão de código novo numa lâmina bloqueia só aquela lâmina; sem lâmina bloqueia todas", async () => {
    process.env.NOTAS_R19 = "1";
    const comNovoNaLamina = (p: PostGerado) => [...codigos(p).filter((c) => c.codigo !== "eu-na-frente"), ...(p.slides[1].texto === novoTexto ? [codigo("causa-longa", [1])] : [])];
    const bloqueada = await cirurgiaDoPost(POSTS(), aval(70), { llm: resposta({ 1: novoTexto }), avaliar: async () => aval(75), codigos: comNovoNaLamina });
    expect(bloqueada.registro?.trocou).toBe(false);
    const global = (p: PostGerado) => [...codigos(p), ...(p.slides[1].texto === novoTexto ? [{ codigo: "folheto-ficha", corrigir: "x" }] : [])];
    const todas = await cirurgiaDoPost(POSTS(), aval(70), { llm, avaliar: async () => aval(75), codigos: global });
    expect(todas.registro?.trocou).toBe(false);
  });

  it("com a chave: portão com citação fecha lâmina a lâmina", async () => {
    process.env.NOTAS_R19 = "1";
    const voz = aval(70, { portao: [{ regra: "voz_ia", motivo: 'Cara de IA em "Ela mal explicou o que ia fazer ali" e em "A paciente levantou a mão e a dentista parou".' }] as ResultadoAvaliacao["portao"] });
    // depois: a citação da lâmina 1 saiu; a da lâmina 3 continua no texto
    const r = await cirurgiaDoPost(POSTS(), voz, { llm: resposta({ 1: novoTexto, 3: "A paciente levantou a mão e a dentista parou." }), avaliar: async () => aval(80, { portao: [] }), codigos: () => [] });
    expect(r.registro?.adotadas).toEqual([1]);
    expect(r.registro?.abertos).toEqual(["voz_ia"]);
  });
});

describe("o pedido da cirurgia leva a regra do papel da Forja (T5) só com a chave", () => {
  it("sem a chave é o texto de sempre, byte a byte", () => {
    expect(sistemaDaCirurgia()).toBe(SISTEMA_CIRURGIA);
    expect(SISTEMA_CIRURGIA).toContain(REGRA_DO_PAPEL);
  });
  it("com a chave troca só a regra do papel: a mesma pessoa, o mesmo papel; quem pensa não vira aspas", () => {
    process.env.NOTAS_R19 = "1";
    const novo = sistemaDaCirurgia();
    expect(novo).toContain(REGRA_DO_PAPEL_R19);
    expect(novo).not.toContain(REGRA_DO_PAPEL);
    expect(novo.replace(REGRA_DO_PAPEL_R19, REGRA_DO_PAPEL)).toBe(SISTEMA_CIRURGIA);
  });
  it("a reescrita das lâminas manda o pedido da chave ao modelo", async () => {
    process.env.NOTAS_R19 = "1";
    let sistema = "";
    const llm = { nome: "falso", gerar: async (s: string) => ((sistema = s), JSON.stringify({ laminas: [{ i: 1, titulo: "A estudante tinha pressa", texto: "Ela explicou antes de começar." }], legenda: "" })) } as unknown as LLM;
    await cirurgiaDoPost(POSTS(), aval(70), { llm, avaliar: async () => aval(75), codigos: (p) => (p.slides[1].texto.includes("Ela explicou") ? [] : [codigo("termo-sem-explicacao", [1])]) });
    expect(sistema).toContain(REGRA_DO_PAPEL_R19);
  });
});
