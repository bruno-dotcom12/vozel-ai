// Rodada 17: o jeito regional lido nas legendas do ACERVO da conta (o Instagram da empresa, lido por fora da pauta) também
// fica na análise. Esse é o caminho com IA (o lote em paralelo), com o modelo falso: o que se confere é a análise final.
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

const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: `Legenda do post ${k}.`, hashtags: [], origem_tema: "founder",
});

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async () => JSON.stringify({}),
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _p: string, pedido: string) => {
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      if (/escreva só o roteiro do vídeo/.test(pedido)) return JSON.stringify({ roteiros: [] });
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const GAUCHAS = ["Bah, chegou a safra nova, tri boa", "Tu já provou a erva da serra? Tri bom"];
const acervo = (textos: string[]) => ({ conta: { usuario: "marca_teste", voz: "direta", acima_da_media: [], textos } });

const prefCom = (fala_regional?: { usa: boolean; jeito?: string }) =>
  preferenciasSchema.parse({
    perfil_alvo: "empresa",
    objetivos: ["gerar_clientes"],
    publico_alvo: "Donas de loja de bairro",
    ...(fala_regional
      ? { contexto_empresa: { versao: 1, empresa: "teste-acervo.com.br", revisao: 0, materiais: [], entendimento: { negocio: "Vende erva-mate.", segmento: "Alimentação", publico: "Quem toma chimarrão", nicho: "alimentacao", evidencias: [], duvidas: [], fonte: "ia", ficha: { fala_regional } } } }
      : {}),
  });

const rodar = (textos: string[], pref = prefCom()) =>
  analisar({ ...cora, url: "https://teste-acervo.com.br", dominio: "teste-acervo.com.br", instagram: undefined }, { quantidade: 2, identificadores: [], preferencias: pref, acervoConta: acervo(textos) });

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("regionalismo_lido pelas legendas do acervo da conta", () => {
  it("o acervo com legendas regionais vira o jeito lido, origem 'conta'", async () => {
    const a = await rodar(GAUCHAS);
    expect(a.regionalismo_lido).toMatchObject({ jeito: "gaúcho", origem: "conta" });
    expect(a.regionalismo_lido?.marcas).toEqual(expect.arrayContaining(["bah", "tri"]));
  });

  it("acervo sem regionalismo: sem o campo", async () => {
    const a = await rodar(["Erva fresca direto do produtor.", "Chegou a safra nova de inverno."]);
    expect("regionalismo_lido" in a).toBe(false);
  });

  it("a marcação do founder vence o acervo", async () => {
    const a = await rodar(GAUCHAS, prefCom({ usa: true, jeito: "carioca" }));
    expect(a.regionalismo_lido).toEqual({ jeito: "carioca", marcas: [], origem: "founder" });
  });
});
