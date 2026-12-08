import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// /api/render/[postId] passa as fotos novas para a arte (Rodada 10): a do slide de foto e as duas do antes e depois.
const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  return { ...criarContaFalsa(), chamadas: [] as string[], uris: {} as Record<string, string>, fotos: [] as (Record<string, string | null> | null | undefined)[] };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage, from: db.sessao.from })) }));
vi.mock("@/lib/store", () => ({ store: { buscarAnalise: async () => null } }));
vi.mock("@/lib/midias", async (original) => {
  const s = (await import("sharp")).default;
  return {
    ...(await original<typeof import("@/lib/midias")>()),
    // Um JPEG de cor própria por mídia, para o teste saber qual foto foi para qual lado.
    dataUriDaMidia: vi.fn(async (_scope: unknown, id: string) => {
      db.chamadas.push(id);
      const cor = `#${id.slice(-6)}`;
      const jpg = await s({ create: { width: 40, height: 40, channels: 3, background: cor } }).jpeg().toBuffer();
      db.uris[id] = `data:image/jpeg;base64,${jpg.toString("base64")}`;
      return { uri: db.uris[id], largura: 40, altura: 40, rosto: null, foco: { x: 0.5, y: 0.5 } };
    }),
  };
});
// Guarda as fotos que a rota entregou ao desenho.
vi.mock("@/lib/render/templates", async (original) => {
  const o = await original<typeof import("@/lib/render/templates")>();
  return { ...o, Arte: (p: Parameters<typeof o.Arte>[0]) => (db.fotos.push(p.fotos), o.Arte(p)) };
});

import { GET } from "@/app/api/render/[postId]/route";
import { ENV_CONTA } from "./helpers/conta-falsa";

const ANTES = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const DEPOIS = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const FOTO = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const brand = { nome: "Pata Mansa", dominio: "", url: "", logo: null, handles: {}, paleta: { primaria: "#1f4b3f", secundaria: "#f2b84b", destaque: "#f7f5ef", fundo: "#f7f6f2", texto: "#16130f" }, fontes: { titulo: "Inter", corpo: "Inter" } };
const base = { id: "x-p1", rede_principal: "instagram", gancho: "O Bidu parou de latir", hashtags: [], padrao_inspirador: "", por_que: "" };
const antesDepois = {
  ...base,
  formato: "antes-depois",
  template: "antes-depois",
  slides: [
    { titulo: "Antes: latia o dia todo", texto: "O condomínio reclamava.", visual: { tipo: "foto", midia_id: ANTES } },
    { titulo: "Depois: dorme tranquilo", texto: "Três vezes por semana na creche.", visual: { tipo: "foto", midia_id: DEPOIS } },
  ],
};
const carrossel = {
  ...base,
  formato: "carrossel",
  template: "capa-gancho",
  slides: [
    { titulo: "Faltou energia com 40 cachorros", texto: "O que fizemos" },
    { titulo: "A tarde mais quente do ano", texto: "Mangueira e baldes.", visual: { tipo: "foto", midia_id: FOTO, grifo: "Mangueira e baldes" } },
    { titulo: "Salve para escolher creche", texto: "E mande para quem tem cachorro." },
  ],
};
const d = (post: unknown) => Buffer.from(JSON.stringify({ post, brand })).toString("base64url");
const pedir = (post: unknown, extra = "") => GET(new Request(`https://example.test/api/render/x-p1?d=${d(post)}${extra}`), { params: Promise.resolve({ postId: "x-p1" }) });

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.chamadas.length = 0;
  db.uris = {};
  db.fotos.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/api/render: fotos novas da Rodada 10", () => {
  it("antes e depois com as duas fotos do visual dos slides, só do dono e com cache privado", async () => {
    const r = await pedir(antesDepois);
    expect(r.status).toBe(200);
    expect(db.chamadas.sort()).toEqual([ANTES, DEPOIS]);
    expect(db.fotos[0]?.antes).toBe(db.uris[ANTES]);
    expect(db.fotos[0]?.depois).toBe(db.uris[DEPOIS]);
    expect(r.headers.get("cache-control")).toMatch(/private/);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  }, 30_000);

  it("os parâmetros antes e depois valem mais que o visual", async () => {
    const outra = "aaaaaaaa-aaaa-4aaa-8aaa-000000000009";
    const r = await pedir(antesDepois, `&antes=midia:${outra}`);
    expect(r.status).toBe(200);
    expect(db.fotos[0]?.antes).toBe(db.uris[outra]);
    expect(db.fotos[0]?.depois).toBe(db.uris[DEPOIS]);
  }, 30_000);

  it("slide de foto do carrossel busca só a mídia do slide pedido", async () => {
    const r = await pedir(carrossel, "&slide=1");
    expect(r.status).toBe(200);
    expect(db.chamadas).toEqual([FOTO]);
    expect(db.fotos[0]?.[FOTO]).toBe(db.uris[FOTO]);
    db.chamadas.length = 0;
    await pedir(carrossel, "&slide=0");
    expect(db.chamadas).toEqual([]);
  }, 30_000);

  it("sem sessão: não busca mídia, desenha sem foto e o cache continua público", async () => {
    db.sessao.auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("sem sessão") } as never);
    const r = await pedir(antesDepois);
    expect(r.status).toBe(200);
    expect(db.chamadas).toEqual([]);
    expect(r.headers.get("cache-control")).toMatch(/public/);
  }, 30_000);

  it("id que não é de mídia é ignorado", async () => {
    const r = await pedir({ ...antesDepois, slides: antesDepois.slides.map((s) => ({ ...s, visual: { tipo: "foto", midia_id: "../../segredo" } })) });
    expect(r.status).toBe(200);
    expect(db.chamadas).toEqual([]);
  }, 30_000);
});
