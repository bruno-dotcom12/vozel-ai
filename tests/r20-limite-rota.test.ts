// Rodada 20 (auditoria 08/10, B1): sem conta, o limite do acesso chega à pessoa como erro claro (JSON e ao vivo), nunca
// como pauta feita sem IA escondida.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { ErroDaPauta, MSG_LIMITE_VISITANTE } from "@/lib/engine/erros";

const analisar = vi.fn();
vi.mock("@/lib/engine", async (orig) => ({ ...(await orig<typeof import("@/lib/engine")>()), analisar: (...a: unknown[]) => analisar(...a) }));
vi.mock("@/lib/auth/conta", () => ({ contaLigada: () => false }));

const pedir = (body: object) =>
  new Request("http://localhost/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "1");
  analisar.mockReset();
  analisar.mockRejectedValue(new ErroDaPauta(MSG_LIMITE_VISITANTE, 429, "limite_visitante"));
});
afterEach(() => vi.unstubAllEnvs());

describe("rota de gerar sem conta acima do limite", () => {
  it("JSON: 429 com o motivo e o código", async () => {
    const { POST } = await import("@/app/api/analyze/route");
    const r = await POST(pedir({ brand: DEMOS[0].brand }));
    expect(r.status).toBe(429);
    const corpo = await r.json();
    expect(corpo.erro).toBe(MSG_LIMITE_VISITANTE);
    expect(corpo.codigo).toBe("limite_visitante");
    const [, opcoes] = analisar.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(opcoes.comCreditos).toBeUndefined();
  });

  it("ao vivo: o evento de erro leva a mensagem do limite", async () => {
    const { POST } = await import("@/app/api/analyze/route");
    const texto = await (await POST(pedir({ brand: DEMOS[0].brand, stream: true }))).text();
    const erro = texto.trim().split("\n").map((l) => JSON.parse(l)).find((e) => e.tipo === "erro");
    expect(erro).toMatchObject({ mensagem: MSG_LIMITE_VISITANTE, codigo: "limite_visitante" });
    expect(texto).not.toContain('"tipo":"final"');
  });
});
