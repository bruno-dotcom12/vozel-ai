import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Supabase de mentira com a regra da migração 202609290002: dono conferido em toda RPC, uma decisão por post
// (a última vale, a primeira fica guardada) e leitura pela sessão ("RLS").
const db = vi.hoisted(() => {
  const USER = "22222222-2222-4222-8222-222222222222";
  const WORKSPACE = "33333333-3333-4333-8333-333333333333";
  const agora = () => new Date().toISOString();
  const estado = {
    user: USER as string | null,
    decisoes: new Map<string, Record<string, unknown>>(),
    regras: new Map<string, Record<string, unknown>>(),
    lotes: [] as Record<string, unknown>[],
    seq: 0,
  };
  const novoId = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++estado.seq).padStart(12, "0")}`;
  const semInterno = (r: Record<string, unknown>) => { const { origem_ids: _o, ...x } = r; void _o; return x; };
  const rpcService = vi.fn(async (nome: string, args: Record<string, unknown>) => {
    const dono = args.p_actor_user_id === USER && args.p_workspace_id === WORKSPACE;
    if (nome === "salvar_decisao_post") {
      if (!dono) return { data: { status: "missing" }, error: null };
      const d = args.p_dados as Record<string, unknown>;
      const chave = `${d.analise_id}/${d.post_id}`;
      const atual = estado.decisoes.get(chave);
      const linha = { ...atual, ...d, id: atual?.id ?? novoId(), workspace_id: WORKSPACE, primeira_decisao: atual?.primeira_decisao ?? d.decisao,
        edicao: d.edicao ?? atual?.edicao ?? null, foi_editado: !!(d.edicao ?? atual?.edicao), controle: false, atualizado_em: agora() };
      estado.decisoes.set(chave, linha);
      return { data: { status: "ok", id: linha.id, controle: false, primeira_decisao: linha.primeira_decisao }, error: null };
    }
    if (nome === "editar_regra_aprendida") {
      const r = estado.regras.get(String(args.p_regra_id));
      if (!dono || !r) return { data: { status: "missing" }, error: null };
      r.ativa = args.p_ativa;
      return { data: { status: "ok", regra: semInterno(r) }, error: null };
    }
    if (nome === "apagar_regra_aprendida") return { data: dono && estado.regras.delete(String(args.p_regra_id)), error: null };
    if (nome === "apagar_decisao_post") {
      if (!dono) return { data: false, error: null };
      const chave = `${args.p_analise_id}/${args.p_post_id}`;
      const d = estado.decisoes.get(chave);
      if (!d || (d.tipo ?? "post") !== args.p_tipo) return { data: false, error: null };
      estado.decisoes.delete(chave);
      // A evidência que a decisão deu às regras sai junto; regra sem evidência some.
      for (const [id, r] of estado.regras) {
        const origens = (r.origem_ids as string[] | undefined) ?? [];
        if (!origens.includes(String(d.id))) continue;
        r.origem_ids = origens.filter((x) => x !== d.id);
        r.evidencias = Math.max(0, Number(r.evidencias) - 1);
        if (!r.evidencias) estado.regras.delete(id);
      }
      return { data: true, error: null };
    }
    return { data: null, error: new Error("rpc desconhecida") };
  });
  const from = vi.fn((tabela: string) => {
    const filtros: [string, (v: unknown) => boolean][] = [];
    const fonte = () => (tabela === "regras_aprendidas" ? [...estado.regras.values()] : tabela === "decisoes_posts" ? [...estado.decisoes.values()] : estado.lotes);
    const linhas = () => fonte().filter((l) => filtros.every(([k, ok]) => ok((l as Record<string, unknown>)[k])));
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros.push([k, (x) => x === v]); return q; },
      gte: (k: string, v: string) => { filtros.push([k, (x) => String(x) >= v]); return q; },
      contains: () => q,
      order: () => q,
      limit: () => q,
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve({ data: linhas(), count: linhas().length, error: null }).then(res, rej),
    };
    return q;
  });
  const sessao = {
    auth: { getUser: vi.fn(async () => (estado.user ? { data: { user: { id: estado.user } }, error: null } : { data: { user: null }, error: new Error("sem sessão") })) },
    rpc: vi.fn(async (nome: string) => (nome === "ensure_workspace" ? { data: WORKSPACE, error: null } : { data: null, error: new Error("x") })),
    from,
  };
  return { USER, WORKSPACE, estado, rpcService, sessao, novoId };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService })) }));
vi.mock("@/lib/llm", async (original) => ({ ...(await original<typeof import("@/lib/llm")>()), provedorConfigurado: () => null }));

import { POST, DELETE as desfazer } from "@/app/api/conta/decisoes/route";
import { GET as getRegras } from "@/app/api/conta/regras/route";
import { DELETE, PATCH } from "@/app/api/conta/regras/[id]/route";
import { GET as getMetricas } from "@/app/api/conta/metricas/route";
import { GET as getAdmin } from "@/app/api/admin/aprendizado/route";
import { POST as ajustar } from "@/app/api/conta/posts/ajustar/route";
import { POST as ajustarRoteiroRota } from "@/app/api/conta/roteiros/ajustar/route";

const headers = { origin: "https://example.test", "content-type": "application/json" };
const req = (metodo: string, path: string, body?: unknown, h: Record<string, string> = headers) =>
  new Request(`https://example.test${path}`, { method: metodo, headers: h, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = {
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", trilho: "founder",
  gancho: "Três clientes pediram a mesma coisa", slides: [{ titulo: "O pedido", texto: "Relatório no celular" }],
  legendas: { instagram: "Três clientes pediram.", linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "x", por_que: "",
};

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://example.test");
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-teste");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("ADMIN_PASSWORD", "segredo");
  db.estado.user = db.USER;
  db.estado.decisoes.clear();
  db.estado.regras.clear();
  db.estado.lotes = [];
  db.rpcService.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("rotas da Fase 3 com a conta desligada", () => {
  it("respondem 503 e não chamam o banco", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
    for (const res of [
      await POST(req("POST", "/api/conta/decisoes", { analise_id: "a", post_id: "p1", decisao: "aprovado", post })),
      await getRegras(),
      await PATCH(req("PATCH", `/api/conta/regras/${id}`, { ativa: false }), ctx(id)),
      await DELETE(req("DELETE", `/api/conta/regras/${id}`), ctx(id)),
      await getMetricas(req("GET", "/api/conta/metricas")),
    ]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ codigo: "conta_disabled" });
    }
    expect(db.rpcService).not.toHaveBeenCalled();
    const admin = await getAdmin(req("GET", "/api/admin/aprendizado", undefined, { "x-admin-password": "segredo" }));
    expect(await admin.json()).toEqual({ workspaces: [], principios: [], principios_por_nicho: [], periodo_dias: 28 });
  });
});

describe("POST /api/conta/decisoes", () => {
  it("sem sessão 401; outra origem 403; corpo fora do contrato 400", async () => {
    db.estado.user = null;
    expect((await POST(req("POST", "/api/conta/decisoes", { analise_id: "a", post_id: "p1", decisao: "aprovado", post }))).status).toBe(401);
    db.estado.user = db.USER;
    expect((await POST(req("POST", "/api/conta/decisoes", { analise_id: "a", post_id: "p1", decisao: "aprovado", post }, { ...headers, origin: "https://outro.test" }))).status).toBe(403);
    const ruim = await POST(req("POST", "/api/conta/decisoes", { analise_id: "a", post_id: "p1", decisao: "recusado", motivos: ["chato"], post }));
    expect(ruim.status).toBe(400);
    expect(await ruim.json()).toMatchObject({ codigo: "invalid_decision" });
    expect(db.rpcService).not.toHaveBeenCalled();
  });

  it("grava a recusa com os códigos dos motivos; a última decisão do post vale e a primeira fica", async () => {
    const r = await POST(req("POST", "/api/conta/decisoes", { analise_id: "L1", post_id: "p1", decisao: "recusado", motivos: ["muito-formal", "outro"], motivo_livre: "Longo", post }));
    expect(r.status).toBe(201);
    const { ok, id } = await r.json();
    expect(ok).toBe(true);
    expect(db.rpcService).toHaveBeenCalledWith("salvar_decisao_post", expect.objectContaining({
      p_actor_user_id: db.USER, p_workspace_id: db.WORKSPACE, p_embedding: null,
      p_dados: expect.objectContaining({ analise_id: "L1", post_id: "p1", perfil: "founder", decisao: "recusado", motivos: ["muito-formal", "outro"], motivo_livre: "Longo", edicao: null }),
    }));
    const edicao = { antes: { gancho: "Três clientes pediram a mesma coisa" }, depois: { gancho: "Três clientes, o mesmo pedido" } };
    const r2 = await POST(req("POST", "/api/conta/decisoes", { analise_id: "L1", post_id: "p1", decisao: "editado", edicao, post }));
    expect((await r2.json()).id).toBe(id);
    const linha = db.estado.decisoes.get("L1/p1")!;
    expect(linha).toMatchObject({ decisao: "editado", primeira_decisao: "recusado", motivos: [], edicao });
  });

  it("DELETE desfaz a decisão: some da conta e a evidência dela sai das regras", async () => {
    const r = await POST(req("POST", "/api/conta/decisoes", { analise_id: "L9", post_id: "p3", decisao: "aprovado", post }));
    const { id } = await r.json();
    db.estado.regras.set("r1", { id: "r1", workspace_id: db.WORKSPACE, perfil: "founder", regra: "Frases curtas", evidencias: 1, origem_ids: [id], ativa: true });
    // Regra de outra decisão, já com evidência zero: não é tocada.
    db.estado.regras.set("r0", { id: "r0", workspace_id: db.WORKSPACE, perfil: "founder", regra: "Sem jargão", evidencias: 0, origem_ids: ["outra"], ativa: true });
    expect((await desfazer(req("DELETE", "/api/conta/decisoes", { analise_id: "L9", post_id: "p3" }, { ...headers, origin: "https://outro.test" }))).status).toBe(403);
    expect((await desfazer(req("DELETE", "/api/conta/decisoes", { analise_id: "", post_id: "p3" }))).status).toBe(400);
    const d = await desfazer(req("DELETE", "/api/conta/decisoes", { analise_id: "L9", post_id: "p3" }));
    expect(await d.json()).toEqual({ ok: true, apagada: true });
    expect(db.rpcService).toHaveBeenCalledWith("apagar_decisao_post", { p_actor_user_id: db.USER, p_workspace_id: db.WORKSPACE, p_tipo: "post", p_analise_id: "L9", p_post_id: "p3" });
    expect(db.estado.decisoes.has("L9/p3")).toBe(false);
    expect(db.estado.regras.has("r1")).toBe(false);
    expect(db.estado.regras.has("r0")).toBe(true);
    // Sem decisão gravada, nada muda.
    expect(await (await desfazer(req("DELETE", "/api/conta/decisoes", { analise_id: "L9", post_id: "p3" }))).json()).toEqual({ ok: true, apagada: false });
  });
});

describe("regras e métricas", () => {
  it("lista, desliga e apaga regras do founder", async () => {
    const id = db.novoId();
    db.estado.regras.set(id, { id, workspace_id: db.WORKSPACE, perfil: "founder", regra: "Frases curtas", evidencias: 3, peso: 3, ativa: true, atualizado_em: "2026-09-28T12:00:00Z", origem_ids: [] });
    const lista = await getRegras();
    expect(lista.headers.get("cache-control")).toContain("no-store");
    expect(await lista.json()).toEqual({ regras: [{ id, perfil: "founder", regra: "Frases curtas", evidencias: 3, ativa: true, atualizado_em: "2026-09-28T12:00:00Z" }] });
    const off = await PATCH(req("PATCH", `/api/conta/regras/${id}`, { ativa: false }), ctx(id));
    expect((await off.json()).regra).toMatchObject({ id, ativa: false });
    expect((await PATCH(req("PATCH", `/api/conta/regras/${id}`, { ativa: "não" }), ctx(id))).status).toBe(400);
    expect((await DELETE(req("DELETE", `/api/conta/regras/${id}`), ctx(id))).status).toBe(200);
    expect((await DELETE(req("DELETE", `/api/conta/regras/${id}`), ctx(id))).status).toBe(404);
    expect((await PATCH(req("PATCH", "/api/conta/regras/x", { ativa: true }), ctx("x"))).status).toBe(404);
  });

  it("métricas do founder no formato do contrato", async () => {
    await POST(req("POST", "/api/conta/decisoes", { analise_id: "L1", post_id: "p1", decisao: "aprovado", post }));
    await POST(req("POST", "/api/conta/decisoes", { analise_id: "L1", post_id: "p2", decisao: "recusado", motivos: ["visual"], post }));
    const res = await getMetricas(req("GET", "/api/conta/metricas?dias=7"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      aprovados_de_primeira: 1, total_decididos: 2, taxa_edicao: 0, regeneracoes_medias: 0, periodo_dias: 7,
      // O número principal da Rodada 5: 1 aprovado sem edição de 2 decididos.
      sem_edicao: expect.objectContaining({ escopo: "todas", periodo_dias: 7, taxa: 0.5, aprovados_sem_edicao: 1, aprovados: 1, recusados: 1, total_decididos: 2, frase: expect.stringContaining("Em todas as suas pautas nos últimos 7 dias: 50%") }),
    });
    // Recorte desta pauta, pedido pela tela aberta nela.
    const daPauta = await (await getMetricas(req("GET", "/api/conta/metricas?dias=7&analise_id=L1"))).json();
    expect(daPauta.sem_edicao_pauta).toMatchObject({ escopo: "pauta", aprovados: 1, aprovados_sem_edicao: 1, recusados: 1, total_decididos: 2 });
    expect((await getMetricas(req("GET", "/api/conta/metricas?dias=0"))).status).toBe(400);
  });

  it("admin sem senha: 401", async () => {
    expect((await getAdmin(req("GET", "/api/admin/aprendizado"))).status).toBe(401);
  });
});

describe("POST /api/conta/posts/ajustar", () => {
  const corpo = { analise_id: "L1", post_id: "p1", post, instrucao: "deixa mais curto" };

  it("conta desligada 503; corpo fora do contrato 400; post_id diferente do post 400", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    expect(await (await ajustar(req("POST", "/api/conta/posts/ajustar", corpo))).json()).toMatchObject({ codigo: "conta_disabled" });
    vi.stubEnv("CONTA_ENABLED", "1");
    for (const ruim of [{ ...corpo, instrucao: "" }, { ...corpo, instrucao: "x".repeat(1001) }, { ...corpo, extra: 1 }, { ...corpo, post_id: "p2" }]) {
      const r = await ajustar(req("POST", "/api/conta/posts/ajustar", ruim));
      expect(r.status).toBe(400);
      expect(await r.json()).toMatchObject({ codigo: "invalid_adjust" });
    }
  });

  it("sem IA configurada, 503 com código próprio", async () => {
    const r = await ajustar(req("POST", "/api/conta/posts/ajustar", corpo));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ codigo: "ajuste_indisponivel" });
  });
});

describe("roteiros: ajuste e decisão", () => {
  const roteiro = { id: "L1-v1", titulo: "Um público só", rede: "instagram", duracao_seg: 40, gancho: "Eu atendia todo mundo.", cenas: [{ fala: "Primeira" }, { fala: "Segunda" }], chamada_final: "Comenta.", legenda: "Legenda." };

  it("POST /api/conta/roteiros/ajustar: 400 fora do contrato, 503 sem IA", async () => {
    const corpo = { analise_id: "L1", roteiro_id: "L1-v1", roteiro, instrucao: "mais curto" };
    for (const ruim of [{ ...corpo, instrucao: "" }, { ...corpo, roteiro_id: "L1-v2" }, { ...corpo, roteiro: { ...roteiro, cenas: [] } }]) {
      expect((await ajustarRoteiroRota(req("POST", "/api/conta/roteiros/ajustar", ruim))).status).toBe(400);
    }
    const r = await ajustarRoteiroRota(req("POST", "/api/conta/roteiros/ajustar", corpo));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ codigo: "ajuste_indisponivel" });
  });

  it("POST /api/conta/decisoes com tipo roteiro grava o tipo e o roteiro no lugar do post", async () => {
    const edicao = { antes: { gancho: "Eu atendia todo mundo." }, depois: { gancho: "Atender todo mundo não vendia." } };
    const r = await POST(req("POST", "/api/conta/decisoes", { tipo: "roteiro", analise_id: "L1", roteiro_id: "L1-v1", decisao: "editado", roteiro, edicao }));
    expect(r.status).toBe(201);
    expect(db.rpcService).toHaveBeenCalledWith("salvar_decisao_post", expect.objectContaining({
      p_dados: expect.objectContaining({ tipo: "roteiro", post_id: "L1-v1", perfil: "founder", decisao: "editado", edicao }),
    }));
  });
});
