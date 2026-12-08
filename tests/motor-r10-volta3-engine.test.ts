// Rodada 10, 3ª volta (tempo): no lote em paralelo, a checagem com IA dos roteiros (português, tiques, portão) começa
// quando eles ficam prontos, junto com a dos posts, e a versão final usa esse resultado sem checar de novo.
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

const llm = vi.hoisted(() => ({ eventos: [] as string[] }));
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LIMPO = "Abri a loja uma hora mais cedo por um mês.";

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (sistema: string, prompt: string) => {
      if (sistema.startsWith("Você revisa o português")) return JSON.stringify({ correcoes: [] });
      if (sistema.startsWith("Você corrige frases de roteiros")) return JSON.stringify({ textos: [] });
      if (sistema.startsWith("Você revisa roteiros de vídeo curto")) {
        llm.eventos.push("portão do roteiro");
        const r = JSON.parse(prompt.slice(prompt.indexOf("{"))) as { id: string; titulo: string; cenas: unknown[]; chamada_final: string; legenda: string };
        return JSON.stringify({ roteiros: [{ ...r, gancho: LIMPO, gancho_tela: "Abri uma hora mais cedo" }] });
      }
      return JSON.stringify({});
    },
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string) => {
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) {
        // O último post demora: a checagem dos roteiros deve correr enquanto ele é escrito.
        await espera(m[1] === "4" ? 400 : 5);
        if (m[1] === "4") llm.eventos.push("post 4 escrito");
        return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      }
      const v = /escreva só o roteiro do vídeo (\d+)/.exec(pedido);
      if (v) {
        await espera(5);
        return JSON.stringify({ roteiros: [{
          titulo: `Vídeo ${v[1]}`, rede: "instagram", gancho: "Pois é, todo mês alguém me pergunta isso. A loja abre cedo?", gancho_tela: "A loja abre cedo?",
          cenas: [
            { fala: `Abri a loja mais cedo no mês ${v[1]} e anotei quem entrava.`, texto_tela: "Anotei quem entrava", como_gravar: "Mostre o caderno de anotações na mão." },
            { fala: "Primeiro: a padaria do lado mandou cliente.", texto_tela: "1. A padaria mandou cliente" },
            { fala: "Segundo: quem passava para o trabalho entrou.", texto_tela: "2. Quem ia trabalhar entrou" },
          ],
          chamada_final: "Salve e teste uma semana na sua loja.", legenda: "Você já testou abrir mais cedo?\n\nConta aqui embaixo.",
        }] });
      }
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "1. O começo", texto: "Porta a porta" }, { titulo: "2. O meio", texto: "Cliente a cliente" }],
  legenda: `Legenda do post ${k}.\n\n1. Atenda no mesmo dia.\n2. Anote quem indicou.\n3. Agradeça a indicação.`, hashtags: [], origem_tema: "founder",
});

beforeEach(() => {
  llm.eventos = [];
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("checagem dos roteiros antecipada", () => {
  it("o portão dos roteiros corre antes do último post e a versão final usa esse resultado", async () => {
    const a = await analisar({ ...cora, url: "https://volta3.com.br", dominio: "volta3.com.br" }, { quantidade: 4, identificadores: [], preferencias: pref });
    const portoes = llm.eventos.filter((e) => e === "portão do roteiro").length;
    expect(portoes).toBeGreaterThan(0);
    expect(llm.eventos.indexOf("portão do roteiro")).toBeLessThan(llm.eventos.indexOf("post 4 escrito"));
    // Nenhuma reescrita depois do fim dos posts: a final não checa de novo o que já foi checado.
    expect(llm.eventos.slice(llm.eventos.indexOf("post 4 escrito"))).not.toContain("portão do roteiro");
    expect(a.roteiros?.length).toBeGreaterThan(0);
    expect(a.roteiros!.every((r) => r.gancho === LIMPO)).toBe(true);
  });
});
