import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { Transcricao } from "@/lib/video/contrato";
import { formasPontuadas, pontuarSeFaltar, precisaPontuar } from "@/lib/video/pontuar";
import { frasesDaFala } from "@/lib/video/encurtar";

// Fala real (banca do vídeo da Rodada 7) que o whisper devolveu sem nenhum ponto.
const FALA = "tá agora eu vou fazer a minha coleção não liga pro meu cabelo porque fica preguiça de arrumar tem esse que é desse cara aqui que ele fala sobre a vida dele tal decisão olha o que eu tenho aqui eu tenho também amor o seu livro";
const PONTUADA = "Tá, agora eu vou fazer a minha coleção. Não liga pro meu cabelo, porque fica preguiça de arrumar. Tem esse, que é desse cara aqui, que ele fala sobre a vida dele, tal decisão. Olha o que eu tenho aqui: eu tenho também Amor, o seu livro.";

function transcricao(texto: string): Transcricao {
  const palavras = texto.split(" ").map((t, i) => ({ texto: t, ini_ms: i * 300, fim_ms: i * 300 + 250 }));
  return { provedor: "whisper-1", idioma: "pt", palavras, texto } as Transcricao;
}
const llm = (resposta: string): LLM => ({ nome: "teste", gerar: async () => resposta });

describe("pontuação de volta na transcrição", () => {
  it("só pede quando a fala é longa e quase sem ponto", () => {
    expect(precisaPontuar(transcricao(FALA).palavras)).toBe(true);
    expect(precisaPontuar(transcricao(PONTUADA).palavras)).toBe(false);
    expect(precisaPontuar(transcricao("oi tudo bem com você").palavras)).toBe(false);
  });

  it("aplica a pontuação nas mesmas palavras, com o mesmo tempo, e as frases aparecem", async () => {
    const t = transcricao(FALA);
    expect(frasesDaFala(t)).toHaveLength(1);
    const r = await pontuarSeFaltar(t, llm(PONTUADA));
    expect(r.pontuou).toBe(true);
    expect(r.transcricao.palavras.map((p) => p.ini_ms)).toEqual(t.palavras.map((p) => p.ini_ms));
    expect(r.transcricao.palavras[0].texto).toBe("Tá,");
    expect(frasesDaFala(r.transcricao).length).toBeGreaterThanOrEqual(4);
  });

  it("descarta a resposta se o modelo trocou, tirou ou pôs palavra", async () => {
    const t = transcricao(FALA);
    for (const errada of [PONTUADA.replace("preguiça", "preguiçoso"), PONTUADA.replace("Tá, ", ""), `${PONTUADA} Valeu.`]) {
      expect(formasPontuadas(t.palavras, errada)).toBeNull();
      const r = await pontuarSeFaltar(t, llm(errada));
      expect(r.pontuou).toBe(false);
      expect(r.transcricao).toBe(t);
    }
  });

  it("sem LLM ou com erro, fica como veio", async () => {
    const t = transcricao(FALA);
    expect((await pontuarSeFaltar(t, null)).transcricao).toBe(t);
    const quebra: LLM = { nome: "x", gerar: async () => { throw new Error("fora"); } };
    expect((await pontuarSeFaltar(t, quebra)).transcricao).toBe(t);
  });
});
