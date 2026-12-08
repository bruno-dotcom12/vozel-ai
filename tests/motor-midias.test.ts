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

// LLM dos posts de mentira (sem gerarComPrefixo: uma chamada só), guarda o prompt e devolve a saída escolhida.
const llm = vi.hoisted(() => ({ prompts: [] as string[], resposta: "" }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (_s: string, prompt: string) => {
      llm.prompts.push(prompt);
      return llm.resposta;
    },
  }),
}));

import { analisar, chaveCache } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import type { MidiaGuardada, MidiaMotor } from "@/lib/midias/contrato";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { postMotorSchema } from "@/lib/motor/saida";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://fotos-${++n}.com.br`, dominio: `fotos-${n}.com.br` });

const F1 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
const F2 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const contexto: MidiaMotor[] = [
  { id: F1, pessoas: "founder", descricao: "Mulher sorrindo com uma caneca da marca no escritório.", ideia_de_post: "Bastidor do dia a dia.", serve_para: ["capa", "bastidor"] },
  { id: F2, pessoas: "desconhecido", descricao: "Retrato de estúdio com fundo colorido.", ideia_de_post: "Apresentação da fundadora.", serve_para: ["capa", "citacao"] },
];
const guardada = (id: string): MidiaGuardada => ({
  id, origem: "upload", caminho: `midias/w/${id}.jpg`, url_origem: null, largura: 700, altura: 950, status: "analisada", erro: null,
  analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: true, clima: "", descricao: "d", rosto: null, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
  marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: new Date().toISOString(),
});

const post = (extra: object) => ({
  post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "O que uma caneca diz sobre a marca", slides_ou_arte: [{ titulo: "O que uma caneca diz sobre a marca", texto: "Bastidor" }, { titulo: "Dois", texto: "Três" }],
  legenda: "Bastidor da marca.", hashtags: [], origem_tema: "founder", ...extra,
});
const saida = (posts: object[]) => JSON.stringify({ posts, roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
const pref = preferenciasSchema.parse({ perfil_alvo: "ambos", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja" });

beforeEach(() => {
  llm.prompts = [];
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("ROSTO_NA_CAPA", "1"); // Rodada 17: o padrão é desligado até o Bruno decidir; aqui o rosto está ligado
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("fotos no CONTEXTO e na saída", () => {
  it("sem biblioteca (visitante), o CONTEXTO não ganha a chave; biblioteca lida e vazia, lista vazia; com fotos, entram compactas", () => {
    expect("midias_founder" in montarContexto(cora, pref)).toBe(false);
    // Rodada 14 (auditoria, achado 4): a conta sem foto (lista vazia) é diferente do visitante (sem a chave).
    expect(montarContexto(cora, pref, { midias: [] }).midias_founder).toEqual([]);
    expect(montarContexto(cora, pref, { midias: contexto }).midias_founder?.map((m) => m.id)).toEqual([F1, F2]);
  });

  it("o prompt explica as fotos, pede midia_id e proíbe rosto de pessoa real na capa por IA", () => {
    expect(SISTEMA_MOTOR).toMatch(/midias_founder, quando vier, são fotos reais/);
    expect(SISTEMA_MOTOR).toMatch(/"midia_id": ""/);
    expect(SISTEMA_MOTOR).toMatch(/Proibido descrever o rosto ou a aparência de uma pessoa real/);
    expect(SISTEMA_MOTOR).toMatch(/foto de "cena" "pessoal" \(viagem, passeio, lazer\) só em post pessoal ou de bastidor/);
    expect(SISTEMA_MOTOR).toMatch(/a capa ilustrativa é melhor que uma foto sem relação/);
    expect(SISTEMA_MOTOR).not.toMatch(/[—–]/);
  });

  it("midia_id do modelo passa pelo schema; ausente vira vazio", () => {
    expect(postMotorSchema.parse(post({ midia_id: F1 })).midia_id).toBe(F1);
    expect(postMotorSchema.parse(post({})).midia_id).toBe("");
  });

  it("pauta em paralelo: cada foto reservada a um post com capa, a do founder no trilho founder, sem repetir", () => {
    const ctx = montarContexto(cora, { ...pref, formatos_permitidos: ["carrossel", "citacao", "bastidor"] }, { midias: contexto, quantidade: 4 });
    const pauta = pautaDoLote(ctx, 4);
    const comFoto = pauta.filter((p) => p.midia);
    expect(comFoto.map((p) => p.midia!.id).sort()).toEqual([F1, F2].sort());
    const doFounder = pauta.find((p) => p.midia?.id === F1)!;
    expect(doFounder.trilho).toBe("founder");
    expect(["carrossel", "citacao", "dado_de_impacto"]).toContain(doFounder.formato_preferido);
    expect(pedidoDoPost(pauta, doFounder.indice)).toContain(`"midia_id": "${F1}"`);
    // Foto pessoal só vai para o bastidor.
    const pessoal = montarContexto(cora, { ...pref, formatos_permitidos: ["carrossel", "bastidor"] }, {
      midias: [{ ...contexto[1], cena: "pessoal" }], quantidade: 4 });
    const comPessoal = pautaDoLote(pessoal, 4).filter((p) => p.midia);
    expect(comPessoal.every((p) => p.formato_preferido === "bastidor")).toBe(true);
    const semFoto = pauta.find((p) => !p.midia)!;
    expect(pedidoDoPost(pauta, semFoto.indice)).toContain('nenhuma foto reservada para este post: "midia_id" vazio');
  });

  it("fotos novas mudam a chave do cache", () => {
    expect(chaveCache("https://x.com", pref, [], "mem")).not.toBe(chaveCache("https://x.com", pref, [], "mem:fotos:abc"));
  });
});

describe("analisar com a biblioteca de mídias", () => {
  it("fotos vão no CONTEXTO, a escolha do servidor vale e a foto usada é marcada", async () => {
    llm.resposta = saida([post({ midia_id: F1 }), post({ post_id: "p2", trilho: "empresa", midia_id: "inventado", gancho: "Outro assunto qualquer", slides_ou_arte: [{ titulo: "Outro assunto qualquer", texto: "x" }] })]);
    const carregar = vi.fn(async () => ({ todas: [guardada(F1), guardada(F2)], contexto }));
    const escolher = vi.fn(async (posts: { id: string; midia_id?: string }[]) => new Map([[posts[0].id, F1]]));
    const marcarUsadas = vi.fn(async () => undefined);
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref, midias: { carregar, escolher, marcarUsadas } });
    expect(llm.prompts[0]).toContain(`"midias_founder":[{"id":"${F1}"`);
    expect(escolher).toHaveBeenCalledTimes(1);
    const [postsEnviados, todas, enviadas] = escolher.mock.calls[0] as unknown as [{ midia_id?: string }[], MidiaGuardada[], Set<string>];
    expect(postsEnviados[0].midia_id).toBe(F1);
    expect(todas).toHaveLength(2);
    expect([...enviadas]).toEqual([F1, F2]);
    expect(a.posts[0].midia_id).toBe(F1);
    expect(a.posts[1].midia_id).toBeUndefined();
    expect(marcarUsadas).toHaveBeenCalledWith([F1]);
  });

  it("escolha que falha ou mídia indisponível: capa segue por IA, sem midia_id", async () => {
    llm.resposta = saida([post({ midia_id: F1 })]);
    const a = await analisar(marca(), {
      quantidade: 1, identificadores: [], preferencias: pref,
      midias: { carregar: async () => ({ todas: [guardada(F1)], contexto }), escolher: async () => { throw new Error("x"); }, marcarUsadas: async () => undefined },
    });
    expect(a.posts[0].midia_id).toBeUndefined();
    const b = await analisar(marca(), {
      quantidade: 1, identificadores: [], preferencias: pref,
      midias: { carregar: async () => { throw new Error("fora"); }, escolher: async () => new Map(), marcarUsadas: async () => undefined },
    });
    expect(b.posts[0].midia_id).toBeUndefined();
    expect(llm.prompts.at(-1)).not.toContain("midias_founder");
  });

  it("post do founder sem foto que sirva: pede a foto; com consentimento e foto Sou eu, oferece criar com IA (Rodada 17)", async () => {
    const semEscolha = { escolher: async () => new Map<string, string>(), marcarUsadas: async () => undefined };
    llm.resposta = saida([post({})]);
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref,
      midias: { ...semEscolha, carregar: async () => ({ todas: [], contexto: [], rosto: { liberado: true } }) } });
    expect(a.posts[0].pedido_rosto).toBe("sem_foto");
    expect(a.posts[0].oferecer_foto_ia).toBe(true);
    const c = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref,
      midias: { ...semEscolha, carregar: async () => ({ todas: [], contexto: [], rosto: { liberado: false } }) } });
    expect(c.posts[0].pedido_rosto).toBe("sem_foto");
    expect(c.posts[0].oferecer_foto_ia).toBeUndefined();
  });

  it("a foto criada com IA aprovada entra como rosto da capa, sem sugestão (sugerir_midia_id saiu na Rodada 17)", async () => {
    const IA = "bbbbbbbb-bbbb-4bbb-8bbb-000000000099";
    const criada = { ...guardada(IA), origem: "gerada_ia" as const, analise: { ...guardada(IA).analise!, rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.25 } } };
    llm.resposta = saida([post({})]);
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref,
      midias: { escolher: async () => new Map<string, string>(), marcarUsadas: async () => undefined, carregar: async () => ({ todas: [{ ...criada, largura: 1024, altura: 1536 }], contexto: [], rosto: { liberado: true, consentimento: true } }) } });
    expect(a.posts[0].rosto_midia_id).toBe(IA);
    expect(a.posts[0].oferecer_foto_ia).toBeUndefined();
  });

  it("sem conta (sem midias), midia_id que o modelo inventou some", async () => {
    llm.resposta = saida([post({ midia_id: F1 })]);
    const a = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(a.posts[0].midia_id).toBeUndefined();
  });
});
