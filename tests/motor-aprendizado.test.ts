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

// Um LLM de mentira para tudo: o motor recebe a saída do teste; a segunda volta dos tiques ("POSTS:") devolve a
// correção que o teste escolher.
const llm = vi.hoisted(() => ({ prompts: [] as string[], resposta: "", correcao: ((prompt: string) => prompt.slice(0, 0)) as (prompt: string) => string }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (_s: string, prompt: string) => {
      llm.prompts.push(prompt);
      return prompt.startsWith("POSTS:") ? llm.correcao(prompt) : llm.resposta;
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { AVISO_REVISAO_TIQUES } from "@/lib/aprendizado/tiques";
import type { AprendizadoMotor } from "@/lib/aprendizado/contrato";
import type { MemoriaMotor } from "@/lib/memoria/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://apr-${++n}.com.br`, dominio: `apr-${n}.com.br` });

const post = (extra: object) => ({
  post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "Venda por indicação começa no atendimento", slides_ou_arte: [{ titulo: "Venda por indicação", texto: "Começa no atendimento" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: "Venda por indicação começa no atendimento.\n\n1. Atenda no mesmo dia.\n2. Anote o nome de quem indicou.\n3. Agradeça a indicação.", hashtags: [], origem_tema: "site", ...extra,
});
const saida = (posts: object[]) => JSON.stringify({ posts, roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

const aprendizado: AprendizadoMotor = {
  regras: [{ perfil: "founder", regra: "Escrever como quem conversa" }],
  exemplos: [{ perfil: "founder", formato: "carrossel", gancho: "Um gancho aprovado", slides: [], legenda: "Legenda aprovada" }],
  temas_a_evitar: ["Relatório no celular"],
  assinatura: "abc",
};
const memoria: MemoriaMotor = { itens: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", perfil: "founder", tipo: "opiniao", texto: "Indicação vende mais que anúncio.", fonte: "manual", usado_em_posts: 0, similaridade: null }], estilo: {} };

function ponte(controle: boolean) {
  return {
    sortearControle: vi.fn(async () => controle),
    carregar: vi.fn(async (_c: string, ctl: boolean) => (ctl ? { ...aprendizado, regras: [], exemplos: [] } : aprendizado)),
    registrarLote: vi.fn(async () => undefined),
  };
}
const memoriaFalsa = () => ({ buscar: vi.fn(async () => memoria), marcarUsados: vi.fn(async () => undefined) });

beforeEach(() => {
  llm.prompts = [];
  llm.resposta = saida([post({})]);
  llm.correcao = () => "";
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("analisar com aprendizado", () => {
  it("regras, exemplos e temas vão no CONTEXTO e o lote é registrado como normal", async () => {
    const a = ponte(false);
    const m = memoriaFalsa();
    const b = marca();
    const r = await analisar(b, { quantidade: 1, identificadores: [], preferencias: pref, memoria: m, aprendizado: a });
    expect(r.origem).toBe("ia");
    // O domínio da pauta vai junto: exemplos e regras só de pautas desta marca.
    expect(a.carregar).toHaveBeenCalledWith(expect.stringContaining("Público: Donas de loja de bairro"), false, b.dominio);
    expect(llm.prompts[0]).toContain('"regras_do_founder":[{"perfil":"founder","regra":"Escrever como quem conversa"}]');
    expect(llm.prompts[0]).toContain('"exemplos_aprovados"');
    expect(llm.prompts[0]).toContain('"temas_a_evitar":["Relatório no celular"]');
    expect(llm.prompts[0]).toContain('"memoria_founder"');
    expect(a.registrarLote).toHaveBeenCalledWith(r.id, { controle: false, regras: 1, exemplos: 1 });
    expect(r).not.toHaveProperty("controle");
  });

  it("grupo de controle: sem memória, regras e exemplos; temas a evitar ficam", async () => {
    const a = ponte(true);
    const m = memoriaFalsa();
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, memoria: m, aprendizado: a });
    expect(m.buscar).not.toHaveBeenCalled();
    expect(llm.prompts[0]).not.toContain("regras_do_founder");
    expect(llm.prompts[0]).not.toContain("exemplos_aprovados");
    expect(llm.prompts[0]).not.toContain("memoria_founder");
    expect(llm.prompts[0]).toContain("temas_a_evitar");
    expect(a.registrarLote).toHaveBeenCalledWith(r.id, { controle: true, regras: 0, exemplos: 0 });
  });

  it("post com tique volta ao modelo uma vez; corrigido sai limpo", async () => {
    llm.resposta = saida([post({ gancho: "Indicação não é sorte, é método", slides_ou_arte: [{ titulo: "Indicação não é sorte, é método", texto: "Começa no atendimento" }] })]);
    // A segunda volta devolve os mesmos posts com a construção trocada em todos os textos.
    llm.correcao = (prompt) => prompt.slice("POSTS:\n".length).replaceAll("não é sorte, é método", "vem de método").replace(/^\[/, '{"posts":[').replace(/\]$/, "]}");
    const a = ponte(false);
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, aprendizado: a });
    // Rodada 14: o portão também confere a voz (marcas-ia.ts) e pode pedir a sua reescrita; a dos tiques é uma só.
    expect(llm.prompts.filter((p) => p.startsWith("POSTS:") && p.includes("construção"))).toHaveLength(1);
    expect(r.posts[0].gancho).toBe("Indicação vem de método");
    expect(r.posts[0].precisa_revisao ?? []).not.toEqual(expect.arrayContaining([expect.stringContaining(AVISO_REVISAO_TIQUES)]));
  });

  it("tique que continua vai com precisa_revisao", async () => {
    llm.resposta = saida([post({ gancho: "Indicação não é sorte, é método", slides_ou_arte: [{ titulo: "Indicação não é sorte, é método", texto: "Começa no atendimento" }] })]);
    llm.correcao = () => "resposta que não é JSON";
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, aprendizado: ponte(false) });
    expect(r.posts[0].precisa_revisao?.some((x) => x.startsWith(AVISO_REVISAO_TIQUES))).toBe(true);
  });

  // Rodada 14 (decisão do Bruno): a checagem de voz roda sempre, com conta ou sem (antes, sem conta, só a de saúde).
  it("sem conta (sem aprendizado), a checagem de voz roda igual e nada vai para revisão", async () => {
    llm.resposta = saida([post({ gancho: "Indicação não é sorte, é método" })]);
    llm.correcao = (prompt) => prompt.slice("POSTS:\n".length).replaceAll("não é sorte, é método", "vem de método").replace(/^\[/, '{"posts":[').replace(/\]$/, "]}");
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.prompts.filter((p) => p.startsWith("POSTS:") && p.includes("construção")).length).toBeGreaterThanOrEqual(1);
    expect(r.posts[0].precisa_revisao ?? []).not.toEqual(expect.arrayContaining([expect.stringContaining(AVISO_REVISAO_TIQUES)]));
  });

  it("sem memória, nome de campo em memoria_usada sai do post", async () => {
    llm.resposta = saida([post({ origem_tema: "founder", memoria_usada: ["historia", "diferencial"] })]);
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(r.posts[0].memoria_usada).toBeUndefined();
  });

  it("com memória, só fica id que foi para o motor", async () => {
    llm.resposta = saida([post({ memoria_usada: ["objecao_cliente", memoria.itens[0].id] })]);
    const m = memoriaFalsa();
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, memoria: m, aprendizado: ponte(false) });
    expect(r.posts[0].memoria_usada).toEqual([memoria.itens[0].id]);
    expect(m.marcarUsados).toHaveBeenCalledWith([memoria.itens[0].id]);
  });

  it("sorteio do controle fora do ar vira lote normal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = { ...ponte(false), sortearControle: vi.fn(async () => { throw new Error("503"); }) };
    const m = memoriaFalsa();
    await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, memoria: m, aprendizado: a });
    expect(m.buscar).toHaveBeenCalled();
  });

  it("aprendizado fora do ar não derruba a análise", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = { ...ponte(false), carregar: vi.fn(async () => { throw new Error("503"); }) };
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref, aprendizado: a });
    expect(r.origem).toBe("ia");
    expect(llm.prompts[0]).not.toContain("regras_do_founder");
    expect(a.registrarLote).toHaveBeenCalledWith(r.id, { controle: false, regras: 0, exemplos: 0 });
  });
});
