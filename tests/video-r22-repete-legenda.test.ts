import { describe, expect, it } from "vitest";
import { cartaoRepeteALegenda, mesmaRaiz } from "@/lib/video/broll/repete-legenda";

describe("cartão que repete a palavra da legenda não entra (decisão do Bruno, banca 14)", () => {
  it("mesma palavra ou mesma raiz", () => {
    expect(mesmaRaiz("PERSUASÃO", "persuasão,")).toBe(true);
    expect(mesmaRaiz("DECISÕES", "decisão")).toBe(true);
    expect(mesmaRaiz("frio", "frios")).toBe(true);
    expect(mesmaRaiz("china", "chinês")).toBe(true);
    expect(mesmaRaiz("sol", "sal")).toBe(false);
  });
  it("palavra solta que a legenda mostra: sai (entidade sem logo, palavra-chave, riscado)", () => {
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "PERSUASÃO" }, ["a", "persuasão"])).toBe(true);
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "ESSES MATCHES" }, ["esses", "matches"])).toBe(true);
    expect(cartaoRepeteALegenda({ modelo: "palavra_chave", texto: "remoto" }, ["trabalho", "remoto,"])).toBe(true);
    expect(cartaoRepeteALegenda({ modelo: "riscado", texto: "caro" }, ["muito", "caro"])).toBe(true);
  });
  it("cartão que acrescenta algo fica: número, logo, retrato, CTA, palavra que a legenda não mostra", () => {
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "2022" }, ["em", "2022"])).toBe(false);
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "GLOBOPLAY", logo: "data:image/png;base64,AA" }, ["globoplay"])).toBe(false);
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "Sabrina", logo: "data:image/jpeg;base64,AA", retrato: true }, ["sabrina"])).toBe(false);
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "MANDA SUA PERGUNTA", cta: true }, ["manda", "sua", "pergunta"])).toBe(false);
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "LIDERANÇA" }, ["o", "chefe", "decide"])).toBe(false);
    expect(cartaoRepeteALegenda({ modelo: "entidade", texto: "MENOPAUSA LEVE" }, ["menopausa", "forte"])).toBe(false); // uma palavra nova
    expect(cartaoRepeteALegenda({ modelo: "item", texto: "persuasão", valor: "1" }, ["persuasão"])).toBe(false);
    expect(cartaoRepeteALegenda({ modelo: "numero_sobe", valor: "30" }, ["trinta"])).toBe(false);
  });
});
