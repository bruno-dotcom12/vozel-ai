// Rodada 13, de ponta a ponta no lote em paralelo (LLM falso, sem banco): cada post nasce de um viral do radar com
// receita, o pedido leva o bloco VIRAL DE ORIGEM, e a pauta sai com viral_origem, padrão, prova sem @ e o Reels de
// origem nos roteiros. Sem viral com receita, o motor segue como antes e o log conta sem_viral_origem.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

const estado = vi.hoisted(() => ({ pedidos: [] as string[], virais: null as unknown, casamento: null as unknown, estrategia: null as unknown }));

vi.mock("@/lib/radar/origem", async (original) => ({
  ...(await original<typeof import("@/lib/radar/origem")>()),
  viraisParaOLote: async () => estado.virais,
}));

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (sistema: string) => {
      if (sistema.startsWith("Você revisa o português")) return JSON.stringify({ correcoes: [] });
      if (sistema.startsWith("Você corrige frases de roteiros")) return JSON.stringify({ textos: [] });
      if (sistema.startsWith("Você casa cada vaga")) return JSON.stringify(estado.casamento ?? {});
      if (sistema.startsWith("Você é o estrategista")) return JSON.stringify(estado.estrategia ?? {});
      return JSON.stringify({});
    },
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string) => {
      estado.pedidos.push(pedido);
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      const v = /escreva só o roteiro do vídeo (\d+)/.exec(pedido);
      if (v) {
        return JSON.stringify({ roteiros: [{
          titulo: `Vídeo ${v[1]}`, rede: "instagram", gancho: "Você sabe quanto custa abrir cedo?", gancho_tela: "Quanto custa abrir cedo?",
          cenas: [{ fala: `Abri a loja mais cedo no mês ${v[1]}.`, texto_tela: "Abri mais cedo" }, { fala: "Anotei quem entrava.", texto_tela: "Anotei quem entrava" }],
          chamada_final: "Comenta CEDO que eu te conto.", legenda: "Você já testou abrir mais cedo?",
        }] });
      }
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "", avisos: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { viral } from "./fixtures-r13";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Você abre a loja no horário certo ${k}?`,
  slides_ou_arte: [
    { titulo: `Você abre a loja no horário certo ${k}?`, texto: "" },
    { titulo: "Abri uma hora mais cedo", texto: "Por um mês inteiro." },
    { titulo: "Quem entrou primeiro", texto: "Gente indo trabalhar." },
    { titulo: "O que mudou", texto: "O caixa da manhã dobrou." },
    { titulo: "E na sua loja?", texto: "Conta aqui." },
    { titulo: "Teste uma semana", texto: "E me conta." },
  ],
  legenda: `Você abre a loja no horário certo ${k}?\n\nAbri uma hora mais cedo por um mês e o caixa da manhã dobrou.`, hashtags: [], origem_tema: "founder",
  padrao_referencia: { nome: "Carrossel com gancho de curiosidade", fonte_url: "" },
});

beforeEach(() => {
  estado.pedidos = [];
  estado.casamento = null;
  estado.estrategia = null;
  vi.stubEnv("DEMO_MODE", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cada post nasce de um viral real", () => {
  it("o pedido leva o viral, e a pauta sai com viral_origem, padrão, prova sem @ e o Reels de origem nos roteiros", async () => {
    // O caminho da R13 (sem o estrategista da R15, que tira o emprestado sem ficha de linguagem igual).
    vi.stubEnv("ESTRATEGISTA", "0");
    vi.spyOn(console, "info").mockImplementation(() => {});
    estado.virais = {
      nicho: "fintech",
      posts: [
        { viral: viral("v1", { multiplo: 12, layout: "foto-cheia", dias: 9 }), emprestado: false },
        { viral: viral("v2", { multiplo: 9, layout: "so-tipografia", tipo: "contraintuitivo" }), emprestado: false },
        { viral: viral("v3", { multiplo: 8, layout: "objeto", tipo: "numero" }), emprestado: true },
      ],
      videos: [
        { viral: viral("r1", { formato: "video", multiplo: 10, laminas: 3 }), emprestado: false },
        { viral: viral("r2", { formato: "video", multiplo: 7, tipo: "historia-pessoal", laminas: 3 }), emprestado: false },
      ],
    };
    const a = await analisar({ ...cora, url: "https://r13.com.br", dominio: "r13.com.br" }, { quantidade: 3, identificadores: [], preferencias: pref });
    const pedidosDePost = estado.pedidos.filter((p) => /escreva só o post/.test(p));
    expect(pedidosDePost.length).toBe(3);
    expect(pedidosDePost.every((p) => p.includes("VIRAL DE ORIGEM"))).toBe(true);
    expect(a.posts.map((p) => p.viral_origem?.id).sort()).toEqual(["v1", "v2", "v3"]);
    const p1 = a.posts.find((p) => p.viral_origem?.id === "v1")!;
    expect(p1.padrao_inspirador).toBe("carrossel--pergunta");
    // Revisão da R13: o número do viral de origem mora só na origem (ao lado da miniatura), e o viral de origem nunca
    // vai para os de referência ("Ver virais parecidos" mostra o @).
    expect(p1.por_que_este?.prova).toBeUndefined();
    expect(p1.viral_origem?.numero).toBe("12x o normal do perfil");
    expect(p1.virais_ref ?? []).not.toContain("v1");
    expect(JSON.stringify(a.posts.map((p) => p.por_que_este))).not.toContain("@");
    expect(a.posts.find((p) => p.viral_origem?.id === "v3")?.viral_origem?.emprestado).toBe(true);
    // Roteiros: um Reels de origem por roteiro.
    expect(estado.pedidos.filter((p) => /VIRAL DE ORIGEM \(Reels\)/.test(p)).length).toBe(a.roteiros?.length);
    expect(a.roteiros?.[0]?.viral_origem?.id).toBe("r1");
    expect(a.roteiros?.[0]?.prova).toMatch(/^Um vídeo assim teve 10x/);
  });

  it("Rodada 15: com o estrategista, o pedido de cada post leva a estratégia, o viral dela e o fio", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    estado.virais = {
      nicho: "fintech",
      posts: [
        { viral: viral("v1", { multiplo: 12, layout: "foto-cheia", dias: 9 }), emprestado: false },
        { viral: viral("v2", { multiplo: 9, layout: "so-tipografia", tipo: "contraintuitivo" }), emprestado: false },
        { viral: viral("pr", { formato: "print-tweet", multiplo: 8, layout: "print", laminas: 1 }), emprestado: false },
      ],
      videos: [],
    };
    const vaga = (v: string, forma: string, formato: string) => ({
      vaga: v, objetivo_do_post: "fazer a dona querer abrir mais cedo", leitor: "dona de loja de bairro", o_que_o_leitor_sente: "medo de perder venda",
      teste_do_leitor: "ela perde cliente toda manhã", assunto: `assunto ${v}`, fatos_que_sustentam: ["Abri uma hora mais cedo por um mês."], memoria_usada: [],
      forma: { id: forma, por_que: "abre com pergunta", o_que_seguir: "a conta da manhã", forma_copiavel: 9 }, formato,
      ganchos: [{ texto: `Por que eu perdia cliente toda manhã ${v}?`, tipo: "confissão", entende: 9, sente_na_pele: 9, misterio: 9, alguem_liga: 8 }],
      gancho_escolhido: `Por que eu perdia cliente toda manhã ${v}?`, por_que_este: "confissão", fora_por_anti_marketing: ["o dia em que a loja não abriu"], o_que_o_leitor_pensa_da_marca: "", a_venda: "",
    });
    estado.estrategia = { o_que_funciona: ["confissão"], vagas: [vaga("p1", "pr", "fio"), vaga("p2", "v1", "carrossel")] };
    await analisar({ ...cora, url: "https://r15e.com.br", dominio: "r15e.com.br" }, { quantidade: 2, identificadores: [], preferencias: pref });
    const p1 = estado.pedidos.find((p) => /escreva só o post 1/.test(p))!;
    const p2 = estado.pedidos.find((p) => /escreva só o post 2/.test(p))!;
    expect(p1).toContain("ESTRATÉGIA DESTE POST");
    expect(p1).toContain("CARROSSEL DE PRINTS");
    expect(p1).toContain("o dia em que a loja não abriu");
    expect(p2).toContain("Por que eu perdia cliente toda manhã p2?");
    // Plano de chamadas: sem escolha do founder, o recomendado; cada post leva a chamada da vaga.
    expect(p1).toContain("chamada deste post");
    expect(p2).toContain("chamada deste post");
    expect(info.mock.calls.some((c) => /plano de chamadas \(recomendado\)/.test(String(c[0])))).toBe(true);
    expect(info.mock.calls.some((c) => /estrategista: 2 de \d+ vagas/.test(String(c[0])))).toBe(true);
  });

  it("casamento: a vaga leva o viral que a IA casou com a empresa, com o motivo na tela e o ângulo no pedido", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    estado.virais = {
      nicho: "fintech",
      posts: [
        { viral: viral("v1", { multiplo: 12, layout: "foto-cheia", dias: 9 }), emprestado: false },
        { viral: viral("v2", { multiplo: 9, layout: "so-tipografia", tipo: "contraintuitivo" }), emprestado: false },
        { viral: viral("v3", { multiplo: 8, layout: "objeto", tipo: "numero" }), emprestado: false },
      ],
      videos: [{ viral: viral("r1", { formato: "video", multiplo: 10, laminas: 3 }), emprestado: false }],
    };
    estado.casamento = { escolhas: [{ vaga: "p1", viral_id: "v3", motivo: "Mostra a conta que o dono evita, como a da loja que abre cedo.", angulo: "A loja que abriu mais cedo entra como a conta da manhã." }] };
    const a = await analisar({ ...cora, url: "https://r13c.com.br", dominio: "r13c.com.br" }, { quantidade: 2, identificadores: [], preferencias: pref });
    const p = a.posts.find((x) => x.viral_origem?.id === "v3");
    expect(p?.viral_origem?.motivo).toBe("Mostra a conta que o dono evita, como a da loja que abre cedo.");
    expect(estado.pedidos.some((x) => /escreva só o post 1/.test(x) && x.includes("A loja que abriu mais cedo entra como a conta da manhã."))).toBe(true);
    expect(info.mock.calls.some((c) => /casamento: 1 de \d+ vagas pela IA/.test(String(c[0])))).toBe(true);
  });

  it("sem viral com receita: comportamento de antes, e o log conta sem_viral_origem", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    estado.virais = { nicho: "fintech", posts: [], videos: [] };
    const a = await analisar({ ...cora, url: "https://r13b.com.br", dominio: "r13b.com.br" }, { quantidade: 2, identificadores: [], preferencias: pref });
    expect(a.posts.length).toBe(2);
    expect(a.posts.every((p) => !p.viral_origem)).toBe(true);
    expect(estado.pedidos.some((p) => p.includes("VIRAL DE ORIGEM"))).toBe(false);
    expect(info.mock.calls.some((c) => String(c[0]).includes("sem_viral_origem: 2 de 2"))).toBe(true);
  });
});
