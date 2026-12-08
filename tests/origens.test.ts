import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null, salvarAnalise: async () => undefined, contarUso: async () => 0, registrarUso: async () => undefined,
    listarDecisoes: async () => [], listarResultados: async () => [], listarVirais: async () => [], buscarAnalise: async () => null,
  },
}));
const llm = vi.hoisted(() => ({ resposta: "" }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({ nome: "falso", gerar: async () => llm.resposta }),
}));

import { aprovadosSemEdicao, semanaDe } from "@/lib/aprendizado/metricas";
import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { dataEmBrasilia, origemDaFoto, origemDaMemoria, origensDosPosts, veioDe, type OrigensRepository } from "@/lib/origens";

const M1 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const M2 = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const F1 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Veio de: rótulos", () => {
  it("fonte da memória com data em Brasília e âncora do item", () => {
    expect(dataEmBrasilia("2026-09-28T02:00:00Z")).toBe("2026-09-27");
    expect(origemDaMemoria(M1, "entrevista", "2026-09-28T15:00:00Z")).toEqual({ tipo: "entrevista", rotulo: "entrevista de 28/09", data: "2026-09-28", item: { aba: "memoria", ancora: `memoria-${M1}` } });
    expect(origemDaMemoria(M1, "fala", "2026-09-27T12:00:00Z").rotulo).toBe("sua fala de 27/09");
    expect(origemDaMemoria(M1, "whatsapp_audio", null).rotulo).toBe("seu WhatsApp");
    expect(origemDaMemoria(M1, "onboarding", "2026-09-27T12:00:00Z").rotulo).toBe("o que você contou no cadastro");
    expect(origemDaMemoria(M1, "material", null)).toMatchObject({ tipo: "documento", rotulo: "seu material" });
    expect(origemDaFoto(F1, "upload")).toEqual({ tipo: "foto", rotulo: "foto sua", item: { aba: "fotos", ancora: `midia-${F1}` } });
    expect(origemDaFoto(F1, "gerada_ia").rotulo).toBe("foto sua criada com IA");
  });

  it("ordem: memória (sem repetir), foto; origem do tema só sem memória; item apagado sai", () => {
    const info = {
      memoria: new Map([[M1, { fonte: "entrevista" as const, criado_em: "2026-09-28T15:00:00Z" }], [M2, { fonte: "entrevista" as const, criado_em: "2026-09-28T16:00:00Z" }]]),
      midias: new Map([[F1, { origem: "upload" as const }]]),
    };
    const v = veioDe({ id: "p1", memoria_usada: [M1, M2], origem_tema: "founder", midia_id: F1 }, info);
    expect(v.map((x) => x.rotulo)).toEqual(["entrevista de 28/09", "foto sua"]);
    expect(veioDe({ id: "p2", memoria_usada: ["apagado"], origem_tema: "site" }, info).map((x) => x.rotulo)).toEqual(["seu site"]);
    expect(veioDe({ id: "p3", origem_tema: "nicho" }, info)[0]).toMatchObject({ tipo: "nicho" });
    expect(veioDe({ id: "p4" }, info)).toEqual([]);
  });

  it("origensDosPosts: uma leitura de cada, só ids válidos", async () => {
    const repo: OrigensRepository = {
      memoria: vi.fn(async (_s, ids: string[]) => new Map(ids.map((id) => [id, { fonte: "fala" as const, criado_em: "2026-09-26T12:00:00Z" }]))),
      midias: vi.fn(async () => new Map()),
    };
    const r = await origensDosPosts(scope, [{ id: "p1", memoria_usada: [M1, "nome-de-campo"] }, { id: "p2", memoria_usada: [M1], midia_id: F1 }], repo);
    expect(repo.memoria).toHaveBeenCalledTimes(1);
    expect(vi.mocked(repo.memoria).mock.calls[0][1]).toEqual([M1]);
    expect(r.p1[0].rotulo).toBe("sua fala de 26/09");
    expect(r.p2.map((x) => x.rotulo)).toEqual(["sua fala de 26/09", "foto sua"]);
  });
});

describe("Veio de no motor", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  let n = 0;
  const marca = () => ({ ...cora, url: `https://origem-${++n}.com.br`, dominio: `origem-${n}.com.br` });
  const pref = preferenciasSchema.parse({ perfil_alvo: "founder", publico_alvo: "Donas de loja" });
  const memoria: MemoriaMotor = { itens: [{ id: M1, perfil: "founder", tipo: "historia", texto: "Quase fechei a loja no primeiro ano.", fonte: "entrevista", usado_em_posts: 0, similaridade: 0.8 }], estilo: {} };
  const saida = (extra: object) => JSON.stringify({ posts: [{ post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Quase fechei a loja", slides_ou_arte: [{ titulo: "Quase fechei a loja", texto: "x" }, { titulo: "a", texto: "b" }], legenda: "Quase fechei a loja no primeiro ano. Foi assim que aprendi a olhar o caixa todo dia.", hashtags: [], origem_tema: "founder", ...extra }], roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
  const ponte = { buscar: async () => memoria, marcarUsados: async () => undefined };

  it("com conta: veio_de com a data real da memória", async () => {
    llm.resposta = saida({ memoria_usada: [M1] });
    const origens = vi.fn(async (posts: { id: string }[]) =>
      Object.fromEntries(posts.map((p) => [p.id, [{ tipo: "entrevista" as const, rotulo: "entrevista de 28/09", data: "2026-09-28" }]])));
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, memoria: ponte, origens });
    expect(a.posts[0].veio_de).toEqual([{ tipo: "entrevista", rotulo: "entrevista de 28/09", data: "2026-09-28" }]);
  });

  it("leitura da conta falhou: fica a fonte que o motor sabe, sem data; sem conta, a origem do tema", async () => {
    llm.resposta = saida({ memoria_usada: [M1] });
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, memoria: ponte, origens: async () => { throw new Error("x"); } });
    expect(a.posts[0].veio_de?.[0]).toMatchObject({ tipo: "entrevista", rotulo: "entrevista", item: { ancora: `memoria-${M1}` } });
    llm.resposta = saida({ origem_tema: "site" });
    const b = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(b.posts[0].veio_de).toEqual([{ tipo: "site", rotulo: "seu site" }]);
  });
});

describe("aprovados sem edição", () => {
  const d = (decisao: "aprovado" | "recusado" | "editado", editado: boolean, criado_em: string) => ({ analise_id: "a", decisao, primeira_decisao: decisao, editado, controle: false, criado_em });

  it("semana começa na segunda em Brasília", () => {
    expect(semanaDe("2026-09-28T12:00:00Z")).toBe("2026-09-28"); // segunda
    expect(semanaDe("2026-10-04T12:00:00Z")).toBe("2026-09-28"); // domingo
    expect(semanaDe("2026-09-28T02:00:00Z")).toBe("2026-09-21"); // ainda domingo em Brasília
  });

  it("recorte desta pauta: na base dos posts dela, com aprovados e recusados, e a frase diz o recorte", () => {
    const r = aprovadosSemEdicao([d("aprovado", false, "2026-09-29T12:00:00Z"), d("aprovado", false, "2026-09-29T12:00:00Z")], { escopo: "pauta", totalPosts: 8 });
    expect(r).toMatchObject({ escopo: "pauta", total_posts: 8, taxa: 0.25, aprovados: 2, aprovados_sem_edicao: 2, recusados: 0, total_decididos: 2, semanas: [] });
    expect(r.frase).toBe("Nesta pauta: 2 de 8 aprovados, todos sem mudar nada.");
    const misto = aprovadosSemEdicao([d("aprovado", false, "x"), d("editado", true, "x"), d("recusado", false, "x")], { escopo: "pauta", totalPosts: 8 });
    expect(misto.frase).toBe("Nesta pauta: 2 de 8 aprovados, 1 sem mudar nada.");
    expect(aprovadosSemEdicao([], { escopo: "pauta", totalPosts: 8 }).frase).toBe("Nesta pauta, nenhum post decidido ainda.");
  });

  it("aprovação por formato no mesmo recorte (aprovados com ou sem edição sobre avaliados)", () => {
    const f = (decisao: "aprovado" | "recusado" | "editado", formato: string) => ({ ...d(decisao, decisao === "editado", "2026-09-29T12:00:00Z"), formato });
    const r = aprovadosSemEdicao([f("aprovado", "carrossel"), f("editado", "carrossel"), f("recusado", "carrossel"), f("aprovado", "citacao"), d("aprovado", false, "x")]);
    expect(r.por_formato).toEqual([
      { formato: "carrossel", aprovados: 2, avaliados: 3, taxa: 0.667 },
      { formato: "citacao", aprovados: 1, avaliados: 1, taxa: 1 },
    ]);
  });

  it("taxa, série por semana e a frase", () => {
    const r = aprovadosSemEdicao([
      d("aprovado", false, "2026-09-22T12:00:00Z"), d("aprovado", true, "2026-09-22T12:00:00Z"), d("recusado", false, "2026-09-23T12:00:00Z"), d("aprovado", false, "2026-09-24T12:00:00Z"),
      d("aprovado", false, "2026-09-29T12:00:00Z"), d("aprovado", false, "2026-09-30T12:00:00Z"), d("editado", true, "2026-09-30T12:00:00Z"),
    ]);
    expect(r).toMatchObject({ aprovados_sem_edicao: 4, total_decididos: 7, taxa: 0.571 });
    expect(r.semanas).toEqual([
      { semana: "2026-09-21", taxa: 0.5, aprovados_sem_edicao: 2, total: 4 },
      { semana: "2026-09-28", taxa: 0.667, aprovados_sem_edicao: 2, total: 3 },
    ]);
    expect(r).toMatchObject({ escopo: "todas", aprovados: 6, recusados: 1 });
    expect(r.frase).toBe("Em todas as suas pautas: 57% dos posts que você avaliou saíram prontos, sem mudar nada (4 de 7). Subiu de 50% para 67% na última semana.");
    expect(aprovadosSemEdicao([d("aprovado", false, "2026-09-29T12:00:00Z")], { periodoDias: 28 }).frase).toMatch(/^Em todas as suas pautas nos últimos 28 dias: 100%/);
    expect(aprovadosSemEdicao([]).frase).toMatch(/^Aprove ou recuse/);
  });
});
