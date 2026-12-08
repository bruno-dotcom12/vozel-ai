// Rodada 18, Frente C (Lente): as fotos de IA da founder só sorriam. Com as referências todas de sorriso, até o estilo "calmo" saía
// sorrindo (prova de 07/10: 3 de 5 fotos sérias pedidas saíram de sorriso). O prompt dos estilos sérios passa a pedir, por
// conta própria, boca fechada e rosto em repouso. Estilo de fala, de risada e de sorriso leve não mudam.
import { describe, expect, it } from "vitest";
import { ESTILOS_ROSTO } from "@/lib/rosto/estilos";
import { ESTILO_VARIACAO, promptDoRosto } from "@/lib/rosto/prompt";

const SEM_SORRISO = /not smiling.*lips closed or barely parted.*no teeth/i;
const SERIOS = ["pensando", "fundo-liso-serio", "perfil-janela", "mesa-trabalho", "cafe-notebook", "meio-corpo-escritorio", "bracos-cruzados-rua"];
const COM_FALA_OU_SORRISO = ["falando-camera", "explicando", "rindo", "retrato-sorrindo", "caminhando-rua"];

describe("o prompt dos estilos sérios pede rosto sem sorriso", () => {
  it.each(SERIOS)("%s manda não sorrir: boca fechada ou quase, sem dentes à mostra", (id) => {
    expect(promptDoRosto(id)).toMatch(SEM_SORRISO);
  });

  it.each(COM_FALA_OU_SORRISO)("%s não leva a ordem de não sorrir (fala, explica, ri ou sorri de propósito)", (id) => {
    expect(promptDoRosto(id)).not.toMatch(/not smiling/i);
  });

  it("a variação de uma foto dela segue como era", () => {
    expect(promptDoRosto(ESTILO_VARIACAO)).not.toMatch(/not smiling/i);
  });

  it("a ordem de não sorrir vale só para quem pede expressão neutra e não fala nem ri", () => {
    const marcados = ESTILOS_ROSTO.filter((e) => e.sem_sorriso).map((e) => e.id).sort();
    expect(marcados).toEqual([...SERIOS].sort());
    for (const e of ESTILOS_ROSTO.filter((x) => x.sem_sorriso)) expect(e.expressao_alvo, e.id).toBe("neutra");
  });

  it("o texto de não sorrir não fala de linhas de expressão nem de idade (o gerador envelhecia a pessoa)", () => {
    const frase = promptDoRosto("pensando")!.match(/Not smiling[^.]*\./i)?.[0] ?? "";
    expect(frase).not.toMatch(/lines|wrinkle|age|old/i);
  });
});
