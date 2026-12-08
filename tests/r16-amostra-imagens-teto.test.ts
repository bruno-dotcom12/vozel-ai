// Rodada 16, consertos da Fase 2 (auditoria M5, parte da Vitral): as imagens da amostra (scripts/r16-amostra.ts
// --imagens) conferem o teto no livro único da rodada antes de cada post e anotam o gasto de cada post, também quando a
// geração falha depois de já ter pago imagens. O gasto é da Vitral ("vitral:..."), não entra no teto da Forja.
import { describe, expect, it, vi } from "vitest";
import { PREFIXO_IMAGENS_AMOSTRA, RESERVA_IMAGENS_POST, gerarNoTeto } from "../scripts/r16-amostra";

const deps = (medido: number) => ({
  conferir: vi.fn(),
  anotar: vi.fn(),
  // O medidor de verdade soma as chamadas feitas dentro de fn; aqui, o custo que elas teriam.
  medir: async <T>(fn: () => Promise<T>): Promise<{ valor: T; dolares: number }> => ({ valor: await fn(), dolares: medido }),
});

describe("as imagens da amostra no teto da rodada (M5)", () => {
  it("confere o teto da Vitral antes de gerar e anota o gasto do post como vitral", async () => {
    const d = deps(0.13);
    const gerar = vi.fn(async () => "ok");
    const r = await gerarNoTeto("pets", 3.5, gerar, d);
    expect(d.conferir).toHaveBeenCalledWith(PREFIXO_IMAGENS_AMOSTRA, 3.5, RESERVA_IMAGENS_POST);
    expect(d.conferir.mock.invocationCallOrder[0]).toBeLessThan(gerar.mock.invocationCallOrder[0]);
    expect(d.anotar).toHaveBeenCalledWith(`${PREFIXO_IMAGENS_AMOSTRA}:pets`, expect.any(String), expect.any(String), 0.13);
    expect(PREFIXO_IMAGENS_AMOSTRA).toMatch(/^vitral:/);
    expect(r).toEqual({ valor: "ok", dolares: 0.13 });
  });

  it("sem teto, para antes de gastar: nada gera e nada se anota", async () => {
    const d = deps(0.13);
    d.conferir.mockImplementation(() => {
      throw new Error("Teto de vitral:amostra:imagens (US$ 3.5)");
    });
    const gerar = vi.fn(async () => "ok");
    await expect(gerarNoTeto("pets", 3.5, gerar, d)).rejects.toThrow(/Teto/);
    expect(gerar).not.toHaveBeenCalled();
    expect(d.anotar).not.toHaveBeenCalled();
  });

  it("a geração que falha depois de pagar imagens também vai para o livro", async () => {
    const d = deps(0.09);
    const r = await gerarNoTeto("fitness", 3.5, async () => {
      throw new Error("a capa falhou depois das internas");
    }, d);
    expect(d.anotar).toHaveBeenCalledWith(`${PREFIXO_IMAGENS_AMOSTRA}:fitness`, expect.any(String), expect.any(String), 0.09);
    expect((r.erro as Error).message).toMatch(/capa falhou/);
    expect(r.dolares).toBe(0.09);
  });
});
