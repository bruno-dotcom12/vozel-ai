import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const falsos = vi.hoisted(() => ({
  eventoZernio: vi.fn(async () => 1),
  conectarRede: vi.fn(async (_s: unknown, rede: string, volta: string) => `https://zernio.teste/oauth/${rede}?redirect=${encodeURIComponent(volta)}`),
  retornoDaConexao: vi.fn(async () => ({ id: "x" })),
  reagendarPublicacao: vi.fn(async (_s: unknown, id: string, quando: string) => ({
    id, analise_id: "video:v1", post_id: "v1", rede: "instagram", conta_id: "ig", zernio_post_id: "z1", estado: "agendado",
    agendado_para: new Date(quando).toISOString(), publicado_em: null, link: null, motivo: null, tentativas: 0, atualizado_em: "",
  })),
  listarRedes: vi.fn(async () => ({ disponivel: false, motivo: "Publicar direto nas redes ainda não está ligado.", contas: [{ id: "r1", rede: "linkedin", conta_id: "acc_1", nome: "Fulano", usuario: "fulano", foto: null, conectado_em: "2026-09-30" }] })),
}));
vi.mock("@/lib/publicacao", async (original) => ({ ...(await original<typeof import("@/lib/publicacao")>()), ...falsos }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => ({ userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" })) }));

import { POST as webhook } from "@/app/api/webhooks/zernio/route";
import { GET as retorno } from "@/app/api/conta/redes/retorno/route";
import { GET as redes } from "@/app/api/conta/redes/route";
import { POST as conectar } from "@/app/api/conta/redes/conectar/route";
import { PATCH as reagendar } from "@/app/api/conta/publicacoes/[id]/route";
import { voltaComResultado, voltaInterna } from "@/lib/publicacao/volta";

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://app.teste");
  vi.stubEnv("ZERNIO_WEBHOOK_SECRET", "segredo");
});
afterEach(() => vi.unstubAllEnvs());

describe("rotas de publicar", () => {
  it("mudar horário: PATCH { quando } -> { publicacao }; sem quando ou com campo a mais, 400", async () => {
    const pedir = (corpo: unknown) => reagendar(
      new Request("https://app.teste/api/conta/publicacoes/p1", { method: "PATCH", headers: { origin: "https://app.teste", "content-type": "application/json" }, body: JSON.stringify(corpo) }),
      { params: Promise.resolve({ id: "p1" }) },
    );
    const ok = await pedir({ quando: "2026-10-05T22:00:00.000Z" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ publicacao: expect.objectContaining({ id: "p1", estado: "agendado", agendado_para: "2026-10-05T22:00:00.000Z" }) });
    expect(falsos.reagendarPublicacao).toHaveBeenCalledWith(expect.anything(), "p1", "2026-10-05T22:00:00.000Z");
    expect((await pedir({})).status).toBe(400);
    expect((await pedir({ quando: "amanhã" })).status).toBe(400);
    expect((await pedir({ quando: "2026-10-05T22:00:00.000Z", legenda: "x" })).status).toBe(400);
  });

  it("webhook: sem assinatura ou com a errada, 401; com a certa, atualiza", async () => {
    const corpo = JSON.stringify({ event: "post.published", post: { _id: "post_1", status: "published", platforms: [] } });
    const req = (assinatura?: string) => new Request("https://app.teste/api/webhooks/zernio", { method: "POST", body: corpo, headers: assinatura ? { "x-zernio-signature": assinatura } : {} });
    expect((await webhook(req())).status).toBe(401);
    expect((await webhook(req("abc"))).status).toBe(401);
    const ok = await webhook(req(createHmac("sha256", "segredo").update(corpo).digest("hex")));
    expect(ok.status).toBe(200);
    expect(falsos.eventoZernio).toHaveBeenCalledWith(JSON.parse(corpo));
  });

  it("volta só para caminho interno do app: nada de URL externa, //, contrabarra, @ ou ../", () => {
    expect(voltaInterna("/app?url=cora.com.br&pauta=abc&aba=memoria")).toBe("/app?url=cora.com.br&pauta=abc&aba=memoria");
    expect(voltaInterna("/app")).toBe("/app");
    expect(voltaInterna("/app/editor?x=1#topo")).toBe("/app/editor?x=1");
    for (const ruim of ["https://mal.com/app", "//mal.com/app", "/app//mal.com", "/\\mal.com", "/app\\@mal.com", "/app@mal.com", "/application", "/app/../admin", "/app/%2e%2e/admin", "javascript:alert(1)", "/app?x=1\nLocation: https://mal.com", "", null, 12]) {
      const r = voltaInterna(ruim);
      expect(r === null || (r.startsWith("/app") && !r.startsWith("//") && new URL(r, "https://app.teste").origin === "https://app.teste"), String(ruim)).toBe(true);
    }
    expect(voltaInterna("//mal.com/app")).toBeNull();
    expect(voltaInterna("https://mal.com/app")).toBeNull();
    expect(voltaInterna("/app/../admin")).toBeNull();
    expect(voltaComResultado("/app?url=x&redes=erro&motivo=velho", { redes: "ok", rede: "instagram" })).toBe("/app?url=x&redes=ok&rede=instagram");
  });

  it("conectar leva a volta (validada) na URL de retorno da Zernio", async () => {
    const req = (volta?: string) => new Request("https://app.teste/api/conta/redes/conectar", {
      method: "POST", headers: { origin: "https://app.teste", "content-type": "application/json" }, body: JSON.stringify({ rede: "instagram", ...(volta !== undefined ? { volta } : {}) }),
    });
    await conectar(req("/app?url=cora.com.br&pauta=abc"));
    expect(falsos.conectarRede).toHaveBeenLastCalledWith(expect.anything(), "instagram", "https://app.teste/api/conta/redes/retorno?rede=instagram&volta=%2Fapp%3Furl%3Dcora.com.br%26pauta%3Dabc");
    await conectar(req("https://mal.com/roubar"));
    expect(falsos.conectarRede).toHaveBeenLastCalledWith(expect.anything(), "instagram", "https://app.teste/api/conta/redes/retorno?rede=instagram&volta=%2Fapp%3Faba%3Dmemoria");
  });

  it("volta do OAuth: redireciona para a página de onde saiu com redes=ok, ou redes=erro com o motivo; externa nunca", async () => {
    const volta = encodeURIComponent("/app?url=cora.com.br&pauta=abc&aba=memoria");
    const comVolta = await retorno(new Request(`https://app.teste/api/conta/redes/retorno?rede=instagram&volta=${volta}&connected=instagram&profileId=prof_1&accountId=acc_1&username=f`));
    expect(comVolta.headers.get("location")).toBe("https://app.teste/app?url=cora.com.br&pauta=abc&aba=memoria&redes=ok&rede=instagram");
    const externa = await retorno(new Request(`https://app.teste/api/conta/redes/retorno?rede=instagram&volta=${encodeURIComponent("https://mal.com")}&profileId=prof_1&accountId=acc_1`));
    expect(externa.headers.get("location")).toBe("https://app.teste/app?aba=memoria&redes=ok&rede=instagram");
    const ok = await retorno(new Request("https://app.teste/api/conta/redes/retorno?rede=linkedin&connected=linkedin&profileId=prof_1&accountId=acc_1&username=f"));
    expect(ok.status).toBe(302);
    expect(ok.headers.get("location")).toBe("https://app.teste/app?aba=memoria&redes=ok&rede=linkedin");
    expect(falsos.retornoDaConexao).toHaveBeenCalledWith(expect.anything(), { rede: "linkedin", perfilId: "prof_1", contaId: "acc_1" });
    const ruim = await retorno(new Request("https://app.teste/api/conta/redes/retorno?rede=tiktok"));
    expect(ruim.headers.get("location")).toContain("redes=erro");
  });

  it("Suas redes: sem a flag, disponivel false com o motivo; o id da conta na Zernio não vai para a tela", async () => {
    const r = await (await redes()).json();
    expect(r.disponivel).toBe(false);
    expect(r.motivo).toContain("ainda não está ligado");
    expect(r.contas[0]).toEqual({ id: "r1", rede: "linkedin", nome: "Fulano", usuario: "fulano", foto: null, conectado_em: "2026-09-30" });
  });
});
