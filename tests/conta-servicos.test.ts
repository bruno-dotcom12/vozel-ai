import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";
import { createContextoService, LIMITE_CONTEXTO_BYTES, type ContextoRepository } from "@/lib/workspace/contexto";
import { createPerfisService, perfilDaLinha, perfilEmpresaContaSchema, perfilFounderContaSchema, type PerfilPublicacao, type PerfisRepository } from "@/lib/workspace/perfis";

function contextoEmMemoria() {
  const linhas = new Map<string, { dados: unknown; versao: number; atualizado_em: string }>();
  const repo: ContextoRepository = {
    async carregar(scope) { return linhas.get(scope.workspaceId) ?? null; },
    async salvar(scope, input) {
      const atual = linhas.get(scope.workspaceId);
      if ((atual?.versao ?? 0) !== input.versaoEsperada) return { kind: "conflict" };
      const linha = { dados: input.dados, versao: input.versaoEsperada + 1, atualizado_em: "2026-09-28T12:00:00Z" };
      linhas.set(scope.workspaceId, linha);
      return { kind: "ok", versao: linha.versao, atualizado_em: linha.atualizado_em };
    },
  };
  return { linhas, service: createContextoService(repo) };
}

const escopo = (): Scope => ({ userId: randomUUID(), workspaceId: randomUUID() });

describe("contexto da conta", () => {
  it("isola workspaces e aplica versão otimista", async () => {
    const { service } = contextoEmMemoria();
    const a = escopo(), b = escopo();
    const salvo = await service.salvar(a, { versaoEsperada: 0, dados: { publico_alvo: "PMEs" } });
    expect(salvo.versao).toBe(1);
    expect(salvo.dados).toMatchObject({ publico_alvo: "PMEs", perfil_alvo: "empresa" });
    expect(await service.carregar(b)).toEqual({ dados: null, versao: 0, atualizado_em: null });
    await expect(service.salvar(a, { versaoEsperada: 0, dados: {} })).rejects.toMatchObject({ status: 409, code: "version_conflict" });
    expect((await service.salvar(a, { versaoEsperada: 1, dados: {} })).versao).toBe(2);
  });

  it("guarda o contexto inteiro: contexto_empresa, pesquisa e conhecimento do founder", async () => {
    const { service } = contextoEmMemoria();
    const a = escopo();
    const contexto_empresa = { versao: 1, empresa: "Acme", revisao: 0,
      entendimento: { negocio: "Vendas", segmento: "B2B", publico: "PME", nicho: "saas-b2b", evidencias: [], duvidas: [], fonte: "manual" },
      materiais: [] };
    const dados = { contexto_empresa, conhecimento_founder: { diferencial: "Configura em um dia." },
      pesquisa_mercado: { mercado: "CRM para PME" }, perfis: { founder: { nome: "Ana", pilares: ["vendas"] } } };
    await service.salvar(a, { versaoEsperada: 0, dados });
    const lido = await service.carregar(a);
    expect(lido.dados?.contexto_empresa).toEqual(contexto_empresa);
    expect(lido.dados?.conhecimento_founder).toEqual({ diferencial: "Configura em um dia." });
    expect(lido.dados?.pesquisa_mercado?.mercado).toBe("CRM para PME");
    expect(lido.dados?.perfis?.founder?.pilares).toEqual(["vendas"]);
  });

  it("aceita brand book de 20k e fala de 6k, recusa acima e versão inválida", async () => {
    const { service } = contextoEmMemoria();
    const a = escopo();
    await expect(service.salvar(a, { versaoEsperada: 0, dados: { brand_book_texto: "a".repeat(20000), founder: { transcricao_audio: "b".repeat(6000) } } })).resolves.toBeTruthy();
    await expect(service.salvar(a, { versaoEsperada: 1, dados: { brand_book_texto: "a".repeat(20001) } })).rejects.toMatchObject({ status: 400 });
    await expect(service.salvar(a, { versaoEsperada: 1, dados: { founder: { transcricao_audio: "b".repeat(6001) } } })).rejects.toMatchObject({ status: 400 });
    await expect(service.salvar(a, { versaoEsperada: -1, dados: {} })).rejects.toMatchObject({ status: 400 });
    await expect(service.salvar(a, { versaoEsperada: 1, dados: null })).rejects.toMatchObject({ status: 400 });
  });

  it("o pior caso válido, todo acentuado, cabe no teto de bytes", async () => {
    const { service } = contextoEmMemoria();
    const t = (n: number) => "é".repeat(n);
    const noticias = Array.from({ length: 10 }, (_, i) => ({ titulo: t(300), resumo: t(1000), url: `https://n.test/${i}`, data: "2026-09-01" }));
    const contexto_empresa = { versao: 1, empresa: "Acme", revisao: 0,
      entendimento: { negocio: t(1200), segmento: "B2B", publico: "PME", nicho: "saas-b2b", evidencias: [], duvidas: [], fonte: "manual" },
      materiais: [{ id: "m1", nome: "Doc", origem: "arquivo", texto_manual: t(20000), fatos: [], cores: [], avisos: [] }] };
    const pesquisa_mercado = { mercado: t(300),
      concorrentes: Array.from({ length: 6 }, (_, i) => ({ nome: t(80), url: `https://c.test/${i}`, o_que_publica: t(400) })),
      em_alta: Array.from({ length: 8 }, () => ({ tema: t(200), gancho: t(200), por_que: t(300), quem: t(100) })),
      virais_ao_vivo: Array.from({ length: 6 }, () => ({ gancho: t(240), formato: t(40), rede: t(20), por_que: t(300), quem: t(100) })) };
    const dados = { noticias, contexto_empresa, pesquisa_mercado, brand_book_texto: t(20000), founder: { transcricao_audio: t(6000) },
      proibicoes: Array.from({ length: 10 }, () => t(200)) };
    const bytes = Buffer.byteLength(JSON.stringify(dados));
    expect(bytes).toBeGreaterThan(150_000);
    expect(bytes).toBeLessThan(LIMITE_CONTEXTO_BYTES);
    await expect(service.salvar(escopo(), { versaoEsperada: 0, dados })).resolves.toMatchObject({ versao: 1 });
  });

  it("escopo sem UUID não chega ao banco", async () => {
    const { service } = contextoEmMemoria();
    await expect(service.carregar({ userId: "x", workspaceId: "y" })).rejects.toMatchObject({ status: 503 });
  });
});

describe("perfis de publicação", () => {
  function perfisEmMemoria() {
    const linhas = new Map<string, PerfilPublicacao>();
    const repo: PerfisRepository = {
      async listar(scope) { return [...linhas.entries()].filter(([k]) => k.startsWith(scope.workspaceId)).map(([, v]) => v); },
      async salvar(scope, input) {
        const p = { ...input, atualizado_em: "2026-09-28T12:00:00Z" } as PerfilPublicacao;
        linhas.set(`${scope.workspaceId}:${input.tipo}`, p);
        return p;
      },
    };
    return createPerfisService(repo);
  }

  it("um por tipo e por workspace", async () => {
    const service = perfisEmMemoria();
    const a = escopo(), b = escopo();
    await service.salvar(a, { tipo: "founder", perfil: { nome: "Ana" } });
    await service.salvar(a, { tipo: "founder", perfil: { nome: "Ana Souza", pilares: ["bastidor"] } });
    await service.salvar(a, { tipo: "empresa", perfil: { nome: "Acme" } });
    const lista = await service.listar(a);
    expect(lista).toHaveLength(2);
    expect(lista.find((p) => p.tipo === "founder")?.perfil).toEqual({ nome: "Ana Souza", pilares: ["bastidor"] });
    expect(await service.listar(b)).toEqual([]);
  });

  it("schemas: marca só na empresa, foto só no founder, limites de pilares e links", () => {
    expect(perfilFounderContaSchema.safeParse({ marca: { cores: [] } }).success).toBe(false);
    expect(perfilEmpresaContaSchema.safeParse({ x: "@acme" }).success).toBe(false);
    expect(perfilEmpresaContaSchema.safeParse({ foto_padrao_path: "a/b.jpg" }).success).toBe(false);
    expect(perfilEmpresaContaSchema.safeParse({ marca: { cores: ["azul"] } }).success).toBe(false);
    expect(perfilFounderContaSchema.safeParse({ pilares: Array.from({ length: 9 }, (_, i) => `p${i}`) }).success).toBe(false);
    expect(perfilFounderContaSchema.safeParse({ linkedin_url: "linkedin.com/in/ana" }).success).toBe(false);
    expect(perfilFounderContaSchema.safeParse({ foto_padrao_path: "../fora.jpg" }).success).toBe(false);
    expect(perfilFounderContaSchema.parse({ tom: { formal_descontraido: 0.8 } }).tom).toEqual({ formal_descontraido: 0.8, tecnico_simples: 0.5, serio_humor: 0.3, cauteloso_provocador: 0.4 });
  });

  it("linha do banco vira perfil sem nulos e confere o workspace", () => {
    const s = escopo();
    const linha = { workspace_id: s.workspaceId, tipo: "empresa", nome: "Acme", instagram: null, linkedin_url: null, x: null,
      tom: null, pilares: ["produto"], marca: { cores: ["#112233"], fontes: [] }, foto_padrao_path: null, atualizado_em: "2026-09-28T12:00:00Z" };
    expect(perfilDaLinha(linha, s)).toEqual({ tipo: "empresa", atualizado_em: "2026-09-28T12:00:00Z",
      perfil: { nome: "Acme", pilares: ["produto"], marca: { cores: ["#112233"], fontes: [] } } });
    expect(() => perfilDaLinha({ ...linha, workspace_id: randomUUID() }, s)).toThrow();
  });
});
