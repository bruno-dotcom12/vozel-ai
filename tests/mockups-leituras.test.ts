import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const leituras = vi.hoisted(() => ({ curadoria: vi.fn(), radar: vi.fn(), miniaturas: vi.fn(), metricas: vi.fn() }));
vi.mock("@/lib/virais", async (original) => ({ ...await original<typeof import("@/lib/virais")>(), todosOsVirais: leituras.curadoria }));
vi.mock("@/lib/radar/consultas", async (original) => ({ ...await original<typeof import("@/lib/radar/consultas")>(), buscarVirais: leituras.radar, assinarMiniaturas: leituras.miniaturas }));
vi.mock("@/lib/publicacao/metricas", () => ({ metricasDoNicho: leituras.metricas }));
vi.mock("@/lib/llm/medidor", () => ({ marcarCusto: vi.fn() }));

import { POST } from "@/app/api/mockups/route";
import { DEMOS } from "@/lib/engine/demo";
import { montarMockups, nichoDosMockups } from "@/lib/mockups";
import { nomeDoPerfil } from "@/lib/brand/nome";
import { provasDosMockups, videoDosMockups } from "@/lib/mockups/provas";
import { contextoViralDoNicho, itensDoArquivo } from "@/lib/virais";
import type { BrandProfile } from "@/lib/types";
import type { FiltroRadarEntrada, ViralRadar } from "@/lib/radar/contrato";

const brand = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand as BrandProfile;
const agora = Date.parse("2026-10-08T12:00:00Z");
const itens = itensDoArquivo();
function modelo(extra: Partial<ViralRadar> = {}): ViralRadar {
  return {
    id: "r1", fonte: "meta-business-discovery", nicho: "fintech", rede: "instagram",
    perfil: { usuario: "outro_perfil", nome: "Outro perfil", seguidores: 10000, origem: "curadoria", pais: "BR" },
    formato: "lista", tipo_gancho: "numero", padrao_id: "lista--numero", texto_gancho: "5 gastos esquecidos",
    estrutura: ["Capa com número"], padrao_visual: null, gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem", emocao: "identificacao",
    porque: "Uma lista que ajuda a conferir o caixa", serve_de_modelo: true, modelo: true,
    legenda_curta: "Uma lista", link: "https://www.instagram.com/p/R1/", publicado_em: "2026-10-01T12:00:00Z", lido_em: "2026-10-02T12:00:00Z",
    numeros: { curtidas: 5000, comentarios: 120, visualizacoes: null, compartilhamentos: null }, multiplo: 6, viral: true, verificado: true, idioma: "pt",
    miniatura_caminho: "fintech/r1.webp", ...extra,
  };
}
const video = modelo({ id: "video201", formato: "video", padrao_id: "video--numero", link: "https://www.instagram.com/reel/V201/", miniatura_caminho: "fintech/video201.webp" });
const pedir = () => POST(new Request("https://x.test/api/mockups", { method: "POST", body: JSON.stringify({ brand }) }));
const resultado = (virais: ViralRadar[]) => ({ virais, do_radar: virais.length, radar_ligado: true });

function respostas(radar: ViralRadar[], videos: ViralRadar[]) {
  leituras.radar.mockImplementation(async (f: FiltroRadarEntrada) => resultado(f.formato?.includes("video") ? videos : radar));
}

/** Orquestração anterior, com os mesmos algoritmos reais e leituras simuladas. */
async function antes() {
  const nicho = nichoDosMockups(brand, null);
  const refs = await contextoViralDoNicho(nicho, 20);
  const marca = { nomes: [brand.nome, nomeDoPerfil(brand), brand.dominio.replace(/^www\./, "").split(".")[0]].filter(Boolean), handles: Object.values(brand.handles ?? {}).filter((h): h is string => !!h) };
  const [provas, v] = await Promise.all([provasDosMockups(refs, nicho, { marca }), videoDosMockups(nicho, { marca })]);
  return { mockups: montarMockups(brand, null, refs.map((r) => r.padrao), undefined, provas, v) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(agora);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => { throw new Error("Rede externa proibida neste teste"); });
  leituras.curadoria.mockResolvedValue(itens);
  leituras.metricas.mockResolvedValue([{ padrao_id: "lista--numero", formato: "lista", posts: 6, taxa_salvar_compartilhar: 0.12 }]);
  leituras.miniaturas.mockImplementation(async (vs: ViralRadar[]) => Object.fromEntries(vs.filter((v) => v.miniatura_caminho).map((v) => [v.miniatura_caminho!, `https://miniatura.test/${v.id}`])));
  respostas([modelo()], [video]);
});
afterEach(() => vi.restoreAllMocks());

describe("leituras locais por pedido dos mockups", () => {
  it("reutiliza curadoria e radar geral, mantendo vídeo com filtro e limite próprios", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(leituras.curadoria).toHaveBeenCalledTimes(1);
    expect(leituras.radar).toHaveBeenCalledTimes(2);
    expect(leituras.radar).toHaveBeenCalledWith({ nicho: "fintech", periodo_dias: 90, fontes: ["meta-business-discovery", "simulada"], limite: 100 }, { agora });
    expect(leituras.radar).toHaveBeenCalledWith({ nicho: "fintech", periodo_dias: 90, formato: ["video"], fontes: ["meta-business-discovery", "simulada"], limite: 200 }, { agora });
    expect(leituras.metricas).toHaveBeenCalledWith("fintech", 90);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("não guarda leituras entre pedidos", async () => {
    await pedir();
    await pedir();
    expect(leituras.curadoria).toHaveBeenCalledTimes(2);
    expect(leituras.radar).toHaveBeenCalledTimes(4);
    expect(leituras.metricas).toHaveBeenCalledTimes(2);
  });

  it.each(["com radar", "só curadoria", "sem fontes"])("mantém a resposta da orquestração anterior: %s", async (cenario) => {
    if (cenario !== "com radar") respostas([], []);
    if (cenario === "sem fontes") leituras.curadoria.mockResolvedValue([]);
    const esperado = await antes();
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(esperado);
  });

  it("preserva o vídeo que não veio na consulta geral dos primeiros 100", async () => {
    const r = await pedir();
    const { mockups } = await r.json();
    expect(mockups.some((m: { prova?: { link?: string } }) => m.prova?.link === video.link)).toBe(true);
  });

  it("falha do radar mantém os exemplos da curadoria", async () => {
    leituras.radar.mockRejectedValue(new Error("Radar indisponível"));
    const r = await pedir();
    expect(r.status).toBe(200);
    const { mockups } = await r.json();
    expect(mockups.length).toBeGreaterThanOrEqual(6);
    expect(mockups.some((m: { prova?: { origem?: string } }) => m.prova?.origem === "curadoria")).toBe(true);
  });

  it("falha da curadoria mantém radar e vídeo", async () => {
    leituras.curadoria.mockRejectedValue(new Error("Curadoria indisponível"));
    const r = await pedir();
    expect(r.status).toBe(200);
    const { mockups } = await r.json();
    expect(mockups.some((m: { prova?: { link?: string } }) => m.prova?.link === modelo().link)).toBe(true);
    expect(mockups.some((m: { prova?: { link?: string } }) => m.prova?.link === video.link)).toBe(true);
  });

  it("falha da consulta de vídeo preserva a resposta anterior sem prova de vídeo", async () => {
    leituras.radar.mockImplementation(async (f: FiltroRadarEntrada) => {
      if (f.formato?.includes("video")) throw new Error("Vídeo indisponível");
      return resultado([modelo()]);
    });
    const esperado = await antes();
    const r = await pedir();
    expect(await r.json()).toEqual(esperado);
  });

  it("inicia radar e vídeo antes de esperar a curadoria e não aguarda as métricas para consultar vídeo", async () => {
    let liberar!: (valor: typeof itens) => void;
    leituras.curadoria.mockImplementation(() => new Promise<typeof itens>((resolve) => { liberar = resolve; }));
    const pendente = pedir();
    await vi.waitFor(() => expect(leituras.radar).toHaveBeenCalledTimes(2));
    expect(leituras.metricas).not.toHaveBeenCalled();
    liberar(itens);
    expect((await pendente).status).toBe(200);
  });
});
