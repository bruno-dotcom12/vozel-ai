// Rodada 17, Frente C (Lente): o engine decide o rosto de quem conta na hora de gerar o lote e grava no post
// (rosto_midia_id, rosto_fecho_midia_id, pedido_rosto). Desenho: docs/rodada-17/desenho-rosto-no-post.md, seção 2.1.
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

// Dois modos: uma chamada só (aplicarFotos no fim) e o lote em paralelo (a prévia de cada post passa pelo ramo soPost).
const llm = vi.hoisted(() => ({ paralelo: false, resposta: "" }));
const POSTS_PARALELOS = 4;
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async () => (llm.paralelo ? JSON.stringify({}) : llm.resposta),
    aquecer: async () => undefined,
    ...(llm.paralelo
      ? {
          gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string) => {
            const m = /escreva só o post (\d+)/.exec(pedido);
            if (m) return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
            return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: [] });
          },
        }
      : {}),
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { preferenciasSchema } from "@/lib/motor/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://rosto-${++n}.com.br`, dominio: `rosto-${n}.com.br` });

const R1 = "cccccccc-cccc-4ccc-8ccc-000000000001";
const R2 = "cccccccc-cccc-4ccc-8ccc-000000000002";
const R3 = "cccccccc-cccc-4ccc-8ccc-000000000003";
const IA = "cccccccc-cccc-4ccc-8ccc-000000000099";
const guardada = (id: string, extra: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
  id, origem: "upload", caminho: `midias/w/${id}.jpg`, url_origem: null, largura: 1200, altura: 1600, status: "analisada", erro: null,
  analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.25 }, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" } as never,
  marcacao: "founder", usada_em: 0, ultimo_uso: null, criado_em: new Date().toISOString(), ...extra,
});

const postJson = (k: number, extra: object = {}) => ({
  post_id: `p${k}`, trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "1. O começo", texto: "Porta a porta" }, { titulo: "2. O meio", texto: "Cliente a cliente" }],
  legenda: `Legenda do post ${k}.\n\n1. Atenda no mesmo dia.\n2. Anote quem indicou.\n3. Agradeça a indicação.`, hashtags: [], origem_tema: "founder", ...extra,
});
const saida = (posts: object[]) => JSON.stringify({ posts, roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
const pref = (extra: object = {}) => preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja", ...extra });

const sem = { escolher: async () => new Map<string, string>() };
const midias = (todas: MidiaGuardada[], rosto?: { liberado: boolean; consentimento?: boolean }) => {
  const marcarUsadas = vi.fn(async (_ids: string[]) => undefined);
  return { marcarUsadas, op: { ...sem, marcarUsadas, carregar: async () => ({ todas, contexto: [], ...(rosto ? { rosto } : {}) }) } };
};

beforeEach(() => {
  llm.paralelo = false;
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("ROSTO_NA_CAPA", "1"); // o padrão é desligado (banca cega da R17); estes testes valem para a chave ligada
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("o engine grava o rosto de quem conta no post (uma chamada só)", () => {
  it("3 posts do founder, 2 reais e 1 de IA aprovada: capas diferentes, a 3ª fica com a cena (freio) e todas levam a chamada final", async () => {
    llm.resposta = saida([postJson(1), postJson(2), postJson(3)]);
    const m = midias([guardada(R1), guardada(R2), guardada(IA, { origem: "gerada_ia", marcacao: null })], { liberado: true, consentimento: true });
    const a = await analisar(marca(), { quantidade: 3, identificadores: [], preferencias: pref(), midias: m.op });
    expect(a.posts.map((p) => p.rosto_midia_id)).toEqual([R1, R2, undefined]);
    // As chamadas finais saem do fim da fila (a IA, depois as reais), longe das capas sempre que dá.
    expect(a.posts.map((p) => p.rosto_fecho_midia_id)).toEqual([IA, R1, R2]);
    expect(a.posts.every((p, i) => p.rosto_fecho_midia_id !== p.rosto_midia_id || i === -1)).toBe(true);
    expect(a.posts.some((p) => p.pedido_rosto)).toBe(false);
    expect(new Set(m.marcarUsadas.mock.calls.flatMap(([ids]) => ids))).toEqual(new Set([R1, R2, IA]));
  });

  it("sem consentimento ativo a foto de IA não entra", async () => {
    llm.resposta = saida([postJson(1), postJson(2)]);
    const m = midias([guardada(R1), guardada(IA, { origem: "gerada_ia", marcacao: null })], { liberado: false });
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref(), midias: m.op });
    expect(a.posts[0].rosto_midia_id).toBe(R1);
    expect(a.posts[1].rosto_midia_id).toBe(R1);
    expect(a.posts.flatMap((p) => [p.rosto_midia_id, p.rosto_fecho_midia_id])).not.toContain(IA);
  });

  it("conta sem nenhuma foto do founder: nada de rosto e o pedido de foto no post", async () => {
    llm.resposta = saida([postJson(1)]);
    const m = midias([], { liberado: false });
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref(), midias: m.op });
    expect(a.posts[0].rosto_midia_id).toBeUndefined();
    expect(a.posts[0].pedido_rosto).toBe("sem_foto");
    expect(m.marcarUsadas).not.toHaveBeenCalled();
  });

  it("só captura de tela pequena: pedido de foto pequena", async () => {
    llm.resposta = saida([postJson(1)]);
    const m = midias([guardada(R1, { largura: 492, altura: 960 })], { liberado: true });
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref(), midias: m.op });
    expect(a.posts[0].pedido_rosto).toBe("foto_pequena");
  });

  it("post da empresa no Automático fica sem rosto e sem pedido; na preferência Eu, o founder aparece", async () => {
    llm.resposta = saida([postJson(1, { trilho: "empresa" })]);
    const m1 = midias([guardada(R1)], { liberado: true });
    const empresa = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref({ perfil_alvo: "empresa" }), midias: m1.op });
    expect(empresa.posts[0].rosto_midia_id).toBeUndefined();
    expect(empresa.posts[0].pedido_rosto).toBeUndefined();
    const m2 = midias([guardada(R1)], { liberado: true });
    const eu = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref({ perfil_alvo: "empresa", quem_aparece: "eu" }), midias: m2.op });
    expect(eu.posts[0].rosto_midia_id).toBe(R1);
  });

  it("preferência Pessoas genéricas ou Só objetos: nenhum rosto e nenhum pedido", async () => {
    for (const quem_aparece of ["pessoas", "objetos"]) {
      llm.resposta = saida([postJson(1)]);
      const m = midias([guardada(R1)], { liberado: true });
      const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref({ quem_aparece }), midias: m.op });
      expect([a.posts[0].rosto_midia_id, a.posts[0].pedido_rosto], quem_aparece).toEqual([undefined, undefined]);
    }
  });

  it("post com foto do assunto escolhida (midia_id) não gasta capa de rosto, mas leva a chamada final", async () => {
    llm.resposta = saida([postJson(1)]);
    const m = midias([guardada(R1), guardada(R2)], { liberado: true });
    const a = await analisar(marca(), {
      quantidade: 1, identificadores: [], preferencias: pref(),
      midias: { ...m.op, escolher: async (posts: { id: string }[]) => new Map([[posts[0].id, R1]]) },
    });
    expect(a.posts[0].midia_id).toBe(R1);
    expect(a.posts[0].rosto_midia_id).toBeUndefined();
    expect(a.posts[0].rosto_fecho_midia_id).toBe(R2);
  });

  it("sem biblioteca (visitante), o engine não grava nada de rosto", async () => {
    llm.resposta = saida([postJson(1)]);
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref() });
    expect([a.posts[0].rosto_midia_id, a.posts[0].rosto_fecho_midia_id, a.posts[0].pedido_rosto]).toEqual([undefined, undefined, undefined]);
  });

  it("sugerir_midia_id saiu: a foto de IA aprovada entra pela atribuição", async () => {
    llm.resposta = saida([postJson(1)]);
    const m = midias([guardada(IA, { origem: "gerada_ia", marcacao: null })], { liberado: true, consentimento: true });
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref(), midias: m.op });
    expect(a.posts[0].rosto_midia_id).toBe(IA);
    expect("sugerir_midia_id" in a.posts[0]).toBe(false);
  });
});

describe("o engine grava o rosto na prévia de cada post (lote em paralelo, ramo soPost)", () => {
  it("4 posts do founder: capas diferentes em 0, 1 e 3, o freio tira a 3ª, e a versão final mantém o que a prévia gravou", async () => {
    llm.paralelo = true;
    const m = midias([guardada(R1), guardada(R2), guardada(R3)], { liberado: true });
    const a = await analisar(marca(), { quantidade: POSTS_PARALELOS, identificadores: [], preferencias: pref(), midias: m.op });
    const capas = a.posts.map((p) => p.rosto_midia_id);
    expect(capas).toHaveLength(POSTS_PARALELOS);
    expect(capas[2]).toBeUndefined();
    const comRosto = capas.filter((c): c is string => !!c);
    expect(comRosto).toHaveLength(3);
    expect(new Set(comRosto).size).toBe(3);
    expect(a.posts.every((p) => p.rosto_fecho_midia_id && p.rosto_fecho_midia_id !== p.rosto_midia_id)).toBe(true);
  });
});

describe("a chave ROSTO_NA_CAPA", () => {
  it("sem a variável (padrão ligado) o engine grava o rosto da capa e o da chamada final", async () => {
    vi.stubEnv("ROSTO_NA_CAPA", "");
    llm.resposta = saida([postJson(1)]);
    const m = midias([guardada(R1), guardada(R2)], { liberado: true, consentimento: true });
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref(), midias: m.op });
    expect(a.posts[0].rosto_midia_id).toBe(R1);
    expect(a.posts[0].rosto_fecho_midia_id).toBe(R2);
  });

  it("ROSTO_NA_CAPA=0 desliga: o engine não grava rosto nem pedido de foto, e a oferta de foto por IA não nasce", async () => {
    vi.stubEnv("ROSTO_NA_CAPA", "0");
    llm.resposta = saida([postJson(1), postJson(2)]);
    const m = midias([guardada(R1), guardada(R2), guardada(IA, { origem: "gerada_ia", marcacao: null })], { liberado: true, consentimento: true });
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref(), midias: m.op });
    for (const p of a.posts) {
      expect([p.rosto_midia_id, p.rosto_fecho_midia_id, p.pedido_rosto, p.oferecer_foto_ia]).toEqual([undefined, undefined, undefined, undefined]);
    }
    expect(m.marcarUsadas).not.toHaveBeenCalled();
  });
});
