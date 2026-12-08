// Rodada 11 (Forja): ao convidar em /admin/convites, o Bruno diz os créditos mensais (vazio: o padrão da tabela).
import { describe, expect, it, vi } from "vitest";

const convidar = vi.hoisted(() => vi.fn(async () => 2));
const definir = vi.hoisted(() => vi.fn(async () => 2));
vi.mock("@/lib/auth/convites", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/convites")>()), convidar, listarConvites: async () => [], contasSemConvite: async () => [] }));
vi.mock("@/lib/creditos/admin", async (orig) => ({ ...(await orig<typeof import("@/lib/creditos/admin")>()), adminCreditos: { convites: definir, mensalPadrao: async () => 100 } }));

import { GET, POST } from "@/app/api/admin/convites/route";

const pedir = (corpo: object) => new Request("http://localhost/api/admin/convites", { method: "POST", headers: { "x-admin-password": "segredo" }, body: JSON.stringify(corpo) });

describe("créditos no convite", () => {
  it("com valor: grava os créditos mensais dos e-mails convidados", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "segredo");
    const r = await POST(pedir({ acao: "convidar", texto: "ana@x.com\nbia@x.com", creditos_mensais: 40 }));
    expect(r.status).toBe(200);
    expect(definir).toHaveBeenCalledWith(["ana@x.com", "bia@x.com"], 40);
    vi.unstubAllEnvs();
  });

  it("sem valor: fica o padrão (não grava nada)", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "segredo");
    definir.mockClear();
    await POST(pedir({ acao: "convidar", texto: "ana@x.com" }));
    expect(definir).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("a lista traz o mensal padrão para o campo", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "segredo");
    const r = await GET(new Request("http://localhost/api/admin/convites", { headers: { "x-admin-password": "segredo" } }));
    expect((await r.json()).mensal_padrao).toBe(100);
    vi.unstubAllEnvs();
  });
});
