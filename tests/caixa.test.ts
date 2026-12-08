import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";
import {
  comentarioDoWebhook, comentariosDaLeitura, createCaixaService, descreverAnexo, dmDoWebhook, situacaoDoEvento,
  type CaixaRepository, type LinhaCaixa, type MensagemRecebida, type RespostaCaixa,
} from "@/lib/caixa";
import { automaticoLigado, esperaMs, hashDaResposta, limitesDeEnvio, textoDaResposta } from "@/lib/caixa/guardas";
import { comentariosNovos, contarComentariosLinkedIn, type RepositorioContagem } from "@/lib/caixa/linkedin";
import { mensagemParaTela } from "@/lib/caixa/tela";
import * as zernio from "@/lib/publicacao/zernio";
import type { MensagemCaixa, ResultadoResposta } from "@/lib/respostas/contrato";
import { criarZernioSimulada } from "./helpers/zernio-simulada";

const SCOPE = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;
const CONTA = "acc_ig";

function eventoComentario(extra: Record<string, unknown> = {}, autor: Record<string, unknown> = {}) {
  return {
    id: "evt-1", event: "comment.received", timestamp: "2026-10-01T12:00:00Z",
    comment: {
      id: "c1", postId: "post_z1", platformPostId: "1789", platform: "instagram", text: "Quanto custa a consulta?",
      author: { id: "u1", username: "maria.s", name: "Maria", ...autor }, createdAt: "2026-10-01T12:00:00Z", isReply: false, parentCommentId: null, ...extra,
    },
    post: { id: "post_z1", platformPostId: "1789", content: "Legenda do post", imageUrl: null, permalink: "https://www.instagram.com/p/abc/" },
    account: { id: CONTA, accountId: CONTA, platform: "instagram", username: "clinica" },
  };
}

function eventoDM(extra: Record<string, unknown> = {}) {
  return {
    id: "evt-2", event: "message.received", timestamp: "2026-10-01T12:05:00Z",
    message: {
      id: "int1", conversationId: "conv1", platform: "instagram", platformMessageId: "mid1", direction: "incoming", text: "Oi, vocês atendem sábado?",
      attachments: [], sender: { id: "u2", name: "João", username: "joao" }, sentAt: "2026-10-01T12:05:00Z", isRead: false, ...extra,
    },
    conversation: { id: "conv1", platformConversationId: "p-conv1", status: "active", participantName: "João" },
    account: { id: CONTA, accountId: CONTA, platform: "instagram", username: "clinica" },
  };
}

describe("caixa: eventos da Zernio no nosso formato", () => {
  it("comentário: texto, autor sem @, post e link; o da própria conta não entra", () => {
    expect(comentarioDoWebhook(eventoComentario())).toMatchObject({
      conta_id: CONTA, rede: "instagram", tipo: "comentario", id_externo: "c1", zernio_post_id: "post_z1", post_id_externo: "1789",
      post_link: "https://www.instagram.com/p/abc/", post_legenda: "Legenda do post", autor_usuario: "maria.s", texto: "Quanto custa a consulta?",
      recebida_em: "2026-10-01T12:00:00.000Z",
    });
    expect(comentarioDoWebhook(eventoComentario({}, { isOwnAccount: true }))).toBeNull();
    expect(comentarioDoWebhook(eventoComentario({ platform: "tiktok" }))).toBeNull();
    expect(comentarioDoWebhook(eventoComentario({ text: "   " }))).toBeNull();
  });

  it("DM: id da rede, conversa e remetente; enviada pela conta não entra; só anexo vira descrição em português", () => {
    expect(dmDoWebhook(eventoDM())).toMatchObject({ tipo: "dm", id_externo: "mid1", conversa_id: "conv1", autor_nome: "João", texto: "Oi, vocês atendem sábado?" });
    expect(dmDoWebhook(eventoDM({ direction: "outgoing" }))).toBeNull();
    expect(dmDoWebhook(eventoDM({ text: null, attachments: [{ type: "share", originalType: "story_mention", url: "https://x" }] }))?.texto).toBe("(mencionou você nos stories)");
    expect(descreverAnexo([{ type: "audio" }])).toBe("(mandou um áudio)");
    expect(descreverAnexo([])).toBeNull();
  });

  it("conta desconectada pela rede pede para reconectar; desconexão pedida pelo founder não; conectada volta a ativa", () => {
    const conta = { accountId: CONTA, profileId: "p", platform: "instagram", username: "clinica", reason: "token" };
    expect(situacaoDoEvento({ event: "account.disconnected", account: { ...conta, disconnectionType: "unintentional" } })).toMatchObject({ contaId: CONTA, situacao: "reconectar" });
    expect(situacaoDoEvento({ event: "account.disconnected", account: { ...conta, disconnectionType: "intentional" } })).toBeNull();
    expect(situacaoDoEvento({ event: "account.connected", account: conta })).toEqual({ contaId: CONTA, situacao: "ativa", motivo: null });
    expect(situacaoDoEvento({ event: "post.published", account: conta })).toBeNull();
  });

  it("leitura da caixa: comentários e respostas a eles, menos os da conta", () => {
    const l = comentariosDaLeitura(CONTA, "instagram", { id: "1789", content: "Legenda", permalink: "https://www.instagram.com/p/abc/" }, [
      { id: "c1", message: "Amei", createdTime: "2026-10-01T10:00:00Z", from: { id: "u1", username: "ana" }, replies: [
        { id: "c2", message: "Obrigada, Ana!", from: { id: "eu", isOwner: true } },
        { id: "c3", message: "Eu também", from: { id: "u3", username: "bia" } },
      ] },
    ]);
    expect(l.map((m) => [m.id_externo, m.pai_id_externo])).toEqual([["c1", null], ["c3", "c1"]]);
  });
});

describe("caixa: guardas de envio", () => {
  it("limites por conta com padrão 20 por hora e 100 por dia; valor inválido no ambiente volta ao padrão", () => {
    expect(limitesDeEnvio({})).toEqual({ hora: 20, dia: 100 });
    expect(limitesDeEnvio({ CAIXA_LIMITE_HORA: "5", CAIXA_LIMITE_DIA: "abc" })).toEqual({ hora: 5, dia: 100 });
  });

  it("espera: aprovada sai na hora; automática sorteada de 3 a 12 min (nunca em 2 segundos)", () => {
    expect(esperaMs("aprovada", () => 1)).toBe(0);
    expect(esperaMs("automatica", () => 0)).toBe(180_000);
    expect(esperaMs("automatica", () => 1)).toBe(720_000);
  });

  it("texto repetido pelo hash normalizado; tamanho por tipo; vazio recusa", () => {
    expect(hashDaResposta("Valeu, Maria!!")).toBe(hashDaResposta("valeu maria"));
    expect(hashDaResposta("Valeu, Maria")).not.toBe(hashDaResposta("Valeu, João"));
    expect(textoDaResposta("  oi  ", "dm")).toEqual({ texto: "oi" });
    expect(textoDaResposta("", "dm")).toHaveProperty("erro");
    expect(textoDaResposta("x".repeat(1001), "dm")).toHaveProperty("erro");
    expect(textoDaResposta("x".repeat(1001), "comentario")).toHaveProperty("texto");
  });

  it("o automático só liga com a banca liberada e CAIXA_AUTOMATICO=1", () => {
    expect(automaticoLigado({ CAIXA_AUTOMATICO: "1" })).toBe(false);
    expect(automaticoLigado({ CAIXA_AUTOMATICO: "1" }, true)).toBe(true);
    expect(automaticoLigado({}, true)).toBe(false);
  });
});

/** Repositório em memória com as regras das migrações 202610010078 e 202610010079. */
function repoFalso(agora: () => Date) {
  let seq = 0;
  const uid = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++seq).padStart(12, "0")}`;
  const estado = {
    msgs: new Map<string, LinhaCaixa>(),
    resp: new Map<string, RespostaCaixa & { hash: string; criado: number }>(),
    contas: [CONTA],
    pubs: new Map<string, { analise_id: string; post_id: string; publicado_em: string | null; zernio_post_id: string }>(),
    situacao: new Map<string, string>(),
  };
  const ativas = ["agendada", "enviando", "enviada"];
  const repo: CaixaRepository = {
    donosDaConta: async (c) => (estado.contas.includes(c) ? [{ workspaceId: SCOPE.workspaceId, userId: SCOPE.userId }] : []),
    guardar: async (_s, lista: MensagemRecebida[]) => lista.flatMap((m): { id: string; id_externo: string; nova: boolean }[] => {
      if (!estado.contas.includes(m.conta_id)) return [];
      const ja = [...estado.msgs.values()].find((x) => x.conta_id === m.conta_id && x.tipo === m.tipo && x.id_externo === m.id_externo);
      if (ja) return [{ id: ja.id, id_externo: m.id_externo, nova: false }];
      const pub = [...estado.pubs.entries()].find(([, p]) => p.zernio_post_id === m.zernio_post_id);
      const l: LinhaCaixa = {
        ...m, id: uid(), workspace_id: SCOPE.workspaceId, publicacao_id: pub?.[0] ?? null, estado: "nova", classe: null, confianca: null,
        rascunho: null, modo: null, avisos: [], memoria_usada: [], memoria_responde: null, pergunta_founder: null,
      };
      estado.msgs.set(l.id, l);
      return [{ id: l.id, id_externo: m.id_externo, nova: true }];
    }),
    mensagem: async (_s, id) => estado.msgs.get(id) ?? null,
    listar: async (_s, f) => [...estado.msgs.values()].filter((m) => !f.abertas || ["nova", "classificada", "precisa_de_voce"].includes(m.estado))
      .sort((a, b) => b.recebida_em.localeCompare(a.recebida_em)).slice(0, f.limite),
    fio: async (_s, conversa, antes) => [...estado.msgs.values()].filter((m) => m.conversa_id === conversa && m.recebida_em < antes)
      .map((m) => ({ de: "pessoa" as const, texto: m.texto })),
    classificar: async (_s, id, r) => {
      const m = estado.msgs.get(id);
      if (!m || !["nova", "classificada", "precisa_de_voce"].includes(m.estado)) return null;
      Object.assign(m, { classe: r.classe, confianca: r.confianca, rascunho: r.rascunho, modo: r.modo, avisos: r.avisos, memoria_usada: r.memoria_usada,
        memoria_responde: r.memoria_responde, pergunta_founder: r.pergunta_founder ?? null,
        estado: r.classe === "spam" ? "ignorada" : r.pergunta_founder ? "precisa_de_voce" : "classificada" });
      return m;
    },
    decidir: async (_s, id, acao, rascunho) => {
      const m = estado.msgs.get(id);
      if (!m || m.estado === "respondida") return null;
      if (acao === "ignorar") m.estado = "ignorada";
      if (acao === "reabrir") m.estado = m.classe ? "classificada" : "nova";
      if (acao === "rascunho") {
        m.rascunho = rascunho;
        if (m.estado === "precisa_de_voce" && rascunho) m.estado = "classificada";
      }
      return m;
    },
    reservar: async (_s, d) => {
      const m = estado.msgs.get(d.mensagemId);
      if (!m) return { status: "nao_encontrada" };
      if (m.estado === "ignorada") return { status: "ignorada" };
      if (d.origem === "automatica" && (!m.classe || ["critica", "spam"].includes(m.classe) || m.modo !== "automatico")) throw new Error("automatic reply not allowed");
      const todas = [...estado.resp.values()];
      if (todas.some((r) => r.mensagem_id === m.id && ativas.includes(r.estado))) return { status: "ja_respondida" };
      if (todas.some((r) => r.conta_id === m.conta_id && r.hash === d.hash && ativas.includes(r.estado))) return { status: "repetido" };
      const t = agora().getTime();
      const daConta = todas.filter((r) => r.conta_id === m.conta_id && ativas.includes(r.estado) && Date.parse(r.enviar_em) > t - 86_400_000);
      if (daConta.filter((r) => Date.parse(r.enviar_em) > t - 3_600_000).length >= d.limiteHora) return { status: "limite_hora" };
      if (daConta.length >= d.limiteDia) return { status: "limite_dia" };
      const r = {
        id: uid(), workspace_id: SCOPE.workspaceId, mensagem_id: m.id, conta_id: m.conta_id, texto: d.texto, hash: d.hash, origem: d.origem,
        estado: "agendada" as const, enviar_em: d.enviarEm, enviada_em: null, desfeita_em: null, id_externo: null, motivo: null, tentativas: 0, criado: t,
      };
      estado.resp.set(r.id, r);
      return { status: "ok", resposta: r };
    },
    tomar: async (_s, id) => {
      const r = estado.resp.get(id);
      if (!r || r.estado !== "agendada" || Date.parse(r.enviar_em) > agora().getTime()) return null;
      Object.assign(r, { estado: "enviando", tentativas: r.tentativas + 1 });
      return r;
    },
    marcar: async (_s, id, novo, idExterno, motivo) => {
      const r = estado.resp.get(id);
      const pode = r && ((["enviada", "falhou"].includes(novo) && r.estado === "enviando") || (novo === "cancelada" && r.estado === "agendada") || (novo === "desfeita" && r.estado === "enviada"));
      if (!r || !pode) return null;
      Object.assign(r, { estado: novo, id_externo: idExterno ?? r.id_externo, motivo: novo === "falhou" ? motivo : r.motivo });
      const m = estado.msgs.get(r.mensagem_id)!;
      if (novo === "enviada") m.estado = "respondida";
      if (novo === "desfeita" && m.estado === "respondida") m.estado = "classificada";
      return r;
    },
    resposta: async (_s, id) => estado.resp.get(id) ?? null,
    respostasDe: async (_s, ids) => [...estado.resp.values()].filter((r) => ids.includes(r.mensagem_id)),
    recentes: async (_s, conta, n) => [...estado.resp.values()].filter((r) => r.conta_id === conta && ativas.includes(r.estado)).slice(-n).map((r) => r.texto),
    publicacao: async (_s, id) => estado.pubs.get(id) ?? null,
    contasDoInstagram: async () => estado.contas,
    devidas: async () => [...estado.resp.values()].filter((r) => r.estado === "agendada" && Date.parse(r.enviar_em) <= agora().getTime())
      .map((r) => ({ id: r.id, workspaceId: SCOPE.workspaceId, userId: SCOPE.userId })),
    presas: async () => [...estado.resp.values()].filter((r) => r.estado === "enviando").map((r) => ({ id: r.id, workspaceId: SCOPE.workspaceId, userId: SCOPE.userId })),
    semClasse: async () => [...estado.msgs.values()].filter((m) => m.estado === "nova").map((m) => ({ id: m.id, workspaceId: SCOPE.workspaceId, userId: SCOPE.userId })),
    marcarSituacao: async (c, s) => { estado.situacao.set(c, s); return estado.contas.includes(c) ? 1 : 0; },
  };
  return { repo, estado };
}

function resultado(extra: Partial<ResultadoResposta> = {}): ResultadoResposta {
  return { classe: "pergunta", confianca: 0.9, rascunho: "Oi, Maria! Te chamo no direct com os valores.", modo: "aprovar", avisos: [], memoria_usada: [], memoria_responde: true, pergunta_founder: null, ...extra };
}

describe("caixa: receber, classificar, responder e desfazer (Zernio simulada)", () => {
  let api: ReturnType<typeof criarZernioSimulada>;
  let r: ReturnType<typeof repoFalso>;
  let relogio: Date;
  let lente: ReturnType<typeof vi.fn>;
  let primeiraHora: ReturnType<typeof vi.fn>;
  let comFounder: ReturnType<typeof vi.fn>;
  let automatico: boolean;
  let svc: ReturnType<typeof createCaixaService>;

  beforeEach(() => {
    for (const [k, v] of Object.entries({ CONTA_ENABLED: "1", ZERNIO_ENABLED: "1", ZERNIO_API_KEY: "sk_teste", ZERNIO_API_URL: "https://zernio.teste/api/v1" })) vi.stubEnv(k, v);
    api = criarZernioSimulada();
    zernio.definirFetchZernio(api.fetch);
    relogio = new Date("2026-10-01T12:00:30Z");
    r = repoFalso(() => relogio);
    lente = vi.fn(async (...args: [Scope, MensagemCaixa]) => { void args; return resultado(); });
    primeiraHora = vi.fn(async () => undefined);
    comFounder = vi.fn(async (_s: Scope, e: { resposta: string }) => ({ texto: `Oi, Maria! ${e.resposta}`, avisos: [] as string[] }));
    automatico = false;
    svc = createCaixaService(r.repo, {
      zernio, responder: lente as never, primeiraHora: primeiraHora as never, comFounder: comFounder as never,
      contexto: async (_s, pub) => ({ nicho: "healthtech", marca: "Clínica de fisioterapia", gancho: pub ? "Dor nas costas tem 3 causas" : null, legenda: pub ? "Legenda da pauta" : null }),
      comoServidor: (_s, fn) => fn(), agora: () => relogio, sorteio: () => 0, env: {}, automatico: () => automatico,
    });
  });
  afterEach(() => {
    zernio.definirFetchZernio(null);
    vi.unstubAllEnvs();
  });

  it("Onda C: depois de classificar, avisa o envio do material e os leads com a classe (falha dele não para a caixa)", async () => {
    const aoClassificar = vi.fn(async () => { throw new Error("banco fora"); });
    lente.mockResolvedValue(resultado({ classe: "possivel_cliente" }));
    const svc2 = createCaixaService(r.repo, {
      zernio, responder: lente as never, comoServidor: (_s, fn) => fn(), agora: () => relogio, sorteio: () => 0, env: {}, automatico: () => false, aoClassificar,
    });
    const [n] = (await svc2.receberEvento(eventoDM())).novas;
    const salva = await svc2.classificar(n, n.id);
    expect(salva?.classe).toBe("possivel_cliente");
    expect(aoClassificar).toHaveBeenCalledWith(n, expect.objectContaining({ id: n.id }), "possivel_cliente");
  });

  it("webhook grava uma vez (evento repetido não é novo) e conta desconhecida não grava", async () => {
    expect((await svc.receberEvento(eventoComentario())).novas).toHaveLength(1);
    expect((await svc.receberEvento(eventoComentario())).novas).toHaveLength(0);
    const outra = eventoComentario();
    outra.account = { ...outra.account, accountId: "acc_outra", id: "acc_outra" };
    expect((await svc.receberEvento(outra)).novas).toHaveLength(0);
    expect(r.estado.msgs.size).toBe(1);
  });

  it("account.disconnected marca a conta para reconectar", async () => {
    const res = await svc.receberEvento({ event: "account.disconnected", account: { accountId: CONTA, disconnectionType: "unintentional" } });
    expect(res.contas).toBe(1);
    expect(r.estado.situacao.get(CONTA)).toBe("reconectar");
  });

  it("classificar manda à Lente o post da pauta e a marca, grava, e chama o alerta de primeira hora só no post de menos de 1 h", async () => {
    r.estado.pubs.set("pub-1", { analise_id: "PautaA", post_id: "p1", publicado_em: "2026-10-01T11:30:00Z", zernio_post_id: "post_z1" });
    const { novas } = await svc.receberEvento(eventoComentario());
    const l = await svc.classificar(SCOPE, novas[0].id);
    expect(l).toMatchObject({ estado: "classificada", classe: "pergunta", publicacao_id: "pub-1" });
    const [, m, op] = lente.mock.calls[0] as [Scope, MensagemCaixa, { nicho: string; marca: string }];
    expect(m.post).toMatchObject({ analise_id: "PautaA", gancho: "Dor nas costas tem 3 causas", legenda: "Legenda da pauta", link: "https://www.instagram.com/p/abc/" });
    expect(op).toMatchObject({ nicho: "healthtech", marca: "Clínica de fisioterapia" });
    expect(primeiraHora).toHaveBeenCalledWith(SCOPE.workspaceId, "pub-1");
    // Post de ontem: sem alerta.
    r.estado.pubs.set("pub-2", { analise_id: "PautaA", post_id: "p2", publicado_em: "2026-09-30T08:00:00Z", zernio_post_id: "post_z2" });
    const velho = await svc.receberEvento(eventoComentario({ id: "c9", postId: "post_z2" }));
    await svc.classificar(SCOPE, velho.novas[0].id);
    expect(primeiraHora).toHaveBeenCalledTimes(1);
  });

  it("DM leva o fio da conversa; spam vai direto para ignorada", async () => {
    await svc.receberEvento(eventoDM({ platformMessageId: "mid0", text: "Bom dia", sentAt: "2026-10-01T11:00:00Z" }));
    const { novas } = await svc.receberEvento(eventoDM());
    await svc.classificar(SCOPE, novas[0].id);
    expect((lente.mock.calls[0][1] as MensagemCaixa).fio).toEqual([{ de: "pessoa", texto: "Bom dia" }]);
    lente.mockResolvedValueOnce(resultado({ classe: "spam", modo: "nunca", rascunho: null }));
    const spam = await svc.receberEvento(eventoComentario({ id: "c-spam", text: "Ganhe seguidores" }));
    expect((await svc.classificar(SCOPE, spam.novas[0].id))?.estado).toBe("ignorada");
  });

  it("automático desligado: nada sai sozinho; ligado: elogio agenda (3 a 12 min) e crítica nunca", async () => {
    lente.mockResolvedValue(resultado({ classe: "elogio", modo: "automatico", rascunho: "Que bom que gostou, Maria!" }));
    const a = await svc.receberEvento(eventoComentario({ id: "c-a" }));
    await svc.classificar(SCOPE, a.novas[0].id);
    expect(r.estado.resp.size).toBe(0);
    automatico = true;
    const b = await svc.receberEvento(eventoComentario({ id: "c-b" }));
    await svc.classificar(SCOPE, b.novas[0].id);
    const agendada = [...r.estado.resp.values()][0];
    expect(agendada).toMatchObject({ origem: "automatica", estado: "agendada" });
    expect(Date.parse(agendada.enviar_em) - relogio.getTime()).toBe(180_000);
    lente.mockResolvedValue(resultado({ classe: "critica", modo: "automatico", rascunho: "Desculpe" }));
    const c = await svc.receberEvento(eventoComentario({ id: "c-c" }));
    await svc.classificar(SCOPE, c.novas[0].id);
    expect(r.estado.resp.size).toBe(1);
  });

  it("aprovar: sai na hora pela Zernio no comentário certo, com chave de idempotência; a mensagem vira respondida", async () => {
    const { novas } = await svc.receberEvento(eventoComentario());
    const resp = await svc.responder(SCOPE, novas[0].id, "  Oi, Maria! Te chamo no direct com os valores.  ");
    expect(resp).toMatchObject({ estado: "enviada", texto: "Oi, Maria! Te chamo no direct com os valores.", origem: "aprovada", tipo: "comentario" });
    expect(api.estado.respostas[0]).toMatchObject({ tipo: "comentario", alvo: "post_z1", commentId: "c1", accountId: CONTA, chave: `${resp.id}-1` });
    expect(r.estado.msgs.get(novas[0].id)?.estado).toBe("respondida");
    // Enviar de novo (cron junto): não manda duas vezes.
    expect(await svc.enviar(SCOPE, resp.id)).toBeNull();
    expect(api.estado.respostas).toHaveLength(1);
  });

  it("guardas: texto quase igual a uma resposta recente da conta, limite por hora e mensagem já respondida", async () => {
    const a = await svc.receberEvento(eventoComentario({ id: "x1" }));
    const b = await svc.receberEvento(eventoComentario({ id: "x2" }));
    await svc.responder(SCOPE, a.novas[0].id, "Obrigada pelo carinho, volte sempre aqui no perfil!");
    await expect(svc.responder(SCOPE, a.novas[0].id, "Outra resposta qualquer para a mesma pessoa")).rejects.toMatchObject({ status: 409, code: "ja_respondida" });
    await expect(svc.responder(SCOPE, b.novas[0].id, "Obrigada pelo carinho! Volte sempre aqui no perfil.")).rejects.toMatchObject({ status: 409, code: "repetido" });
    svc = createCaixaService(r.repo, { zernio, responder: lente as never, comoServidor: (_s, fn) => fn(), agora: () => relogio, sorteio: () => 0, env: { CAIXA_LIMITE_HORA: "1" } });
    await expect(svc.responder(SCOPE, b.novas[0].id, "Uma resposta bem diferente da outra")).rejects.toMatchObject({ status: 429, code: "limite_hora" });
    await expect(svc.responder(SCOPE, b.novas[0].id, "")).rejects.toMatchObject({ status: 400, code: "resposta_invalida" });
  });

  /** Uma resposta automática na espera (3 min): elogio com o automático ligado. */
  async function automaticaNaEspera(id: string) {
    automatico = true;
    lente.mockResolvedValueOnce(resultado({ classe: "elogio", modo: "automatico", rascunho: `Que bom que gostou! (${id})` }));
    const m = await svc.receberEvento(eventoComentario({ id }));
    await svc.classificar(SCOPE, m.novas[0].id);
    return [...r.estado.resp.values()].find((x) => x.mensagem_id === m.novas[0].id)!;
  }

  it("desfazer: comentário enviado é apagado na rede; automática na espera é cancelada sem sair; DM não tem desfazer (409)", async () => {
    const b = await svc.receberEvento(eventoComentario({ id: "d2" }));
    const r2 = await svc.responder(SCOPE, b.novas[0].id, "Segunda resposta que vai sair mesmo");
    expect(api.estado.respostas).toHaveLength(1);
    expect((await svc.desfazer(SCOPE, r2.id)).estado).toBe("desfeita");
    expect(api.estado.respostas).toHaveLength(0);
    expect(r.estado.msgs.get(b.novas[0].id)?.estado).toBe("classificada");

    const auto = await automaticaNaEspera("d1");
    expect(auto.estado).toBe("agendada");
    expect((await svc.desfazer(SCOPE, auto.id)).estado).toBe("cancelada");
    relogio = new Date(relogio.getTime() + 13 * 60_000);
    expect(await svc.enviar(SCOPE, auto.id)).toBeNull();
    expect(api.estado.respostas).toHaveLength(0);

    const c = await svc.receberEvento(eventoDM());
    const r3 = await svc.responder(SCOPE, c.novas[0].id, "Atendemos sim, das 8h às 12h.");
    expect(r3).toMatchObject({ estado: "enviada", tipo: "dm" });
    expect(api.estado.respostas.at(-1)).toMatchObject({ tipo: "dm", alvo: "conv1" });
    await expect(svc.desfazer(SCOPE, r3.id)).rejects.toMatchObject({ status: 409, code: "dm_nao_apaga" });
  });

  it("pergunta que vira tarefa: sem rascunho, a mensagem espera o founder; a resposta dele vira rascunho ou sai na hora", async () => {
    lente.mockResolvedValue(resultado({ rascunho: null, pergunta_founder: "Você atende online, fora do Brasil?", memoria_responde: false }));
    const a = await svc.receberEvento(eventoComentario({ id: "q1", text: "Atende quem mora em Portugal?" }));
    const l = await svc.classificar(SCOPE, a.novas[0].id);
    expect(l).toMatchObject({ estado: "precisa_de_voce", pergunta_founder: "Você atende online, fora do Brasil?", rascunho: null });
    expect((await svc.listar(SCOPE)).map((x) => x.id)).toContain(a.novas[0].id);
    // Sem enviar: o texto da Lente vira o rascunho, para aprovar com o toque de sempre.
    const r1 = await svc.responderPergunta(SCOPE, a.novas[0].id, "Sim, atendo online pelo Zoom.");
    expect(comFounder).toHaveBeenCalledWith(SCOPE, expect.objectContaining({ pergunta: "Você atende online, fora do Brasil?", resposta: "Sim, atendo online pelo Zoom." }));
    expect(r1).toMatchObject({ resposta: null, mensagem: { estado: "classificada", rascunho: "Oi, Maria! Sim, atendo online pelo Zoom." } });
    expect(api.estado.respostas).toHaveLength(0);
    await expect(svc.responderPergunta(SCOPE, a.novas[0].id, "De novo")).rejects.toMatchObject({ status: 409, code: "sem_pergunta" });
    // Com enviar: sai na hora como resposta aprovada.
    const b = await svc.receberEvento(eventoComentario({ id: "q2", text: "E na Espanha?" }));
    await svc.classificar(SCOPE, b.novas[0].id);
    const r2 = await svc.responderPergunta(SCOPE, b.novas[0].id, "Atendo em qualquer país, em português.", true);
    expect(r2.resposta).toMatchObject({ estado: "enviada", origem: "aprovada" });
    expect(r2.mensagem.estado).toBe("respondida");
    await expect(svc.responderPergunta(SCOPE, b.novas[0].id, "  ")).rejects.toMatchObject({ status: 400 });
  });

  it("falha da rede vira 'falhou' com motivo em português; cron fecha a presa, manda a devida e classifica a sem classe", async () => {
    const a = await svc.receberEvento(eventoComentario({ id: "f1" }));
    api.estado.falharProximaResposta = 403;
    const falhou = await svc.responder(SCOPE, a.novas[0].id, "Resposta que a rede vai recusar agora");
    expect(falhou).toMatchObject({ estado: "falhou" });
    expect(falhou.motivo).toMatch(/^A rede não deixou responder agora/);

    const devida = await automaticaNaEspera("f2");
    const presa = await automaticaNaEspera("f3");
    await svc.receberEvento(eventoComentario({ id: "f4" }));
    relogio = new Date(relogio.getTime() + 13 * 60_000);
    Object.assign(r.estado.resp.get(presa.id)!, { estado: "enviando" });
    const res = await svc.rodarCron();
    expect(res).toMatchObject({ enviadas: 1, presas: 1 });
    expect(r.estado.resp.get(devida.id)?.estado).toBe("enviada");
    expect(r.estado.resp.get(presa.id)).toMatchObject({ estado: "falhou" });
    expect(res.classificadas).toBeGreaterThan(0);
  });

  it("leitura da caixa: comentários dos posts com comentário e DMs recebidas, sem os da conta e sem repetir", async () => {
    api.estado.caixaPosts.push({ id: "1789", platform: "instagram", accountId: CONTA, content: "Legenda", permalink: "https://www.instagram.com/p/abc/", commentCount: 2 });
    api.estado.comentarios.set("1789", [
      { id: "k1", message: "Top demais", createdTime: "2026-10-01T09:00:00Z", from: { id: "u1", username: "ana" } },
      { id: "k2", message: "Obrigada!", createdTime: "2026-10-01T09:10:00Z", from: { id: "eu", isOwner: true } },
    ]);
    api.estado.conversas.push({ id: "conv9", accountId: CONTA, participantName: "Bia" });
    api.estado.mensagens.set("conv9", [
      { id: "m2", message: "Valeu!", senderId: "eu", direction: "outgoing", createdAt: "2026-10-01T09:30:00Z" },
      { id: "m1", message: "Quanto custa?", senderId: "u9", direction: "incoming", createdAt: "2026-10-01T09:20:00Z" },
    ]);
    const s1 = await svc.sincronizar(SCOPE);
    expect(s1).toMatchObject({ lidas: 2 });
    expect(s1.novas).toHaveLength(2);
    expect([...r.estado.msgs.values()].map((m) => m.texto).sort()).toEqual(["Quanto custa?", "Top demais"]);
    expect((await svc.sincronizar(SCOPE)).novas).toHaveLength(0);
  });

  it("listar devolve a resposta de cada mensagem; a tela não vê ids da Zernio nem da rede", async () => {
    const a = await svc.receberEvento(eventoComentario());
    await svc.classificar(SCOPE, a.novas[0].id);
    await svc.responder(SCOPE, a.novas[0].id, "Te chamo no direct com os valores!");
    const lista = await svc.listar(SCOPE, { abertas: false });
    expect(lista[0].resposta).toMatchObject({ estado: "enviada" });
    const tela = mensagemParaTela(lista[0], [{ id: "r1", rede: "instagram", papel: "empresa", situacao: "ativa", situacao_motivo: null, conta_id: CONTA, nome: null, usuario: "clinica", foto: null, conectado_em: "" }]);
    expect(tela).toMatchObject({ conta: { id: "r1", papel: "empresa", usuario: "clinica" }, resposta: { pode_desfazer: true }, post: { link: "https://www.instagram.com/p/abc/" } });
    expect(tela.aviso_envio).toBeNull();
    const dm = await svc.receberEvento(eventoDM());
    const linhaDm = (await svc.listar(SCOPE)).find((l) => l.id === dm.novas[0].id)!;
    expect(mensagemParaTela(linhaDm, []).aviso_envio).toBe("DM sai na hora e não dá para desfazer depois.");
    const json = JSON.stringify(tela);
    for (const segredo of [CONTA, "post_z1", "c1", "u1"]) expect(json).not.toContain(`"${segredo}"`);
  });

  it("LinkedIn não tem resposta por aqui; sem Zernio ligada, responder dá 503", async () => {
    const li = eventoComentario({ platform: "linkedin" });
    const { novas } = await svc.receberEvento(li);
    await expect(svc.responder(SCOPE, novas[0].id, "Obrigado!")).rejects.toMatchObject({ status: 409, code: "rede_sem_resposta" });
    vi.stubEnv("ZERNIO_ENABLED", "");
    await expect(svc.responder(SCOPE, novas[0].id, "Obrigado!")).rejects.toMatchObject({ status: 503, code: "caixa_indisponivel" });
  });
});

describe("caixa: comentários do LinkedIn pela contagem", () => {
  it("novos é a diferença para a última contagem; na primeira leitura, tudo; contagem que caiu não avisa", () => {
    expect(comentariosNovos(null, 3)).toBe(3);
    expect(comentariosNovos(3, 5)).toBe(2);
    expect(comentariosNovos(5, 4)).toBe(0);
    expect(comentariosNovos(null, 0)).toBe(0);
  });

  it("lê os posts recentes, grava a contagem e devolve só os que subiram; pendente fica para depois", async () => {
    const vistos = new Map<string, number>([["p2", 4]]);
    const repo: RepositorioContagem = {
      recentes: async () => [{ id: "p1", zernio_post_id: "z1", link: "https://www.linkedin.com/feed/update/urn:li:activity:1" }, { id: "p2", zernio_post_id: "z2", link: null }, { id: "p3", zernio_post_id: "z3", link: null }],
      marcar: async (id, total) => { const antes = vistos.get(id) ?? null; vistos.set(id, total); return { workspace_id: "w1", antes }; },
    };
    const leituras: Record<string, unknown> = {
      z1: { estado: "synced", analytics: { comments: 2 }, miniatura: null, tipoMidia: null, produto: null },
      z2: { estado: "synced", analytics: { comments: 4 }, miniatura: null, tipoMidia: null, produto: null },
      z3: { estado: "pending", analytics: null, miniatura: null, tipoMidia: null, produto: null },
    };
    const lista = await contarComentariosLinkedIn({}, { repositorio: repo, analytics: async (z) => leituras[z] as never });
    expect(lista).toEqual([{ workspace_id: "w1", publicacao_id: "p1", link: "https://www.linkedin.com/feed/update/urn:li:activity:1", novos: 2, total: 2 }]);
    expect(vistos.get("p3")).toBeUndefined();
  });
});
