// R15C, antes do deploy (decisão do Bruno, 06/10, docs/rodada-15c/pedido-pessoas.md): pessoas na foto. A cena pode ter
// gente com rosto natural, sempre anônima: nunca o founder (só a foto real dele) nem um cliente real com nome na
// memória; nada legível; a capa prefere gente quando o gancho é de gente. "Só objetos" na conta segue sem gente.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { comGenteAnonima, nomesDaMemoria } from "@/lib/motor/cena-sem-rosto";
import { REGRAS_DA_CENA } from "@/lib/imagem/cena";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { temGenteDeFrente } from "@/lib/imagem/dna";

const cena = (c: string) => `Candid phone photo: ${c}. Light: soft window light. Camera: chest height.`;
const post = (cenas: string[]): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Primeira cuia",
  slides: cenas.map((c, i) => ({ titulo: `Lâmina ${i + 1}`, texto: "", cena: cena(c) })),
  legendas: { instagram: "x" } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "",
} as PostGerado);

describe("pessoas na foto: o texto do escritor e da cena", () => {
  it("REGRAS_DA_CENA e o escritor pedem gente anônima com rosto natural, nunca founder nem cliente real, nada legível", () => {
    expect(REGRAS_DA_CENA).toMatch(/rosto natural/);
    expect(REGRAS_DA_CENA).toMatch(/anônima/);
    expect(REGRAS_DA_CENA).toMatch(/nunca o founder/);
    expect(REGRAS_DA_CENA).toMatch(/texto legível/);
    expect(SISTEMA_MOTOR).toMatch(/A cena pode ter gente com rosto natural/);
    expect(SISTEMA_MOTOR).toMatch(/Na capa, quando o gancho é de gente, a cena tem gente/);
    expect(SISTEMA_MOTOR).not.toMatch(/Gente na cena só sem rosto/);
  });
});

describe("a guarda: gente anônima", () => {
  const memoria = ["O Seu Nelson, de Caxias, mandou um kit para o filho.", "A Vânia, dona de escola, avisa três dias antes."];

  it("os nomes de pessoa da memória (clientes reais)", () => {
    expect(nomesDaMemoria(memoria)).toEqual(expect.arrayContaining(["Nelson", "Vânia"]));
  });

  it("gente anônima com rosto fica como está", () => {
    const p = post(["a woman in her fifties looking at a weight machine in a crowded gym"]);
    expect(comGenteAnonima(p, { quem: "automatico", founder: ["Bruno Arantes"], memoria })).toBe(p);
  });

  it("o founder (pelo nome ou por 'founder') e o cliente com nome na memória saem: 'someone', sem rosto", () => {
    const p = post([
      "Bruno sitting at his desk in a small office, smiling",
      "the founder walking into a clinic reception",
      "Vânia typing at the reception of her language school",
      "Seu Nelson's son grimacing with a gourd in his hand",
    ]);
    const q = comGenteAnonima(p, { quem: "automatico", founder: ["Bruno Arantes"], memoria });
    for (const s of q.slides) {
      expect(s.cena).not.toMatch(/Bruno|founder|Vânia|Vania|Nelson/i);
      expect(temGenteDeFrente(s.cena!)).toBe(false);
    }
  });

  it("'só objetos' na conta: a cena sai sem rosto", () => {
    const q = comGenteAnonima(post(["a woman in her fifties looking at a weight machine in a crowded gym"]), { quem: "objetos", founder: [], memoria: [] });
    expect(temGenteDeFrente(q.slides[0].cena!)).toBe(false);
  });
});
