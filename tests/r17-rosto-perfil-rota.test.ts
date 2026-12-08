import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = await vi.hoisted(async () => {
  const { criarMidiasFalsas } = await import("./helpers/midias-falsa");
  const falsa = criarMidiasFalsas();
  // Visão de mentira: responde conforme o que o teste pôs em `leitura`, e guarda o prompt e quantas imagens vieram.
  const visao = {
    leitura: {} as Record<string, unknown>,
    chamadas: [] as { prompt: string; imagens: number }[],
  };
  const llm = {
    nome: "claude:haiku-falso",
    gerar: vi.fn(async () => "{}"),
    gerarComAnexos: vi.fn(async (_s: string, prompt: string, anexos: unknown[]) => {
      visao.chamadas.push({ prompt, imagens: anexos.length });
      return JSON.stringify({
        area_util: null, pessoas: "desconhecido", comparacao: anexos.length > 2 ? { veredito: "mesma", confianca: "alta", motivo: "traços iguais" } : null, quantas_pessoas: 1,
        ambiente: "estúdio", marca_visivel: false, clima: "alegre", descricao: "Retrato de uma mulher sorrindo.",
        rosto: { x: 0.3, y: 0.08, w: 0.4, h: 0.3 }, foco: { x: 0.5, y: 0.23 }, serve_para: ["capa", "citacao"], qualidade: 4,
        texto_na_imagem: null, ideia_de_post: "Apresentar quem está por trás da marca.", ...visao.leitura,
      });
    }),
  };
  return { ...falsa, llm, visao, llmLigado: { valor: true } };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage })) }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => (db.llmLigado.valor ? db.llm : null),
}));
// Embedding de mentira: saco de palavras em 1024 posições, para "combina" ter sentido sem a Voyage.
vi.mock("@/lib/memoria/embeddings", async (original) => {
  const vetor = (t: string) => {
    const v = new Array(1024).fill(0.001);
    for (const p of t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 3))
      v[[...p].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1024, 7)] += 1;
    return v;
  };
  return {
    ...(await original<typeof import("@/lib/memoria/embeddings")>()),
    provedorEmbeddings: () => ({ nome: "voyage", modelo: "falso", embeddar: async () => null }),
    gerarEmbeddings: vi.fn(async (textos: string[]) => textos.map(vetor)),
  };
});

import { GET, POST } from "@/app/api/conta/midias/route";
import { GET as GET_ID, PATCH } from "@/app/api/conta/midias/[id]/route";
import { ENV_CONTA } from "./helpers/conta-falsa";

// Rodada 17, Frente C (Lente, fase 2b): "são você?" pela rota da mídia, com o banco e a visão falsos (nenhum perfil real).
const ORIGEM = "https://example.test";
const ESPERA = { timeout: 10_000 };
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (url: string, metodo: string, corpo: unknown) =>
  new Request(`${ORIGEM}${url}`, { method: metodo, headers: { origin: ORIGEM, "content-type": "application/json" }, body: JSON.stringify(corpo) });
async function foto(cor: string): Promise<Buffer> {
  return sharp({ create: { width: 800, height: 1000, channels: 3, background: cor } }).png().toBuffer();
}
async function enviar(...cores: string[]) {
  const form = new FormData();
  cores.forEach((c, i) => form.append("arquivos", new File([new Uint8Array(Buffer.alloc(0))], `x${i}.png`)));
  form.delete("arquivos");
  for (const [i, c] of cores.entries()) form.append("arquivos", new File([new Uint8Array(await foto(c))], `f${i}.png`, { type: "image/png" }));
  const corpo = new Response(form);
  await POST(new Request(`${ORIGEM}/api/conta/midias`, { method: "POST", headers: { origin: ORIGEM, "content-type": corpo.headers.get("content-type")! }, body: await corpo.arrayBuffer() }));
  await vi.waitFor(() => expect([...db.estado.midias.values()].filter((m) => m.status !== "pendente")).toHaveLength(cores.length), ESPERA);
  return [...db.estado.midias.keys()];
}
/** Uma foto do Instagram já analisada com a pergunta pendente: cópia de uma linha do banco falso com a origem trocada. */
function doInstagram(modelo: string, id: string, analise: object = { parece_founder: "pendente" }) {
  const base = db.estado.midias.get(modelo)!;
  db.estado.midias.set(id, { ...base, id, sha256: `insta-${id}`, origem: "instagram", marcacao: null, analise: { ...(base.analise as object), pessoas: "desconhecido", ...analise } });
  return id;
}

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.llmLigado.valor = true;
  db.visao.leitura = {};
  db.visao.chamadas.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const I1 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
const I2 = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";

describe("PATCH /api/conta/midias/[id] com { sou_eu }", () => {
  it("a lista traz pergunta_founder só na foto do Instagram com a pergunta pendente", async () => {
    const [eu] = await enviar("#112233");
    doInstagram(eu, I1);
    doInstagram(eu, I2, { parece_founder: "nao" });
    const r = await (await GET(new Request(`${ORIGEM}/api/conta/midias`))).json();
    const por = (id: string) => r.midias.find((m: { id: string }) => m.id === id);
    expect(por(I1).pergunta_founder).toBe(true);
    expect(por(I2).pergunta_founder).toBeUndefined();
    expect(por(eu).pergunta_founder).toBeUndefined();
  });

  it("'sim' marca como Sou eu e a pergunta some; 'não' fecha a pergunta sem marcar a foto", async () => {
    const [eu] = await enviar("#112233");
    doInstagram(eu, I1);
    doInstagram(eu, I2);
    const sim = await PATCH(json(`/api/conta/midias/${I1}`, "PATCH", { sou_eu: true }), ctx(I1));
    expect(sim.status).toBe(200);
    expect((await sim.json()).midia).toMatchObject({ marcacao: "founder", pessoas: "founder" });
    const nao = await PATCH(json(`/api/conta/midias/${I2}`, "PATCH", { sou_eu: false }), ctx(I2));
    expect(nao.status).toBe(200);
    const corpo = (await nao.json()).midia;
    expect(corpo.marcacao).toBeNull();
    expect(corpo.pergunta_founder).toBeUndefined();
    expect(corpo.analise.parece_founder).toBe("nao");
    const depois = (await (await GET_ID(new Request(`${ORIGEM}/api/conta/midias/${I2}`), ctx(I2))).json()).midia;
    expect(depois.pergunta_founder).toBeUndefined();
  });

  it("sem pergunta pendente é 409 (foto enviada pela pessoa, ou já respondida); corpo misturado é 400", async () => {
    const [eu] = await enviar("#112233");
    doInstagram(eu, I1);
    expect((await PATCH(json(`/api/conta/midias/${eu}`, "PATCH", { sou_eu: true }), ctx(eu))).status).toBe(409);
    await PATCH(json(`/api/conta/midias/${I1}`, "PATCH", { sou_eu: false }), ctx(I1));
    expect((await PATCH(json(`/api/conta/midias/${I1}`, "PATCH", { sou_eu: true }), ctx(I1))).status).toBe(409);
    expect((await PATCH(json(`/api/conta/midias/${I1}`, "PATCH", { sou_eu: true, marcacao: null }), ctx(I1))).status).toBe(400);
    expect((await PATCH(json(`/api/conta/midias/${I1}`, "PATCH", { sou_eu: "sim" }), ctx(I1))).status).toBe(400);
  });

  it("a foto do Instagram nunca vira 'Sou eu' sem a resposta: depois da análise com referência, fica só a pergunta", async () => {
    // A visão falsa responde "mesma, alta" quando vêm referências; mesmo assim a pessoa segue desconhecida.
    const [eu] = await enviar("#112233");
    await PATCH(json(`/api/conta/midias/${eu}`, "PATCH", { marcacao: "founder" }), ctx(eu));
    const base = db.estado.midias.get(eu)!;
    expect(base.marcacao).toBe("founder");
    doInstagram(eu, I1, {});
    expect(((await (await GET_ID(new Request(`${ORIGEM}/api/conta/midias/${I1}`), ctx(I1))).json()).midia).pessoas).toBe("desconhecido");
  });
});
