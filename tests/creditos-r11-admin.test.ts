// Rodada 11 (Forja): /admin/creditos. O Bruno vê as contas com saldo, mensal, uso do mês e quem está acabando
// (abaixo de 20% do mensal), edita saldo e mensal, dá extra com motivo e muda a tabela de preços e o padrão.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { acabando, criarAdminCreditos, type RpcAdmin } from "@/lib/creditos/admin";

const chamadas: { fn: string; args: Record<string, unknown> }[] = [];
const respostas: Record<string, unknown> = {};
const rpc: RpcAdmin = async (fn, args = {}) => {
  chamadas.push({ fn, args });
  const r = respostas[fn];
  return r instanceof Error ? { data: null, error: { message: r.message } } : { data: r ?? null, error: null };
};
const admin = criarAdminCreditos(rpc, async () => [
  { acao: "pauta_nova", nome: "Pauta nova", creditos: 10 },
  { acao: "capa_ia", nome: "Capa por IA", creditos: 2 },
], async () => 100);

beforeEach(() => {
  chamadas.length = 0;
  for (const k of Object.keys(respostas)) delete respostas[k];
});

describe("quem está acabando", () => {
  it("abaixo de 20% do mensal", () => {
    expect(acabando({ saldo: 19, mensal: 100 })).toBe(true);
    expect(acabando({ saldo: 20, mensal: 100 })).toBe(false);
    expect(acabando({ saldo: 0, mensal: 0 })).toBe(false);
  });
});

describe("lista e edição", () => {
  it("lista as contas com o uso do mês e a marca de acabando, as que acabam primeiro", async () => {
    respostas.creditos_admin_contas = [
      { workspace_id: "w1", email: "ana@x.com", saldo: 80, mensal: 100, consumo: 20, renova_em: "2026-10-31T03:00:00Z", ciclo_desde: "2026-10-01T03:00:00Z", criado_em: "2026-09-01T00:00:00Z" },
      { workspace_id: "w2", email: "bia@x.com", saldo: 5, mensal: 100, consumo: 95, renova_em: "2026-10-15T03:00:00Z", ciclo_desde: "2026-09-15T03:00:00Z", criado_em: "2026-09-02T00:00:00Z" },
    ];
    const r = await admin.painel();
    expect(r.contas.map((c) => [c.email, c.acabando])).toEqual([["bia@x.com", true], ["ana@x.com", false]]);
    expect(r.precos).toHaveLength(2);
    expect(r.mensal_padrao).toBe(100);
  });

  it("ajuste, extra, preço e padrão vão para as RPCs com quem fez", async () => {
    respostas.creditos_admin_ajustar = { saldo: 50, mensal: 60 };
    respostas.creditos_admin_extra = 80;
    respostas.creditos_admin_preco = true;
    respostas.creditos_admin_padrao = 120;
    await admin.ajustar("w1", { saldo: 50, mensal: 60, motivo: "piloto ativo" }, "Bruno");
    await admin.extra("w1", 30, "lançamento", "Bruno");
    await admin.preco("pauta_nova", 12, "Bruno");
    await admin.padrao(120, "Bruno");
    expect(chamadas).toEqual([
      { fn: "creditos_admin_ajustar", args: { p_workspace_id: "w1", p_saldo: 50, p_mensal: 60, p_motivo: "piloto ativo", p_quem: "Bruno" } },
      { fn: "creditos_admin_extra", args: { p_workspace_id: "w1", p_creditos: 30, p_motivo: "lançamento", p_quem: "Bruno" } },
      { fn: "creditos_admin_preco", args: { p_acao: "pauta_nova", p_creditos: 12, p_quem: "Bruno" } },
      { fn: "creditos_admin_padrao", args: { p_mensal: 120, p_quem: "Bruno" } },
    ]);
  });

  it("créditos do convite: os e-mails e o valor (null volta ao padrão)", async () => {
    respostas.creditos_definir_convites = 2;
    expect(await admin.convites(["ana@x.com", "bia@x.com"], 40)).toBe(2);
    expect(chamadas[0]).toEqual({ fn: "creditos_definir_convites", args: { p_emails: ["ana@x.com", "bia@x.com"], p_mensal: 40 } });
  });

  it("banco fora: erro próprio, para a rota dizer qual migração aplicar", async () => {
    respostas.creditos_admin_contas = new Error("function does not exist");
    await expect(admin.painel()).rejects.toThrow(/créditos/);
  });
});

describe("rota /api/admin/creditos", () => {
  it("sem a senha do admin: 401", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "segredo");
    const { GET, POST } = await import("@/app/api/admin/creditos/route");
    expect((await GET(new Request("http://localhost/api/admin/creditos"))).status).toBe(401);
    expect((await POST(new Request("http://localhost/api/admin/creditos", { method: "POST", body: "{}" }))).status).toBe(401);
    vi.unstubAllEnvs();
  });

  it("pedido fora do formato: 400 em português", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "segredo");
    const { POST } = await import("@/app/api/admin/creditos/route");
    const r = await POST(new Request("http://localhost/api/admin/creditos", { method: "POST", headers: { "x-admin-password": "segredo" }, body: JSON.stringify({ acao: "extra", workspace_id: "w1", creditos: -5 }) }));
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toMatch(/créditos/i);
    vi.unstubAllEnvs();
  });
});
