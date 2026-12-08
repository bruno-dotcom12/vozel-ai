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

// Um LLM de mentira para tudo: a escrita recebe a saída do teste; a revisão de português ("ITENS:") responde sem JSON
// (não rodou) nas primeiras `falhas` chamadas e com a lista vazia depois.
const llm = vi.hoisted(() => ({ resposta: "", falhas: 0, revisoes: 0 }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (_s: string, prompt: string) => {
      if (!prompt.startsWith("ITENS:")) return prompt.startsWith("POSTS:") ? "" : llm.resposta;
      llm.revisoes++;
      return llm.revisoes <= llm.falhas ? "não consegui revisar" : JSON.stringify({ correcoes: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { ITEM_SEM_REVISAO } from "@/lib/motor/revisao-portugues";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://port-${++n}.com.br`, dominio: `port-${n}.com.br` });
const post = {
  post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "Venda por indicação começa no atendimento", slides_ou_arte: [{ titulo: "Venda por indicação", texto: "Começa no atendimento" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: "Venda por indicação começa no atendimento.", hashtags: [], origem_tema: "site",
};
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

beforeEach(() => {
  llm.resposta = JSON.stringify({ posts: [post], roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
  llm.revisoes = 0;
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("revisão de português na pauta", () => {
  // A pauta de 1 post sai com 1 roteiro: uma revisão para o post e uma para o roteiro.
  it("rodou de primeira: uma chamada por parte e nenhum aviso", async () => {
    llm.falhas = 0;
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(r.roteiros).toHaveLength(1);
    expect(llm.revisoes).toBe(2);
    expect(r.posts[0].precisa_revisao ?? []).not.toContain(ITEM_SEM_REVISAO);
    expect(r.roteiros![0].precisa_revisao ?? []).not.toContain(ITEM_SEM_REVISAO);
  });

  it("o post falhou na primeira e rodou na segunda tentativa: sem aviso", async () => {
    llm.falhas = 1;
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.revisoes).toBe(3);
    expect(r.posts[0].precisa_revisao ?? []).not.toContain(ITEM_SEM_REVISAO);
  });

  it("falhou nas duas: post e roteiro ganham o item de sugestão, que não trava a publicação", async () => {
    llm.falhas = 99;
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.revisoes).toBe(4);
    for (const peca of [r.posts[0], r.roteiros![0]]) {
      expect(peca.precisa_revisao).toContain(ITEM_SEM_REVISAO);
      expect(peca.revisao?.find((i) => i.texto === ITEM_SEM_REVISAO)?.nivel).toBe("sugestao");
    }
  });
});
