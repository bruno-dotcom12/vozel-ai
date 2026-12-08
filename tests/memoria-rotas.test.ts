import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Supabase de mentira em memória, com a regra da migração 202609280002: dono conferido em toda RPC,
// dedupe pelo texto normalizado, fontes processadas registradas e leitura pela sessão ("RLS").
const db = vi.hoisted(() => {
  const USER = "22222222-2222-4222-8222-222222222222";
  const WORKSPACE = "33333333-3333-4333-8333-333333333333";
  const agora = () => new Date("2026-09-28T12:00:00.000Z").toISOString();
  const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
  const estado = {
    user: USER as string | null,
    itens: new Map<string, Record<string, unknown>>(),
    fontes: new Map<string, Record<string, unknown>>(),
    estilos: new Map<string, Record<string, unknown>>(),
    contexto: new Map<string, Record<string, unknown>>(),
    seq: 0,
  };
  const novoId = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++estado.seq).padStart(12, "0")}`;
  const rpcService = vi.fn(async (nome: string, args: Record<string, unknown>) => {
    const dono = args.p_actor_user_id === USER && args.p_workspace_id === WORKSPACE;
    if (nome === "salvar_workspace_contexto") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const atual = estado.contexto.get(WORKSPACE) as { versao: number } | undefined;
      if ((atual?.versao ?? 0) !== args.p_versao_esperada) return { data: { status: "conflict" }, error: null };
      const linha = { workspace_id: WORKSPACE, dados: args.p_dados, versao: (atual?.versao ?? 0) + 1, atualizado_em: agora() };
      estado.contexto.set(WORKSPACE, linha);
      return { data: { status: "ok", versao: linha.versao, atualizado_em: linha.atualizado_em }, error: null };
    }
    if (nome === "inserir_memoria_itens") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const ids: string[] = [];
      for (const i of args.p_itens as Record<string, unknown>[]) {
        if ([...estado.itens.values()].some((x) => norm(String(x.texto)) === norm(String(i.texto)))) continue;
        const id = novoId();
        estado.itens.set(id, { id, workspace_id: WORKSPACE, perfil: i.perfil, tipo: i.tipo, texto: i.texto, texto_original: i.texto_original ?? null,
          fonte: args.p_fonte, fonte_id: args.p_fonte_id, embedding: i.embedding, usado_em_posts: 0, ultimo_uso: null, ativo: true, criado_em: agora(), atualizado_em: agora() });
        ids.push(id);
      }
      if (args.p_fonte_id) estado.fontes.set(String(args.p_fonte_id), { workspace_id: WORKSPACE, fonte_id: args.p_fonte_id, fonte: args.p_fonte, itens: ids.length });
      return { data: { status: "ok", inseridos: ids.length, ids }, error: null };
    }
    if (nome === "editar_memoria_item") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const item = estado.itens.get(String(args.p_item_id));
      if (!item) return { data: { status: "missing" }, error: null };
      const campos = args.p_campos as Record<string, unknown>;
      if (campos.texto && [...estado.itens.values()].some((x) => x.id !== item.id && norm(String(x.texto)) === norm(String(campos.texto))))
        return { data: { status: "duplicado" }, error: null };
      Object.assign(item, campos, campos.texto ? { embedding: args.p_embedding } : {});
      const { embedding: _e, ...semVetor } = item;
      void _e;
      return { data: { status: "ok", item: semVetor }, error: null };
    }
    if (nome === "apagar_memoria_item") return { data: dono && estado.itens.delete(String(args.p_item_id)), error: null };
    if (nome === "salvar_memoria_estilo") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const atual = estado.estilos.get(String(args.p_perfil)) as { versao: number } | undefined;
      if ((atual?.versao ?? 0) !== args.p_versao_esperada) return { data: { status: "conflict" }, error: null };
      estado.estilos.set(String(args.p_perfil), { workspace_id: WORKSPACE, perfil: args.p_perfil, dados: args.p_dados, versao: (atual?.versao ?? 0) + 1 });
      return { data: { status: "ok", versao: (atual?.versao ?? 0) + 1 }, error: null };
    }
    return { data: null, error: new Error("rpc desconhecida") };
  });
  const from = vi.fn((tabela: string) => {
    const filtros: [string, (v: unknown) => boolean][] = [];
    const fonte = () => {
      if (tabela === "memoria_itens") return [...estado.itens.values()].map(({ embedding: _e, ...r }) => { void _e; return r; });
      if (tabela === "memoria_fontes") return [...estado.fontes.values()];
      if (tabela === "memoria_estilo") return [...estado.estilos.values()];
      return [...estado.contexto.values()];
    };
    const linhas = () => fonte().filter((l) => filtros.every(([k, ok]) => ok((l as Record<string, unknown>)[k])));
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros.push([k, (x) => x === v]); return q; },
      in: (k: string, vs: unknown[]) => { filtros.push([k, (x) => vs.includes(x)]); return q; },
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve({ data: linhas(), error: null }).then(res, rej),
    };
    return q;
  });
  const sessao = {
    auth: { getUser: vi.fn(async () => (estado.user ? { data: { user: { id: estado.user } }, error: null } : { data: { user: null }, error: new Error("sem sessão") })) },
    rpc: vi.fn(async (nome: string) => (nome === "ensure_workspace" ? { data: WORKSPACE, error: null } : { data: null, error: new Error("x") })),
    from,
  };
  // LLM "rapido" de mentira: cada frase do texto vira um item literal.
  const llm = {
    nome: "falso",
    gerar: vi.fn(async (_s: string, prompt: string) => {
      const texto = prompt.split('"""')[1] ?? "";
      const frases = texto.split(/[.\n]/).map((f) => f.replace(/^.*?:\s*/, "").trim()).filter((f) => f.length > 5);
      return JSON.stringify({ itens: frases.map((f) => ({ tipo: "opiniao", perfil: "founder", texto: f, texto_original: f })), estilo: null });
    }),
  };
  return { USER, WORKSPACE, estado, rpcService, sessao, llm, llmLigado: { valor: false } };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService })) }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => (db.llmLigado.valor ? db.llm : null),
}));

import { GET, POST } from "@/app/api/conta/memoria/route";
import { DELETE, PATCH } from "@/app/api/conta/memoria/[id]/route";
import { PUT as putContexto } from "@/app/api/conta/contexto/route";

const headers = { origin: "https://example.test", "content-type": "application/json" };
const req = (metodo: string, path: string, body?: unknown, h: Record<string, string> = headers) =>
  new Request(`https://example.test${path}`, { method: metodo, headers: h, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://example.test");
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-teste");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  db.estado.user = db.USER;
  db.estado.itens.clear();
  db.estado.fontes.clear();
  db.estado.estilos.clear();
  db.estado.contexto.clear();
  db.llmLigado.valor = false;
  db.rpcService.mockClear();
  db.llm.gerar.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/api/conta/memoria com a flag desligada", () => {
  it("responde 503 e não chama o banco", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
    for (const res of [
      await GET(req("GET", "/api/conta/memoria")),
      await POST(req("POST", "/api/conta/memoria", { texto: "Uma história minha" })),
      await PATCH(req("PATCH", `/api/conta/memoria/${id}`, { ativo: false }), ctx(id)),
      await DELETE(req("DELETE", `/api/conta/memoria/${id}`), ctx(id)),
    ]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ codigo: "conta_disabled" });
    }
    expect(db.rpcService).not.toHaveBeenCalled();
  });
});

describe("/api/conta/memoria", () => {
  it("sem sessão: 401", async () => {
    db.estado.user = null;
    expect((await GET(req("GET", "/api/conta/memoria"))).status).toBe(401);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "Uma história minha", tipo: "historia" }))).status).toBe(401);
    expect(db.rpcService).not.toHaveBeenCalled();
  });

  it("CRUD: adiciona item direto, lista com filtro, edita, desativa e apaga", async () => {
    const criado = await POST(req("POST", "/api/conta/memoria", { texto: "Fechei o primeiro cliente numa padaria", tipo: "historia" }));
    expect(criado.status).toBe(201);
    const { ids, inseridos } = await criado.json();
    expect(inseridos).toBe(1);
    expect(db.rpcService).toHaveBeenCalledWith("inserir_memoria_itens", expect.objectContaining({
      p_actor_user_id: db.USER, p_workspace_id: db.WORKSPACE, p_fonte: "manual",
      p_itens: [{ perfil: "founder", tipo: "historia", texto: "Fechei o primeiro cliente numa padaria", texto_original: "Fechei o primeiro cliente numa padaria", embedding: null }],
    }));
    const repetido = await (await POST(req("POST", "/api/conta/memoria", { texto: "fechei o primeiro cliente numa  padaria", tipo: "historia" }))).json();
    expect(repetido.inseridos).toBe(0);

    const lista = await GET(req("GET", "/api/conta/memoria?perfil=founder&ativo=true"));
    expect(lista.status).toBe(200);
    expect(lista.headers.get("cache-control")).toContain("no-store");
    const { itens } = await lista.json();
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ id: ids[0], tipo: "historia", fonte: "manual", ativo: true });
    expect(itens[0]).not.toHaveProperty("embedding");
    expect(itens[0]).not.toHaveProperty("workspace_id");
    expect((await (await GET(req("GET", "/api/conta/memoria?perfil=empresa"))).json()).itens).toEqual([]);

    const editado = await PATCH(req("PATCH", `/api/conta/memoria/${ids[0]}`, { texto: "Fechei o primeiro cliente numa padaria de bairro", tipo: "cliente" }), ctx(ids[0]));
    expect(editado.status).toBe(200);
    expect((await editado.json()).item).toMatchObject({ texto: "Fechei o primeiro cliente numa padaria de bairro", tipo: "cliente" });
    const desativado = await PATCH(req("PATCH", `/api/conta/memoria/${ids[0]}`, { ativo: false }), ctx(ids[0]));
    expect((await desativado.json()).item.ativo).toBe(false);
    expect((await (await GET(req("GET", "/api/conta/memoria?ativo=true"))).json()).itens).toEqual([]);

    expect((await DELETE(req("DELETE", `/api/conta/memoria/${ids[0]}`), ctx(ids[0]))).status).toBe(200);
    expect((await DELETE(req("DELETE", `/api/conta/memoria/${ids[0]}`), ctx(ids[0]))).status).toBe(404);
    expect(db.estado.itens.size).toBe(0);
  });

  it("texto livre passa pelo extrator (fonte manual)", async () => {
    db.llmLigado.valor = true;
    const res = await POST(req("POST", "/api/conta/memoria", { texto: "Post todo dia não adianta. Cliente compra por confiança." }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ extraidos: 2, inseridos: 2 });
    expect([...db.estado.itens.values()].map((i) => [i.texto, i.fonte])).toEqual([
      ["Post todo dia não adianta", "manual"],
      ["Cliente compra por confiança", "manual"],
    ]);
  });

  it("a lista volta com o estilo guardado de cada perfil", async () => {
    expect((await (await GET(req("GET", "/api/conta/memoria"))).json()).estilo).toEqual({});
    db.estado.estilos.set("founder", {
      workspace_id: db.WORKSPACE, perfil: "founder", versao: 1,
      dados: { tom: "direto", palavras_que_usa: ["cliente"], palavras_proibidas: ["disruptivo"], ganchos_preferidos: [], tamanho_frase: "curta", emojis: false },
    });
    const { estilo } = await (await GET(req("GET", "/api/conta/memoria"))).json();
    expect(estilo).toEqual({ founder: expect.objectContaining({ tom: "direto", palavras_que_usa: ["cliente"], palavras_proibidas: ["disruptivo"] }) });
  });

  it("recusa origem de fora, corpo inválido, filtro inválido, id inválido e texto repetido na edição", async () => {
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "Uma história" }, { ...headers, origin: "https://evil.test" }))).status).toBe(403);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "x" }))).status).toBe(400);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "Uma história minha", outro: 1 }))).status).toBe(400);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "a".repeat(401), tipo: "frase" }))).status).toBe(400);
    expect((await GET(req("GET", "/api/conta/memoria?tipo=segredo"))).status).toBe(400);
    expect((await PATCH(req("PATCH", "/api/conta/memoria/nao-e-uuid", { ativo: false }), ctx("nao-e-uuid"))).status).toBe(404);
    expect((await PATCH(req("PATCH", "/api/conta/memoria/x", {}), ctx("x"))).status).toBe(400);
    expect(db.rpcService).not.toHaveBeenCalled();

    const [a] = (await (await POST(req("POST", "/api/conta/memoria", { texto: "Primeira frase minha", tipo: "frase" }))).json()).ids;
    await POST(req("POST", "/api/conta/memoria", { texto: "Segunda frase minha", tipo: "frase" }));
    const dup = await PATCH(req("PATCH", `/api/conta/memoria/${a}`, { texto: "segunda frase minha" }), ctx(a));
    expect(dup.status).toBe(409);
    expect(await dup.json()).toMatchObject({ codigo: "duplicate_memory" });
  });

  it("história e cliente guardam até 700 caracteres; os demais tipos, até 400", async () => {
    const historia = `Uma cliente achou que era menopausa e reclamou. ${"h".repeat(640)}`.slice(0, 700);
    const criada = await POST(req("POST", "/api/conta/memoria", { texto: historia, tipo: "historia" }));
    expect(criada.status).toBe(201);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "c".repeat(700), tipo: "cliente" }))).status).toBe(201);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "h".repeat(701), tipo: "historia" }))).status).toBe(400);
    expect((await POST(req("POST", "/api/conta/memoria", { texto: "o".repeat(401), tipo: "opiniao" }))).status).toBe(400);

    const [id] = (await criada.json()).ids;
    // Sem o tipo, vale o teto maior (o banco confere contra o tipo do item); com um tipo curto, 400.
    expect((await PATCH(req("PATCH", `/api/conta/memoria/${id}`, { texto: "e".repeat(700) }), ctx(id))).status).toBe(200);
    expect((await PATCH(req("PATCH", `/api/conta/memoria/${id}`, { texto: "e".repeat(701) }), ctx(id))).status).toBe(400);
    expect((await PATCH(req("PATCH", `/api/conta/memoria/${id}`, { texto: "f".repeat(500), tipo: "frase" }), ctx(id))).status).toBe(400);
    expect((await PATCH(req("PATCH", `/api/conta/memoria/${id}`, { texto: "f".repeat(400), tipo: "frase" }), ctx(id))).status).toBe(200);
  });
});

describe("contexto salvo alimenta a memória", () => {
  const dados = {
    perfil_alvo: "founder",
    founder: { transcricao_audio: "Eu odeio jargão. Explico tudo com exemplo de padaria." },
    conhecimento_founder: { historia: "Quase fechei a empresa no segundo ano" },
  };

  it("processa em segundo plano uma vez por texto; salvar igual de novo não chama o extrator", async () => {
    db.llmLigado.valor = true;
    const res = await putContexto(req("PUT", "/api/conta/contexto", { versaoEsperada: 0, dados }));
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(db.estado.fontes.size).toBe(2));
    expect(db.llm.gerar).toHaveBeenCalledTimes(2);
    const fontes = [...db.estado.itens.values()].map((i) => i.fonte);
    expect(fontes).toContain("fala");
    expect(fontes).toContain("onboarding");

    await putContexto(req("PUT", "/api/conta/contexto", { versaoEsperada: 1, dados }));
    await new Promise((r) => setTimeout(r, 20));
    expect(db.llm.gerar).toHaveBeenCalledTimes(2);
  });

  it("sem LLM, salvar o contexto nem consulta a memória", async () => {
    await putContexto(req("PUT", "/api/conta/contexto", { versaoEsperada: 0, dados }));
    await new Promise((r) => setTimeout(r, 20));
    expect(db.rpcService.mock.calls.map((c) => c[0])).toEqual(["salvar_workspace_contexto"]);
    expect(db.estado.fontes.size).toBe(0);
  });
});
