import { beforeEach, describe, expect, it, vi } from "vitest";

// Supabase de mentira em memória: a sessão (anon + cookies) lê pelo "RLS" e a service role chama as RPCs,
// com a mesma regra de versão e de dono da migração 202609280001.
const db = vi.hoisted(() => {
  const USER = "22222222-2222-4222-8222-222222222222";
  const WORKSPACE = "33333333-3333-4333-8333-333333333333";
  const estado = {
    user: USER as string | null,
    contexto: new Map<string, { workspace_id: string; dados: unknown; versao: number; atualizado_em: string }>(),
    perfis: new Map<string, Record<string, unknown>>(),
  };
  const agora = () => new Date("2026-09-28T12:00:00.000Z").toISOString();
  const rpcService = vi.fn(async (nome: string, args: Record<string, unknown>) => {
    if (args.p_actor_user_id !== USER || args.p_workspace_id !== WORKSPACE) return { data: { status: "missing" }, error: null };
    if (nome === "salvar_workspace_contexto") {
      const atual = estado.contexto.get(WORKSPACE);
      if ((atual?.versao ?? 0) !== args.p_versao_esperada) return { data: { status: "conflict" }, error: null };
      const linha = { workspace_id: WORKSPACE, dados: args.p_dados, versao: (atual?.versao ?? 0) + 1, atualizado_em: agora() };
      estado.contexto.set(WORKSPACE, linha);
      return { data: { status: "ok", versao: linha.versao, atualizado_em: linha.atualizado_em }, error: null };
    }
    if (nome === "salvar_perfil_publicacao") {
      const p = args.p_perfil as Record<string, unknown>;
      const linha = { id: "x", workspace_id: WORKSPACE, tipo: args.p_tipo, nome: p.nome ?? null, instagram: p.instagram ?? null,
        linkedin_url: p.linkedin_url ?? null, x: p.x ?? null, tom: p.tom ?? null, pilares: p.pilares ?? [], marca: p.marca ?? null,
        foto_padrao_path: p.foto_padrao_path ?? null, criado_em: agora(), atualizado_em: agora() };
      estado.perfis.set(String(args.p_tipo), linha);
      return { data: { status: "ok", perfil: linha }, error: null };
    }
    return { data: null, error: new Error("rpc desconhecida") };
  });
  const from = vi.fn((tabela: string) => {
    const filtros: Record<string, unknown> = {};
    const linhas = () => {
      const todas = tabela === "workspace_contexto" ? [...estado.contexto.values()] : [...estado.perfis.values()];
      return todas.filter((l) => Object.entries(filtros).every(([k, v]) => (l as Record<string, unknown>)[k] === v));
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros[k] = v; return q; },
      order: async () => ({ data: linhas(), error: null }),
      maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
    };
    return q;
  });
  const sessao = {
    auth: { getUser: vi.fn(async () => (estado.user ? { data: { user: { id: estado.user } }, error: null } : { data: { user: null }, error: new Error("sem sessão") })) },
    rpc: vi.fn(async (nome: string) => (nome === "ensure_workspace" ? { data: WORKSPACE, error: null } : { data: null, error: new Error("x") })),
    from,
  };
  return { USER, WORKSPACE, estado, rpcService, sessao };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService })) }));

import { GET as getContexto, PUT as putContexto } from "@/app/api/conta/contexto/route";
import { GET as getPerfis, PUT as putPerfis } from "@/app/api/conta/perfis/route";

const headers = { origin: "https://example.test", "content-type": "application/json" };
const put = (path: string, body: unknown, h: Record<string, string> = headers) =>
  new Request(`https://example.test${path}`, { method: "PUT", headers: h, body: JSON.stringify(body) });
const dados = {
  perfil_alvo: "ambos",
  publico_alvo: "Donos de loja virtual",
  founder: { nome: "Ana", transcricao_audio: "Eu comecei vendendo no WhatsApp." },
  conhecimento_founder: { problema_cliente: "Perde venda por demorar para responder." },
  brand_book_texto: "Tom direto. ".repeat(1500),
};

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://example.test");
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-teste");
  db.estado.user = db.USER;
  db.estado.contexto.clear();
  db.estado.perfis.clear();
  db.rpcService.mockClear();
});

describe("/api/conta com a flag desligada", () => {
  it("responde 503 com mensagem clara e não chama o banco", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    for (const res of [await getContexto(), await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados })),
      await getPerfis(), await putPerfis(put("/api/conta/perfis", { tipo: "founder", perfil: {} }))]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ codigo: "conta_disabled", erro: "Salvar na conta ainda não está disponível." });
    }
    expect(db.rpcService).not.toHaveBeenCalled();
  });
});

describe("/api/conta/contexto: a conta é de uma marca", () => {
  const contexto = (empresa: string, nicho: string) => ({
    versao: 1, empresa, revisao: 0, materiais: [],
    entendimento: { negocio: `Negócio de ${empresa}`, segmento: "", publico: "", nicho, evidencias: [], duvidas: [], fonte: "manual" },
  });
  const daMarca = { ...dados, contexto_empresa: contexto("metodo-claro.com", "healthtech") };

  it("analisar outro site não sobrescreve o contexto da conta; sem empresa, a marca confirmada fica; trocar só de propósito", async () => {
    expect((await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados: daMarca }))).status).toBe(200);
    // Outro site (Insider) tentando gravar o contexto dele: recusado, nada muda.
    const outro = await putContexto(put("/api/conta/contexto", {
      versaoEsperada: 1,
      dados: { ...dados, publico_alvo: "Homens que compram roupa online", contexto_empresa: contexto("insiderstore.com.br", "ecommerce-dtc") },
    }));
    expect(outro.status).toBe(422);
    expect(await outro.json()).toMatchObject({ codigo: "outra_marca" });
    let lido = await (await getContexto()).json();
    expect(lido.versao).toBe(1);
    expect(lido.dados.contexto_empresa.empresa).toBe("metodo-claro.com");
    expect(lido.dados.publico_alvo).toBe("Donos de loja virtual");
    // Sem contexto_empresa no pedido: a empresa confirmada continua lá.
    expect((await putContexto(put("/api/conta/contexto", { versaoEsperada: 1, dados: { ...dados, objetivos: ["contratar"] } }))).status).toBe(200);
    lido = await (await getContexto()).json();
    expect(lido.dados.contexto_empresa).toMatchObject({ empresa: "metodo-claro.com", entendimento: { nicho: "healthtech" } });
    // "Esta é a minha empresa" (Sobre você, com confirmação): troca de propósito.
    const troca = await putContexto(put("/api/conta/contexto", { versaoEsperada: 2, trocarMarca: true, dados: { ...dados, contexto_empresa: contexto("insiderstore.com.br", "ecommerce-dtc") } }));
    expect(troca.status).toBe(200);
    expect((await (await getContexto()).json()).dados.contexto_empresa.empresa).toBe("insiderstore.com.br");
  });
});

describe("/api/conta/contexto", () => {
  it("sem sessão: 401", async () => {
    db.estado.user = null;
    expect((await getContexto()).status).toBe(401);
    expect((await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados }))).status).toBe(401);
    expect(db.rpcService).not.toHaveBeenCalled();
  });

  it("GET vazio, PUT cria, GET devolve dados e versão, com resposta privada", async () => {
    const vazio = await getContexto();
    expect(vazio.status).toBe(200);
    expect(vazio.headers.get("cache-control")).toContain("no-store");
    expect(await vazio.json()).toEqual({ dados: null, versao: 0, atualizado_em: null });

    const criado = await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados }));
    expect(criado.status).toBe(200);
    const corpo = await criado.json();
    expect(corpo.versao).toBe(1);
    expect(corpo.dados).toMatchObject({ perfil_alvo: "ambos", founder: { nome: "Ana" } });
    expect(db.rpcService).toHaveBeenCalledWith("salvar_workspace_contexto", expect.objectContaining({
      p_actor_user_id: db.USER, p_workspace_id: db.WORKSPACE, p_versao_esperada: 0,
    }));

    const lido = await (await getContexto()).json();
    expect(lido.versao).toBe(1);
    expect(lido.dados.conhecimento_founder).toEqual(dados.conhecimento_founder);
    expect(lido.dados.brand_book_texto.length).toBeGreaterThan(6000);
  });

  it("recusa versão velha com 409", async () => {
    await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados }));
    const ok = await putContexto(put("/api/conta/contexto", { versaoEsperada: 1, dados: { ...dados, publico_alvo: "Outro" } }));
    expect((await ok.json()).versao).toBe(2);
    const conflito = await putContexto(put("/api/conta/contexto", { versaoEsperada: 1, dados }));
    expect(conflito.status).toBe(409);
    expect(await conflito.json()).toMatchObject({ codigo: "version_conflict" });
    const recriar = await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados }));
    expect(recriar.status).toBe(409);
  });

  it("bloqueia outra origem e envelope inválido antes de gravar", async () => {
    const evil = await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados }, { ...headers, origin: "https://evil.test" }));
    expect(evil.status).toBe(403);
    const semVersao = await putContexto(put("/api/conta/contexto", { dados }));
    expect(semVersao.status).toBe(400);
    const extra = await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados, outro: 1 }));
    expect(extra.status).toBe(400);
    const invalido = await putContexto(put("/api/conta/contexto", { versaoEsperada: 0, dados: { ...dados, perfil_alvo: "time" } }));
    expect(invalido.status).toBe(400);
    expect(db.rpcService).not.toHaveBeenCalled();
  });
});

describe("/api/conta/perfis", () => {
  it("sem sessão: 401", async () => {
    db.estado.user = null;
    expect((await getPerfis()).status).toBe(401);
    expect((await putPerfis(put("/api/conta/perfis", { tipo: "founder", perfil: {} }))).status).toBe(401);
  });

  it("PUT faz upsert por tipo e GET lista os dois", async () => {
    const founder = await putPerfis(put("/api/conta/perfis", { tipo: "founder", perfil: {
      nome: "Ana", instagram: "@ana", linkedin_url: "https://linkedin.com/in/ana", pilares: ["bastidor", "vendas"],
      foto_padrao_path: `${db.WORKSPACE}/founder.jpg`,
    } }));
    expect(founder.status).toBe(200);
    expect(await founder.json()).toMatchObject({ tipo: "founder", perfil: { nome: "Ana", pilares: ["bastidor", "vendas"], foto_padrao_path: `${db.WORKSPACE}/founder.jpg` } });

    await putPerfis(put("/api/conta/perfis", { tipo: "empresa", perfil: { nome: "Loja", marca: { cores: ["#112233"], fontes: ["Inter"] } } }));
    const atualizado = await putPerfis(put("/api/conta/perfis", { tipo: "founder", perfil: { nome: "Ana Souza" } }));
    expect((await atualizado.json()).perfil).toEqual({ nome: "Ana Souza", pilares: [] });

    const lista = await (await getPerfis()).json();
    expect(lista.perfis).toHaveLength(2);
    expect(lista.perfis.find((p: { tipo: string }) => p.tipo === "empresa").perfil).toEqual({ nome: "Loja", pilares: [], marca: { cores: ["#112233"], fontes: ["Inter"] } });
  });

  it("recusa tipo desconhecido, campo de outro tipo e foto fora do workspace", async () => {
    expect((await putPerfis(put("/api/conta/perfis", { tipo: "time", perfil: {} }))).status).toBe(400);
    expect((await putPerfis(put("/api/conta/perfis", { tipo: "founder", perfil: { marca: { cores: [] } } }))).status).toBe(400);
    expect((await putPerfis(put("/api/conta/perfis", { tipo: "empresa", perfil: { foto_padrao_path: `${db.WORKSPACE}/a.jpg` } }))).status).toBe(400);
    expect((await putPerfis(put("/api/conta/perfis", { tipo: "founder", perfil: { foto_padrao_path: "outro-workspace/a.jpg" } }))).status).toBe(400);
    expect(db.rpcService).not.toHaveBeenCalled();
  });
});
