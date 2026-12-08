import { describe, expect, it } from "vitest";
import { pautaDoB1, vereditoDasOrdens } from "../scripts/r19-lente-clareza";

// Onda 5 (Lente), item 11 da análise da Forja: o escritor em esforço low contra medium nos briefings do B1 criticados por clareza, com o juiz às cegas
// nas duas ordens e uma pergunta só: "dá para entender de primeira?". Só a medida; as regras do veredito valem como no juiz do motor (compararPosts).
describe("veredito às cegas nas duas ordens", () => {
  it("vitória só quando as duas ordens concordam no mesmo post", () => {
    // A ordem 1 mostrou (low, medium); a 2 mostrou (medium, low). "1" e "2" são a posição na ordem em que o juiz viu.
    expect(vereditoDasOrdens({ primeiro: "low", escolha: "1" }, { primeiro: "medium", escolha: "2" })).toBe("low");
    expect(vereditoDasOrdens({ primeiro: "low", escolha: "2" }, { primeiro: "medium", escolha: "1" })).toBe("medium");
  });

  it("ordens que discordam, ou qualquer empate, valem empate", () => {
    expect(vereditoDasOrdens({ primeiro: "low", escolha: "1" }, { primeiro: "medium", escolha: "1" })).toBe("empate");
    expect(vereditoDasOrdens({ primeiro: "low", escolha: "empate" }, { primeiro: "medium", escolha: "2" })).toBe("empate");
    expect(vereditoDasOrdens({ primeiro: "low", escolha: "empate" }, { primeiro: "medium", escolha: "empate" })).toBe("empate");
  });
});

describe("a pauta do B1 vira a pauta da prova", () => {
  const post = { id: "r19-x", formato: "carrossel", formato_motor: "carrossel", gancho: "g", memoria_usada: ["a-m1"] };

  it("carrossel e imagem única; o post guardado é o briefing; sem fio", () => {
    expect(pautaDoB1("imobiliario", post)).toMatchObject({ id: "b1-imobiliario", nicho: "imobiliario", formato: "carrossel", fio: false, post_id: "r19-x", post_original: post });
    expect(pautaDoB1("contabilidade", { ...post, formato: "imagem-unica", formato_motor: "estatico" })).toMatchObject({ formato: "imagem-unica", fio: false });
  });
});
