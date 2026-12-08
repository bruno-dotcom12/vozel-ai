// Rodada 18 (Vitral): DELETE /api/conta/apagar apaga a conta de quem está logado. A rota confere a origem, a sessão e o
// corpo ({ email }) e entrega ao serviço (apagarMinhaConta, testado em r18-apagar-conta-produto.test.ts). Nada de banco.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrivateHttpError } from "@/lib/auth/http";
import { ErroDeApagar } from "@/lib/workspace/apagar-conta";

const UID = "22222222-2222-4222-8222-222222222222";
const WS = "33333333-3333-4333-8333-333333333333";
const servico = vi.hoisted(() => ({ apagarMinhaConta: vi.fn() }));
const sessao = vi.hoisted(() => ({ requireConta: vi.fn() }));
const cookies = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("@/lib/workspace/apagar-minha-conta", () => servico);
vi.mock("@/lib/auth/scope", () => sessao);
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => ({ auth: { signOut: cookies.signOut } })) }));

import { DELETE } from "@/app/api/conta/apagar/route";

const ORIGEM = "https://example.test";
const pedido = (corpo?: unknown, origem = ORIGEM) =>
  new Request(`${ORIGEM}/api/conta/apagar`, { method: "DELETE", headers: { origin: origem, "content-type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", ORIGEM);
  servico.apagarMinhaConta.mockReset();
  sessao.requireConta.mockReset();
  sessao.requireConta.mockResolvedValue({ userId: UID, workspaceId: WS });
  cookies.signOut.mockReset();
  cookies.signOut.mockResolvedValue({ error: null });
});

describe("DELETE /api/conta/apagar", () => {
  it("com o e-mail da conta: 200 { ok: true }, sem cache, e o serviço recebe o escopo da SESSÃO e o e-mail", async () => {
    servico.apagarMinhaConta.mockResolvedValue({ ok: true });
    const r = await DELETE(pedido({ email: "fundadora@exemplo.com.br" }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(servico.apagarMinhaConta).toHaveBeenCalledWith({ userId: UID, workspaceId: WS }, "fundadora@exemplo.com.br");
  });

  it("depois de apagar, limpa os cookies da sessão só neste navegador (o login já não existe); se falhar, a resposta segue 200", async () => {
    servico.apagarMinhaConta.mockResolvedValue({ ok: true });
    expect((await DELETE(pedido({ email: "a@b.co" }))).status).toBe(200);
    expect(cookies.signOut).toHaveBeenCalledWith({ scope: "local" });
    cookies.signOut.mockRejectedValueOnce(new Error("sem rede"));
    servico.apagarMinhaConta.mockResolvedValue({ ok: true });
    expect((await DELETE(pedido({ email: "a@b.co" }))).status).toBe(200);
  });

  it("se apagar falhou, a sessão NÃO é encerrada (a pessoa segue logada para tentar de novo)", async () => {
    servico.apagarMinhaConta.mockRejectedValueOnce(new ErroDeApagar(502, "apagar_incompleto", "Tente de novo."));
    expect((await DELETE(pedido({ email: "a@b.co" }))).status).toBe(502);
    expect(cookies.signOut).not.toHaveBeenCalled();
  });

  it("ignora qualquer workspace ou usuário que venha no corpo: o corpo só leva o e-mail (outros campos: 400)", async () => {
    const r = await DELETE(pedido({ email: "a@b.co", workspaceId: "99999999-9999-4999-8999-999999999999" }));
    expect(r.status).toBe(400);
    expect(servico.apagarMinhaConta).not.toHaveBeenCalled();
  });

  it("sem e-mail, e-mail vazio ou corpo que não é JSON: 400 e nada é apagado", async () => {
    for (const corpo of [{}, { email: "" }, { email: 3 }]) {
      const r = await DELETE(pedido(corpo));
      expect([r.status, (await r.json()).codigo]).toEqual([400, "invalid_body"]);
    }
    const semCorpo = await DELETE(new Request(`${ORIGEM}/api/conta/apagar`, { method: "DELETE", headers: { origin: ORIGEM } }));
    expect(semCorpo.status).toBe(400);
    expect(servico.apagarMinhaConta).not.toHaveBeenCalled();
  });

  it("origem de outro site: 403 antes de qualquer coisa", async () => {
    const r = await DELETE(pedido({ email: "a@b.co" }, "https://outro.test"));
    expect(r.status).toBe(403);
    expect(sessao.requireConta).not.toHaveBeenCalled();
    expect(servico.apagarMinhaConta).not.toHaveBeenCalled();
  });

  it("sem sessão: 401; conta desligada (CONTA_ENABLED): 503; o serviço nem é chamado", async () => {
    sessao.requireConta.mockRejectedValueOnce(new PrivateHttpError(401, "unauthorized", "Sessão inválida ou expirada."));
    expect((await DELETE(pedido({ email: "a@b.co" }))).status).toBe(401);
    sessao.requireConta.mockRejectedValueOnce(new PrivateHttpError(503, "conta_disabled", "Salvar na conta ainda não está disponível."));
    const r = await DELETE(pedido({ email: "a@b.co" }));
    expect([r.status, (await r.json()).codigo]).toEqual([503, "conta_disabled"]);
    expect(servico.apagarMinhaConta).not.toHaveBeenCalled();
  });

  it("erros do serviço passam com o status e a frase (e-mail errado 400, apagou pela metade 502)", async () => {
    servico.apagarMinhaConta.mockRejectedValueOnce(new ErroDeApagar(400, "confirmacao_invalida", "O e-mail digitado não é o da conta."));
    const a = await DELETE(pedido({ email: "x@y.co" }));
    expect([a.status, await a.json()]).toEqual([400, { erro: "O e-mail digitado não é o da conta.", codigo: "confirmacao_invalida" }]);
    servico.apagarMinhaConta.mockRejectedValueOnce(new ErroDeApagar(502, "apagar_incompleto", "Não deu para apagar tudo. Tente de novo."));
    expect((await DELETE(pedido({ email: "x@y.co" }))).status).toBe(502);
  });

  it("erro inesperado: 503 genérico, sem vazar o texto técnico", async () => {
    servico.apagarMinhaConta.mockRejectedValueOnce(new Error("connection to db-host:5432 refused"));
    const r = await DELETE(pedido({ email: "x@y.co" }));
    expect(r.status).toBe(503);
    expect(JSON.stringify(await r.json())).not.toContain("db-host");
  });
});
