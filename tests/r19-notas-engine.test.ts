// Rodada 19, Onda 5 (Forja, T1): o corte de aspas de ponta a ponta no motor (IA falsa, sem banco): com NOTAS_R19=1 a fala entre aspas que as
// fontes não trazem perde as aspas e a fala real do founder (falas_reais) passa; sem a chave, o post sai como o escritor o escreveu.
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

vi.mock("@/lib/radar/origem", async (original) => ({
  ...(await original<typeof import("@/lib/radar/origem")>()),
  viraisParaOLote: async () => null,
}));

const FALA_INVENTADA = "Não vou cobrar de novo, vai parecer que estou desesperado mesmo.";
const FALA_REAL = "Eu fico olhando antes de decidir quem vai para o grupo";

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async () => JSON.stringify({}),
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string) => {
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "", avisos: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const marca = { ...cora, url: "https://r19-notas.com.br", dominio: "r19-notas.com.br" };
const FALAS = [{ id: "f1", caso: "a dona da creche que decide o grupo", fala: FALA_REAL, quem: "a dona da creche", pode_citar_nome: false }];
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro", falas_reais: FALAS });
const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Você abre a loja no horário certo ${k}?`,
  slides_ou_arte: [
    { titulo: `Você abre a loja no horário certo ${k}?`, texto: "" },
    { titulo: "Abri uma hora mais cedo", texto: `Em casa ela pensa: "${FALA_INVENTADA}"` },
    { titulo: "Quem entrou primeiro", texto: `A dona da creche diz: "${FALA_REAL}".` },
    { titulo: "O que mudou", texto: "O caixa da manhã dobrou." },
    { titulo: "E na sua loja?", texto: "Conta aqui." },
    { titulo: "Teste uma semana", texto: "E me conta." },
  ],
  legenda: `Você abre a loja no horário certo ${k}?\n\nAbri uma hora mais cedo por um mês e o caixa da manhã dobrou.`, hashtags: [], origem_tema: "founder",
  padrao_referencia: { nome: "Carrossel com gancho de curiosidade", fonte_url: "" },
});

const texto = (p: { slides: { titulo?: string; texto?: string }[] }) => p.slides.map((s) => `${s.titulo ?? ""} ${s.texto ?? ""}`).join("\n");

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("ESTRATEGISTA", "0");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("T1 no motor: a fala sem fonte perde as aspas", () => {
  it("com NOTAS_R19=1 só a fala inventada perde as aspas; a fala real do founder passa", async () => {
    vi.stubEnv("NOTAS_R19", "1");
    const a = await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref });
    const t = texto(a.posts[0]);
    expect(t).toContain(FALA_INVENTADA);
    expect(t).not.toContain(`"${FALA_INVENTADA}"`);
    expect(t).toContain(`"${FALA_REAL}"`);
  });
  it("sem a chave o post sai como o escritor o escreveu, com as aspas da fala inventada", async () => {
    const a = await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref });
    const t = texto(a.posts[0]);
    expect(t).toContain(`"${FALA_INVENTADA}"`);
    expect(t).toContain(`"${FALA_REAL}"`);
  });
});
