import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAprendizadoService, type AprendizadoRepository, type DependenciasAprendizado, type EntradaDecisao } from "@/lib/aprendizado";
import { hashDasFontesFieis, hashDoPostFiel } from "@/lib/qualidade/fidelidade-bloqueante";
import type { PostGerado } from "@/lib/types";
import type { Scope } from "@/lib/assinatura/contrato";

const scope: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const fontesHash = hashDasFontesFieis(["A papelaria vende cadernos personalizados."]);
function post(extra: Partial<PostGerado> = {}): PostGerado {
  return {
    id: "p1", rede_principal: "instagram", formato: "imagem", template: "citacao",
    gancho: "Um caderno com seu nome", slides: [{ titulo: "Seu nome", texto: "Cadernos personalizados." }],
    legendas: { instagram: "Cadernos personalizados.", linkedin: "", facebook: "", x: "" },
    hashtags: [], padrao_inspirador: "citacao", por_que: "Produto confirmado pela fonte", ...extra,
  } as PostGerado;
}
function aprovado(extra: Partial<PostGerado> = {}): PostGerado {
  const p = post(extra);
  return { ...p, fidelidade_publicacao: { estado: "aprovado", texto_hash: hashDoPostFiel(p), fontes_hash: fontesHash, motivos: [], caminho: "editar_texto_e_salvar" } };
}
function fixture(p: PostGerado | null = aprovado(), hash: string | undefined = fontesHash) {
  const salvar = vi.fn().mockResolvedValue({ id: "decisao-1", controle: false });
  const repository = { salvarDecisao: salvar, gravarEmbeddingDecisao: vi.fn(), listarRegras: vi.fn(), salvarRegra: vi.fn() } as unknown as AprendizadoRepository;
  const carregar = vi.fn().mockResolvedValue(p ? { post: p, fontesHash: hash } : null);
  const deps: DependenciasAprendizado = {
    embeddar: vi.fn().mockRejectedValue(new Error("IA proibida")),
    extrairRegra: vi.fn().mockRejectedValue(new Error("IA proibida")),
    segundoPlano: vi.fn(), carregarPostParaAprovacao: carregar,
  };
  const entrada: EntradaDecisao = { analise_id: "pauta-1", post_id: "p1", decisao: "aprovado", post: { ...aprovado({ gancho: "Cliente enviou uma versão diferente" }) } as unknown as EntradaDecisao["post"] };
  return { repository, salvar, carregar, deps, entrada, service: createAprendizadoService(repository, deps) };
}
beforeEach(() => {
  vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Rede proibida")));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function bloqueia(f: ReturnType<typeof fixture>, trecho?: string) {
  const resultado = f.service.registrarDecisao(scope, f.entrada);
  await expect(resultado).rejects.toMatchObject({ status: 409, code: "fidelidade_bloqueada" });
  if (trecho) await expect(resultado).rejects.toThrow(trecho);
  expect(f.salvar).not.toHaveBeenCalled();
  expect(f.deps.segundoPlano).not.toHaveBeenCalled();
  expect(f.deps.embeddar).not.toHaveBeenCalled();
  expect(f.deps.extrairRegra).not.toHaveBeenCalled();
  expect(globalThis.fetch).not.toHaveBeenCalled();
}

describe("P0-B aprovação protegida no serviço, sem IA/rede", () => {
  it.each(["0", ""])("chave %s mantém corpo anterior e não carrega post", async chave => {
    vi.stubEnv("FIDELIDADE_BLOQUEANTE", chave);
    const f = fixture(post());
    await f.service.registrarDecisao(scope, f.entrada);
    expect(f.carregar).not.toHaveBeenCalled();
    expect(f.salvar.mock.calls[0][1].post).toEqual(f.entrada.post);
  });
  it("recusa segue permitida sem ler carimbo ou fonte", async () => {
    const f = fixture(post()); f.entrada.decisao = "recusado";
    await f.service.registrarDecisao(scope, f.entrada);
    expect(f.carregar).not.toHaveBeenCalled(); expect(f.salvar).toHaveBeenCalledOnce();
  });
  it("cliente com aprovação forjada não libera post sem carimbo no servidor", async () => { await bloqueia(fixture(post()), "conferido"); });
  it("bloqueado no servidor não libera com stamp aprovado do cliente", async () => {
    const p = aprovado(); p.fidelidade_publicacao!.estado = "bloqueado"; p.fidelidade_publicacao!.motivos = ["Número não confirmado; edite e salve."];
    await bloqueia(fixture(p), "Número não confirmado");
  });
  it("texto server-owned mudou depois da conferência", async () => { const p = aprovado(); p.slides = [{ titulo: "Promessa", texto: "Entregamos em um dia." }]; await bloqueia(fixture(p), "mudaram"); });
  it("outra legenda e hashtags também invalidam hash", async () => {
    for (const campo of ["legenda", "hashtags"]) {
      const p = aprovado(); if (campo === "legenda") p.legendas.linkedin = "Resultado inventado"; else p.hashtags = ["garantido"];
      await bloqueia(fixture(p), "mudaram");
    }
  });
  it("fontes do servidor mudaram", async () => { await bloqueia(fixture(aprovado(), hashDasFontesFieis(["Nova fonte"])), "mudaram"); });
  it("ausência de snapshot de fontes não aceita hash arbitrário", async () => {
    const f = fixture(); f.carregar.mockResolvedValue({ post: aprovado() }); await bloqueia(f, "fontes");
  });
  it("portão aberto vence stamp aprovado", async () => {
    const p = aprovado({ avaliacao: { portao: [{ regra: "fidelidade", motivo: "Exemplo virou resultado; edite." }] } as PostGerado["avaliacao"] });
    await bloqueia(fixture(p), "Exemplo virou resultado");
  });
  it("post de outra pauta ou leitura indisponível não grava decisão", async () => {
    await bloqueia(fixture(null), "editor");
    await bloqueia(fixture(aprovado({ id: "outro" })), "editor");
    const f = fixture(); f.carregar.mockRejectedValue(new Error("Detalhe interno da fonte")); await bloqueia(f, "conferir");
  });
  it("dependência de leitura ausente bloqueia em vez de confiar no cliente", async () => {
    const f = fixture(); delete f.deps.carregarPostParaAprovacao; f.service = createAprendizadoService(f.repository, f.deps); await bloqueia(f, "editor");
  });
  it("edição enviada junto da aprovação exige salvar e revalidar antes", async () => {
    const f = fixture(); f.entrada.edicao = { antes: { gancho: "Um caderno com seu nome" }, depois: { gancho: "Vendido para mil pessoas" } };
    await bloqueia(f, "Salve a edição");
  });
  it("versão conferida do servidor é a gravada, ignorando texto/stamp cliente", async () => {
    const p = aprovado(); const f = fixture(p);
    await f.service.registrarDecisao(scope, f.entrada);
    expect(f.carregar).toHaveBeenCalledWith(scope, "pauta-1", "p1");
    expect(f.salvar.mock.calls[0][1]).toMatchObject({ post: p, edicao: null });
    expect(f.deps.segundoPlano).toHaveBeenCalledOnce();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it("edição idêntica ao texto já salvo não contorna nem exige nova IA", async () => {
    const f = fixture(); f.entrada.edicao = { antes: { gancho: "Antes" }, depois: { gancho: "Um caderno com seu nome" } };
    await f.service.registrarDecisao(scope, f.entrada);
    expect(f.salvar.mock.calls[0][1].edicao).toBeNull(); expect(f.deps.embeddar).not.toHaveBeenCalled();
  });
  it("decisão editado também é bloqueada para texto não conferido", async () => {
    const f = fixture(post()); f.entrada.decisao = "editado"; await bloqueia(f);
  });
});
