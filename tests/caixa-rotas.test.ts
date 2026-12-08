import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const SCOPE = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";

const falsos = vi.hoisted(() => ({
  receberEventoDaCaixa: vi.fn(async () => ({ novas: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", workspaceId: "33333333-3333-4333-8333-333333333333", userId: "22222222-2222-4222-8222-222222222222" }], contas: 0 })),
  classificarDaCaixa: vi.fn(async () => { ordem.push("classe"); return null; }),
  listarCaixa: vi.fn(async () => [] as unknown[]),
  responderNaCaixa: vi.fn(async (_s: unknown, mensagemId: string, texto: string) => ({
    id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001", workspace_id: "w", mensagem_id: mensagemId, conta_id: "acc_ig", texto, origem: "aprovada", estado: "enviada", tipo: "comentario",
    enviar_em: new Date(Date.now() - 1000).toISOString(), enviada_em: new Date().toISOString(), desfeita_em: null, id_externo: "nunca-na-tela", motivo: null, tentativas: 0,
  })),
  desfazerResposta: vi.fn(async () => ({ id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001", estado: "cancelada", desfeita_em: null })),
  rodarCronDaCaixa: vi.fn(async () => ({ enviadas: 1, falhas: 0, presas: 0, classificadas: 2 })),
}));
const eventoZernio = vi.hoisted(() => vi.fn(async () => 1));
// Onda C (Rodada 11): envio do material e leads.
const ordem = vi.hoisted(() => [] as string[]);
const material = vi.hoisted(() => ({
  enviarMaterialDaCaixa: vi.fn(async () => { ordem.push("material"); return { status: "enviado" }; }),
  rodarCronDoMaterial: vi.fn(async () => ({ enviados: 2, falhas: 1, presos: 0 })),
  clientesDaConta: vi.fn(async () => ({ leads: [{ id: "l1", nome: "Fulana", perfil: "fulana", rede: "instagram", post_id: "a-p1", analise_id: "a", post_titulo: "Checklist", pedido: "Quanto custa?", origem: "dm", palavra: "CHECKLIST", conversa_id: "c1", mensagem_id: null, criado_em: "2026-10-01T12:00:00Z", estado: "novo" }], posts_com_cliente: 1 })),
}));
vi.mock("@/lib/caixa/material-banco", () => material);
vi.mock("@/lib/caixa", async (original) => ({ ...(await original<typeof import("@/lib/caixa")>()), ...falsos }));
vi.mock("@/lib/publicacao", async (original) => ({
  ...(await original<typeof import("@/lib/publicacao")>()), eventoZernio,
  listarRedes: vi.fn(async () => ({ disponivel: true, contas: [] })),
}));
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => SCOPE) }));
vi.mock("@/lib/caixa/linkedin", () => ({ contarComentariosLinkedIn: vi.fn(async () => [{ workspace_id: "w", publicacao_id: "p", link: null, novos: 1, total: 1 }]) }));
const avisar = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/alertas/linkedin", () => ({ avisarComentariosLinkedIn: avisar }));
// after() fora de um pedido do Next: roda na hora (e o teste espera).
const depois = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => { depois.push(fn()); } }));

import { POST as webhook } from "@/app/api/webhooks/zernio/route";
import { GET as caixa } from "@/app/api/conta/caixa/route";
import { POST as responder } from "@/app/api/conta/caixa/[id]/responder/route";
import { DELETE as desfazer } from "@/app/api/conta/caixa/respostas/[id]/route";
import { GET as cron } from "@/app/api/cron/caixa/route";
import { GET as clientes } from "@/app/api/conta/clientes/route";

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://app.teste");
  vi.stubEnv("ZERNIO_WEBHOOK_SECRET", "segredo");
  depois.length = 0;
  ordem.length = 0;
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

const assinado = (corpo: string) => new Request("https://app.teste/api/webhooks/zernio", {
  method: "POST", body: corpo, headers: { "x-zernio-signature": createHmac("sha256", "segredo").update(corpo).digest("hex") },
});
const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("rotas da caixa", () => {
  it("webhook: comentário vai para a caixa e é classificado depois de responder; post.* segue para a publicação", async () => {
    const r = await webhook(assinado(JSON.stringify({ event: "comment.received", comment: {}, account: {} })));
    expect(await r.json()).toEqual({ ok: true, novas: 1, contas: 0 });
    await Promise.all(depois);
    expect(falsos.classificarDaCaixa).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: SCOPE.workspaceId }), ID);
    // Onda C: o material sai antes da classificação (que leva segundos), para a DM chegar na hora.
    expect(material.enviarMaterialDaCaixa).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: SCOPE.workspaceId }), ID);
    expect(ordem).toEqual(["material", "classe"]);
    expect(eventoZernio).not.toHaveBeenCalled();
    await webhook(assinado(JSON.stringify({ event: "post.published", post: { id: "z1" } })));
    expect(eventoZernio).toHaveBeenCalledTimes(1);
    // account.disconnected também vai para a caixa (marca a conta).
    await webhook(assinado(JSON.stringify({ event: "account.disconnected", account: { accountId: "acc", disconnectionType: "unintentional" } })));
    expect(falsos.receberEventoDaCaixa).toHaveBeenCalledTimes(2);
    const errado = new Request("https://app.teste/api/webhooks/zernio", { method: "POST", body: "{}", headers: { "x-zernio-signature": "abc" } });
    expect((await webhook(errado)).status).toBe(401);
  });

  it("GET da caixa: filtro inválido é 400; abertas=0 lista todas", async () => {
    expect((await caixa(new Request("https://app.teste/api/conta/caixa?limite=999"))).status).toBe(400);
    const r = await caixa(new Request("https://app.teste/api/conta/caixa?abertas=0&limite=10"));
    expect(await r.json()).toEqual({ disponivel: true, mensagens: [] });
    expect(falsos.listarCaixa).toHaveBeenCalledWith(SCOPE, { abertas: false, limite: 10, antesDe: null });
  });

  it("responder: origem do app, 201 com a resposta já enviada e sem o id da rede", async () => {
    const pedido = (origem: string) => new Request(`https://app.teste/api/conta/caixa/${ID}/responder`, {
      method: "POST", headers: { origin: origem, "content-type": "application/json" }, body: JSON.stringify({ texto: "Oi, Maria!" }),
    });
    expect((await responder(pedido("https://outro.site"), params(ID))).status).toBe(403);
    const r = await responder(pedido("https://app.teste"), params(ID));
    expect(r.status).toBe(201);
    const corpo = await r.json();
    expect(corpo.resposta).toMatchObject({ texto: "Oi, Maria!", estado: "enviada", pode_desfazer: true });
    expect(JSON.stringify(corpo)).not.toContain("nunca-na-tela");
  });

  it("desfazer: DELETE com a origem do app", async () => {
    const r = await desfazer(new Request(`https://app.teste/api/conta/caixa/respostas/x`, { method: "DELETE", headers: { origin: "https://app.teste" } }), params("x"));
    expect(await r.json()).toEqual({ resposta: { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001", estado: "cancelada", desfeita_em: null } });
  });

  it("cron: sem o segredo, 401; com ele, roda a caixa e passa ao Ocre os comentários novos do LinkedIn", async () => {
    vi.stubEnv("CRON_SECRET", "c");
    vi.stubEnv("ZERNIO_ENABLED", "1");
    expect((await cron(new Request("https://app.teste/api/cron/caixa"))).status).toBe(401);
    const r = await cron(new Request("https://app.teste/api/cron/caixa", { headers: { authorization: "Bearer c" } }));
    expect(await r.json()).toEqual({ enviadas: 1, falhas: 0, presas: 0, classificadas: 2, linkedin: 1, material: { enviados: 2, falhas: 1, presos: 0 } });
    expect(avisar).toHaveBeenCalledWith([{ workspace_id: "w", publicacao_id: "p", link: null, novos: 1, total: 1 }]);
  });

  it("clientes: os leads e quantos posts trouxeram cliente, para a aba da Vitral e o placar", async () => {
    const r = await clientes();
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.posts_com_cliente).toBe(1);
    expect(corpo.leads[0]).toMatchObject({ nome: "Fulana", post_titulo: "Checklist", origem: "dm" });
    expect(material.clientesDaConta).toHaveBeenCalledWith(SCOPE);
  });
});
