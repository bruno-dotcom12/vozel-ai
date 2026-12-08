// Rodada 18 (Lente), fotos ultrarrealistas: o preço oficial dos modelos novos da OpenAI (gpt-image-2.5, variantes flare e sunburst), por token,
// é o mesmo do gpt-image-2 (US$ 5 de texto, 8 de imagem de entrada e 30 de imagem de saída por milhão). A tabela os conhece pelo nome, em vez de
// cair no preço padrão por acaso.
import { describe, expect, it } from "vitest";
import { custoDoUso, PRECOS_ROSTO } from "@/lib/rosto/provedor";

const uso = { input_tokens_details: { text_tokens: 100, image_tokens: 1000 }, output_tokens: 1000 };
const esperado = (100 * 5 + 1000 * 8 + 1000 * 30) / 1e6;

describe("preço por token dos modelos de imagem do rosto", () => {
  it.each(["gpt-image-2", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst"])("%s: US$ 5, 8 e 30 por milhão de tokens, e consta na tabela", (modelo) => {
    expect(PRECOS_ROSTO[modelo], modelo).toEqual({ texto: 5, imagemEntrada: 8, imagemSaida: 30 });
    expect(custoDoUso(modelo, uso)).toBeCloseTo(esperado, 4);
  });

  it("modelo fora da tabela continua caindo no preço do gpt-image-2", () => {
    expect(custoDoUso("modelo-inventado", uso)).toBeCloseTo(esperado, 4);
  });
});
