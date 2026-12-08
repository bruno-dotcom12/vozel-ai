// Rodada 11 (Forja, Onda C): comentário vira cliente, o backend. Quem comenta a palavra do material aprovado no post
// publicado recebe a DM (resposta privada da Zernio) com o texto aprovado e o link /m/<token>; uma por pessoa por post,
// nunca para a própria conta, com fila por conta; falha tenta de novo e, no fim, vira "precisa de você" na caixa.
// DM ou comentário com intenção de compra vira lead. Banco falso aqui; o SQL foi testado num Postgres embutido.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as zernio from "@/lib/publicacao/zernio";
import { ErroZernio } from "@/lib/publicacao/zernio";
import {
  createEnvioMaterialService,
  espacoEntreEnvios,
  palavraNoComentario,
  textoDaDm,
  type EnvioMaterial,
  type EnvioMaterialRepository,
  type LeadNovo,
} from "@/lib/caixa/material";
import type { LinhaCaixa } from "@/lib/caixa";
import type { LeadCliente, MaterialAprovado } from "@/lib/caixa/contrato-onda-c";
import type { Scope } from "@/lib/assinatura/contrato";

const scope: Scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: "22222222-2222-4222-8222-222222222222" };
const material: MaterialAprovado = { post_id: "an1-p2", analise_id: "an1", palavra: "CHECKLIST", texto_dm: "Oi! Aqui está o material do post.", token: "tok.abc", aprovado_em: "2026-10-01T10:00:00Z" };

function linha(x: Partial<LinhaCaixa> = {}): LinhaCaixa {
  return {
    id: "33333333-3333-4333-8333-333333333333", workspace_id: scope.workspaceId, conta_id: "acc1", rede: "instagram", tipo: "comentario",
    id_externo: "c1", conversa_id: null, pai_id_externo: null, post_id_externo: "ig-post-1", zernio_post_id: "zp1", publicacao_id: "pub1",
    post_link: null, post_legenda: null, autor_nome: "Fulana", autor_usuario: "fulana", autor_id_externo: "ig1",
    texto: "Quero o checklist!", recebida_em: "2026-10-01T12:00:00Z", estado: "nova", classe: null, confianca: null, rascunho: null,
    modo: null, avisos: [], memoria_usada: [], memoria_responde: null, pergunta_founder: null, ...x,
  };
}

/** Banco falso com as regras das RPCs: uma por pessoa por post, fila por conta, tomar uma vez, leads por chave. */
function repoFalso(agora: () => Date) {
  const envios: EnvioMaterial[] = [];
  const leads: (LeadCliente & { chave: string })[] = [];
  const naoSaiu: { mensagem: string; aviso: string }[] = [];
  let seq = 0;
  const repo: EnvioMaterialRepository = {
    async reservar(_s, e, espacoS) {
      if (e.autor_usuario?.toLowerCase() === "minhaempresa") return { status: "proprio" };
      const chave = e.autor_id_externo ?? `u:${e.autor_usuario}`;
      if (envios.some((x) => x.post_id === e.post_id && x.autor_chave === chave)) return { status: "repetido" };
      const ultimo = envios.filter((x) => x.conta_id === e.conta_id && x.estado !== "falhou").map((x) => Date.parse(x.enviar_em)).sort().pop();
      const quando = Math.max(agora().getTime(), ultimo ? ultimo + espacoS * 1000 : 0);
      const envio: EnvioMaterial = { ...e, id: `e${++seq}`, autor_chave: chave, estado: "agendado", tentativas: 0, enviar_em: new Date(quando).toISOString(), enviado_em: null, id_externo: null, motivo: null };
      envios.push(envio);
      return { status: "ok", envio: { ...envio } };
    },
    async tomar(_s, id) {
      const e = envios.find((x) => x.id === id);
      if (!e || e.estado !== "agendado" || Date.parse(e.enviar_em) > agora().getTime()) return null;
      Object.assign(e, { estado: "enviando", tentativas: e.tentativas + 1 });
      return { ...e };
    },
    async marcar(_s, id, estado, idExterno, motivo, proxima) {
      const e = envios.find((x) => x.id === id);
      if (!e || e.estado !== "enviando") return null;
      Object.assign(e, { estado, ...(estado === "enviado" ? { id_externo: idExterno, motivo: null, enviado_em: agora().toISOString() } : { motivo }), ...(estado === "agendado" ? { enviar_em: proxima } : {}) });
      return { ...e };
    },
    async devidos() {
      return envios.filter((e) => e.estado === "agendado" && Date.parse(e.enviar_em) <= agora().getTime()).map((e) => ({ id: e.id, workspaceId: scope.workspaceId, userId: scope.userId, preso: false }));
    },
    async fecharPreso() { return null; },
    async naoSaiu(_s, mensagemId, aviso) { naoSaiu.push({ mensagem: mensagemId, aviso }); return true; },
    async falhouNaMensagem(_s, mensagemId) { return envios.find((e) => e.mensagem_id === mensagemId && e.estado === "falhou")?.motivo ?? null; },
    async registrarLead(_s, l: LeadNovo) {
      const existe = leads.find((x) => x.chave === l.chave);
      if (existe) return { status: "existe", lead: existe };
      const envio = !l.post_id ? envios.find((e) => (l.autor_id_externo && e.autor_id_externo === l.autor_id_externo) || (l.perfil && e.autor_usuario === l.perfil)) : null;
      const lead = {
        id: `l${leads.length + 1}`, chave: l.chave, nome: l.nome, perfil: l.perfil, rede: l.rede, post_id: l.post_id ?? envio?.post_id ?? null,
        analise_id: l.analise_id ?? envio?.analise_id ?? null, post_titulo: null, pedido: l.pedido, origem: l.origem, palavra: l.palavra ?? envio?.palavra ?? null,
        conversa_id: l.conversa_id, mensagem_id: l.mensagem_id, criado_em: agora().toISOString(), estado: "novo" as const,
      };
      leads.push(lead);
      return { status: "novo", lead };
    },
    async leads() { return leads.map(({ chave: _c, ...l }) => (void _c, l)); },
  };
  return { repo, envios, leads, naoSaiu };
}

let relogio: Date;
let r: ReturnType<typeof repoFalso>;
let privada: ReturnType<typeof vi.fn>;
let esperas: number[];
/** false: os comentários chegam juntos (a espera não passa o relógio, como em execuções paralelas). */
let esperaAvanca = true;

function servico(op: { material?: MaterialAprovado | null; publicacao?: { analise_id: string; post_id: string } | null } = {}) {
  return createEnvioMaterialService(r.repo, {
    zernio: { respostaPrivada: privada as never },
    materialAprovado: async (_s, postId) => {
      const m = "material" in op ? op.material ?? null : material;
      return m?.post_id === postId ? m : null;
    },
    publicacao: async () => ("publicacao" in op ? op.publicacao! : { analise_id: "an1", post_id: "an1-p2" }),
    origemApp: () => "https://app.vozel.ai",
    agora: () => relogio,
    esperar: async (ms) => {
      esperas.push(ms);
      if (esperaAvanca) relogio = new Date(relogio.getTime() + ms);
    },
    env: {},
    disponivel: () => true,
    tituloDoPost: async (postId) => (postId === "an1-p2" ? "Checklist do MEI" : null),
  });
}

beforeEach(() => {
  relogio = new Date("2026-10-01T12:00:00Z");
  r = repoFalso(() => relogio);
  privada = vi.fn(async () => "dm-1");
  esperas = [];
  esperaAvanca = true;
});

describe("palavra e texto", () => {
  it("palavra inteira, sem acento e sem caixa", () => {
    expect(palavraNoComentario("Quero o checklist!", "CHECKLIST")).toBe(true);
    expect(palavraNoComentario("CHÉCKLIST por favor", "CHECKLIST")).toBe(true);
    expect(palavraNoComentario("#checklist", "CHECKLIST")).toBe(true);
    expect(palavraNoComentario("checklists", "CHECKLIST")).toBe(false);
    expect(palavraNoComentario("check list", "CHECKLIST")).toBe(false);
    expect(palavraNoComentario("", "CHECKLIST")).toBe(false);
  });

  it("a DM: o texto aprovado e o link /m/<token>", () => {
    expect(textoDaDm(material, "https://app.vozel.ai/")).toBe("Oi! Aqui está o material do post.\n\nhttps://app.vozel.ai/m/tok.abc");
  });

  it("espaço entre envios da mesma conta pelos limites (padrão: 10 por minuto, 300 por hora)", () => {
    expect(espacoEntreEnvios({})).toBe(12);
    expect(espacoEntreEnvios({ LIMITE_DM_MATERIAL_MINUTO: "30", LIMITE_DM_MATERIAL_HORA: "600" })).toBe(6);
    expect(espacoEntreEnvios({ LIMITE_DM_MATERIAL_MINUTO: "abc" })).toBe(12);
  });
});

describe("envio do material", () => {
  it("comentário com a palavra no post publicado: DM na hora, pela resposta privada", async () => {
    const res = await servico().aoComentario(scope, linha());
    expect(res.status).toBe("enviado");
    expect(privada).toHaveBeenCalledWith({ postId: "zp1", contaId: "acc1", comentarioId: "c1", texto: "Oi! Aqui está o material do post.\n\nhttps://app.vozel.ai/m/tok.abc", chave: expect.stringMatching(/^material-e1-1$/) });
    expect(r.envios[0]).toMatchObject({ estado: "enviado", id_externo: "dm-1", palavra: "CHECKLIST", post_id: "an1-p2" });
  });

  it("nada sai sem material aprovado, sem a palavra, em DM ou fora de post publicado", async () => {
    expect((await servico({ material: null }).aoComentario(scope, linha())).status).toBe("sem_material");
    expect((await servico().aoComentario(scope, linha({ texto: "Adorei o post" }))).status).toBe("sem_palavra");
    expect((await servico().aoComentario(scope, linha({ tipo: "dm", conversa_id: "conv1" }))).status).toBe("nao_e_comentario");
    expect((await servico({ publicacao: null }).aoComentario(scope, linha({ publicacao_id: null }))).status).toBe("sem_post");
    expect(privada).not.toHaveBeenCalled();
  });

  it("a mesma pessoa comenta duas vezes: uma DM só; a própria conta nunca recebe", async () => {
    await servico().aoComentario(scope, linha());
    expect((await servico().aoComentario(scope, linha({ id_externo: "c2" }))).status).toBe("repetido");
    expect((await servico().aoComentario(scope, linha({ id_externo: "c3", autor_id_externo: "ig9", autor_usuario: "minhaempresa" }))).status).toBe("proprio");
    expect(privada).toHaveBeenCalledTimes(1);
  });

  it("fila: o segundo da conta espera o espaço e sai; longe demais, fica para o cron", async () => {
    await servico().aoComentario(scope, linha());
    const res = await servico().aoComentario(scope, linha({ id_externo: "c2", autor_id_externo: "ig2", autor_usuario: "beltrano" }));
    expect(res.status).toBe("enviado");
    expect(esperas).toEqual([12_000]);
    // Muitos de uma vez: o que passa de 1 minuto de espera fica agendado (o cron manda).
    esperaAvanca = false;
    for (let i = 3; i <= 8; i++) await servico().aoComentario(scope, linha({ id_externo: `c${i}`, autor_id_externo: `ig${i}`, autor_usuario: `p${i}` }));
    expect(r.envios.some((e) => e.estado === "agendado")).toBe(true);
    expect(Math.max(...esperas)).toBeLessThanOrEqual(60_000);
  });

  it("falha passageira: tenta de novo na hora, com espera curta", async () => {
    privada.mockRejectedValueOnce(new ErroZernio(503, null, null, "fora")).mockResolvedValueOnce("dm-2");
    const res = await servico().aoComentario(scope, linha());
    expect(res.status).toBe("enviado");
    expect(r.envios[0]).toMatchObject({ estado: "enviado", tentativas: 2 });
    expect(privada.mock.calls[1][0].chave).toBe("material-e1-2");
  });

  it("falha que não adianta repetir (a rede recusou): falhou e vai para 'precisa de você' com o motivo", async () => {
    privada.mockRejectedValue(new ErroZernio(400, null, null, "already replied"));
    const res = await servico().aoComentario(scope, linha());
    expect(res.status).toBe("falhou");
    expect(privada).toHaveBeenCalledTimes(1);
    expect(r.naoSaiu).toEqual([{ mensagem: linha().id, aviso: expect.stringMatching(/^O material não saiu por DM/) }]);
    expect(r.naoSaiu[0].aviso).not.toMatch(/—/);
  });

  it("falha que continua: o cron tenta de novo com espera e, no fim, 'precisa de você'", async () => {
    privada.mockRejectedValue(new ErroZernio(429, null, null, "rate"));
    const svc = servico();
    expect((await svc.aoComentario(scope, linha())).status).toBe("agendado");
    expect(r.envios[0].tentativas).toBe(2);
    relogio = new Date(relogio.getTime() + 11 * 60_000);
    await svc.rodarCron();
    expect(r.envios[0]).toMatchObject({ estado: "agendado", tentativas: 3 });
    relogio = new Date(relogio.getTime() + 31 * 60_000);
    await svc.rodarCron();
    expect(r.envios[0]).toMatchObject({ estado: "falhou", tentativas: 4 });
    expect(r.naoSaiu).toHaveLength(1);
  });

  it("depois da classificação, o aviso de material que não saiu volta (a classificação reescreve os avisos)", async () => {
    privada.mockRejectedValue(new ErroZernio(400, null, null, "x"));
    const svc = servico();
    await svc.aoComentario(scope, linha());
    await svc.depoisDeClassificar(scope, linha(), "elogio");
    expect(r.naoSaiu).toHaveLength(2);
  });
});

describe("leads", () => {
  it("DM de possível cliente vira lead (um por conversa), com o post do material que a pessoa pediu", async () => {
    const svc = servico();
    await svc.aoComentario(scope, linha());
    const dm = linha({ id: "44444444-4444-4444-8444-444444444444", tipo: "dm", conversa_id: "conv1", publicacao_id: null, texto: "Quanto custa a sua consultoria?" });
    await svc.depoisDeClassificar(scope, dm, "possivel_cliente");
    await svc.depoisDeClassificar(scope, { ...dm, texto: "E parcela?" }, "possivel_cliente");
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0]).toMatchObject({ chave: "conversa:conv1", origem: "dm", post_id: "an1-p2", palavra: "CHECKLIST", pedido: "Quanto custa a sua consultoria?", perfil: "fulana" });
  });

  it("comentário de possível cliente vira lead com o post da publicação; outra classe não vira", async () => {
    const svc = servico();
    await svc.depoisDeClassificar(scope, linha({ texto: "Quanto custa?" }), "possivel_cliente");
    await svc.depoisDeClassificar(scope, linha({ id_externo: "c9", autor_id_externo: "ig5", texto: "Lindo" }), "elogio");
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0]).toMatchObject({ chave: "comentario:an1-p2:ig1", origem: "comentario", post_id: "an1-p2", analise_id: "an1" });
  });

  it("comentário que só pede o material (a palavra) não vira lead, mesmo classificado como possível cliente (teste real)", async () => {
    const svc = servico();
    await svc.depoisDeClassificar(scope, linha({ texto: "Quero o checklist!" }), "possivel_cliente");
    expect(r.leads).toHaveLength(0);
    await svc.depoisDeClassificar(scope, linha({ texto: "Checklist! E quanto custa a consultoria?" , autor_id_externo: "ig3" }), "possivel_cliente");
    expect(r.leads).toHaveLength(0);
  });

  it("a aba Clientes: os leads com o título do post e quantos posts trouxeram cliente", async () => {
    const svc = servico();
    await svc.depoisDeClassificar(scope, linha({ texto: "Quanto custa?" }), "possivel_cliente");
    await svc.depoisDeClassificar(scope, linha({ autor_id_externo: "ig7", texto: "Atende em SP?" }), "possivel_cliente");
    await svc.depoisDeClassificar(scope, linha({ tipo: "dm", conversa_id: "conv8", publicacao_id: null, autor_id_externo: "ig8", autor_usuario: "x8", texto: "Tem horário?" }), "possivel_cliente");
    const c = await svc.clientes(scope);
    expect(c.leads).toHaveLength(3);
    expect(c.leads.find((l) => l.post_id === "an1-p2")?.post_titulo).toBe("Checklist do MEI");
    expect(c.posts_com_cliente).toBe(1);
  });
});

describe("Zernio: resposta privada ao comentário", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries({ ZERNIO_API_KEY: "sk_teste", ZERNIO_API_URL: "https://zernio.teste/api/v1" })) vi.stubEnv(k, v);
  });
  afterEach(() => {
    zernio.definirFetchZernio(null);
    vi.unstubAllEnvs();
  });

  it("POST /inbox/comments/{post}/{comentario}/private-reply com a conta, o texto e a chave", async () => {
    const pedidos: { url: string; init: RequestInit }[] = [];
    zernio.definirFetchZernio((async (url: string, init: RequestInit) => {
      pedidos.push({ url, init });
      return new Response(JSON.stringify({ success: true, data: { messageId: "m-9" } }), { status: 200 });
    }) as never);
    expect(await zernio.respostaPrivada({ postId: "zp1", contaId: "acc1", comentarioId: "c1", texto: "oi", chave: "k1" })).toBe("m-9");
    expect(pedidos[0].url).toBe("https://zernio.teste/api/v1/inbox/comments/zp1/c1/private-reply");
    expect(JSON.parse(String(pedidos[0].init.body))).toEqual({ accountId: "acc1", message: "oi" });
    expect((pedidos[0].init.headers as Record<string, string>)["Idempotency-Key"]).toBe("k1");
  });
});
