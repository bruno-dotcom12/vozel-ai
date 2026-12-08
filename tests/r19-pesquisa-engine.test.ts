// Rodada 19 (Prisma, Onda 2): a pesquisa a cada lote de ponta a ponta no motor (LLM falso, sem banco, sem busca de verdade):
// com PESQUISA_LOTE=1 e conta, os fatos com link vão para o CONTEXTO que a IA lê (ctx.noticias, onde a Forja lê a fonte
// "notícia") e para as fontes do portão; a segunda pauta da mesma conta usa o cache e não busca; sem a chave, nada muda.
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

const estado = vi.hoisted(() => ({ prefixos: [] as string[], pesquisas: 0, urlsDaBusca: [] as string[], resposta: "" }));

vi.mock("@/lib/radar/origem", async (original) => ({
  ...(await original<typeof import("@/lib/radar/origem")>()),
  viraisParaOLote: async () => null,
}));

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: (uso?: string) => ({
    nome: "falso",
    gerar: async () => JSON.stringify({}),
    // A busca de mentira: devolve a resposta combinada e "viu" as páginas combinadas.
    pesquisar:
      uso === "pesquisa"
        ? async (_s: string, _p: string, op: { fontesVistas?: { url: string; titulo: string; idade: string }[]; consultas?: string[] }) => {
            estado.pesquisas++;
            op.fontesVistas?.push(...estado.urlsDaBusca.map((url) => ({ url, titulo: "", idade: "" })));
            op.consultas?.push("busca 1", "busca 2");
            return estado.resposta;
          }
        : undefined,
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, prefixo: string, pedido: string) => {
      estado.prefixos.push(prefixo);
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "", avisos: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema, type PesquisaDaConta } from "@/lib/motor/contrato";
import type { ArmazemDaPesquisa } from "@/lib/motor/pesquisa-lote";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const marca = { ...cora, url: "https://r19-pesquisa.com.br", dominio: "r19-pesquisa.com.br" };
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

const FATO = { titulo: "Cora passa de 3 milhões de clientes", resumo: "A conta digital divulgou a marca em setembro.", url: "https://noticias.exemplo.com/cora-3-milhoes", data: new Date(Date.now() - 12 * 86_400_000).toISOString().slice(0, 10), tipo: "noticia", sobre: "empresa" };

const armazem = () => {
  const g: { v: PesquisaDaConta | null } = { v: null };
  const a: ArmazemDaPesquisa & { g: typeof g } = { g, ler: vi.fn(async () => g.v), gravar: vi.fn(async (p) => { g.v = p; }) };
  return a;
};

beforeEach(() => {
  estado.prefixos = [];
  estado.pesquisas = 0;
  estado.urlsDaBusca = [FATO.url];
  estado.resposta = JSON.stringify({ fatos: [FATO] });
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("ESTRATEGISTA", "0");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a pesquisa a cada lote no motor", () => {
  it("com PESQUISA_LOTE=1 e conta: o fato com link chega ao CONTEXTO da IA e a pesquisa fica guardada", async () => {
    vi.stubEnv("PESQUISA_LOTE", "1");
    const a = armazem();
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref, pesquisa: a });
    expect(estado.pesquisas).toBe(1);
    expect(estado.prefixos.some((p) => p.includes(FATO.titulo) && p.includes(FATO.url))).toBe(true);
    expect(a.g.v?.status).toBe("ok");
    expect(a.g.v?.fatos).toHaveLength(1);
  });

  it("a segunda pauta da mesma conta usa o cache: nenhuma busca nova, o mesmo fato no CONTEXTO", async () => {
    vi.stubEnv("PESQUISA_LOTE", "1");
    const a = armazem();
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref, pesquisa: a });
    estado.prefixos = [];
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref, pesquisa: a });
    expect(estado.pesquisas).toBe(1);
    expect(estado.prefixos.some((p) => p.includes(FATO.url))).toBe(true);
  });

  it("o link que a busca não devolveu é descartado: o CONTEXTO não leva o fato inventado", async () => {
    vi.stubEnv("PESQUISA_LOTE", "1");
    estado.urlsDaBusca = ["https://outro.com/qualquer"];
    const a = armazem();
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref, pesquisa: a });
    expect(estado.prefixos.some((p) => p.includes(FATO.url))).toBe(false);
    expect(a.g.v?.status).toBe("vazia");
  });

  it("sem a chave PESQUISA_LOTE=1: nenhuma busca, o cache nem é lido e o CONTEXTO é o de sempre", async () => {
    const a = armazem();
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref, pesquisa: a });
    expect(estado.pesquisas).toBe(0);
    expect(a.ler).not.toHaveBeenCalled();
    expect(estado.prefixos.some((p) => p.includes(FATO.url))).toBe(false);
  });

  it("sem conta (nenhum armazém): nenhuma busca, mesmo com a chave", async () => {
    vi.stubEnv("PESQUISA_LOTE", "1");
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: pref });
    expect(estado.pesquisas).toBe(0);
  });

  it("não mexe nas preferências de quem chamou (a pesquisa vive só na cópia da pauta)", async () => {
    vi.stubEnv("PESQUISA_LOTE", "1");
    const minhas = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
    await analisar(marca, { quantidade: 1, identificadores: [], preferencias: minhas, pesquisa: armazem() });
    expect(minhas.pesquisa_lote).toBeUndefined();
    expect(minhas.noticias).toEqual([]);
  });
});
