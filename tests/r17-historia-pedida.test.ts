// Rodada 17 (pedido do Maestro e da Vitral): o founder escolhe uma história guardada ("Fazer um post sobre isso") e a pauta
// nova nasce dela. O campo vai em preferencias.historia_pedida pelo POST /api/analyze; a primeira vaga de post conta
// essa história. O que se confere: o schema, o que NÃO é gravado na conta, o cache e o pedido do estrategista e dos posts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const guardado = vi.hoisted(() => ({ analises: [] as unknown[], cache: null as unknown }));
vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => guardado.cache,
    salvarAnalise: async (a: unknown) => void guardado.analises.push(a),
    contarUso: async () => 0,
    registrarUso: async () => undefined,
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

const visto = vi.hoisted(() => ({ estrategista: [] as string[], post: [] as string[] }));
const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: `Legenda do post ${k}.`, hashtags: [], origem_tema: "founder",
});
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (sistema: string, prompt: string) => {
      if (sistema.startsWith("Você é o estrategista de conteúdo")) visto.estrategista.push(prompt);
      return JSON.stringify({});
    },
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _p: string, pedido: string) => {
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) {
        visto.post[Number(m[1]) - 1] = pedido;
        return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      }
      if (/escreva só o roteiro do vídeo/.test(pedido)) return JSON.stringify({ roteiros: [] });
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: [] });
    },
  }),
}));

import type { AprendizadoMotor } from "@/lib/aprendizado/contrato";
import { analisar, hashPreferencias } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { pautaDoLote } from "@/lib/motor/paralelo";
import { montarContexto } from "@/lib/motor/contexto";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { pedidoDoEstrategista } from "@/lib/motor/estrategista";
import { contextoContaSchema } from "@/lib/workspace/contexto";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const HISTORIA = "O Bidu parou de latir no apartamento porque passou a chegar cansado da creche.";
const base = { perfil_alvo: "empresa", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" };

describe("historia_pedida nas preferências", () => {
  it("aceita até 300 caracteres e apara os espaços; passou disso, recusa em português", () => {
    expect(preferenciasSchema.parse({ ...base, historia_pedida: `  ${HISTORIA}  ` }).historia_pedida).toBe(HISTORIA);
    expect(preferenciasSchema.parse(base).historia_pedida).toBeUndefined();
    const r = preferenciasSchema.safeParse({ ...base, historia_pedida: "x".repeat(301) });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/300 caracteres/);
  });

  it("não é gravada na conta: o contexto salvo descarta o campo, para não grudar nas pautas seguintes", () => {
    const salvo = contextoContaSchema.parse({ ...base, historia_pedida: HISTORIA });
    expect("historia_pedida" in salvo).toBe(false);
  });

  it("muda a chave do cache: a pauta pedida com uma história não reaproveita a de outra", () => {
    const a = hashPreferencias(preferenciasSchema.parse(base));
    const b = hashPreferencias(preferenciasSchema.parse({ ...base, historia_pedida: HISTORIA }));
    const c = hashPreferencias(preferenciasSchema.parse({ ...base, historia_pedida: `${HISTORIA} Outra.` }));
    expect(new Set([a, b, c]).size).toBe(3);
  });
});

describe("o pedido do estrategista com a história pedida", () => {
  const pref = preferenciasSchema.parse(base);
  const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
  const pauta = pautaDoLote(ctx, 2);
  const entrada = { ctx, pauta, candidatos: [], servem: [], concorrentes: [] };

  it("sem a história, o pedido é o de hoje, byte a byte", () => {
    const hoje = pedidoDoEstrategista(entrada);
    expect(pedidoDoEstrategista({ ...entrada, historiaPedida: undefined })).toBe(hoje);
    expect(pedidoDoEstrategista({ ...entrada, historiaPedida: "   " })).toBe(hoje);
  });

  it("com a história, uma seção antes das vagas diz que a primeira vaga de post a conta, sem recontá-la nas outras", () => {
    const hoje = pedidoDoEstrategista(entrada);
    const com = pedidoDoEstrategista({ ...entrada, historiaPedida: HISTORIA });
    expect(com.split(HISTORIA)).toHaveLength(2);
    expect(com.indexOf(HISTORIA)).toBeLessThan(com.indexOf("# Vagas do lote"));
    const secao = com.slice(com.indexOf("# Pauta pedida"), com.indexOf("# Vagas do lote"));
    expect(secao).toMatch(/primeira vaga de post/);
    expect(secao).toMatch(/não recontam|não reconta/);
    expect(secao).not.toMatch(/—|–/);
    expect(com.replace(secao, "")).toBe(hoje);
  });
});

describe("o motor com a história pedida", () => {
  beforeEach(() => {
    visto.estrategista = [];
    visto.post = [];
    vi.stubEnv("DEMO_MODE", "");
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  const rodar = (historia?: string) =>
    analisar({ ...cora, url: "https://teste-historia.com.br", dominio: "teste-historia.com.br" }, { quantidade: 3, identificadores: [], preferencias: preferenciasSchema.parse({ ...base, ...(historia ? { historia_pedida: historia } : {}) }) });

  it("o estrategista recebe a história pedida", async () => {
    await rodar(HISTORIA);
    expect(visto.estrategista.length).toBeGreaterThan(0);
    expect(visto.estrategista.every((p) => p.includes(HISTORIA))).toBe(true);
  });

  it("sem a história, nenhum pedido do estrategista traz a seção", async () => {
    await rodar();
    expect(visto.estrategista.length).toBeGreaterThan(0);
    expect(visto.estrategista.every((p) => !p.includes("# Pauta pedida"))).toBe(true);
  });

  it("sem estrategista (cai na pauta de antes), a primeira vaga de post leva a história como assunto e as outras não", async () => {
    vi.stubEnv("ESTRATEGISTA", "0");
    await rodar(HISTORIA);
    expect(visto.post[0]).toContain(`- assunto deste post: ${HISTORIA}`);
    for (const outro of visto.post.slice(1)) expect(outro).not.toContain(`- assunto deste post: ${HISTORIA}`);
  });
});

describe("a história pedida vira usada quando o lote é registrado", () => {
  const MOTOR_VAZIO: AprendizadoMotor = { regras: [], exemplos: [], temas_a_evitar: [], assinatura: "" };
  const ponte = (falha = false) => {
    const ordem: string[] = [];
    return {
      ordem,
      sortearControle: async () => false,
      carregar: async () => MOTOR_VAZIO,
      registrarLote: vi.fn(async () => void ordem.push("lote")),
      usarHistoria: vi.fn<(texto: string) => Promise<void>>(async () => {
        ordem.push("usada");
        if (falha) throw new Error("fora do ar");
      }),
    };
  };
  const rodarComConta = (aprendizado: ReturnType<typeof ponte>, historia?: string, extra: { antecipada?: boolean } = {}) =>
    analisar({ ...cora, url: "https://teste-usada.com.br", dominio: "teste-usada.com.br" }, {
      quantidade: 2, identificadores: [], aprendizado, ...extra,
      preferencias: preferenciasSchema.parse({ ...base, ...(historia ? { historia_pedida: historia } : {}) }),
    });

  beforeEach(() => {
    guardado.analises = [];
    guardado.cache = null;
    vi.stubEnv("DEMO_MODE", "");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("depois de registrar o lote, marca a história pedida como usada (o texto que o founder escolheu)", async () => {
    const p = ponte();
    await rodarComConta(p, HISTORIA);
    expect(p.usarHistoria).toHaveBeenCalledWith(HISTORIA);
    expect(p.ordem.indexOf("lote")).toBeGreaterThanOrEqual(0);
    expect(p.ordem.indexOf("lote")).toBeLessThan(p.ordem.indexOf("usada"));
  });

  it("sem história pedida, não marca nada", async () => {
    const p = ponte();
    await rodarComConta(p);
    expect(p.registrarLote).toHaveBeenCalled();
    expect(p.usarHistoria).not.toHaveBeenCalled();
  });

  it("pauta vinda do cache também registra o lote e marca a história", async () => {
    await rodarComConta(ponte(), HISTORIA);
    expect(guardado.analises.length).toBeGreaterThan(0);
    guardado.cache = guardado.analises.at(-1);
    const p = ponte();
    const a = await rodarComConta(p, HISTORIA);
    expect(a.origem).toBe("cache");
    expect(p.usarHistoria).toHaveBeenCalledWith(HISTORIA);
  });

  it("pauta antecipada ainda não é lote: não marca", async () => {
    const p = ponte();
    await rodarComConta(p, HISTORIA, { antecipada: true });
    expect(p.usarHistoria).not.toHaveBeenCalled();
  });

  it("a falha da marcação não derruba a pauta", async () => {
    const a = await rodarComConta(ponte(true), HISTORIA);
    expect(a.posts.length).toBeGreaterThan(0);
  });

  it("ponte antiga, sem usarHistoria (os testes e as rotas de antes), segue como sempre", async () => {
    const { usarHistoria: _u, ...antiga } = ponte();
    void _u;
    const a = await rodarComConta(antiga as ReturnType<typeof ponte>, HISTORIA);
    expect(a.posts.length).toBeGreaterThan(0);
  });
});
