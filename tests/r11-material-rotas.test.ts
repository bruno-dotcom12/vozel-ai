import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Rodada 11: as rotas do material por DM. Dono pela sessão (requireConta), origem do app nas escritas, PDF sob demanda
// na prévia e o link público /m/<token> que redireciona para o link assinado curto do R2.
const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  return { ...criarContaFalsa(), linhas: new Map<string, Record<string, unknown>>(), gravados: [] as string[] };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage, from: db.sessao.from })) }));
vi.mock("@/lib/material/pdf", () => ({ pdfDoMaterial: vi.fn(async () => new TextEncoder().encode("%PDF-1.7 teste")) }));
vi.mock("@/lib/video/r2", () => ({
  r2: () => ({ gravar: async (chave: string) => void db.gravados.push(chave), linkLeitura: (chave: string, s: number) => `https://r2.example/${chave}?s=${s}` }),
}));
vi.mock("@/lib/material", async (original) => {
  const o = await original<typeof import("@/lib/material")>();
  const { createMaterialService } = await import("@/lib/material/servico");
  const { pdfDoMaterial } = await import("@/lib/material/pdf");
  const { r2 } = await import("@/lib/video/r2");
  const repo = {
    ler: async (_s: unknown, a: string, p: string) => (db.linhas.get(`${a}/${p}`) as never) ?? null,
    salvar: async (_s: unknown, a: string, p: string, m: Record<string, unknown>, aprovar: boolean) => {
      const l = { analise_id: a, post_id: p, palavra: m.palavra, texto_dm: m.texto_dm, contato: m.contato, pdf_chave: aprovar ? m.pdf_chave : null, aprovado_em: aprovar ? new Date().toISOString() : null, atualizado_em: new Date().toISOString() };
      db.linhas.set(`${a}/${p}`, l);
      return l as never;
    },
  };
  const s = createMaterialService(repo, {
    r2: () => r2() as never, segredo: () => "segredo-rota", gerarPdf: (p) => pdfDoMaterial(p), buscarPost: o.postDoMaterial, origemApp: () => "https://example.test",
  });
  return { ...o, estadoDoMaterial: s.estado, salvarMaterial: s.salvar, aprovarMaterial: s.aprovar, abrirMaterial: s.abrir };
});

import { GET, PUT, POST } from "@/app/api/conta/material/[postId]/route";
import { GET as previa } from "@/app/api/conta/material/[postId]/previa/route";
import { GET as abrir } from "@/app/m/[token]/route";
import { DEMOS } from "@/lib/engine/demo";
import { ENV_CONTA } from "./helpers/conta-falsa";

const ORIGEM = "https://example.test";
const demo = DEMOS[0];
const post = demo.posts.find((p) => p.template === "capa-gancho") ?? demo.posts[0];
const ctx = { params: Promise.resolve({ postId: post.id }) };
const pedido = (metodo: string, corpo?: unknown, origem: string | null = ORIGEM, query = "") =>
  new Request(`${ORIGEM}/api/conta/material/${post.id}${query}`, {
    method: metodo,
    headers: { "content-type": "application/json", ...(origem ? { origin: origem } : {}) },
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });
const valido = { palavra: "CHECKLIST", texto_dm: "Oi! Aqui está o material.", contato: { tipo: "site", valor: "pedalbom.com.br" } };

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.linhas.clear();
  db.gravados.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/api/conta/material/[postId]", () => {
  it("GET sem material: a sugestão do post, ainda não aprovada", async () => {
    const r = await GET(pedido("GET"), ctx);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ material: { post_id: post.id, salvo: false, aprovado_em: null } });
  });

  it("PUT grava o rascunho; dados ruins dão 400; sem a origem do app, 403", async () => {
    expect((await PUT(pedido("PUT", valido), ctx)).status).toBe(200);
    expect((await PUT(pedido("PUT", { ...valido, palavra: "x" }), ctx)).status).toBe(400);
    expect((await PUT(pedido("PUT", { ...valido, extra: 1 }), ctx)).status).toBe(400);
    expect((await PUT(pedido("PUT", valido, null), ctx)).status).toBe(403);
  });

  it("POST aprova: gera o PDF, guarda e devolve o link público", async () => {
    const r = await POST(pedido("POST", valido), ctx);
    expect(r.status).toBe(200);
    const { material } = await r.json();
    expect(material.aprovado_em).toBeTruthy();
    expect(material.url).toMatch(/^https:\/\/example\.test\/m\//);
    expect(db.gravados).toHaveLength(1);
  });

  it("sem sessão: 401 e nada é gravado", async () => {
    const semSessao = { data: { user: null }, error: new Error("sem sessão") } as never;
    db.sessao.auth.getUser.mockResolvedValueOnce(semSessao).mockResolvedValueOnce(semSessao);
    expect((await GET(pedido("GET"), ctx)).status).toBe(401);
    expect((await POST(pedido("POST", valido), ctx)).status).toBe(401);
    expect(db.gravados).toHaveLength(0);
  });

  it("prévia: o PDF sob demanda, sem guardar; sem contato válido, 400", async () => {
    const r = await previa(pedido("GET", undefined, ORIGEM, "/previa?tipo=site&valor=pedalbom.com.br"), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("cache-control")).toMatch(/private/);
    expect(db.gravados).toHaveLength(0);
    expect((await previa(pedido("GET", undefined, ORIGEM, "/previa?tipo=site&valor=javascript:x"), ctx)).status).toBe(400);
  });
});

describe("/m/<token>", () => {
  it("redireciona para o link assinado curto; token ruim mostra que o material saiu do ar", async () => {
    const { material } = await (await POST(pedido("POST", valido), ctx)).json();
    const token = material.url.split("/m/")[1];
    const r = await abrir(new Request(`${ORIGEM}/m/${token}`), { params: Promise.resolve({ token }) });
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toMatch(/^https:\/\/r2\.example\/materiais\/.*\?s=600$/);
    const ruim = await abrir(new Request(`${ORIGEM}/m/lixo.lixo`), { params: Promise.resolve({ token: "lixo.lixo" }) });
    expect(ruim.status).toBe(404);
    expect(await ruim.text()).toMatch(/não está mais disponível/);
  });
});
