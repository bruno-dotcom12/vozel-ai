// Rodada 18, Frente D (Prisma): a banca cega do vídeo com B-roll. Só o que erra fácil: o mapeamento do que o juiz respondeu (o "vídeo 1" e o
// "vídeo 2" de cada ordem) para o A e o B dos pares da Lente, e o veredicto de cada pergunta (vitória só quando as duas ordens concordam).
import { describe, expect, it } from "vitest";
import { escolhaParaAB, veredictoDaPergunta } from "../scripts/r18-banca-video";

describe("escolhaParaAB", () => {
  it("na ordem A primeiro, o vídeo 1 é o A e o vídeo 2 é o B", () => {
    expect(escolhaParaAB("1", "A")).toBe("A");
    expect(escolhaParaAB("2", "A")).toBe("B");
  });

  it("na ordem B primeiro, o vídeo 1 é o B e o vídeo 2 é o A", () => {
    expect(escolhaParaAB("1", "B")).toBe("B");
    expect(escolhaParaAB("2", "B")).toBe("A");
  });

  it("empate ou resposta fora do formato viram empate, nas duas ordens", () => {
    expect(escolhaParaAB("empate", "A")).toBe("empate");
    expect(escolhaParaAB("empate", "B")).toBe("empate");
    expect(escolhaParaAB("talvez", "A")).toBe("empate");
  });
});

describe("veredictoDaPergunta (vitória só quando as duas ordens concordam)", () => {
  it("as duas ordens apontam o mesmo vídeo: ele vence", () => {
    expect(veredictoDaPergunta("A", "A")).toEqual({ vencedor: "A", motivo_do_empate: null });
    expect(veredictoDaPergunta("B", "B")).toEqual({ vencedor: "B", motivo_do_empate: null });
  });

  it("uma ordem aponta um e a outra aponta o outro: empate por viés de posição", () => {
    expect(veredictoDaPergunta("A", "B")).toEqual({ vencedor: "empate", motivo_do_empate: "as duas ordens discordam (viés de posição)" });
  });

  it("uma ordem aponta um vídeo e a outra empata: empate sem vitória", () => {
    expect(veredictoDaPergunta("A", "empate")).toEqual({ vencedor: "empate", motivo_do_empate: "só uma das ordens escolheu um vídeo" });
    expect(veredictoDaPergunta("empate", "B")).toEqual({ vencedor: "empate", motivo_do_empate: "só uma das ordens escolheu um vídeo" });
  });

  it("as duas ordens empatam: empate", () => {
    expect(veredictoDaPergunta("empate", "empate")).toEqual({ vencedor: "empate", motivo_do_empate: "as duas ordens viram empate" });
  });
});
