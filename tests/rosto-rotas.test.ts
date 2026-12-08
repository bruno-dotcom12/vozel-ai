import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceError } from "@/lib/workspace/drafts";

const rosto = vi.hoisted(() => ({
  estadoDoRosto: vi.fn(), consentirRosto: vi.fn(), revogarRosto: vi.fn(), gerarRosto: vi.fn(), decidirRosto: vi.fn(), apagarRosto: vi.fn(),
}));
vi.mock("@/lib/rosto", () => rosto);
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => ({ userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" })) }));

import { DELETE, GET, POST } from "@/app/api/conta/rosto/route";
import { POST as GERAR } from "@/app/api/conta/rosto/gerar/route";
import { DELETE as APAGAR, PATCH } from "@/app/api/conta/rosto/geradas/[id]/route";

const ORIGEM = "https://example.test";
const json = (url: string, metodo: string, corpo?: unknown, origem = ORIGEM) =>
  new Request(`${ORIGEM}${url}`, { method: metodo, headers: { origin: origem, "content-type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const ctx = { params: Promise.resolve({ id: ID }) };

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", ORIGEM);
  for (const f of Object.values(rosto)) f.mockReset();
});

describe("rotas /api/conta/rosto", () => {
  it("GET devolve o estado; POST consente com a versão; DELETE revoga", async () => {
    rosto.estadoDoRosto.mockResolvedValue({ consentimento: { dado: false, em: null, versao: null }, referencias: 1, limites: { por_hora: 8, por_mes: 40, usados_mes: 0 }, geradas: [] });
    expect((await (await GET()).json()).referencias).toBe(1);
    rosto.consentirRosto.mockResolvedValue({ dado: true, em: "x", versao: "2026-09-29" });
    const r = await POST(json("/api/conta/rosto", "POST", { versao: "2026-09-29" }));
    expect((await r.json()).consentimento.dado).toBe(true);
    expect(rosto.consentirRosto).toHaveBeenCalledWith(expect.anything(), "2026-09-29");
    expect((await POST(json("/api/conta/rosto", "POST", {}))).status).toBe(400);
    expect((await POST(json("/api/conta/rosto", "POST", { versao: "x" }, "https://outro.test"))).status).toBe(403);
    rosto.revogarRosto.mockResolvedValue({ ok: true, apagadas: 2 });
    expect(await (await DELETE(json("/api/conta/rosto", "DELETE"))).json()).toEqual({ ok: true, apagadas: 2 });
  });

  it("gerar: 202 com as fotos 'gerando'; erros do serviço passam com o status (403, 409, 429)", async () => {
    rosto.gerarRosto.mockResolvedValue([{ id: ID, estado: "gerando" }]);
    const r = await GERAR(json("/api/conta/rosto/gerar", "POST", { estilos: ["retrato-sorrindo"] }));
    expect(r.status).toBe(202);
    expect((await r.json()).geradas[0].estado).toBe("gerando");
    expect((await GERAR(json("/api/conta/rosto/gerar", "POST", { estilos: [], base_midia_id: "nao-e-uuid" }))).status).toBe(400);
    for (const [status, codigo] of [[403, "sem_consentimento"], [409, "sem_referencia"], [429, "limite_hora"]] as const) {
      rosto.gerarRosto.mockRejectedValueOnce(new WorkspaceError(status, codigo, "x"));
      const e = await GERAR(json("/api/conta/rosto/gerar", "POST", { estilos: ["retrato-sorrindo"] }));
      expect([e.status, (await e.json()).codigo]).toEqual([status, codigo]);
    }
  });

  it("decidir e apagar", async () => {
    rosto.decidirRosto.mockResolvedValue({ id: ID, estado: "aprovada" });
    expect((await (await PATCH(json(`/api/conta/rosto/geradas/${ID}`, "PATCH", { decisao: "aprovada" }), ctx)).json()).gerada.estado).toBe("aprovada");
    expect((await PATCH(json(`/api/conta/rosto/geradas/${ID}`, "PATCH", { decisao: "talvez" }), ctx)).status).toBe(400);
    rosto.apagarRosto.mockResolvedValue(undefined);
    expect((await APAGAR(json(`/api/conta/rosto/geradas/${ID}`, "DELETE"), ctx)).status).toBe(200);
  });
});
