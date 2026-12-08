// Rodada 9 (extra): ajuste da frequência a cada 4 semanas (docs/pesquisa/frequencia-ideal.md, seção 6), como item
// "precisa de você" da reunião de sexta.
import { describe, expect, it } from "vitest";
import { ajusteDeFrequencia, fimDeBloco, type EntradaAjuste, type PecaPublicada } from "@/lib/reuniao/frequencia";
import { aprovarDe, montarEmpurrao } from "@/lib/reuniao/sexta";

const SEMANA = 7 * 86_400_000;
const AGORA = new Date("2026-12-04T19:00:00Z");
/** Conta com 12 semanas: fim de bloco (12 é múltiplo de 4) e já passou das 8 semanas. */
const DESDE = new Date(AGORA.getTime() - 12 * SEMANA).toISOString();

/** n peças por semana nas últimas 8 semanas (a semana 0 é a mais recente), com a leitura dada. */
function pecas(porSemana: number[], leitura: (semana: number, i: number) => Partial<PecaPublicada> = () => ({})): PecaPublicada[] {
  return porSemana.flatMap((n, s) => Array.from({ length: n }, (_, i) => ({
    publicado_em: new Date(AGORA.getTime() - s * SEMANA - (i + 1) * 3600e3).toISOString(),
    formato: i % 2 ? "carrossel" : "video", alcance: 1000, salvamentos: 20, envios: 10, conversas: 3, ...leitura(s, i),
  })));
}
const entrada = (o: Partial<EntradaAjuste>): EntradaAjuste => ({ agora: AGORA, frequencia: "constante", conta_desde: DESDE, redes: ["instagram", "linkedin"], pecas: [], ...o });

describe("ajuste da frequência a cada 4 semanas", () => {
  it("só no fim de cada bloco de 4 semanas", () => {
    expect(fimDeBloco(DESDE, AGORA)).toBe(true);
    expect(fimDeBloco(DESDE, new Date(AGORA.getTime() + SEMANA))).toBe(false);
    expect(fimDeBloco(new Date(AGORA.getTime() - 2 * SEMANA).toISOString(), AGORA)).toBe(false);
    expect(ajusteDeFrequencia(entrada({ agora: new Date(AGORA.getTime() + SEMANA), pecas: pecas([0, 0, 0, 0]) }))).toBeNull();
  });

  it("pulou 2 das 4 semanas: descer um degrau (no Começando, nada)", () => {
    const r = ajusteDeFrequencia(entrada({ pecas: pecas([7, 0, 7, 1, 7, 7, 7, 7]) }));
    expect(r).toMatchObject({ acao: "descer", para: "leve" });
    expect(r!.texto).toMatch(/Melhor 2 por semana sempre do que 4 às vezes/);
    expect(ajusteDeFrequencia(entrada({ frequencia: "leve", pecas: pecas([4, 0, 0, 4]) }))).toBeNull();
  });

  it("gravou menos da metade dos Reels pedidos: trocar Reel por carrossel, no mesmo número", () => {
    const r = ajusteDeFrequencia(entrada({ pecas: pecas([7, 7, 7, 7, 7, 7, 7, 7], () => ({ formato: "carrossel" })) }));
    expect(r?.acao).toBe("trocar_reel");
    expect(r!.texto).toMatch(/Saíram 0 de 12 Reels/);
    // Quem disse que não grava vídeo não recebe essa sugestão.
    expect(ajusteDeFrequencia(entrada({ grava_video: "nao", pecas: pecas([7, 7, 7, 7, 7, 7, 7, 7], () => ({ formato: "carrossel" })) }))?.acao).not.toBe("trocar_reel");
  });

  it("ritmo cumprido e ressonância estável ou subindo: subir; conta nova (menos de 8 semanas) não sobe", () => {
    expect(ajusteDeFrequencia(entrada({ pecas: pecas([7, 7, 7, 7, 7, 7, 7, 7]) }))).toMatchObject({ acao: "subir", para: "intenso" });
    const nova = new Date(AGORA.getTime() - 4 * SEMANA).toISOString();
    expect(ajusteDeFrequencia(entrada({ conta_desde: nova, pecas: pecas([7, 7, 7, 7]) }))).toBeNull();
    // Ressonância caiu mais de 15% contra o bloco anterior: não sobe.
    expect(ajusteDeFrequencia(entrada({ pecas: pecas([7, 7, 7, 7, 7, 7, 7, 7], (s) => (s < 4 ? { salvamentos: 5, envios: 5 } : {})) }))?.acao).not.toBe("subir");
  });

  it("subiu e o alcance por post caiu mais de 20% sem mais conversas: voltar", () => {
    const ultima_mudanca = { em: new Date(AGORA.getTime() - 5 * SEMANA).toISOString(), de: "constante" as const, para: "intenso" as const };
    const r = ajusteDeFrequencia(entrada({ frequencia: "intenso", ultima_mudanca, pecas: pecas([9, 9, 9, 9, 7, 7, 7, 7], (s) => (s < 4 ? { alcance: 600, conversas: 2 } : {})) }));
    expect(r).toMatchObject({ acao: "voltar", para: "constante" });
  });

  it("uma mudança por vez: com troca de degrau há menos de 4 semanas, nada", () => {
    const ultima_mudanca = { em: new Date(AGORA.getTime() - 2 * SEMANA).toISOString(), de: "leve" as const, para: "constante" as const };
    expect(ajusteDeFrequencia(entrada({ ultima_mudanca, pecas: pecas([0, 0, 0, 0]) }))).toBeNull();
  });

  it("um formato rende o dobro: mudar o mix; poucas peças no bloco: nada", () => {
    const r = ajusteDeFrequencia(entrada({ pecas: pecas([4, 4, 4, 4, 7, 7, 7, 7], (_s, i) => (i % 2 ? { salvamentos: 80 } : {})) }));
    expect(r?.acao).toBe("mudar_mix");
    expect(ajusteDeFrequencia(entrada({ frequencia: "leve", redes: ["instagram"], pecas: pecas([2, 2, 2, 1]) }))).toBeNull();
  });

  it("vira item 'precisa de você' de aba ajustes, na reunião e no empurrão", () => {
    const ajuste = { acao: "descer" as const, para: "leve" as const, texto: "Desça." };
    expect(aprovarDe({ posts: 2, mensagens: 0 }, ajuste)).toEqual([
      { aba: "pauta", quantos: 2, texto: "2 posts da pauta esperam o seu sim ou não." },
      { aba: "ajustes", quantos: 1, texto: "Desça.", ajuste },
    ]);
    expect(montarEmpurrao({ agora: AGORA, pendentes: { posts: 3, mensagens: 0 }, ajuste })!.aprovar.map((a) => a.aba)).toEqual(["pauta", "ajustes"]);
  });
});
