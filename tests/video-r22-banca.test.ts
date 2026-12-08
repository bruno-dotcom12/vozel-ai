// Rodada 22: o sorteio e o veredicto da banca cega de vídeo (as duas ordens precisam concordar).
import { describe, expect, it } from "vitest";
import { bracoCru, escolhaParaAB, veredicto } from "../scripts/r22-banca-cortes";
import { fixtureReal } from "./helpers-r22";

describe("banca r22", () => {
  it("escolhaParaAB traduz o 'vídeo 1 ou 2' pela ordem mostrada", () => {
    expect(escolhaParaAB("1", "A")).toBe("A");
    expect(escolhaParaAB("2", "A")).toBe("B");
    expect(escolhaParaAB("1", "B")).toBe("B");
    expect(escolhaParaAB("empate", "A")).toBe("empate");
  });
  it("só vence quando as duas ordens concordam; discordância é viés de posição", () => {
    expect(veredicto("A", "A").vencedor).toBe("A");
    expect(veredicto("A", "B")).toEqual({ vencedor: "empate", motivo_do_empate: "as duas ordens discordam (viés de posição)" });
    expect(veredicto("A", "empate").vencedor).toBe("empate");
  });
  it("o braço cru tem um trecho só, sem gancho", () => {
    const { edicao } = fixtureReal("bruno-img2613");
    const a = bracoCru(edicao, 30000);
    expect(a.trechos).toEqual([{ ini_ms: 0, fim_ms: 30000 }]);
    expect(a.gancho_tela.texto).toBe("");
  });
});
