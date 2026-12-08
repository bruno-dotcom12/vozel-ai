// Rodada 10, A1: o portão ligado no motor. Post reprovado volta uma vez ao modelo com os motivos; reprovado de novo,
// sai com o item do portão, que bloqueia a peça. [PREENCHER] fica com a revisão de sempre (não vai à reescrita).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null,
    salvarAnalise: async () => undefined,
    contarUso: async () => 0,
    registrarUso: async () => undefined,
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

// LLM de mentira: o motor recebe a saída do teste; a reescrita ("POSTS:") devolve o que o teste escolher.
const llm = vi.hoisted(() => ({
  prompts: [] as string[],
  resposta: "",
  correcao: ((prompt: string) => prompt.slice(0, 0)) as (prompt: string) => string,
  /** A revisão de português ("ITENS:"): sem correção por padrão. */
  portugues: ((prompt: string) => (prompt ? JSON.stringify({ correcoes: [] }) : "")) as (prompt: string) => string,
}));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (_s: string, prompt: string) => {
      llm.prompts.push(prompt);
      return prompt.startsWith("POSTS:") ? llm.correcao(prompt) : prompt.startsWith("ITENS:") ? llm.portugues(prompt) : llm.resposta;
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { PREFIXO_PORTAO } from "@/lib/qualidade/portao";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://portao-${++n}.com.br`, dominio: `portao-${n}.com.br` });
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

const TWEET_LONGO = "Toda semana uma dona de loja me pergunta por que a venda por indicação parou de chegar e quase sempre a resposta está no atendimento depois da compra.";
const TWEET_CURTO = "Venda por indicação começa no atendimento depois da compra.";

const post = (extra: object) => ({
  post_id: "p1", trilho: "founder", rede: "instagram", formato: "print_de_tweet", template: "print-x", objetivo: "gerar_clientes",
  gancho: "Venda por indicação começa no atendimento", slides_ou_arte: [{ titulo: "", texto: TWEET_LONGO }],
  legenda: "Venda por indicação começa no atendimento.\n\n1. Atenda no mesmo dia.\n2. Anote o nome de quem indicou.\n3. Agradeça a indicação.", hashtags: [], origem_tema: "site", ...extra,
});
const saida = (posts: object[]) => JSON.stringify({ posts, roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });

/** A reescrita devolve o post pedido com o tweet trocado. */
const reescreveTweet = (tweet: string) => (prompt: string) => {
  const [p] = JSON.parse(prompt.slice(prompt.indexOf("[")));
  return JSON.stringify({ posts: [{ id: p.id, gancho: p.gancho, slides: [{ titulo: "", texto: tweet }], legendas: p.legendas }] });
};
const pedidosDoPortao = () => llm.prompts.filter((p) => p.startsWith("POSTS:") && p.includes("tweet da arte"));

beforeEach(() => {
  llm.prompts = [];
  llm.correcao = (p) => p.slice(0, 0);
  llm.portugues = () => JSON.stringify({ correcoes: [] });
});

describe("portão no motor", () => {
  it("tweet longo volta uma vez ao modelo com o motivo; corrigido sai sem o item do portão", async () => {
    llm.resposta = saida([post({})]);
    llm.correcao = reescreveTweet(TWEET_CURTO);
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(pedidosDoPortao()).toHaveLength(1);
    expect(r.posts[0].slides[0].texto).toBe(TWEET_CURTO);
    expect((r.posts[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });

  it("tweet que a reescrita não encurtou vira carrossel (regra do Bruno), sem ir para revisão nem a uma 2ª chamada", async () => {
    llm.resposta = saida([post({})]);
    llm.correcao = reescreveTweet(TWEET_LONGO);
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(pedidosDoPortao()).toHaveLength(1);
    // Rodada 15: o tweet que não cabe vira carrossel de prints (fio), no print.
    expect(r.posts[0].template).toBe("print-x");
    expect(r.posts[0].fio).toBe(true);
    expect(r.posts[0].revisao?.some((i) => i.texto.startsWith(PREFIXO_PORTAO))).toBe(false);
  });

  it("[PREENCHER] não vai à reescrita do portão", async () => {
    llm.resposta = saida([post({ slides_ou_arte: [{ titulo: "", texto: TWEET_CURTO }], legenda: "Foram [PREENCHER: o número] indicações no mês.\n\n1. Atenda no mesmo dia.\n2. Anote o nome de quem indicou.\n3. Agradeça a indicação." })]);
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.prompts.filter((p) => p.startsWith("POSTS:") && p.includes("marcador sobrando"))).toHaveLength(0);
    expect((r.posts[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });
});

describe("portão nos roteiros, no motor", () => {
  const roteiroModelo = (gancho: string) => ({
    titulo: "Três sinais de filtro sujo", rede: "instagram", duracao_seg: 45, gancho, gancho_tela: "Seu ar pinga água?",
    cenas: [
      { fala: "Abri esse filtro ontem, olha a poeira.", texto_tela: "Filtro de 6 meses", como_gravar: "Mostre o filtro sujo em close, na mão." },
      { fala: "Primeiro sinal: cheiro de mofo quando liga.", texto_tela: "1. Cheiro de mofo" },
      { fala: "Segundo: o ar sai fraco mesmo no máximo.", texto_tela: "2. Ar fraco" },
      { fala: "Terceiro: pinga água na parede.", texto_tela: "3. Pinga água" },
    ],
    chamada_final: "Salve e confira o seu antes do verão.",
    legenda: "Quanto tempo faz que você não olha o filtro do ar?\n\nConta aqui embaixo.",
    objetivo: "gerar_clientes", origem_tema: "site",
  });

  // Pauta de verificação da R13: gancho com enchimento é régua interna; reprovado de novo, segue sem aviso ao founder.
  it("roteiro com enchimento volta ao modelo (até 2 vezes); reprovado de novo, segue sem item do portão", async () => {
    const enchido = "Pois é, todo mês alguém me pergunta isso. Seu ar pinga água?";
    llm.resposta = JSON.stringify({ posts: [post({ slides_ou_arte: [{ titulo: "", texto: TWEET_CURTO }] })], roteiros: [roteiroModelo(enchido)], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
    const pedidosRoteiro: string[] = [];
    llm.correcao = (p) => p.slice(0, 0);
    const original = llm.resposta;
    // A reescrita do roteiro ("ROTEIRO:") devolve o mesmo roteiro com o gancho ainda enchido.
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    for (const p of llm.prompts) if (p.startsWith("ROTEIRO:")) pedidosRoteiro.push(p);
    expect(original).toContain("Pois é");
    expect(pedidosRoteiro.length).toBeLessThanOrEqual(2);
    const v = r.roteiros?.[0];
    expect(v?.revisao?.some((i) => i.texto.startsWith(PREFIXO_PORTAO))).toBe(false);
  });
});

describe("português depois da reescrita do portão (banca: 'horário combado')", () => {
  it("o texto que a reescrita do portão escreveu passa de novo pela revisão de português", async () => {
    llm.resposta = saida([post({})]);
    // A reescrita do portão encurta o tweet e escreve um erro na legenda.
    llm.correcao = (prompt: string) => {
      const [p] = JSON.parse(prompt.slice(prompt.indexOf("[")));
      return JSON.stringify({ posts: [{ id: p.id, gancho: p.gancho, slides: [{ titulo: "", texto: TWEET_CURTO }], legendas: { instagram: "Qual o horário combado?\n\n1. Atenda no mesmo dia.\n2. Anote quem indicou.\n3. Agradeça a indicação." } }] });
    };
    llm.portugues = (prompt: string) => {
      const itens = JSON.parse(prompt.slice(prompt.indexOf("["))) as { id: string; texto: string }[];
      return JSON.stringify({ correcoes: itens.filter((i) => i.texto.includes("combado")).map((i) => ({ id: i.id, texto: i.texto.replace("combado", "combinado") })) });
    };
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    const leg = Object.values(r.posts[0].legendas).join(" ");
    expect(leg).toContain("horário combinado");
    expect(leg).not.toContain("combado");
  });
});

describe("trava de fórmula entre marcas no mesmo processo (banca: 15% para 17%)", () => {
  it("a 2ª marca que usa a fórmula da 1ª nesta semana volta para reescrita", async () => {
    const { limparRegistroLocal } = await import("@/lib/qualidade/repeticao");
    limparRegistroLocal();
    const comFormula = post({ gancho: "Quase fechei a loja em 2019", slides_ou_arte: [{ titulo: "", texto: TWEET_CURTO }] });
    llm.resposta = saida([comFormula]);
    await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    llm.prompts = [];
    await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.prompts.some((p) => p.startsWith("POSTS:") && /quase fechei/i.test(p) && /fórmula/.test(p))).toBe(true);
  });
});
