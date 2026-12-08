// Rodada 19, Onda 5: o interruptor das mudanças que o Bruno aprovou a partir das notas (texto e juiz). Sem a chave, tudo como era.
import { describe, expect, it } from "vitest";
import { notasR19Ligada } from "@/lib/motor/notas-r19";

describe("NOTAS_R19", () => {
  it("só liga com 1", () => {
    expect(notasR19Ligada({ NOTAS_R19: "1" })).toBe(true);
    expect(notasR19Ligada({ NOTAS_R19: "0" })).toBe(false);
    expect(notasR19Ligada({ NOTAS_R19: "true" })).toBe(false);
    expect(notasR19Ligada({})).toBe(false);
  });
  it("sem argumento lê o ambiente", () => {
    const antes = process.env.NOTAS_R19;
    try {
      delete process.env.NOTAS_R19;
      expect(notasR19Ligada()).toBe(false);
      process.env.NOTAS_R19 = "1";
      expect(notasR19Ligada()).toBe(true);
    } finally {
      if (antes === undefined) delete process.env.NOTAS_R19;
      else process.env.NOTAS_R19 = antes;
    }
  });
});
