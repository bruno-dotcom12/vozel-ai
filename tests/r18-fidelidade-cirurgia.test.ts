// Rodada 18, fidelidade aos fatos: o portão "fidelidade" como gatilho da cirurgia (tirar ou trocar pelo fato da fonte).
// Sem IA de verdade: o LLM da cirurgia e a avaliação são falsos. O que se confere é o desenho: a lâmina certa é alvo, o gatilho
// fecha quando a frase sai e fica aberto quando ela continua, e só os alvos mudam.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import type { ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { alvosDaCirurgia, cirurgiaDoPost, decisaoDaCirurgia } from "@/lib/motor/cirurgia";
import { portaoDoAchado, type AchadoDeFidelidade } from "@/lib/qualidade/fidelidade-juiz";
import { temCaminhoDeConserto } from "@/lib/regras-motor/caminho-de-conserto";

const FALA = "Eu só precisava de alguém que explicasse o preço";
const post = (lamina2 = `Quando voltou, ela disse "${FALA}" e fechou o pedido.`, legenda = "Orçamento sem explicação perde cliente."): PostGerado =>
  ({
    id: "p1",
    rede_principal: "instagram",
    formato: "carrossel",
    template: "capa-gancho",
    gancho: "Cliente sumiu depois do orçamento",
    slides: [
      { titulo: "Cliente sumiu", texto: "A dona de uma loja pediu orçamento e sumiu por duas semanas." },
      { titulo: "A volta", texto: lamina2 },
      { titulo: "O recado", texto: "Explique o preço antes de mandar o número." },
    ],
    legendas: { instagram: legenda },
    hashtags: [],
    padrao_inspirador: "x",
    por_que: "",
  }) as unknown as PostGerado;

const achado = (o: Partial<AchadoDeFidelidade> = {}): AchadoDeFidelidade => ({ tipo: "fala", trecho: `ela disse "${FALA}"`, onde: "lâmina 2", por_que: "A fala não está nas fontes.", ...o });
const avaliacao = (portao: ResultadoAvaliacao["portao"] = [], nota = 80): ResultadoAvaliacao => ({ nota, criterios: { gancho: 20, compartilhavel: 13, utilidade: 8, historia: 8, imagem: 11, voz: 3, chamada: 3 }, descontos: [], zerado: false, reescrever: [], portao, dolares: 0, respostas: [] });

describe("o portão 'fidelidade' como alvo da cirurgia", () => {
  it("a lâmina que tem a frase citada é o alvo, com o gatilho e o pedido de tirar ou trocar pelo fato da fonte", () => {
    const g = portaoDoAchado(achado({ fato_da_fonte: "Uma cliente voltou depois de duas semanas" }));
    const alvos = alvosDaCirurgia(post(), avaliacao([g]), []);
    expect(alvos?.laminas).toEqual([1]);
    expect(alvos?.legenda).toBe(false);
    expect(alvos?.gatilhos.map((x) => x.id)).toEqual(["fidelidade"]);
    const pedido = (alvos?.motivos.get(1) ?? []).join(" ");
    expect(pedido).toMatch(/fontes/);
    expect(pedido).toContain("Uma cliente voltou depois de duas semanas");
  });

  it("o pedido manda trocar pelo fato das fontes que mantém a tensão, e só tirar quando nenhum serve", () => {
    const alvos = alvosDaCirurgia(post(), avaliacao([portaoDoAchado(achado())]), []);
    const pedido = (alvos?.motivos.get(1) ?? []).join(" ");
    expect(pedido).toMatch(/troque a frase por um fato das fontes/i);
    expect(pedido).toMatch(/tens[ãa]o/i);
    expect(pedido).toMatch(/n[úu]mero real/i);
    expect(pedido).toMatch(/s[óo] se nenhum fato das fontes servir, tire/i);
  });

  it("a frase na legenda também entra (a legenda conta o mesmo fato)", () => {
    const frase = "Orçamento sem explicação perde cliente em quarenta dias";
    const g = portaoDoAchado(achado({ tipo: "detalhe", trecho: frase, onde: "legenda" }));
    const alvos = alvosDaCirurgia(post(undefined, `${frase}.`), avaliacao([g]), []);
    expect(alvos?.legenda).toBe(true);
  });

  it("frase citada que não está no post: sem alvo, a cirurgia não age", () => {
    const g = portaoDoAchado(achado({ trecho: "A Casa Aurora fechou o contrato naquele dia mesmo" }));
    expect(alvosDaCirurgia(post(), avaliacao([g]), [])).toBeNull();
  });

  it("a lista de caminhos de conserto inclui a fidelidade", () => {
    expect(temCaminhoDeConserto("fidelidade")).toBe(true);
  });
});

describe("a decisão da troca com o gatilho de fidelidade", () => {
  const gatilhos = [{ tipo: "portao" as const, id: "fidelidade", motivo: portaoDoAchado(achado()).motivo }];
  const lado = (p: PostGerado, r: ResultadoAvaliacao) => ({ post: p, r, codigos: [] as { codigo: string; corrigir: string }[] });

  it("fecha quando a frase sai do post e nenhum portão novo cita texto mexido", () => {
    const antes = lado(post(), avaliacao([portaoDoAchado(achado())]));
    const depois = lado(post("Quando voltou, ela fechou o pedido."), avaliacao([]));
    expect(decisaoDaCirurgia(antes, depois, gatilhos).trocou).toBe(true);
  });

  it("fica aberto quando a frase continua no post", () => {
    const antes = lado(post(), avaliacao([portaoDoAchado(achado())]));
    const depois = lado(post(`Quando voltou, ela disse "${FALA}" e pediu mais um orçamento.`), avaliacao([portaoDoAchado(achado())]));
    const d = decisaoDaCirurgia(antes, depois, gatilhos);
    expect(d.trocou).toBe(false);
    expect(d.abertos.map((g) => g.id)).toEqual(["fidelidade"]);
  });

  it("a nota que cai mais que a margem segura a troca, mesmo com a frase fora", () => {
    const antes = lado(post(), avaliacao([portaoDoAchado(achado())], 85));
    const depois = lado(post("Quando voltou, ela fechou o pedido."), avaliacao([], 60));
    expect(decisaoDaCirurgia(antes, depois, gatilhos).trocou).toBe(false);
  });
});

describe("uma volta da cirurgia por fidelidade", () => {
  it("reescreve só a lâmina da frase, e a versão nova entra quando o juiz não acha mais nada", async () => {
    const g = portaoDoAchado(achado());
    const original = post();
    const llm: LLM = {
      nome: "falso",
      gerar: async () => JSON.stringify({ laminas: [{ i: 1, titulo: "A volta", texto: "Quando voltou, ela fechou o pedido." }], legenda: "" }),
    };
    const r = await cirurgiaDoPost(original, avaliacao([g]), {
      llm,
      avaliar: async () => avaliacao([]),
      codigos: () => [],
    });
    expect(r.registro?.gatilhos).toEqual(["fidelidade"]);
    expect(r.registro?.trocou).toBe(true);
    expect(r.post.slides[1].texto).toBe("Quando voltou, ela fechou o pedido.");
    expect(r.post.slides[0]).toEqual(original.slides[0]);
    expect(r.post.slides[2]).toEqual(original.slides[2]);
  });

  it("sem portão de fidelidade a cirurgia não muda: nada de gatilho novo", async () => {
    const llm: LLM = { nome: "falso", gerar: async () => { throw new Error("não devia chamar"); } };
    const r = await cirurgiaDoPost(post(), avaliacao([]), { llm, avaliar: async () => avaliacao([]), codigos: () => [] });
    expect(r.registro).toBeNull();
  });
});

describe("a volta por fidelidade leva as fontes ao escritor da cirurgia", () => {
  const FONTES_TXT = ["A empresa vende software de orçamento para lojas de materiais. Uma cliente voltou depois de duas semanas e fechou o pedido."];
  const llmQueGuarda = () => {
    const pedidos: string[] = [];
    const llm: LLM = { nome: "falso", gerar: async (_s, p) => (pedidos.push(p), JSON.stringify({ laminas: [{ i: 1, titulo: "A volta", texto: "Quando voltou, ela fechou o pedido." }], legenda: "" })) };
    return { llm, pedidos };
  };

  it("com o gatilho de fidelidade e as fontes, o pedido traz a regra e as fontes numeradas", async () => {
    const { llm, pedidos } = llmQueGuarda();
    const alvos = alvosDaCirurgia(post(), avaliacao([portaoDoAchado(achado())]), [])!;
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    const novo = await reescreverAlvos(llm, post(), alvos, { fontes: FONTES_TXT });
    expect(novo?.slides[1].texto).toBe("Quando voltou, ela fechou o pedido.");
    expect(pedidos[0]).toContain("FONTES");
    expect(pedidos[0]).toContain("[1] A empresa vende software de orçamento");
    expect(pedidos[0]).toMatch(/procure nas FONTES o fato que faz esse papel/);
    expect(pedidos[0]).toMatch(/Só quando nenhum fato das fontes serve, a frase sai/);
    expect(pedidos[0]).toMatch(/entre aspas só se a fala estiver literal nas fontes/);
  });

  it("sem gatilho de fidelidade o pedido é o de sempre, com ou sem fontes", async () => {
    const { llm, pedidos } = llmQueGuarda();
    const alvos = alvosDaCirurgia(post(), avaliacao([{ regra: "voz_ia", motivo: `voz de IA em «${FALA}»` }]), [])!;
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    await reescreverAlvos(llm, post(), alvos, { fontes: FONTES_TXT });
    expect(pedidos[0]).not.toContain("FONTES");
    expect(pedidos[0]).not.toMatch(/fidelidade/i);
  });

  it("com o gatilho de fidelidade mas sem fontes, nada de bloco de fontes", async () => {
    const { llm, pedidos } = llmQueGuarda();
    const alvos = alvosDaCirurgia(post(), avaliacao([portaoDoAchado(achado())]), [])!;
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    await reescreverAlvos(llm, post(), alvos, {});
    expect(pedidos[0]).not.toContain("FONTES");
  });

  it("cirurgiaDoPost passa as fontes adiante", async () => {
    const { llm, pedidos } = llmQueGuarda();
    await cirurgiaDoPost(post(), avaliacao([portaoDoAchado(achado())]), { llm, avaliar: async () => avaliacao([]), codigos: () => [], fontes: FONTES_TXT });
    expect(pedidos[0]).toContain("[1] A empresa vende software de orçamento");
  });
});

describe("a decisão da troca por fidelidade: melhora líquida", () => {
  const FALA2 = "Eu só precisava de alguém que explicasse o preço";
  const g1 = portaoDoAchado(achado());
  const g2 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "sumiu por duas semanas", onde: "lâmina 1" }));
  const lado = (p: PostGerado, r: ResultadoAvaliacao) => ({ post: p, r, codigos: [] as { codigo: string; corrigir: string }[] });
  const gatilhos = [
    { tipo: "portao" as const, id: "fidelidade", motivo: g1.motivo },
    { tipo: "portao" as const, id: "fidelidade", motivo: g2.motivo },
  ];
  const original = () => post(`Quando voltou, ela disse "${FALA2}" e fechou o pedido.`);
  const reescrito = () => ({ ...post("Quando voltou, ela fechou o pedido."), slides: [{ titulo: "Cliente voltou", texto: "A dona de uma loja pediu orçamento e voltou depois de duas semanas." }, ...post("Quando voltou, ela fechou o pedido.").slides.slice(1)] }) as PostGerado;

  it("troca quando cada frase citada saiu e a versão nova tem menos achados, mesmo com um achado novo na frase mexida", () => {
    const novo = portaoDoAchado(achado({ tipo: "detalhe", trecho: "A dona de uma loja pediu orçamento e voltou depois de duas semanas", onde: "lâmina 1", por_que: "Pequena extrapolação." }));
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2])), lado(reescrito(), avaliacao([novo])), gatilhos);
    expect(d.trocou).toBe(true);
    expect(d.abertos).toEqual([]);
  });

  it("não troca quando a versão nova tem tantos achados quanto a original", () => {
    const novo1 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "A dona de uma loja pediu orçamento e voltou depois de duas semanas", onde: "lâmina 1" }));
    const novo2 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "ela fechou o pedido", onde: "lâmina 2" }));
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2])), lado(reescrito(), avaliacao([novo1, novo2])), gatilhos);
    expect(d.trocou).toBe(false);
  });

  it("não troca quando uma das frases citadas continua no texto, mesmo com menos achados no total", () => {
    const depois = { ...reescrito(), slides: [{ titulo: "Cliente sumiu", texto: "A dona de uma loja pediu orçamento e sumiu por duas semanas." }, ...reescrito().slides.slice(1)] } as PostGerado;
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2])), lado(depois, avaliacao([portaoDoAchado(achado({ tipo: "detalhe", trecho: "sumiu por duas semanas", onde: "lâmina 1" }))])), gatilhos);
    expect(d.trocou).toBe(false);
    expect(d.abertos.length).toBeGreaterThan(0);
  });

  it("a nota que cai além da margem ainda segura a troca", () => {
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2], 90)), lado(reescrito(), avaliacao([], 50)), gatilhos);
    expect(d.trocou).toBe(false);
  });
});

describe("o número novo na volta por fidelidade", () => {
  const FONTES_COM_NUMERO = ["Uma cliente voltou depois de duas semanas e fechou o pedido de 87 itens."];
  const llmComNumero = (): LLM => ({ nome: "falso", gerar: async () => JSON.stringify({ laminas: [{ i: 1, titulo: "A volta", texto: "Quando voltou, ela fechou o pedido de 87 itens." }], legenda: "" }) });

  it("número que está nas fontes vale na reescrita por fidelidade", async () => {
    const alvos = alvosDaCirurgia(post(), avaliacao([portaoDoAchado(achado())]), [])!;
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    const novo = await reescreverAlvos(llmComNumero(), post(), alvos, { fontes: FONTES_COM_NUMERO });
    expect(novo?.slides[1].texto).toContain("87 itens");
  });

  it("número que nem o post nem as fontes trazem continua recusado", async () => {
    const alvos = alvosDaCirurgia(post(), avaliacao([portaoDoAchado(achado())]), [])!;
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    expect(await reescreverAlvos(llmComNumero(), post(), alvos, { fontes: ["Uma cliente voltou e fechou o pedido."] })).toBeNull();
  });

  it("sem o gatilho de fidelidade o número novo continua recusado, mesmo com fontes que o tragam", async () => {
    const alvos = alvosDaCirurgia(post(), avaliacao([{ regra: "voz_ia", motivo: `voz de IA em «${FALA}»` }]), [])!;
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    expect(await reescreverAlvos(llmComNumero(), post(), alvos, { fontes: FONTES_COM_NUMERO })).toBeNull();
  });
});

describe("a decisão da troca por fidelidade mede só o texto que a cirurgia mexeu", () => {
  const g1 = portaoDoAchado(achado());
  const g2 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "sumiu por duas semanas", onde: "lâmina 1" }));
  const lado = (p: PostGerado, r: ResultadoAvaliacao) => ({ post: p, r, codigos: [] as { codigo: string; corrigir: string }[] });
  const gatilhos = [
    { tipo: "portao" as const, id: "fidelidade", motivo: g1.motivo },
    { tipo: "portao" as const, id: "fidelidade", motivo: g2.motivo },
  ];
  const original = () => post(`Quando voltou, ela disse "${FALA}" e fechou o pedido.`);
  const reescrito = () => ({ ...post("Quando voltou, ela fechou o pedido."), slides: [{ titulo: "Cliente voltou", texto: "A dona de uma loja pediu orçamento e voltou depois de duas semanas." }, ...post("Quando voltou, ela fechou o pedido.").slides.slice(1)] }) as PostGerado;

  it("achado em texto que a cirurgia não tocou não pesa (a legenda de outra rede, uma frase que o juiz achou só agora)", () => {
    const naLegenda = portaoDoAchado(achado({ tipo: "detalhe", trecho: "Orçamento sem explicação perde cliente", onde: "legenda" }));
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2])), lado(reescrito(), avaliacao([naLegenda, naLegenda, naLegenda])), gatilhos);
    expect(d.trocou).toBe(true);
  });

  it("o achado novo na frase mexida pesa: com tantos quantos os gatilhos, não troca", () => {
    const novo1 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "A dona de uma loja pediu orçamento e voltou depois de duas semanas", onde: "lâmina 1" }));
    const novo2 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "ela fechou o pedido", onde: "lâmina 2" }));
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2])), lado(reescrito(), avaliacao([novo1, novo2])), gatilhos);
    expect(d.trocou).toBe(false);
  });

  it("com menos achados novos na frase mexida que gatilhos, troca", () => {
    const novo1 = portaoDoAchado(achado({ tipo: "detalhe", trecho: "A dona de uma loja pediu orçamento e voltou depois de duas semanas", onde: "lâmina 1" }));
    const d = decisaoDaCirurgia(lado(original(), avaliacao([g1, g2])), lado(reescrito(), avaliacao([novo1])), gatilhos);
    expect(d.trocou).toBe(true);
  });
});
