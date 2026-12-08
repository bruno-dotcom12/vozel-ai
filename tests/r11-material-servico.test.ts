import { describe, expect, it, vi } from "vitest";
import { createMaterialService, type MaterialRepository } from "@/lib/material/servico";
import { lerTokenMaterial } from "@/lib/material/token";
import type { BrandProfile, PostGerado } from "@/lib/types";

// Rodada 11: o material por DM no servidor. Sem aprovação nada sai; aprovar gera o PDF (sem IA), guarda no R2 e o link
// público é o nosso /m/<token>; o envio do Ocre lê materialAprovado(scope, postId).
const WS = "33333333-3333-4333-8333-333333333333";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: WS } as never;
const post = {
  id: "a1-p2", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "3 passos para fechar o caixa",
  slides: [{ titulo: "3 passos para fechar o caixa", texto: "" }, { titulo: "1. Comece pelo cartão", texto: "x" }, { titulo: "Salve", texto: "" }],
  legendas: {}, hashtags: [], padrao_inspirador: "", por_que: "",
} as unknown as PostGerado;
const brand = { nome: "Conciliaí" } as BrandProfile;

function montar(op: { segredo?: string | null; semR2?: boolean } = {}) {
  const linhas = new Map<string, Record<string, unknown>>();
  const chamadas: { aprovar: boolean; material: Record<string, unknown> }[] = [];
  const repo: MaterialRepository = {
    ler: async (_s, analise, postId) => (linhas.get(`${analise}/${postId}`) as never) ?? null,
    salvar: async (_s, analise, postId, material, aprovar) => {
      chamadas.push({ aprovar, material });
      const l = { analise_id: analise, post_id: postId, palavra: material.palavra, texto_dm: material.texto_dm, contato: material.contato, pdf_chave: aprovar ? material.pdf_chave : (linhas.get(`${analise}/${postId}`)?.pdf_chave ?? null), aprovado_em: aprovar ? "2026-10-02T10:00:00.000Z" : null, atualizado_em: "2026-10-02T10:00:00.000Z" };
      linhas.set(`${analise}/${postId}`, l);
      return l as never;
    },
  };
  const gravados: { chave: string; tipo: string; bytes: number }[] = [];
  const r2 = { gravar: vi.fn(async (chave: string, corpo: Uint8Array, tipo: string) => void gravados.push({ chave, tipo, bytes: corpo.byteLength })), linkLeitura: vi.fn((chave: string, s: number) => `https://r2.example/${chave}?expira=${s}`) };
  const gerarPdf = vi.fn(async () => new Uint8Array(1234));
  const service = createMaterialService(repo, {
    r2: () => (op.semR2 ? null : (r2 as never)),
    segredo: () => (op.segredo === undefined ? "segredo-teste" : op.segredo),
    gerarPdf,
    buscarPost: async (id) => (id === post.id ? { post, brand, tom: "" } : null),
    origemApp: () => "https://vozel.ai",
  });
  return { service, chamadas, gravados, gerarPdf, r2, linhas };
}

const valido = { palavra: "checklist", texto_dm: "Oi! Aqui está o material.", contato: { tipo: "whatsapp" as const, valor: "(19) 99876-5432" } };

describe("material por DM no servidor", () => {
  it("sem material salvo: devolve a sugestão (palavra pelo post, texto padrão), ainda não aprovado", async () => {
    const { service } = montar();
    const e = await service.estado(scope, post.id);
    expect(e).toMatchObject({ palavra: "PASSOS", aprovado_em: null, salvo: false, url: null });
    expect(e.texto_dm).toContain("3 passos para fechar o caixa");
  });

  it("rascunho valida palavra, texto e contato, e grava sem aprovar", async () => {
    const { service, chamadas } = montar();
    await expect(service.salvar(scope, post.id, { ...valido, palavra: "a" })).rejects.toMatchObject({ status: 400 });
    await expect(service.salvar(scope, post.id, { ...valido, texto_dm: "x".repeat(601) })).rejects.toMatchObject({ status: 400 });
    await expect(service.salvar(scope, post.id, { ...valido, contato: { tipo: "site", valor: "javascript:x" } })).rejects.toMatchObject({ status: 400 });
    const r = await service.salvar(scope, post.id, valido);
    expect(r).toMatchObject({ palavra: "CHECKLIST", aprovado_em: null });
    expect(chamadas.at(-1)).toMatchObject({ aprovar: false, material: { palavra: "CHECKLIST" } });
  });

  it("aprovar gera o PDF, guarda no R2 e devolve o link público /m/<token>", async () => {
    const { service, gravados, gerarPdf, chamadas } = montar();
    const r = await service.aprovar(scope, post.id, valido);
    expect(gerarPdf).toHaveBeenCalledWith(expect.objectContaining({ post, brand, contato: valido.contato }));
    expect(gravados).toHaveLength(1);
    expect(gravados[0]).toMatchObject({ tipo: "application/pdf", bytes: 1234 });
    expect(gravados[0].chave).toMatch(new RegExp(`^materiais/${WS}/a1-p2-[0-9a-f]{8}\\.pdf$`));
    expect(chamadas.at(-1)).toMatchObject({ aprovar: true, material: { pdf_chave: gravados[0].chave } });
    expect(r.aprovado_em).toBeTruthy();
    expect(r.url).toMatch(/^https:\/\/vozel\.ai\/m\//);
    expect(lerTokenMaterial(r.url!.split("/m/")[1], "segredo-teste")).toBe(gravados[0].chave);
  });

  it("sem R2 ou sem o segredo do link, aprovar responde indisponível e nada é gravado", async () => {
    for (const op of [{ semR2: true }, { segredo: null }]) {
      const { service, chamadas } = montar(op);
      await expect(service.aprovar(scope, post.id, valido)).rejects.toMatchObject({ status: 503 });
      expect(chamadas).toHaveLength(0);
    }
  });

  it("post que não existe: 404", async () => {
    const { service } = montar();
    await expect(service.aprovar(scope, "zz-p9", valido)).rejects.toMatchObject({ status: 404 });
  });

  it("materialAprovado: null no rascunho; aprovado traz palavra, texto e token", async () => {
    const { service } = montar();
    expect(await service.materialAprovado(scope, post.id)).toBeNull();
    await service.salvar(scope, post.id, valido);
    expect(await service.materialAprovado(scope, post.id)).toBeNull();
    await service.aprovar(scope, post.id, valido);
    const m = await service.materialAprovado(scope, post.id);
    expect(m).toMatchObject({ post_id: post.id, analise_id: "a1", palavra: "CHECKLIST", texto_dm: valido.texto_dm });
    expect(lerTokenMaterial(m!.token, "segredo-teste")).toMatch(/^materiais\//);
  });

  it("editar o material aprovado volta para rascunho", async () => {
    const { service } = montar();
    await service.aprovar(scope, post.id, valido);
    await service.salvar(scope, post.id, { ...valido, texto_dm: "Outro texto." });
    expect(await service.materialAprovado(scope, post.id)).toBeNull();
  });

  it("o link público troca o token por um link assinado curto do R2; token ruim não abre", async () => {
    const { service, gravados } = montar();
    const r = await service.aprovar(scope, post.id, valido);
    expect(service.abrir(r.url!.split("/m/")[1])).toBe(`https://r2.example/${gravados[0].chave}?expira=600`);
    expect(service.abrir("lixo.lixo")).toBeNull();
  });
});
