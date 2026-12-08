// Rodada 17 (pedido do Maestro e da Vitral): o jeito regional que o motor lê (marcação do founder, contexto da marca ou
// legendas do Instagram) fica gravado na análise, para a tela "Sobre você" mostrar e o founder confirmar ou corrigir.
// A ordem da leitura não muda (lerRegionalismo/regionalismoDaMarca): a marcação do founder vence.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const salvas = vi.hoisted(() => ({ analises: [] as unknown[] }));
vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null,
    salvarAnalise: async (a: unknown) => void salvas.analises.push(a),
    contarUso: async () => 0,
    registrarUso: async () => undefined,
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { Analise, PerfilInstagram } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const instagram = (legendas: string[]): PerfilInstagram => ({
  usuario: "marca_teste", nome: "Marca Teste", bio: "", seguidores: null, total_posts: null, foto: null,
  posts: legendas.map((legenda, i) => ({ url: `https://instagram.com/p/${i}`, legenda, curtidas: null, comentarios: null, data: null, formato: "imagem" as const, imagem: null })),
});
const GAUCHAS = ["Bah, chegou a safra nova, tri boa", "Tu já provou a erva da serra? Tri bom"];

const prefCom = (fala_regional?: { usa: boolean; jeito?: string }) =>
  preferenciasSchema.parse({
    perfil_alvo: "empresa",
    objetivos: ["gerar_clientes"],
    publico_alvo: "Donas de loja de bairro",
    ...(fala_regional
      ? {
          contexto_empresa: {
            versao: 1, empresa: "teste-regional.com.br", revisao: 0, materiais: [],
            entendimento: { negocio: "Vende erva-mate.", segmento: "Alimentação", publico: "Quem toma chimarrão", nicho: "alimentacao", evidencias: [], duvidas: [], fonte: "ia", ficha: { fala_regional } },
          },
        }
      : {}),
  });

const rodar = (legendas: string[], pref = prefCom()): Promise<Analise> =>
  analisar({ ...cora, url: "https://teste-regional.com.br", dominio: "teste-regional.com.br", instagram: legendas.length ? instagram(legendas) : undefined }, { quantidade: 2, identificadores: [], preferencias: pref });

beforeEach(() => {
  salvas.analises = [];
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("regionalismo_lido na análise", () => {
  it("duas legendas regionais da própria conta: o jeito, as marcas e a origem 'conta'", async () => {
    const a = await rodar(GAUCHAS);
    expect(a.regionalismo_lido).toMatchObject({ jeito: "gaúcho", origem: "conta" });
    expect(a.regionalismo_lido?.marcas).toEqual(expect.arrayContaining(["bah", "tri"]));
  });

  it("a análise guardada leva o campo (é de lá que a lista de pautas lê)", async () => {
    const a = await rodar(GAUCHAS);
    expect(a.regionalismo_lido).toBeDefined();
    expect(salvas.analises.length).toBeGreaterThan(0);
    expect((salvas.analises.at(-1) as Analise).regionalismo_lido).toEqual(a.regionalismo_lido);
  });

  it("uma legenda só não basta (pode ser fala de alguém citado): sem o campo", async () => {
    const a = await rodar(["O cliente disse: bah, que erva boa", "Safra nova chegando"]);
    expect("regionalismo_lido" in a).toBe(false);
  });

  it("sem Instagram lido, sem o campo", async () => {
    expect("regionalismo_lido" in (await rodar([]))).toBe(false);
  });

  it("a marcação do founder vence a conta: o jeito que ele escreveu, origem 'founder'", async () => {
    const a = await rodar(GAUCHAS, prefCom({ usa: true, jeito: "carioca" }));
    expect(a.regionalismo_lido).toEqual({ jeito: "carioca", marcas: [], origem: "founder" });
  });

  it("o founder que marcou que não usa: nada é lido, mesmo com a conta regional", async () => {
    const a = await rodar(GAUCHAS, prefCom({ usa: false }));
    expect("regionalismo_lido" in a).toBe(false);
  });
});
