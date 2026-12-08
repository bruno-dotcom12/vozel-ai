// Rodada 17: GET/POST /api/conta/historias ("Próximas histórias" da tela do founder). Da rota ao Supabase de mentira, com
// a regra da migração 202610070230: dono conferido na função, a primeira marca fica, leitura pela sessão ("RLS").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const USER = "22222222-2222-4222-8222-222222222222";
  const WORKSPACE = "33333333-3333-4333-8333-333333333333";
  const estado = {
    user: USER as string | null,
    /** Pautas da conta, a mais nova primeiro: cada uma com os posts que o motor guardou. */
    pautas: [] as { id: string; posts: Record<string, unknown>[] }[],
    marcas: new Map<string, string>(),
    tabelaDeMarcas: true,
  };
  const consulta = (linhas: () => unknown[], erro: () => Error | null = () => null) => {
    const filtros: ((l: Record<string, unknown>) => boolean)[] = [];
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros.push((l) => l[k] === v); return q; },
      in: (k: string, vs: unknown[]) => { filtros.push((l) => vs.includes(l[k])); return q; },
      order: () => q,
      limit: () => q,
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
        const e = erro();
        const feito = e ? { data: null, error: e } : { data: (linhas() as Record<string, unknown>[]).filter((l) => filtros.every((f) => f(l))), error: null };
        return Promise.resolve(feito).then(res, rej);
      },
    };
    return q;
  };
  const tabelas = (tabela: string) => {
    if (tabela === "lotes_gerados") return consulta(() => estado.pautas.map((p) => ({ workspace_id: WORKSPACE, analise_id: p.id })));
    if (tabela === "analises") return consulta(() => estado.pautas.map((p) => ({ id: p.id, posts: p.posts, roteiros: [] })));
    if (tabela === "historias_resolvidas")
      return consulta(() => [...estado.marcas].map(([chave, est]) => ({ workspace_id: WORKSPACE, chave, estado: est })), () => (estado.tabelaDeMarcas ? null : new Error("relation does not exist")));
    return consulta(() => []);
  };
  const rpcService = vi.fn(async (nome: string, args: Record<string, unknown>) => {
    if (nome !== "resolver_historia") return { data: null, error: new Error("rpc desconhecida") };
    if (!estado.tabelaDeMarcas) return { data: null, error: new Error("function does not exist") };
    if (args.p_actor_user_id !== USER || args.p_workspace_id !== WORKSPACE) return { data: "missing", error: null };
    if (!estado.marcas.has(String(args.p_chave))) estado.marcas.set(String(args.p_chave), String(args.p_estado));
    return { data: "ok", error: null };
  });
  const sessao = {
    auth: { getUser: vi.fn(async () => (estado.user ? { data: { user: { id: estado.user } }, error: null } : { data: { user: null }, error: new Error("sem sessão") })) },
    rpc: vi.fn(async (nome: string) => (nome === "ensure_workspace" ? { data: WORKSPACE, error: null } : { data: null, error: new Error("x") })),
    from: vi.fn(tabelas),
  };
  return { USER, WORKSPACE, estado, rpcService, sessao, tabelas };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, from: db.tabelas })) }));

import { GET, POST } from "@/app/api/conta/historias/route";
import { chaveDaHistoria } from "@/lib/aprendizado/historias";

const headers = { origin: "https://example.test", "content-type": "application/json" };
const pedirGet = () => GET();
const pedirPost = (corpo: unknown, h: Record<string, string> = headers) =>
  POST(new Request("https://example.test/api/conta/historias", { method: "POST", headers: h, body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) }));

const H1 = "A moagem da erva também amarga o mate";
const H2 = "O extrato conferido à mão tomava as noites dela";
const H3 = "O cliente que voltou depois de dois anos";
const postDe = (historia?: string) => ({ gancho: "Três clientes pediram a mesma coisa", ...(historia ? { outra_historia: historia } : {}) });
const textoLimpo = (t: unknown) => typeof t === "string" && t.length > 0 && !/—|grátis|gratuito|\bfree\b/i.test(t);

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://example.test");
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-teste");
  db.estado.user = db.USER;
  db.estado.pautas = [{ id: "pauta-nova", posts: [postDe(H1), postDe(), postDe(H2)] }, { id: "pauta-velha", posts: [postDe(H3), postDe(H1)] }];
  db.estado.marcas.clear();
  db.estado.tabelaDeMarcas = true;
  db.rpcService.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/api/conta/historias: acesso", () => {
  it("com a conta desligada responde 503 e não chama o banco", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    for (const r of [await pedirGet(), await pedirPost({ id: chaveDaHistoria(H1), acao: "descartar" })]) {
      expect(r.status).toBe(503);
      expect((await r.json()).codigo).toBe("conta_disabled");
    }
    expect(db.rpcService).not.toHaveBeenCalled();
    expect(db.sessao.from).not.toHaveBeenCalled();
  });

  it("sem sessão, 401 em português", async () => {
    db.estado.user = null;
    for (const r of [await pedirGet(), await pedirPost({ id: chaveDaHistoria(H1), acao: "descartar" })]) {
      expect(r.status).toBe(401);
      expect(textoLimpo((await r.json()).erro)).toBe(true);
    }
  });

  it("o POST de outra origem é barrado antes de gravar", async () => {
    const r = await pedirPost({ id: chaveDaHistoria(H1), acao: "descartar" }, { origin: "https://outro.test", "content-type": "application/json" });
    expect(r.status).toBe(403);
    expect(db.rpcService).not.toHaveBeenCalled();
  });
});

describe("GET /api/conta/historias", () => {
  it("a lista { historias: [{ id, texto }] } das últimas pautas, sem repetir, a mais nova primeiro", async () => {
    const r = await pedirGet();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(await r.json()).toEqual({ historias: [H1, H2, H3].map((texto) => ({ id: chaveDaHistoria(texto), texto })) });
  });

  it("sem nenhuma história guardada, lista vazia", async () => {
    db.estado.pautas = [{ id: "p", posts: [postDe(), postDe()] }];
    expect(await (await pedirGet()).json()).toEqual({ historias: [] });
  });

  it("antes da migração (sem a tabela de marcas) a lista sai inteira", async () => {
    db.estado.tabelaDeMarcas = false;
    const r = await pedirGet();
    expect(r.status).toBe(200);
    expect((await r.json()).historias).toHaveLength(3);
  });

  it("não passa de 6 histórias", async () => {
    db.estado.pautas = [{ id: "p", posts: Array.from({ length: 9 }, (_, i) => postDe(`História número ${i}`)) }];
    expect((await (await pedirGet()).json()).historias).toHaveLength(6);
  });
});

describe("POST /api/conta/historias { id, acao: 'descartar' }", () => {
  it("descarta: { ok: true }, grava a chave como descartada e a história sai da lista", async () => {
    const r = await pedirPost({ id: chaveDaHistoria(H1), acao: "descartar" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(db.rpcService).toHaveBeenCalledWith("resolver_historia", { p_actor_user_id: db.USER, p_workspace_id: db.WORKSPACE, p_chave: chaveDaHistoria(H1), p_estado: "descartada" });
    expect((await (await pedirGet()).json()).historias.map((h: { texto: string }) => h.texto)).toEqual([H2, H3]);
  });

  it("descartar a mesma de novo é ok e não grava de novo", async () => {
    const corpo = { id: chaveDaHistoria(H1), acao: "descartar" };
    expect((await pedirPost(corpo)).status).toBe(200);
    const segunda = await pedirPost(corpo);
    expect(segunda.status).toBe(200);
    expect(await segunda.json()).toEqual({ ok: true });
    expect(db.rpcService).toHaveBeenCalledTimes(1);
  });

  it("id fora da lista: 404 com { erro } em português e nada gravado", async () => {
    for (const id of [chaveDaHistoria("uma história que nunca existiu"), "zzz"]) {
      const r = await pedirPost({ id, acao: "descartar" });
      expect(r.status, id).toBe(404);
      const corpo = await r.json();
      expect(textoLimpo(corpo.erro)).toBe(true);
    }
    expect(db.rpcService).not.toHaveBeenCalled();
  });

  it("história que já virou pauta (usada) não está mais na lista: 404", async () => {
    db.estado.marcas.set(chaveDaHistoria(H2), "usada");
    expect((await pedirPost({ id: chaveDaHistoria(H2), acao: "descartar" })).status).toBe(404);
  });

  it("corpo inválido (ação desconhecida, id vazio, campo a mais, texto que não é JSON): 400 e nada gravado", async () => {
    const id = chaveDaHistoria(H1);
    for (const corpo of [{ id, acao: "apagar" }, { id: "", acao: "descartar" }, { acao: "descartar" }, { id, acao: "descartar", texto: "x" }, "isto não é json", [] as unknown]) {
      const r = await pedirPost(corpo);
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(textoLimpo((await r.json()).erro)).toBe(true);
    }
    expect(db.rpcService).not.toHaveBeenCalled();
  });

  it("banco fora do ar na gravação: 503, sem dizer detalhe do erro", async () => {
    db.estado.tabelaDeMarcas = false;
    const r = await pedirPost({ id: chaveDaHistoria(H1), acao: "descartar" });
    expect(r.status).toBe(503);
    expect(JSON.stringify(await r.json())).not.toMatch(/function does not exist|relation/);
  });
});
