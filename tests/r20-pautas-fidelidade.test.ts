import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Analise, PostGerado } from "@/lib/types";
import type { Scope } from "@/lib/assinatura/contrato";
import { DEMOS } from "@/lib/engine/demo";
import { conferirFidelidadeFinal } from "@/lib/qualidade/fidelidade-final-servidor";
import { hashDoPostFiel, hashDasFontesFieis, AVISO_FIDELIDADE_BLOQUEADA } from "@/lib/qualidade/fidelidade-bloqueante";
import { createPautasService, personalizacaoSchema, supabasePautasRepository, type PautasRepository, type PersonalizacaoGuardada } from "@/lib/pautas";

const banco = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@/lib/store", () => ({ store: { buscarAnalise: vi.fn() } }));
vi.mock("@/lib/workspace/repository", () => ({ supabaseDraftRepository: {}, clientFor: banco.client, serviceFor: vi.fn(() => { throw new Error("RPC proibida"); }), unavailable: () => { throw new Error("banco indisponível"); } }));
vi.mock("@/lib/qualidade/fidelidade-final-servidor", () => ({ conferirFidelidadeFinal: vi.fn() }));
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;
const fontes = { textos: ["A empresa atende 20 escolas."], conta: { marca: "Marca", voz: { tipo: "marca" as const } } };
function fixture() {
  const base = DEMOS[0] as unknown as Analise;
  const analise: Analise = { ...base, id: "a1", posts: [{ ...base.posts[0], id: "p1" }], fontes_fidelidade: fontes };
  const salvo = new Map<string, PersonalizacaoGuardada>();
  const repo = {
    temLote: vi.fn(async () => true),
    analise: vi.fn(async () => analise),
    salvarPersonalizacao: vi.fn(async (_s: Scope, _a: string, id: string, p: PersonalizacaoGuardada | null) => { if (p) salvo.set(id,p); else salvo.delete(id); return true; }),
    personalizacoes: vi.fn(async () => Object.fromEntries(salvo)),
  } as unknown as PautasRepository;
  return { analise, salvo, repo, service: createPautasService(repo) };
}
function stamp(post: PostGerado, estado: "aprovado" | "bloqueado" = "aprovado") {
  return { estado, texto_hash: hashDoPostFiel(post), fontes_hash: hashDasFontesFieis(fontes.textos), motivos: estado === "bloqueado" ? ["Este caso não ocorreu."] : [], caminho: "editar_texto_e_salvar" as const };
}
beforeEach(() => {
  vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1");
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("rede proibida"); }));
  vi.mocked(conferirFidelidadeFinal).mockReset().mockImplementation(async a => ({ ...a, posts: a.posts.map(p => ({ ...p, fidelidade_publicacao: stamp(p) })) }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("edição P0-B em pautas, servidor simulado", () => {
  it("schema público descarta o carimbo cliente", () => {
    expect(personalizacaoSchema.parse({ revisado:true, fidelidade_publicacao:{estado:"aprovado"} })).toEqual({revisado:true});
  });
  it("off mantém escrita e retorno anteriores, sem ler análise/julgar", async () => {
    const f = fixture(); const dados = { edicao: {gancho:"Texto do founder"},revisado:true };
    vi.stubEnv("FIDELIDADE_BLOQUEANTE", "0");
    expect(await f.service.salvarPersonalizacao(scope,"a1","p1",dados)).toBeUndefined();
    expect(f.repo.salvarPersonalizacao).toHaveBeenCalledWith(scope,"a1","p1",dados);
    expect(f.repo.analise).not.toHaveBeenCalled(); expect(conferirFidelidadeFinal).not.toHaveBeenCalled();
  });
  it("confere texto combinado usando só snapshot server e ignora hash cliente", async () => {
    const f = fixture(); const adulterado = {edicao:{gancho:"Ganho de 90% fictício"}, fidelidade_publicacao: stamp(f.analise.posts[0])};
    const retorno = await f.service.salvarPersonalizacao(scope,"a1","p1",adulterado);
    expect(conferirFidelidadeFinal).toHaveBeenCalledWith(expect.objectContaining({posts:[expect.objectContaining({gancho:"Ganho de 90% fictício",fidelidade_publicacao:undefined})],fontes_fidelidade:fontes}),{consertar:false});
    expect(retorno).toEqual(f.salvo.get("p1"));
    expect(retorno?.fidelidade_publicacao?.texto_hash).not.toBe(adulterado.fidelidade_publicacao.texto_hash);
    expect(retorno?.edicao).toEqual(adulterado.edicao);
  });
  it("falha guarda rascunho bloqueado em vez de aceitar Revisado", async () => {
    const f = fixture();
    vi.mocked(conferirFidelidadeFinal).mockImplementation(async a => ({...a,posts:a.posts.map(p=>({...p,fidelidade_publicacao:stamp(p,"bloqueado")}))}));
    const p = await f.service.salvarPersonalizacao(scope,"a1","p1",{revisado:true});
    expect(p?.fidelidade_publicacao).toMatchObject({estado:"bloqueado",motivos:["Este caso não ocorreu."]});
  });
  it("autoriza workspace antes de store/juiz/escrita", async () => {
    const f = fixture(); vi.mocked(f.repo.temLote).mockResolvedValue(false);
    await expect(f.service.salvarPersonalizacao(scope,"a1","p1",{})).rejects.toMatchObject({status:404});
    expect(f.repo.analise).not.toHaveBeenCalled(); expect(f.repo.salvarPersonalizacao).not.toHaveBeenCalled(); expect(conferirFidelidadeFinal).not.toHaveBeenCalled();
  });
  it("post inexistente dá 404 sem juiz/escrita", async () => {
    const f = fixture(); await expect(f.service.salvarPersonalizacao(scope,"a1","outro",{})).rejects.toMatchObject({status:404});
    expect(conferirFidelidadeFinal).not.toHaveBeenCalled(); expect(f.repo.salvarPersonalizacao).not.toHaveBeenCalled();
  });
  it("reset confere original e conserva somente carimbo server", async () => {
    const f=fixture(); const p=await f.service.salvarPersonalizacao(scope,"a1","p1",null);
    expect(p).toEqual({fidelidade_publicacao:stamp(f.analise.posts[0])});
  });
  it("repositório lê campo privado quando ligado e o descarta quando desligado", async () => {
    const f=fixture(); const dados={revisado:true,fidelidade_publicacao:stamp(f.analise.posts[0])};
    const q={select:()=>q,eq:()=>q,limit:async()=>({data:[{post_id:"p1",dados}],error:null})};
    // client.from é a única interface do banco simulado.
    banco.client.mockResolvedValue({from:()=>q});
    expect(await supabasePautasRepository.personalizacoes(scope,"a1")).toEqual({p1:dados});
    vi.stubEnv("FIDELIDADE_BLOQUEANTE", "0");
    expect(await supabasePautasRepository.personalizacoes(scope,"a1")).toEqual({p1:{revisado:true}});
  });
  it("loader aplica edição/carimbo server válido e retira somente portão antigo de fidelidade", async () => {
    const f=fixture();
    f.analise.posts[0]={...f.analise.posts[0],precisa_revisao:[AVISO_FIDELIDADE_BLOQUEADA,"Confira a foto."],avaliacao:{portao:[{regra:"fidelidade",motivo:"texto antigo"},{regra:"texto_confuso",motivo:"outra revisão"}]} as PostGerado["avaliacao"]};
    const pers=await f.service.salvarPersonalizacao(scope,"a1","p1",{edicao:{gancho:"Novo texto fiel"}});
    const carregado=await f.service.carregarPostParaAprovacao(scope,"a1","p1");
    expect(carregado?.post.gancho).toBe("Novo texto fiel");
    expect(carregado?.post.fidelidade_publicacao).toEqual(pers?.fidelidade_publicacao);
    expect(carregado?.fontesHash).toBe(hashDasFontesFieis(fontes.textos));
    expect(carregado?.post.avaliacao?.portao).toEqual([{regra:"texto_confuso",motivo:"outra revisão"}]);
    expect(carregado?.post.precisa_revisao).toEqual(["Confira a foto."]);
  });
  it("loader sem fonte não aprova por carimbo persistido", async () => {
    const f=fixture(); await f.service.salvarPersonalizacao(scope,"a1","p1",{});
    delete f.analise.fontes_fidelidade;
    const p=await f.service.carregarPostParaAprovacao(scope,"a1","p1");
    expect(p?.fontesHash).toBeUndefined(); expect(p?.post.fidelidade_publicacao).toBeUndefined();
  });
  it("loader rejeita carimbo com hash antigo e mantém motivo aberto", async () => {
    const f=fixture(); f.salvo.set("p1",{edicao:{gancho:"Alterado sem conferir"},fidelidade_publicacao:stamp(f.analise.posts[0])});
    f.analise.posts[0].precisa_revisao=[AVISO_FIDELIDADE_BLOQUEADA];
    expect((await f.service.carregarPostParaAprovacao(scope,"a1","p1"))?.post.precisa_revisao).toContain(AVISO_FIDELIDADE_BLOQUEADA);
  });
  it("loader não lê análise de outro workspace", async () => {
    const f=fixture(); vi.mocked(f.repo.temLote).mockResolvedValue(false);
    expect(await f.service.carregarPostParaAprovacao(scope,"a1","p1")).toBeNull();
    expect(f.repo.analise).not.toHaveBeenCalled(); expect(f.repo.personalizacoes).not.toHaveBeenCalled();
  });

  it("troca somente visual reaproveita stamp server sem chamar o provedor", async () => {
    const f=fixture(); await f.service.salvarPersonalizacao(scope,"a1","p1",{edicao:{gancho:"Texto fiel novo"}});
    const real = await vi.importActual<typeof import("@/lib/qualidade/fidelidade-final-servidor")>("@/lib/qualidade/fidelidade-final-servidor");
    const gerar=vi.fn(async()=>{throw new Error("LLM não deveria rodar");});
    vi.mocked(conferirFidelidadeFinal).mockImplementation((a, op)=>real.conferirFidelidadeFinal(a,{...op,llm:{nome:"simulado",gerar}}));
    const salvo=await f.service.salvarPersonalizacao(scope,"a1","p1",{edicao:{gancho:"Texto fiel novo"},cor:"#112233",foto:"/foto.png"});
    expect(salvo?.fidelidade_publicacao?.estado).toBe("aprovado"); expect(gerar).not.toHaveBeenCalled();
  });
  it("loader conserva portão aberto do original apesar de carimbo anterior", async () => {
    const f=fixture(); const p=f.analise.posts[0]; p.fidelidade_publicacao=stamp(p);
    p.avaliacao={portao:[{regra:"fidelidade",motivo:"Fonte ilustrativa virou fato."}]} as PostGerado["avaliacao"];
    expect((await f.service.carregarPostParaAprovacao(scope,"a1","p1"))?.post.avaliacao?.portao).toEqual(p.avaliacao!.portao);
  });

});
