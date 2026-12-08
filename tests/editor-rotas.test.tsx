import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  const midia = { chamadas: [] as string[] };
  // Modelo de mentira do ajuste da cena: o teste escolhe a resposta.
  const llm = { resposta: "", gerar: async () => llm.resposta, nome: "falso" };
  return { ...criarContaFalsa(), midia, llm };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage, from: db.sessao.from })) }));
vi.mock("@/lib/store", () => ({ store: { buscarAnalise: async () => null } }));
vi.mock("@/lib/llm", async (original) => ({ ...(await original<typeof import("@/lib/llm")>()), provedorConfigurado: () => db.llm }));
// Mídia da biblioteca: a função da Lente, aqui de mentira (um JPEG pequeno).
vi.mock("@/lib/midias", async () => {
  const s = (await import("sharp")).default;
  const jpg = await s({ create: { width: 40, height: 40, channels: 3, background: "#3366ff" } }).jpeg().toBuffer();
  return {
    listarMidias: vi.fn(async () => [{ id: "11111111-1111-4111-8111-111111111111", analise: { descricao: "Founder atendendo na clínica" } }]),
    pessoasDaMidia: (m: { analise?: { pessoas?: string } | null }) => m.analise?.pessoas ?? null,
    buscarMidia: vi.fn(async (_s: unknown, id: string) => ({ id, largura: 1600, altura: 1067, analise: { descricao: "Founder atendendo na clínica", pessoas: "founder", rosto: null, foco: { x: 0.5, y: 0.4 } }, marcacao: null })),
    dataUriDaMidia: vi.fn(async (_scope: unknown, id: string) => {
      db.midia.chamadas.push(id);
      return { uri: `data:image/jpeg;base64,${jpg.toString("base64")}`, largura: 40, altura: 40, rosto: null, foco: { x: 0.5, y: 0.5 } };
    }),
  };
});

import { GET, PUT, DELETE } from "@/app/api/conta/cenas/[postId]/route";
import { GET as getPng } from "@/app/api/conta/cenas/[postId]/png/route";
import { GET as listar } from "@/app/api/conta/cenas/route";
import { POST as renderCena } from "@/app/api/render/cena/route";
import { POST as ajustar } from "@/app/api/conta/cenas/ajustar/route";
import { DEMOS } from "@/lib/engine/demo";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { fontesUsadas, imagensUsadas } from "@/lib/editor/desenhar";
import type { Cena } from "@/lib/editor/cena";
import { ENV_CONTA } from "./helpers/conta-falsa";

const ORIGEM = "https://example.test";
const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
const post = cora.posts.find((p) => p.template === "capa-gancho")!;
const ANALISE = `demo-${cora.id}`;
const cena = cenaDoModelo(post, cora.brand, "capa-gancho");
const MIDIA = "midia:11111111-1111-4111-8111-111111111111";
const comMidia: Cena = {
  ...cena,
  laminas: [{ ...cena.laminas[0], camadas: [...cena.laminas[0].camadas, { id: "foto", tipo: "imagem", x: 0.1, y: 0.1, w: 0.3, h: 0.2, rotacao: 0, opacidade: 1, travada: false, src: MIDIA, recorte: "cobrir", foco: { x: 0.5, y: 0.5 }, raio: 0, logo: false }] }, ...cena.laminas.slice(1)],
};

const url = (caminho: string) => `${ORIGEM}${caminho}`;
const ctx = (postId: string) => ({ params: Promise.resolve({ postId }) });
const pedido = (metodo: string, caminho: string, corpo?: unknown) =>
  new Request(url(caminho), { method: metodo, headers: { origin: ORIGEM, "content-type": "application/json" }, ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}) });

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.midia.chamadas.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("o que a lâmina usa", () => {
  it("fontes: a da marca no título e no corpo, com os pesos dos blocos; imagens de camada e fundo", () => {
    const fontes = fontesUsadas(cena, 0);
    expect(fontes.find((f) => f.familia === cena.fontes.titulo)?.pesos).toContain(800);
    expect(fontes.find((f) => f.familia === cena.fontes.corpo)?.pesos).toEqual(expect.arrayContaining([400, 700]));
    expect(imagensUsadas(comMidia, 0)).toEqual([MIDIA]);
  });
});

describe("/api/conta/cenas", () => {
  it("sem cena: GET devolve cena nula e versão 0; PUT grava, sobe a versão e confere a versão esperada", async () => {
    expect(await (await GET(pedido("GET", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`), ctx(post.id))).json()).toEqual({ cena: null, versao: 0 });
    const r1 = await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena }), ctx(post.id));
    expect(r1.status).toBe(200);
    expect((await r1.json()).versao).toBe(1);
    const r2 = await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena, versao: 1 }), ctx(post.id));
    expect((await r2.json()).versao).toBe(2);
    const velha = await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena, versao: 1 }), ctx(post.id));
    expect(velha.status).toBe(409);
    expect(await velha.json()).toMatchObject({ codigo: "scene_conflict" });
    const lida = await (await GET(pedido("GET", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`), ctx(post.id))).json();
    expect(lida.versao).toBe(2);
    expect(lida.cena.laminas).toHaveLength(cena.laminas.length);
    expect(await (await listar(pedido("GET", `/api/conta/cenas?analise_id=${ANALISE}`))).json()).toEqual({ cenas: [{ post_id: post.id, versao: 2, laminas: cena.laminas.length }] });
    expect((await DELETE(pedido("DELETE", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`), ctx(post.id))).status).toBe(200);
    expect((await DELETE(pedido("DELETE", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`), ctx(post.id))).status).toBe(404);
  });

  it("cena fora do contrato, sem analise_id, sem sessão e com a conta desligada", async () => {
    expect((await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena: { ...cena, versao: 2 } }), ctx(post.id))).status).toBe(400);
    expect((await GET(pedido("GET", `/api/conta/cenas/${post.id}`), ctx(post.id))).status).toBe(400);
    db.estado.user = null;
    expect((await GET(pedido("GET", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`), ctx(post.id))).status).toBe(401);
    vi.stubEnv("CONTA_ENABLED", "");
    expect((await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena }), ctx(post.id))).status).toBe(503);
  });

  it("PNG da lâmina salva, com a mídia da biblioteca resolvida só pelo dono e cache pela versão", async () => {
    await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena: comMidia }), ctx(post.id));
    const r = await getPng(pedido("GET", `/api/conta/cenas/${post.id}/png?analise_id=${ANALISE}&lamina=0&v=1&largura=270`), ctx(post.id));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toContain("immutable");
    const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    expect(meta.width).toBe(270);
    expect(meta.height).toBe(Math.round((270 * 1350) / 1080));
    expect(db.midia.chamadas).toEqual(["11111111-1111-4111-8111-111111111111"]);
    const semVersao = await getPng(pedido("GET", `/api/conta/cenas/${post.id}/png?analise_id=${ANALISE}&lamina=1`), ctx(post.id));
    expect(semVersao.headers.get("cache-control")).toContain("no-store");
    expect((await getPng(pedido("GET", `/api/conta/cenas/outro-p9/png?analise_id=${ANALISE}`), ctx("outro-p9"))).status).toBe(404);
  }, 30_000);
});

describe("POST /api/render/cena (sem conta)", () => {
  it("desenha a lâmina pedida no tamanho da cena", async () => {
    const r = await renderCena(pedido("POST", "/api/render/cena", { cena, lamina: 1, largura: 216, marca: { nome: "Cora", handle: "@cora" } }));
    expect(r.status).toBe(200);
    const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    expect([meta.width, meta.height]).toEqual([216, 270]);
  }, 30_000);

  it("recusa mídia da biblioteca, cena inválida e corpo grande demais", async () => {
    expect((await renderCena(pedido("POST", "/api/render/cena", { cena: comMidia, lamina: 0 }))).status).toBe(400);
    expect((await renderCena(pedido("POST", "/api/render/cena", { cena: { ...cena, laminas: [] } }))).status).toBe(400);
    const grande = new Request(url("/api/render/cena"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cena, lixo: "x".repeat(210_000) }) });
    expect((await renderCena(grande)).status).toBe(413);
  });
});

describe("POST /api/conta/cenas/ajustar", () => {
  const tituloDaCapa = cena.laminas[0].camadas.find((c) => c.tipo === "texto" && c.vinculo)!;

  it("aplica as operações, usa a foto da biblioteca e manda a decisão do texto vinculado", async () => {
    db.llm.resposta = JSON.stringify({ status: "ok", patch: { operacoes: [
      { op: "texto", lamina: "l1", camada: tituloDaCapa.id, texto: "Cobrar sem virar o chato" },
      { op: "trocar_imagem", lamina: "l1", camada: "fundo", midia_id: "11111111-1111-4111-8111-111111111111" },
    ] }, mudancas: ["Título mais curto", "Sua foto no fundo"] });
    const r = await ajustar(pedido("POST", "/api/conta/cenas/ajustar", { analise_id: ANALISE, post_id: post.id, cena, lamina_atual: 0, instrucao: "título mais curto e minha foto no fundo" }));
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.status).toBe("ok");
    expect(corpo.mudancas).toEqual(["Título mais curto", "Sua foto no fundo"]);
    expect(corpo.cena.laminas[0].fundo).toMatchObject({ tipo: "imagem", src: "midia:11111111-1111-4111-8111-111111111111" });
    await vi.waitFor(() => expect(db.rpcService).toHaveBeenCalledWith("salvar_decisao_post", expect.objectContaining({
      p_dados: expect.objectContaining({ decisao: "editado", post_id: post.id, edicao: expect.objectContaining({ depois: expect.anything() }) }),
    })));
  });

  it("pedido ambíguo volta como pergunta; corpo fora do contrato dá 400", async () => {
    db.llm.resposta = JSON.stringify({ status: "pergunta", pergunta: "Qual texto?" });
    const r = await ajustar(pedido("POST", "/api/conta/cenas/ajustar", { analise_id: ANALISE, post_id: post.id, cena, instrucao: "muda" }));
    expect(await r.json()).toEqual({ status: "pergunta", pergunta: "Qual texto?" });
    expect((await ajustar(pedido("POST", "/api/conta/cenas/ajustar", { analise_id: ANALISE, post_id: post.id, cena, instrucao: "" }))).status).toBe(400);
  });
});

describe("POST /api/render/cena: travas da rota pública", () => {
  const img = (n: number) => ({ id: `x${n}`, tipo: "imagem" as const, x: 0, y: 0, w: 0.1, h: 0.1, rotacao: 0, opacidade: 1, travada: false, src: `https://exemplo.test/${n}.jpg`, recorte: "cobrir" as const, foco: { x: 0.5, y: 0.5 }, raio: 0, logo: false });
  const comImagens = (n: number): Cena => ({ ...cena, laminas: [{ ...cena.laminas[0], camadas: [...cena.laminas[0].camadas, ...Array.from({ length: n }, (_, k) => img(k))] }] });
  const comFonte = (fonte: string): Cena => ({ ...cena, laminas: [{ ...cena.laminas[0], camadas: cena.laminas[0].camadas.map((c) => (c.tipo === "texto" ? { ...c, fonte } : c)) }] });

  it("mais de 4 imagens de fora na lâmina: 400", async () => {
    const r = await renderCena(pedido("POST", "/api/render/cena", { cena: comImagens(5), lamina: 0 }));
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toContain("4 imagens");
  });

  it("fonte fora da lista (e fonte da marca com nome estranho): 400, também no PUT da conta", async () => {
    expect((await renderCena(pedido("POST", "/api/render/cena", { cena: comFonte("Fonte Qualquer 123"), lamina: 0 }))).status).toBe(400);
    expect((await renderCena(pedido("POST", "/api/render/cena", { cena: { ...cena, fontes: { titulo: "x;y", corpo: "Inter" } }, lamina: 0 }))).status).toBe(400);
    const put = await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena: comFonte("Comic Sans MS") }), ctx(post.id));
    expect(put.status).toBe(400);
    // As do editor e as da marca passam.
    expect((await PUT(pedido("PUT", `/api/conta/cenas/${post.id}?analise_id=${ANALISE}`, { cena: comFonte("Anton") }), ctx(post.id))).status).toBe(200);
  });

  it("limite por IP: passou do teto, 429", async () => {
    vi.stubEnv("LIMITE_CENA_POR_IP", "1");
    const ip = { "x-real-ip": "203.0.113.77", "content-type": "application/json" };
    const pedir = () => renderCena(new Request(url("/api/render/cena"), { method: "POST", headers: ip, body: JSON.stringify({ cena, lamina: 0, largura: 120 }) }));
    expect((await pedir()).status).toBe(200);
    const r = await pedir();
    expect(r.status).toBe(429);
  }, 30_000);
});
