// Rodada 17, Frente C (Lente): os estilos de foto por IA que servem de capa seguem o que o acervo de founders do Ocre viu
// (padroes.md, 06/10): rosto perto ou meio-corpo, olhando para a câmera, foto espontânea de celular em luz natural e no lugar
// de trabalho. Rosto pequeno (corpo inteiro de longe) e fundo liso de estúdio rendem menos e saem de "capa".
import { describe, expect, it } from "vitest";
import { ESTILOS_ROSTO, estiloPorId } from "@/lib/rosto/estilos";
import { promptDoRosto } from "@/lib/rosto/prompt";

describe("estilos de capa pelos padrões do Ocre", () => {
  it("capa: rindo, no escritório, falando para a câmera e de braços cruzados (da cintura para cima)", () => {
    expect(ESTILOS_ROSTO.filter((e) => e.paraCapa).map((e) => e.id).sort()).toEqual(["bracos-cruzados-rua", "falando-camera", "meio-corpo-escritorio", "rindo"]);
  });

  it("nenhum estilo de capa é corpo inteiro nem de longe: o rosto tem de se ler no celular", () => {
    for (const e of ESTILOS_ROSTO.filter((x) => x.paraCapa)) expect(`${e.enquadramento}`, e.id).not.toMatch(/full body|long lens|knees-up|from a distance/i);
    expect(estiloPorId("bracos-cruzados-rua")!.enquadramento).toMatch(/waist-up/);
  });

  it("fundo liso de estúdio e a caminhada de longe não são de capa, mas seguem como estilos com o mesmo uso na tela", () => {
    for (const id of ["retrato-sorrindo", "fundo-liso-serio", "caminhando-rua"]) {
      expect(estiloPorId(id), id).toBeDefined();
      expect(estiloPorId(id)!.paraCapa, id).toBe(false);
      expect(estiloPorId(id)!.bomPara.length, id).toBeGreaterThan(0);
    }
  });

  it("todo estilo continua com ao menos um uso, e os ids antigos seguem (fotos já criadas guardam o id)", () => {
    for (const e of ESTILOS_ROSTO) expect(e.bomPara.length, e.id).toBeGreaterThan(0);
    expect(ESTILOS_ROSTO).toHaveLength(12);
    expect(promptDoRosto("caminhando-rua", 0)).toBeTruthy();
  });
});
