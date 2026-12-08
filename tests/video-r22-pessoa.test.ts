// Rodada 22: regra do Bruno para a cena gerada. Sem pessoa ligada à empresa e sem consentimento: objetos, ambientes e pessoas SEM rosto
// (mãos, alguém de costas). Rosto, retrato, selfie e semelhança de gente ficam de fora.
import { describe, expect, it } from "vitest";
import { GUARDA_DA_CENA, pedidoDeCenaSeguro } from "@/lib/video/broll/plano";

describe("pedidoDeCenaSeguro (regra do Bruno)", () => {
  it("aceita objeto, ambiente e mãos", () => {
    for (const p of ["a coffee mug on a wooden table", "an empty salon chair near a window", "hands typing on a laptop keyboard", "mãos separando caixas de entrega"]) expect(pedidoDeCenaSeguro(p), p).not.toBeNull();
  });
  it("aceita pessoa de costas ou sem rosto visível", () => {
    for (const p of ["a woman seen from behind arranging clothes on a rack", "um homem de costas organizando a vitrine", "person with back turned to camera washing a dog", "silhouette far away in a shop aisle, no face visible"]) expect(pedidoDeCenaSeguro(p), p).not.toBeNull();
  });
  it("recusa rosto, retrato, selfie, cliente e fundador, mesmo com 'de costas' no meio de outra coisa", () => {
    for (const p of ["a smiling woman looking at the camera", "retrato do dono da loja", "selfie of the founder", "a close up of a face", "o rosto de um cliente feliz", "a happy family at the table", "crianças brincando"]) expect(pedidoDeCenaSeguro(p), p).toBeNull();
  });
  it("recusa pessoa sem dizer que está sem rosto", () => {
    for (const p of ["a woman choosing a dress", "um homem trabalhando no escritório", "people in a meeting"]) expect(pedidoDeCenaSeguro(p), p).toBeNull();
  });
  it("a guarda fecha todo pedido: sem rosto, sem texto, sem logo", () => {
    const g = pedidoDeCenaSeguro("a coffee mug on a table")!;
    expect(g).toContain(GUARDA_DA_CENA);
    expect(GUARDA_DA_CENA).toMatch(/no faces|no face/i);
    expect(GUARDA_DA_CENA).toMatch(/hands|from behind/i);
    expect(GUARDA_DA_CENA).not.toMatch(/Only objects, places or hands; no faces, no full people/);
  });
});
