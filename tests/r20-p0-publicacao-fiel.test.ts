import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { createPublicacaoService, type Publicacao, type PublicacaoRepository, type DependenciasPublicacao } from "@/lib/publicacao";
import { hashDasFontesFieis, hashDoPostFiel, type EstadoFidelidadePublicacao } from "@/lib/qualidade/fidelidade-bloqueante";
import { postFinal } from "@/lib/publicacao/regras";
import type { Analise, PostGerado } from "@/lib/types";
import type { Scope } from "@/lib/assinatura/contrato";
vi.mock("@/lib/publicacao/zernio", async importOriginal => ({ ...(await importOriginal<Record<string, unknown>>()), zernioDisponivel: () => ({ disponivel: true }) }));
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;
const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
function setup() {
  const a = structuredClone(DEMOS[0]) as unknown as Analise;
  a.id = "PautaFiel";
  const p = a.posts[0];
  p.gancho = "Um presente com seu nome";
  p.slides = [{ titulo: "Seu nome no presente", texto: "Escolha a cor da peça." }];
  p.legendas = { instagram: "Escolha a cor da peça.", linkedin: "Escolha a cor da peça.", x: "", facebook: "" };
  p.hashtags = []; p.precisa_revisao = []; p.avaliacao = undefined;
  a.posts = [p];
  a.fontes_fidelidade = { textos: ["A empresa permite escolher cores e nomes."], conta: {} as never };
  const carimbo = (post = p): EstadoFidelidadePublicacao => ({ estado: "aprovado", texto_hash: hashDoPostFiel(post), fontes_hash: hashDasFontesFieis(a.fontes_fidelidade!.textos), motivos: [], caminho: "editar_texto_e_salvar" });
  p.fidelidade_publicacao = carimbo();
  const estado = { pers: null as Awaited<ReturnType<PublicacaoRepository["personalizacao"]>>, alteracaoCena: false };
  const pub: Publicacao = { id, analise_id: a.id, post_id: p.id, rede: "instagram", conta_id: "conta", zernio_post_id: null, estado: "falhou", agendado_para: null, publicado_em: null, link: null, motivo: null, tentativas: 0, atualizado_em: "2026-10-09T12:00:00Z" };
  const conta = { id: "rede-1", conta_id: "conta", rede: "instagram", papel: "empresa", situacao: "ativa", nome: "Empresa", usuario: null, situacao_motivo: null, foto: null, conectado_em: "2026-10-09T12:00:00Z" };
  const repo = {
    temPauta: vi.fn(async () => true), analise: vi.fn(async () => a), decisao: vi.fn(async () => "aprovado"), personalizacao: vi.fn(async () => estado.pers),
    redes: vi.fn(async () => [conta]), textoNaConta: vi.fn(async () => false), publicacao: vi.fn(async () => pub),
    criar: vi.fn(async () => ({ status: "ok", publicacao: { ...pub, estado: "publicando" } })), atualizar: vi.fn(async (_scope: Scope, _id: string, dados: Record<string, unknown>) => ({ ...pub, ...dados })),
  } as unknown as PublicacaoRepository;
  const zernio = { subirImagem: vi.fn(async () => "https://example.test/img.png"), criarPost: vi.fn(async () => ({ _id: "remoto", status: "pending" })), tentarDeNovo: vi.fn(async () => ({ _id: "remoto", status: "pending" })) } as unknown as DependenciasPublicacao["zernio"];
  const deps: DependenciasPublicacao = { zernio, agora: () => new Date("2026-10-09T12:00:00Z"),
    cena: vi.fn(async (_s: Scope, analise: Analise, post: PostGerado) => {
      const c = cenaDoModelo(post, analise.brand, post.template);
      if (estado.alteracaoCena) { const camada = c.laminas[0].camadas.find(x => x.tipo === "texto"); if (camada?.tipo === "texto") camada.texto = "Mais de 900 clientes compraram hoje."; }
      return c;
    }), imagens: vi.fn(async () => [{ bytes: new Uint8Array([1]), tipo: "image/png" as const }]),
    adaptarLegenda: vi.fn(async () => { throw new Error("IA proibida"); }),
  };
  const service = createPublicacaoService(repo, deps);
  const publicar = () => service.publicar(scope, { analiseId: a.id, postId: p.id, rede: "instagram", quando: null, revisado: true });
  return { a, p, carimbo, estado, repo, deps, pub, service, publicar };
}
beforeEach(() => { vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1"); vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Rede proibida"); })); vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("publicação fidelidade P0-B: somente aprovação do servidor", () => {
  it.each(["ausente", "bloqueado", "texto stale", "fonte stale", "fonte ausente"])("%s impede publicar apesar de aprovado/revisado", async caso => {
    const x = setup();
    if (caso === "ausente") delete x.p.fidelidade_publicacao;
    if (caso === "bloqueado") x.p.fidelidade_publicacao = { ...x.carimbo(), estado: "bloqueado", motivos: ["Número sem fonte."] };
    if (caso === "texto stale") x.p.gancho += " Mil clientes.";
    if (caso === "fonte stale") x.a.fontes_fidelidade!.textos.push("Fonte mudou.");
    if (caso === "fonte ausente") delete x.a.fontes_fidelidade;
    await expect(x.publicar()).rejects.toMatchObject({ status: 422, extra: { problemas: expect.arrayContaining([expect.objectContaining({ codigo: "fidelidade_bloqueada", bloqueia: true })]) } });
    expect(x.repo.criar).not.toHaveBeenCalled(); expect(x.deps.zernio.criarPost).not.toHaveBeenCalled(); expect(x.deps.imagens).not.toHaveBeenCalled();
  });
  it("carimbo servidor atual libera post íntegro", async () => {
    const x = setup(); await x.publicar(); expect(x.deps.zernio.criarPost).toHaveBeenCalledOnce(); expect(x.deps.adaptarLegenda).not.toHaveBeenCalled();
  });
  it("edição sem carimbo próprio não herda aprovação original", async () => {
    const x = setup(); x.estado.pers = { edicao: { gancho: "Gancho mudado" }, revisado: true };
    await expect(x.publicar()).rejects.toMatchObject({ status: 422 }); expect(x.repo.criar).not.toHaveBeenCalled();
  });
  it("carimbo próprio aprovado da edição libera novo texto conferido", async () => {
    const x = setup(); const edicao = { gancho: "Escolha a cor do presente" };
    x.estado.pers = { edicao, revisado: true, fidelidade_publicacao: x.carimbo(postFinal(x.p, edicao)) };
    await x.publicar(); expect(x.deps.zernio.criarPost).toHaveBeenCalledOnce();
  });
  it("carimbo enviado dentro da edição não substitui carimbo server-owned", async () => {
    const x = setup(); x.estado.pers = { edicao: { gancho: "Texto novo", fidelidade_publicacao: x.carimbo() } as never, revisado: true };
    await expect(x.publicar()).rejects.toMatchObject({ status: 422 }); expect(x.repo.criar).not.toHaveBeenCalled();
  });
  it("cena factual diferente bloqueia mesmo com texto base aprovado", async () => {
    const x = setup(); x.estado.alteracaoCena = true;
    await expect(x.publicar()).rejects.toMatchObject({ status: 422 }); expect(x.deps.imagens).not.toHaveBeenCalled();
  });
  it("retry local bloqueado não muda estado nem chama rede", async () => {
    const x = setup(); delete x.p.fidelidade_publicacao;
    await expect(x.service.tentar(scope, id)).rejects.toMatchObject({ status: 422 }); expect(x.repo.atualizar).not.toHaveBeenCalled(); expect(x.deps.zernio.tentarDeNovo).not.toHaveBeenCalled();
  });
  it("retry remoto falha fechado pois não conhece conteúdo enviado", async () => {
    const x = setup(); x.pub.zernio_post_id = "remoto";
    await expect(x.service.tentar(scope, id)).rejects.toMatchObject({ status: 422 }); expect(x.repo.atualizar).not.toHaveBeenCalled(); expect(x.deps.zernio.tentarDeNovo).not.toHaveBeenCalled();
  });
  it("retry local aprovado passa por mesma checagem", async () => {
    const x = setup(); await x.service.tentar(scope, id); expect(x.deps.zernio.criarPost).toHaveBeenCalledOnce();
  });
  it("chave desligada preserva publicar e retry remoto antigos", async () => {
    vi.stubEnv("FIDELIDADE_BLOQUEANTE", "0"); const x = setup(); delete x.p.fidelidade_publicacao;
    await x.publicar(); x.pub.zernio_post_id = "remoto"; await x.service.tentar(scope, id); expect(x.deps.zernio.tentarDeNovo).toHaveBeenCalledOnce();
  });
  it("falha ao ler personalização não volta ao original aprovado", async () => {
    const x = setup(); vi.mocked(x.repo.personalizacao).mockRejectedValueOnce(new Error("banco simulado"));
    await expect(x.publicar()).rejects.toMatchObject({ status: 409, code: "fidelidade_bloqueada" });
    expect(x.repo.criar).not.toHaveBeenCalled(); expect(x.deps.imagens).not.toHaveBeenCalled();
  });
  it("portão aberto no original não é apagado por carimbo anterior", async () => {
    const x = setup(); x.p.avaliacao = { portao: [{ regra: "fidelidade", motivo: "Caso ilustrativo não é fato." }] } as PostGerado["avaliacao"];
    await expect(x.publicar()).rejects.toMatchObject({ status: 422 }); expect(x.repo.criar).not.toHaveBeenCalled();
  });
});
