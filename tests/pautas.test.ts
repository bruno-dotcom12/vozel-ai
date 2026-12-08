import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise } from "@/lib/types";

vi.mock("@/lib/store", () => ({ store: { buscarAnalise: async () => null } }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => SCOPE) }));

const SCOPE: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;

import { createPautasService, normalizarSite, personalizacaoSchema, type PautasRepository, type PersonalizacaoGuardada } from "@/lib/pautas";

function analise(id: string, dominio: string): Analise {
  const base = DEMOS[0] as unknown as Analise;
  return { ...base, id, brand: { ...base.brand, dominio, nome: `Marca ${dominio}` } };
}

function repoFalso() {
  const lotes = [
    { analise_id: "c", criado_em: "2026-09-29T10:00:00Z" },
    { analise_id: "b", criado_em: "2026-09-28T10:00:00Z" },
    { analise_id: "sem-analise", criado_em: "2026-09-27T12:00:00Z" },
    { analise_id: "a", criado_em: "2026-09-27T10:00:00Z" },
  ];
  const analises = new Map<string, Analise>([["a", analise("a", "loja.com.br")], ["b", analise("b", "outra.com")], ["c", analise("c", "loja.com.br")]]);
  const decisoes = [
    { analise_id: "c", decisao: "aprovado", foi_editado: false },
    { analise_id: "c", decisao: "aprovado", foi_editado: true },
    { analise_id: "c", decisao: "recusado", foi_editado: false },
    { analise_id: "a", decisao: "aprovado", foi_editado: false },
  ];
  const pers = new Map<string, PersonalizacaoGuardada>();
  const repo: PautasRepository = {
    lotes: async (_s, limite) => lotes.slice(0, limite),
    temLote: async (_s, id) => lotes.some((l) => l.analise_id === id),
    resumos: async (_s, ids, site) => ids.flatMap((id) => {
      const a = analises.get(id);
      if (!a || (site && a.brand.dominio !== site)) return [];
      return [{ id, site: a.brand.dominio, nome: a.brand.nome, capa: a.posts[0]?.gancho ?? null, posts: a.posts.length }];
    }),
    contagens: async (_s, ids) => decisoes.filter((d) => ids.includes(d.analise_id)),
    analise: async (id) => analises.get(id) ?? null,
    decisoes: async () => [{ tipo: "post", post_id: "p1", decisao: "aprovado", motivos: [], motivo_livre: null, edicao: null, atualizado_em: "2026-09-29T11:00:00Z" }],
    cenas: async () => [{ post_id: "p1", versao: 3, laminas: 2 }],
    personalizacoes: async (_s, id) => Object.fromEntries([...pers].filter(([k]) => k.startsWith(`${id}/`)).map(([k, v]) => [k.split("/")[1], v])),
    salvarPersonalizacao: async (_s, id, postId, dados) => {
      if (!lotes.some((l) => l.analise_id === id)) return false;
      if (dados) pers.set(`${id}/${postId}`, dados);
      else pers.delete(`${id}/${postId}`);
      return true;
    },
  };
  return { repo, analises };
}

describe("pautas da conta", () => {
  let svc: ReturnType<typeof createPautasService>;
  beforeEach(() => { svc = createPautasService(repoFalso().repo); });

  it("lista as mais novas primeiro, sem as que não terminaram de gerar, com as contagens", async () => {
    const pautas = await svc.listar(SCOPE);
    expect(pautas.map((p) => p.id)).toEqual(["c", "b", "a"]);
    expect(pautas[0]).toMatchObject({ site: "loja.com.br", nome: "Marca loja.com.br", criado_em: "2026-09-29T10:00:00Z", aprovados: 2, recusados: 1, editados: 1 });
    expect(pautas[0].posts).toBeGreaterThan(0);
    expect(pautas[0].capa).toBeTruthy();
    expect(pautas[1]).toMatchObject({ aprovados: 0, recusados: 0, editados: 0 });
  });

  it("filtra pelo site (normalizado) e respeita o limite", async () => {
    expect((await svc.listar(SCOPE, { site: "https://www.Loja.com.br/" })).map((p) => p.id)).toEqual(["c", "a"]);
    expect((await svc.listar(SCOPE, { site: "loja.com.br", limite: 1 })).map((p) => p.id)).toEqual(["c"]);
    expect(await svc.listar(SCOPE, { site: "nenhum.com" })).toEqual([]);
    expect(normalizarSite("instagram.com/Fulano")).toBe("instagram.com/fulano");
  });

  it("abre a pauta inteira e dá 404 para pauta de outra conta ou sem análise", async () => {
    const p = await svc.abrir(SCOPE, "c");
    expect(p.analise.id).toBe("c");
    expect(p.decisoes[0]).toMatchObject({ post_id: "p1", decisao: "aprovado" });
    expect(p.cenas).toEqual([{ post_id: "p1", versao: 3, laminas: 2 }]);
    expect(p.personalizacoes).toEqual({});
    await expect(svc.abrir(SCOPE, "de-outra-conta")).rejects.toMatchObject({ status: 404, code: "pauta_nao_encontrada" });
    await expect(svc.abrir(SCOPE, "sem-analise")).rejects.toMatchObject({ status: 404 });
  });

  it("guarda e apaga a personalização, só em pauta da conta", async () => {
    await svc.salvarPersonalizacao(SCOPE, "c", "p1", { cor: "#112233", foto: "midia:dbb64e07-0000-4000-8000-000000000000" });
    expect((await svc.abrir(SCOPE, "c")).personalizacoes).toEqual({ p1: { cor: "#112233", foto: "midia:dbb64e07-0000-4000-8000-000000000000" } });
    await svc.salvarPersonalizacao(SCOPE, "c", "p1", null);
    expect((await svc.abrir(SCOPE, "c")).personalizacoes).toEqual({});
    await expect(svc.salvarPersonalizacao(SCOPE, "x", "p1", { cor: "#000" })).rejects.toMatchObject({ status: 404 });
  });

  it("valida a personalização como a tela manda", () => {
    const ok = personalizacaoSchema.safeParse({
      cor: "#aabbcc", template: "capa-gancho", foto: "https://x.supabase.co/storage/v1/object/public/posts/a.png",
      edicao: { gancho: "Oi", slides: [{ titulo: "T", texto: "t" }], legendas: { instagram: "legenda" } },
    });
    expect(ok.success).toBe(true);
    expect(personalizacaoSchema.safeParse({ cor: "red" }).success).toBe(false);
    expect(personalizacaoSchema.safeParse({ foto: "http://inseguro.com/a.png" }).success).toBe(false);
    expect(personalizacaoSchema.safeParse({ foto: "javascript:alert(1)" }).success).toBe(false);
    expect(personalizacaoSchema.safeParse({ edicao: { gancho: "x".repeat(301) } }).success).toBe(false);
    expect(personalizacaoSchema.safeParse({ edicao: { legendas: { tiktok: "x" } } }).success).toBe(false);
  });
});

describe("rotas de pautas", () => {
  beforeEach(() => {
    vi.stubEnv("APP_ORIGIN", "https://example.test");
    vi.stubEnv("CONTA_ENABLED", "1");
  });

  it("PUT recusa corpo inválido antes de tocar no banco", async () => {
    const { PUT } = await import("@/app/api/conta/pautas/[id]/personalizacoes/route");
    const r = await PUT(new Request("https://example.test/api/conta/pautas/c/personalizacoes", {
      method: "PUT", headers: { origin: "https://example.test", "content-type": "application/json" },
      body: JSON.stringify({ post_id: "p1", personalizacao: { cor: "vermelho" } }),
    }), { params: Promise.resolve({ id: "c" }) });
    expect(r.status).toBe(400);
    expect((await r.json()).codigo).toBe("invalid_personalization");
  });

  it("PUT de outra origem é barrado", async () => {
    const { PUT } = await import("@/app/api/conta/pautas/[id]/personalizacoes/route");
    const r = await PUT(new Request("https://example.test/api/conta/pautas/c/personalizacoes", {
      method: "PUT", headers: { origin: "https://mal.test" }, body: "{}",
    }), { params: Promise.resolve({ id: "c" }) });
    expect(r.status).toBe(403);
  });
});
