import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import type { Scope } from "@/lib/assinatura/contrato";
import { DEMOS } from "@/lib/engine/demo";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { createPublicacaoService, type Publicacao, type PublicacaoRepository, type RedeConectada } from "@/lib/publicacao";
import { checarPublicacao, dataCurta, itensRevisaoQueBloqueiam, ehVideo, estadoDoPost, hashDoTexto, horaLocal, legendaDaRede, postFinal, sugerirHorario } from "@/lib/publicacao/regras";
import { assinaturaValida } from "@/lib/publicacao/webhook";
import * as zernio from "@/lib/publicacao/zernio";
import type { Analise, PostGerado } from "@/lib/types";
import { criarZernioSimulada } from "./helpers/zernio-simulada";

const SCOPE = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;
const base = structuredClone(DEMOS[0]) as unknown as Analise;
const analise: Analise = { ...base, id: "PautaA" };
const post = analise.posts[0];

/**
 * Repositório em memória com as regras das migrações 202609300040 e 202610010076: uma conta por rede e papel, a mesma
 * conta uma vez só no workspace, e uma publicação ativa por post, rede e conta (dono sempre o mesmo).
 */
function repoFalso() {
  const estado = {
    perfil: null as string | null,
    redes: new Map<string, RedeConectada>(),
    pubs: new Map<string, Publicacao & { texto_hash: string }>(),
    decisoes: new Map<string, string>([[`PautaA/${post.id}`, "aprovado"]]),
    pers: new Map<string, unknown>(),
    seq: 0,
  };
  const uid = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++estado.seq).padStart(12, "0")}`;
  const repo: PublicacaoRepository = {
    perfil: async () => estado.perfil,
    salvarPerfil: async (_s, id) => (estado.perfil ??= id),
    redes: async () => [...estado.redes.values()],
    salvarRede: async (_s, rede, c, papel) => {
      const linha: RedeConectada = { id: uid(), rede, papel: papel ?? (rede === "linkedin" ? "pessoal" : "empresa"), situacao: "ativa", situacao_motivo: null, conta_id: c.id, nome: c.nome, usuario: c.usuario, foto: c.foto, conectado_em: "2026-09-30T10:00:00Z" };
      for (const [k, v] of estado.redes) if (v.conta_id === c.id) estado.redes.delete(k);
      estado.redes.set(`${rede}/${linha.papel}`, linha);
      return linha;
    },
    apagarRede: async (_s, id) => {
      const r = [...estado.redes.values()].find((x) => x.id === id);
      if (!r) return null;
      estado.redes.delete(`${r.rede}/${r.papel}`);
      return r.conta_id;
    },
    temPauta: async (_s, a) => a === "PautaA",
    analise: async (a) => (a === "PautaA" ? analise : null),
    decisao: async (_s, a, p) => estado.decisoes.get(`${a}/${p}`) ?? null,
    personalizacao: async (_s, a, p) => (estado.pers.get(`${a}/${p}`) as never) ?? null,
    publicacoes: async (_s, a) => [...estado.pubs.values()].filter((p) => p.analise_id === a),
    publicacao: async (_s, id) => estado.pubs.get(id) ?? null,
    textoNaConta: async (_s, conta, hash, fora) => [...estado.pubs.values()].some((p) => p.conta_id === conta && p.texto_hash === hash
      && ["agendado", "publicando", "publicado"].includes(p.estado) && (p.analise_id !== fora.analiseId || p.post_id !== fora.postId)),
    criar: async (_s, d) => {
      if ([...estado.pubs.values()].some((p) => p.analise_id === d.analise_id && p.post_id === d.post_id && p.rede === d.rede && p.conta_id === d.conta_id && ["agendado", "publicando", "publicado"].includes(p.estado))) return { status: "conflito" };
      const p = { id: uid(), ...d, zernio_post_id: null, publicado_em: null, link: null, motivo: null, tentativas: 0, atualizado_em: "2026-09-30T10:00:00Z" };
      estado.pubs.set(p.id, p);
      return { status: "ok", publicacao: p };
    },
    atualizar: async (_s, id, c) => {
      const p = estado.pubs.get(id);
      if (!p) return null;
      const { tentativa, ...resto } = c as Record<string, unknown> & { tentativa?: boolean };
      Object.assign(p, resto, tentativa ? { tentativas: p.tentativas + 1 } : {});
      return p;
    },
    atualizarPorZernio: async (zid, conta, c) => {
      const p = [...estado.pubs.values()].find((x) => x.zernio_post_id === zid && (!conta || x.conta_id === conta) && x.estado !== "cancelado");
      if (!p) return null;
      const antes = p.estado;
      Object.assign(p, c);
      return { analise_id: p.analise_id, post_id: p.post_id, antes };
    },
  };
  return { repo, estado };
}

const cenaDe = async (_s: Scope, a: Analise, p: PostGerado) => cenaDoModelo(p, a.brand, p.template);
const imagensFalsas = async () => [{ bytes: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), tipo: "image/jpeg" as const }, { bytes: new Uint8Array([0xff, 0xd8, 0xff, 4]), tipo: "image/jpeg" as const }];

describe("regras de publicar", () => {
  it("legenda da rede: a da rede; sem ela, a de outra sem as hashtags dela; hashtags só no Instagram, até 5", () => {
    const p = { ...post, legendas: { instagram: "", linkedin: "Texto do LinkedIn #growth", x: "", facebook: "" }, hashtags: ["a", "b", "c", "d", "e", "f"] } as PostGerado;
    expect(legendaDaRede(p, "linkedin")).toBe("Texto do LinkedIn #growth");
    expect(legendaDaRede(p, "instagram")).toBe("Texto do LinkedIn\n\n#a #b #c #d #e");
    expect(postFinal(p, { legendas: { linkedin: "Editado" } }).legendas.linkedin).toBe("Editado");
  });

  it("checagem bloqueia com explicação: não aprovado, sem conta, PREENCHER, tique, já publicado, hashtags, link, tamanho", () => {
    const limpo = { ...post, gancho: "Um gancho direto", slides: [{ titulo: "Um", texto: "Dois" }] } as PostGerado;
    const ok = checarPublicacao({ post: limpo, rede: "instagram", legenda: "Legenda simples #a", aprovado: true, conta: { id: "c", nome: "C" }, laminas: 2, jaPublicado: false });
    expect(ok).toEqual([]);
    const tudo = checarPublicacao({
      post: { ...limpo, gancho: "Não é sorte, é método [PREENCHER: dado]" }, rede: "instagram",
      legenda: `Veja https://x.com ${"#h ".repeat(6)}${"x".repeat(2200)}`, aprovado: false, conta: null, laminas: 0, jaPublicado: true,
    }).map((p) => p.codigo);
    expect(tudo).toEqual(["nao_aprovado", "sem_conta", "sem_arte", "preencher", "tique_ia", "ja_publicado", "hashtags_demais", "link_no_corpo", "legenda_longa"]);
    // No LinkedIn pessoal, link na legenda pode.
    expect(checarPublicacao({ post: limpo, rede: "linkedin", legenda: "Leia em https://x.com", aprovado: true, conta: { id: "c", nome: "C" }, laminas: 0, jaPublicado: false })).toEqual([]);
  });

  it("horário: o do calendário se ainda der tempo; senão a janela da rede (LinkedIn ter a qui 8h, Instagram seg a sex 12h)", () => {
    const agora = new Date("2026-09-30T13:00:00Z"); // quarta, 10h em Brasília
    expect(sugerirHorario("linkedin", agora, { data: "2026-10-02", horario: "09:30", rede: "linkedin" })).toBe("2026-10-02T12:30:00.000Z");
    expect(sugerirHorario("linkedin", agora)).toBe("2026-10-01T11:00:00.000Z"); // quinta 8h
    expect(sugerirHorario("instagram", agora)).toBe("2026-09-30T15:00:00.000Z"); // quarta 12h
    expect(horaLocal("2026-10-01T11:00:00.000Z")).toBe("2026-10-01T08:00:00");
  });

  it("estado da Zernio: publicado com link, falhou com motivo em português, agendado", () => {
    expect(estadoDoPost({ _id: "p", status: "published", platforms: [{ platform: "linkedin", accountId: "a", status: "published", platformPostUrl: "https://l/1", publishedAt: "2026-10-01T11:00:00Z" }] }, "a"))
      .toEqual({ estado: "publicado", link: "https://l/1", publicado_em: "2026-10-01T11:00:00Z", motivo: null });
    expect(estadoDoPost({ _id: "p", status: "failed", platforms: [{ platform: "instagram", accountId: "a", status: "failed", errorCategory: "auth_expired" }] }, "a").motivo).toContain("Conecte a conta de novo");
    expect(estadoDoPost({ _id: "p", status: "scheduled", platforms: [{ platform: "instagram", accountId: "a", status: "pending" }] }, "a").estado).toBe("agendado");
    expect(hashDoTexto("Oi  Mundo")).toBe(hashDoTexto("oi mundo"));
    // Link só https: javascript:, data: e http viram nulo.
    for (const ruim of ["javascript:alert(1)", "http://l/1", "data:text/html,x"]) {
      expect(estadoDoPost({ _id: "p", status: "published", platforms: [{ platform: "linkedin", accountId: "a", status: "published", platformPostUrl: ruim }] }, "a").link).toBeUndefined();
    }
  });

  it("webhook: HMAC-SHA256 do corpo cru com o segredo", () => {
    const corpo = '{"event":"post.published"}';
    const assinatura = createHmac("sha256", "seg").update(corpo).digest("hex");
    expect(assinaturaValida(corpo, assinatura, "seg")).toBe(true);
    expect(assinaturaValida(corpo + " ", assinatura, "seg")).toBe(false);
    expect(assinaturaValida(corpo, assinatura, "")).toBe(false);
  });
});

describe("R8.1: nível dos itens de revisão na checagem", () => {
  const limpo = { ...post, gancho: "Um gancho direto", slides: [{ titulo: "Um", texto: "Dois" }] } as PostGerado;
  const checar = (p: PostGerado, revisado = false) => checarPublicacao({ post: p, rede: "linkedin", legenda: "Texto do post", aprovado: true, conta: { id: "c", nome: "C" }, laminas: 1, jaPublicado: false, revisado });

  it("guarda que deixou [PREENCHER] bloqueia nos dois códigos, e 'Revisei' não libera o [PREENCHER]", () => {
    const p = { ...limpo, slides: [{ titulo: "Resultado", texto: "Em [PREENCHER] semanas" }], precisa_revisao: ["Tirei uma frase que prometia cura e deixei [PREENCHER]."] } as PostGerado;
    expect(itensRevisaoQueBloqueiam(p)).toHaveLength(1);
    expect(checar(p).map((x) => x.codigo)).toEqual(["preencher", "precisa_revisar"]);
    expect(checar(p, true).map((x) => x.codigo)).toEqual(["preencher"]);
  });

  it("a founder completou o dado: o item da guarda vira sugestão e não trava", () => {
    const p = { ...limpo, precisa_revisao: ["Tirei uma frase que prometia cura e deixei [PREENCHER]."] } as PostGerado;
    expect(itensRevisaoQueBloqueiam(p)).toEqual([]);
    expect(checar(p)).toEqual([]);
  });

  it("[PREENCHER] sem item de revisão: só o problema 'preencher' (o aviso automático não duplica)", () => {
    const p = { ...limpo, gancho: "Falta [PREENCHER] aqui", precisa_revisao: [] } as unknown as PostGerado;
    expect(checar(p).map((x) => x.codigo)).toEqual(["preencher"]);
  });
});

describe("datas do agendamento", () => {
  it("data curta de Brasília e o que é Reels", () => {
    expect(dataCurta("2026-10-07T22:00:00Z")).toBe("qua 07/10 às 19:00");
    expect(ehVideo("video:x")).toBe(true);
    expect(ehVideo("PautaA")).toBe(false);
  });
});

describe("publicar pela Zernio (API simulada)", () => {
  let api: ReturnType<typeof criarZernioSimulada>;
  let r: ReturnType<typeof repoFalso>;
  let svc: ReturnType<typeof createPublicacaoService>;
  const agora = new Date("2026-09-30T13:00:00Z");

  beforeEach(() => {
    for (const [k, v] of Object.entries({ CONTA_ENABLED: "1", ZERNIO_ENABLED: "1", ZERNIO_API_KEY: "sk_teste", ZERNIO_API_URL: "https://zernio.teste/api/v1" })) vi.stubEnv(k, v);
    api = criarZernioSimulada();
    zernio.definirFetchZernio(api.fetch);
    r = repoFalso();
    svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, agora: () => agora });
  });
  afterEach(() => {
    zernio.definirFetchZernio(null);
    vi.unstubAllEnvs();
  });

  it("sem flag ou sem chave: indisponível com motivo, e nada chama a Zernio", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "");
    expect((await svc.listarRedes(SCOPE)).disponivel).toBe(false);
    await expect(svc.conectar(SCOPE, "linkedin", "https://app.teste/volta")).rejects.toMatchObject({ status: 503, code: "publicacao_indisponivel" });
    expect(api.estado.chamadas).toEqual([]);
  });

  it("conectar: cria o perfil do workspace uma vez, dá a URL do OAuth e só aceita a volta da conta desse perfil e dessa rede", async () => {
    const url = await svc.conectar(SCOPE, "linkedin", "https://app.teste/api/conta/redes/retorno?rede=linkedin");
    expect(url).toMatch(/^https:\/\/zernio\.teste\/oauth\/linkedin\?profileId=prof_1/);
    await svc.conectar(SCOPE, "instagram", "https://app.teste/x");
    expect(api.estado.chamadas.filter((c) => c.caminho === "/profiles")).toHaveLength(1);
    const conta = api.conectar("prof_1", "linkedin");
    // Volta com perfil de outro workspace, conta de outra rede ou conta que não existe: recusada.
    await expect(svc.retornoDaConexao(SCOPE, { rede: "linkedin", perfilId: "prof_9", contaId: conta._id })).rejects.toMatchObject({ code: "conexao_invalida" });
    await expect(svc.retornoDaConexao(SCOPE, { rede: "instagram", perfilId: "prof_1", contaId: conta._id })).rejects.toMatchObject({ code: "conexao_invalida" });
    const salva = await svc.retornoDaConexao(SCOPE, { rede: "linkedin", perfilId: "prof_1", contaId: conta._id });
    expect(salva).toMatchObject({ rede: "linkedin", conta_id: conta._id, nome: "Fulano linkedin", usuario: "fulano", foto: "https://foto.teste/f.jpg" });
    await svc.desconectar(SCOPE, salva.id);
    expect(api.estado.contas.has(conta._id)).toBe(false);
    expect(r.estado.redes.size).toBe(0);
  });

  it("pauta de outro workspace: 404, mesmo que a leitura da decisão falhe junto", async () => {
    r.repo.decisao = async () => { throw new Error("sem acesso"); };
    await expect(svc.checar(SCOPE, "PautaDeOutro", post.id, "linkedin")).rejects.toMatchObject({ status: 404, code: "post_nao_encontrado" });
  });

  it("a cena e as imagens são pedidas no formato da rede de destino", async () => {
    const redes: string[] = [];
    svc = createPublicacaoService(r.repo, {
      zernio, agora: () => agora,
      cena: async (s, a, p, pers, rede) => { redes.push(`cena:${rede}`); return cenaDe(s, a, p); },
      imagens: async (_s, _a, _p, _c, rede) => { redes.push(`imagens:${rede}`); return imagensFalsas(); },
    });
    await conectarLinkedin();
    await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null });
    expect(redes).toContain("cena:linkedin");
    expect(redes).toContain("imagens:linkedin");
  });

  async function conectarLinkedin() {
    await svc.conectar(SCOPE, "linkedin", "https://app.teste/x");
    const c = api.conectar("prof_1", "linkedin");
    await svc.retornoDaConexao(SCOPE, { rede: "linkedin", perfilId: "prof_1", contaId: c._id });
    return c;
  }

  it("publicar agora: checagem, imagens pelo upload pré-assinado, post com a legenda da rede, e o webhook marca publicado com o link", async () => {
    const c = await conectarLinkedin();
    const ch = await svc.checar(SCOPE, "PautaA", post.id, "linkedin");
    expect(ch.problemas).toEqual([]);
    expect(ch.peca.laminas).toBeGreaterThan(0);
    expect(ch.conta?.nome).toBe("Fulano linkedin");
    const pub = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null });
    expect(pub).toMatchObject({ estado: "publicando", conta_id: c._id });
    const criado = api.estado.posts.get(pub.zernio_post_id!)!;
    expect(criado.content).toBe(ch.peca.legenda);
    expect(criado.mediaItems).toHaveLength(2);
    // Mesmo post na mesma rede de novo: bloqueado.
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null })).rejects.toMatchObject({ status: 409, code: "ja_agendado" });
    api.publicar(pub.zernio_post_id!);
    expect(await svc.eventoZernio(api.evento("post.published", pub.zernio_post_id!))).toBe(1);
    expect(r.estado.pubs.get(pub.id)).toMatchObject({ estado: "publicado", link: "https://www.linkedin.com/feed/update/urn:li:share:1" });
  });

  it("R8 (A1): Instagram da empresa e Instagram pessoal no mesmo workspace; a peça vai para a conta escolhida", async () => {
    await svc.conectar(SCOPE, "instagram", "https://app.teste/x");
    const empresa = api.conectar("prof_1", "instagram", "clinica");
    const pessoal = api.conectar("prof_1", "instagram", "dra.ana");
    const linhaEmpresa = await svc.retornoDaConexao(SCOPE, { rede: "instagram", perfilId: "prof_1", contaId: empresa._id });
    const linhaPessoal = await svc.retornoDaConexao(SCOPE, { rede: "instagram", perfilId: "prof_1", contaId: pessoal._id, papel: "pessoal" });
    expect(linhaEmpresa.papel).toBe("empresa");
    expect(linhaPessoal.papel).toBe("pessoal");
    expect((await svc.listarRedes(SCOPE)).contas).toHaveLength(2);
    // Sem escolha: a da empresa (o padrão do Instagram). Com escolha: a pessoal.
    expect((await svc.checar(SCOPE, "PautaA", post.id, "instagram")).conta).toMatchObject({ id: linhaEmpresa.id, papel: "empresa" });
    expect((await svc.checar(SCOPE, "PautaA", post.id, "instagram", false, linhaPessoal.id)).conta).toMatchObject({ id: linhaPessoal.id, papel: "pessoal" });
    const naPessoal = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "instagram", quando: null, conta: linhaPessoal.id });
    expect(naPessoal.conta_id).toBe(pessoal._id);
    expect(api.estado.posts.get(naPessoal.zernio_post_id!)!.platforms[0].accountId).toBe(pessoal._id);
    // A mesma peça pode ir também para a empresa (outra conta); na mesma conta, não de novo.
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "instagram", quando: null, conta: linhaPessoal.id })).rejects.toMatchObject({ status: 409, code: "ja_agendado" });
  });

  it("R8 (A1): conta escolhida de outra rede ou que não existe: 404; conta marcada para reconectar não publica", async () => {
    const li = await conectarLinkedin();
    const linhaLi = [...r.estado.redes.values()].find((x) => x.conta_id === li._id)!;
    await expect(svc.checar(SCOPE, "PautaA", post.id, "instagram", false, linhaLi.id)).rejects.toMatchObject({ status: 404, code: "conta_invalida" });
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null, conta: "aaaaaaaa-aaaa-4aaa-8aaa-999999999999" })).rejects.toMatchObject({ status: 404, code: "conta_invalida" });
    linhaLi.situacao = "reconectar";
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null })).rejects.toMatchObject({ status: 409, code: "reconectar_conta" });
    expect(api.estado.chamadas.some((c) => c.caminho === "/posts")).toBe(false);
  });

  it("R8 (A1): a mesma conta conectada de novo em outro papel sai do papel antigo", async () => {
    await svc.conectar(SCOPE, "instagram", "https://app.teste/x");
    const c = api.conectar("prof_1", "instagram", "dra.ana");
    await svc.retornoDaConexao(SCOPE, { rede: "instagram", perfilId: "prof_1", contaId: c._id });
    await svc.retornoDaConexao(SCOPE, { rede: "instagram", perfilId: "prof_1", contaId: c._id, papel: "pessoal" });
    const contas = (await svc.listarRedes(SCOPE)).contas;
    expect(contas).toHaveLength(1);
    expect(contas[0]).toMatchObject({ conta_id: c._id, papel: "pessoal" });
  });

  it("agendar manda a data de Brasília com o fuso; cancelar tira da Zernio", async () => {
    await conectarLinkedin();
    const quando = "2026-10-01T11:00:00.000Z";
    const pub = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando });
    expect(pub.estado).toBe("agendado");
    const corpo = api.estado.chamadas.find((c) => c.caminho === "/posts")!.corpo as { scheduledFor: string; timezone: string; publishNow?: boolean };
    expect(corpo).toMatchObject({ scheduledFor: "2026-10-01T08:00:00", timezone: "America/Sao_Paulo" });
    expect(corpo.publishNow).toBeUndefined();
    const cancelada = await svc.cancelar(SCOPE, pub.id);
    expect(cancelada.estado).toBe("cancelado");
    expect(api.estado.posts.get(pub.zernio_post_id!)!.status).toBe("cancelled");
  });

  it("mudar o horário: vai para a Zernio com a data de Brasília e fica gravado; fora do agendado, 409", async () => {
    await conectarLinkedin();
    const pub = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: "2026-10-01T11:00:00.000Z" });
    const nova = await svc.reagendar(SCOPE, pub.id, "2026-10-09T22:00:00.000Z");
    expect(nova).toMatchObject({ estado: "agendado", agendado_para: "2026-10-09T22:00:00.000Z" });
    const put = api.estado.chamadas.find((c) => c.caminho === `/posts/${pub.zernio_post_id}` && c.metodo === "PUT")!;
    expect(put.corpo).toEqual({ scheduledFor: "2026-10-09T19:00:00", timezone: "America/Sao_Paulo" });
    expect(api.estado.posts.get(pub.zernio_post_id!)!.scheduledFor).toBe("2026-10-09T19:00:00");
    // Post de imagem não tem teto de dias; menos de 5 minutos, não.
    await expect(svc.reagendar(SCOPE, pub.id, "2026-09-30T13:02:00.000Z")).rejects.toMatchObject({ status: 400, code: "horario_invalido" });
    await expect(svc.reagendar(SCOPE, pub.id, "não é data")).rejects.toMatchObject({ status: 400, code: "horario_invalido" });
    await svc.cancelar(SCOPE, pub.id);
    await expect(svc.reagendar(SCOPE, pub.id, "2026-10-09T22:00:00.000Z")).rejects.toMatchObject({ status: 409, code: "nao_agendado" });
    await expect(svc.reagendar(SCOPE, "bbbbbbbb-bbbb-4bbb-8bbb-000000000000", "2026-10-09T22:00:00.000Z")).rejects.toMatchObject({ status: 404 });
  });

  it("Reels: mudar o horário vai para o serviço do vídeo (pode estar guardado até a véspera)", async () => {
    const reagendarVideo = vi.fn(async (_s: Scope, p: Publicacao, quando: string) => ({ ...p, agendado_para: quando }));
    const comVideo = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, agora: () => new Date("2026-09-30T13:00:00Z"), reagendarVideo });
    const id = "cccccccc-cccc-4ccc-8ccc-000000000001";
    r.estado.pubs.set(id, {
      id, analise_id: "video:v1", post_id: "v1", rede: "instagram", conta_id: "ig", zernio_post_id: null, estado: "agendado",
      agendado_para: "2026-10-20T15:00:00.000Z", publicado_em: null, link: null, motivo: null, tentativas: 0, atualizado_em: "", legenda: "Oi", texto_hash: "h",
    });
    expect((await comVideo.reagendar(SCOPE, id, "2026-10-25T15:00:00.000Z")).agendado_para).toBe("2026-10-25T15:00:00.000Z");
    expect(reagendarVideo).toHaveBeenCalledWith(SCOPE, expect.objectContaining({ id, legenda: "Oi" }), "2026-10-25T15:00:00.000Z");
  });

  it("não aprovado, sem conta e checagem com problema: bloqueia antes de criar qualquer coisa", async () => {
    r.estado.decisoes.clear();
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null })).rejects.toMatchObject({ status: 409, code: "nao_aprovado" });
    r.estado.decisoes.set(`PautaA/${post.id}`, "aprovado");
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null })).rejects.toMatchObject({ status: 409, code: "sem_conta_da_rede" });
    await conectarLinkedin();
    r.estado.pers.set(`PautaA/${post.id}`, { edicao: { legendas: { linkedin: "Não é sorte, é método." } } });
    const e = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null }).catch((x) => x);
    expect(e).toMatchObject({ status: 422, code: "checagem" });
    expect(e.extra.problemas.map((p: { codigo: string }) => p.codigo)).toContain("tique_ia");
    expect(r.estado.pubs.size).toBe(0);
    expect(api.estado.chamadas.some((c) => c.caminho === "/posts")).toBe(false);
  });

  it("falha da rede: fica 'falhou' com motivo em português; tentar de novo manda de novo com outra chave de idempotência", async () => {
    await conectarLinkedin();
    api.estado.falharProximoPost = 503;
    const e = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null }).catch((x) => x);
    expect(e).toMatchObject({ status: 502, code: "rede_falhou" });
    const [pub] = r.estado.pubs.values();
    expect(pub).toMatchObject({ estado: "falhou", motivo: expect.stringContaining("fora do ar") });
    const nova = await svc.tentar(SCOPE, pub.id);
    expect(nova.estado).toBe("publicando");
    expect(nova.tentativas).toBe(1);
    // Falhou depois de criado (token expirado): o webhook traz o motivo, e tentar usa o retry da Zernio.
    api.falhar(nova.zernio_post_id!);
    await svc.eventoZernio(api.evento("post.failed", nova.zernio_post_id!));
    expect(r.estado.pubs.get(pub.id)!.motivo).toContain("Conecte a conta de novo");
    await svc.tentar(SCOPE, pub.id);
    expect(api.estado.chamadas.some((c) => c.caminho.endsWith("/retry"))).toBe(true);
  });

  it("R1: publicado vira postado uma vez (webhook repetido não registra de novo)", async () => {
    const postado = vi.fn(async () => undefined);
    svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, agora: () => agora, postado });
    await conectarLinkedin();
    const pub = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null });
    expect(postado).not.toHaveBeenCalled();
    api.publicar(pub.zernio_post_id!);
    await svc.eventoZernio(api.evento("post.published", pub.zernio_post_id!));
    await svc.eventoZernio(api.evento("post.published", pub.zernio_post_id!));
    expect(postado).toHaveBeenCalledTimes(1);
    expect(postado).toHaveBeenCalledWith({ analise_id: "PautaA", post_id: post.id });
  });

  it("R5 e R8.1: item que bloqueia só sai depois de 'Revisei', que fica guardado no post", async () => {
    const guardarRevisado = vi.fn(async () => undefined);
    svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, agora: () => agora, guardarRevisado });
    await conectarLinkedin();
    const itens = ["O número de 30% está sem fonte: confira antes de publicar.", "Confirme se a vaga ainda está aberta."];
    const comPendencia = { ...analise, posts: analise.posts.map((p, i) => (i === 0 ? { ...p, precisa_revisao: itens } : p)) } as Analise;
    r.repo.analise = async () => comPendencia;
    const ch = await svc.checar(SCOPE, "PautaA", post.id, "linkedin");
    // Só o item que bloqueia aparece; a sugestão não trava.
    expect(ch.problemas).toEqual([expect.objectContaining({ codigo: "precisa_revisar", bloqueia: true, mensagem: expect.stringContaining("30% está sem fonte") })]);
    expect(ch.problemas[0].mensagem).not.toContain("vaga");
    expect((await svc.checar(SCOPE, "PautaA", post.id, "linkedin", true)).problemas).toEqual([]);
    await expect(svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null })).rejects.toMatchObject({ status: 422, code: "checagem" });
    await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null, revisado: true });
    expect(guardarRevisado).toHaveBeenCalledWith(SCOPE, "PautaA", post.id, null);
    // Guardado no post: a checagem seguinte já vem liberada, sem o founder marcar de novo.
    r.estado.pers.set(`PautaA/${post.id}`, { revisado: true });
    expect((await svc.checar(SCOPE, "PautaA", post.id, "linkedin")).problemas.map((p) => p.codigo)).not.toContain("precisa_revisar");
  });

  it("R8.1: só sugestões não travam publicar nem agendar, e nada é guardado como 'Revisei'", async () => {
    const guardarRevisado = vi.fn(async () => undefined);
    svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, agora: () => agora, guardarRevisado });
    await conectarLinkedin();
    const soSugestoes = { ...analise, posts: analise.posts.map((p, i) => (i === 0 ? { ...p, precisa_revisao: ["Confirme se a vaga ainda está aberta.", "Se quiser, inclua o nome da cidade antes de publicar."] } : p)) } as Analise;
    r.repo.analise = async () => soSugestoes;
    expect((await svc.checar(SCOPE, "PautaA", post.id, "linkedin")).problemas).toEqual([]);
    const pub = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: "2026-09-30T18:00:00.000Z", revisado: true });
    expect(pub.estado).toBe("agendado");
    expect(guardarRevisado).not.toHaveBeenCalled();
  });

  it("listar confere na Zernio o que ficou parado (o webhook pode não ter chegado)", async () => {
    await conectarLinkedin();
    const pub = await svc.publicar(SCOPE, { analiseId: "PautaA", postId: post.id, rede: "linkedin", quando: null });
    api.publicar(pub.zernio_post_id!);
    r.estado.pubs.get(pub.id)!.atualizado_em = "2026-09-30T12:00:00Z";
    const [lida] = await svc.listar(SCOPE, "PautaA");
    expect(lida).toMatchObject({ estado: "publicado", link: expect.stringContaining("linkedin.com") });
  });

  it("texto igual já publicado na mesma conta, em outro post: ja_publicado", async () => {
    const c = await conectarLinkedin();
    const legenda = legendaDaRede(post, "linkedin");
    r.estado.pubs.set("x", { id: "x", analise_id: "Outra", post_id: "p9", rede: "linkedin", conta_id: c._id, zernio_post_id: "z", estado: "publicado", agendado_para: null, publicado_em: null, link: null, motivo: null, tentativas: 0, atualizado_em: "", texto_hash: hashDoTexto(legenda) });
    const ch = await svc.checar(SCOPE, "PautaA", post.id, "linkedin");
    expect(ch.problemas.map((p) => p.codigo)).toEqual(["ja_publicado"]);
  });
});

describe("um fato, vários formatos (parte 3)", () => {
  it("mudar só a rede não chama IA; legenda maior que o limite da rede é encurtada uma vez e fica guardada", async () => {
    const r = repoFalso();
    const adaptar = vi.fn(async () => "Versão curta para o Instagram.");
    const guardar = vi.fn(async () => undefined);
    const svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, adaptarLegenda: adaptar, guardarLegenda: guardar });
    const curta = await svc.pecaDaRede(SCOPE, "PautaA", post.id, "linkedin");
    expect(curta).toMatchObject({ gerada: false, cabe: true });
    expect(curta.laminas).toBeGreaterThan(0);
    expect(adaptar).not.toHaveBeenCalled();
    r.estado.pers.set(`PautaA/${post.id}`, { cor: "#112233", edicao: { legendas: { instagram: "x".repeat(2300) } } });
    const longa = await svc.pecaDaRede(SCOPE, "PautaA", post.id, "instagram");
    expect(longa).toMatchObject({ legenda: "Versão curta para o Instagram.", gerada: true, cabe: true });
    expect(guardar).toHaveBeenCalledWith(SCOPE, "PautaA", post.id, expect.objectContaining({ cor: "#112233" }), "instagram", "Versão curta para o Instagram.");
    // Sem IA para encurtar: a legenda volta como está, e a tela pede para encurtar à mão.
    const semIa = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas });
    expect(await semIa.pecaDaRede(SCOPE, "PautaA", post.id, "instagram")).toMatchObject({ gerada: false, cabe: false });
  });

  it("a IA encurta sem inventar número e sem tique; se insistir no erro, desiste", async () => {
    const { legendaNoTamanho } = await import("@/lib/publicacao/peca");
    const original = `Atendemos 40 clínicas. ${"Texto longo. ".repeat(200)}`;
    const llm = { nome: "x", gerar: vi.fn()
      .mockResolvedValueOnce(JSON.stringify({ legenda: "Não é sorte, é método. Atendemos 40 clínicas." }))
      .mockResolvedValueOnce(JSON.stringify({ legenda: "Atendemos 40 clínicas e 90% voltam." })) } as unknown as import("@/lib/llm").LLM;
    const r = await legendaNoTamanho(llm, original, "instagram");
    // O 90% não estava na legenda: sai do texto.
    // O 90 não estava na legenda: vira [PREENCHER] (a checagem de publicar bloqueia até o founder completar); o 40 fica.
    expect(r).toContain("Atendemos 40 clínicas");
    expect(r).toContain("[PREENCHER");
    expect(r).not.toContain("90");
    const teimoso = { nome: "x", gerar: vi.fn(async () => JSON.stringify({ legenda: "Não é sorte, é método." })) } as unknown as import("@/lib/llm").LLM;
    expect(await legendaNoTamanho(teimoso, original, "instagram")).toBeNull();
  });
});

describe("Onda C: a palavra do material aprovado na legenda publicada", () => {
  const LEGENDA = "Três passos para organizar o caixa.\n\nComenta CHECKLIST que eu te mando o checklist.\n\n#mei #caixa";

  it("material aprovado com outra palavra: a peça (prévia) e a checagem (o que vai à Zernio) trocam a palavra", async () => {
    const r = repoFalso();
    r.estado.pers.set(`PautaA/${post.id}`, { edicao: { legendas: { instagram: LEGENDA } } });
    const palavraDoMaterial = vi.fn(async () => "GUIA");
    const svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, palavraDoMaterial });
    const peca = await svc.pecaDaRede(SCOPE, "PautaA", post.id, "instagram");
    expect(peca.legenda).toBe("Três passos para organizar o caixa.\n\nComenta GUIA que eu te mando o checklist.\n\n#mei #caixa");
    const ch = await svc.checar(SCOPE, "PautaA", post.id, "instagram");
    expect(ch.peca.legenda).toContain("Comenta GUIA que eu te mando");
    expect(palavraDoMaterial).toHaveBeenCalledWith(SCOPE, post.id);
  });

  it("sem material aprovado, mesma palavra ou falha ao ler: a legenda fica como está", async () => {
    const r = repoFalso();
    r.estado.pers.set(`PautaA/${post.id}`, { edicao: { legendas: { instagram: LEGENDA } } });
    for (const palavraDoMaterial of [async () => null, async () => "CHECKLIST", async () => { throw new Error("banco fora"); }]) {
      const svc = createPublicacaoService(r.repo, { zernio, cena: cenaDe, imagens: imagensFalsas, palavraDoMaterial });
      expect((await svc.pecaDaRede(SCOPE, "PautaA", post.id, "instagram")).legenda).toBe(LEGENDA);
    }
  });
});
