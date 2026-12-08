import { describe, expect, it } from "vitest";
import { regraMotorSchema } from "@/lib/regras-motor/contrato";
import { novaRegra } from "./r17-regras-fabrica";

describe("origem das regras do motor (contrato)", () => {
  it("segue aceitando a origem de antes, só com nota, post, frase e amostra", () => {
    expect(regraMotorSchema.safeParse(novaRegra()).success).toBe(true);
  });

  it("aceita os campos opcionais que a tela e a trava da edição usam", () => {
    const regra = novaRegra({
      origem: [
        {
          nota_id: "amostra-teste-1",
          post_id: "r17-aaaaaaaaaa",
          frase: "a história ficou confusa",
          amostra: "data/qualidade/r17/amostra",
          nicho: "pets",
          formato: "carrossel",
          balde: "jogaria",
          nota: 4.5,
          lamina: 3,
          termos: ["Thor", "Pata Mansa", "312"],
        },
      ],
    });
    const lida = regraMotorSchema.parse(regra);
    expect(lida.origem[0]).toMatchObject({ nicho: "pets", formato: "carrossel", balde: "jogaria", nota: 4.5, lamina: 3, termos: ["Thor", "Pata Mansa", "312"] });
  });

  it("recusa balde fora dos três, nota fora de 0 a 10 e lâmina que não começa em 1", () => {
    const base = { nota_id: "n", post_id: "p", frase: "f", amostra: "a" };
    expect(regraMotorSchema.safeParse(novaRegra({ origem: [{ ...base, nota: 11 }] })).success).toBe(false);
    expect(regraMotorSchema.safeParse(novaRegra({ origem: [{ ...base, balde: "talvez" as never }] })).success).toBe(false);
    expect(regraMotorSchema.safeParse(novaRegra({ origem: [{ ...base, lamina: 0 }] })).success).toBe(false);
  });
});
