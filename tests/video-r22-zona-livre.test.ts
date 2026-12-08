// Rodada 22, G5: o gancho respeita a zona livre do quadro (não cobre vinheta, faixa de nome ou texto que já está no vídeo de origem).
import { describe, expect, it } from "vitest";
import { aplicarPosicaoLivre, escolherPosicaoDoGancho, LIMITE_OCUPADA, lerEnergiaDasBandas } from "@/lib/video/zona-livre";
import { fixtureReal } from "./helpers-r22";

describe("escolherPosicaoDoGancho", () => {
  it("mantém a posição de hoje quando a banda dela está livre", () => {
    expect(escolherPosicaoDoGancho({ topo: 3, centro: 2 }, "topo")).toBe("topo");
    expect(escolherPosicaoDoGancho({ topo: 3, centro: 2 }, "centro")).toBe("centro");
  });
  it("sai do topo quando ele está ocupado (vinheta, faixa de nome) e o centro está bem mais livre", () => {
    expect(escolherPosicaoDoGancho({ topo: LIMITE_OCUPADA + 6, centro: 2 }, "topo")).toBe("centro");
  });
  it("vai para o topo quando o centro está ocupado e o topo livre", () => {
    expect(escolherPosicaoDoGancho({ topo: 2, centro: LIMITE_OCUPADA + 6 }, "centro")).toBe("topo");
  });
  it("com as duas bandas ocupadas (ou parecidas) não troca: não piora nada", () => {
    expect(escolherPosicaoDoGancho({ topo: LIMITE_OCUPADA + 6, centro: LIMITE_OCUPADA + 5 }, "topo")).toBe("topo");
    expect(escolherPosicaoDoGancho({ topo: LIMITE_OCUPADA + 1, centro: LIMITE_OCUPADA - 0.2 }, "topo")).toBe("topo");
  });
  it("sem medida (ffmpeg falhou, vídeo sem imagem) devolve a posição de hoje", () => {
    expect(escolherPosicaoDoGancho(null, "topo")).toBe("topo");
    expect(escolherPosicaoDoGancho({ topo: NaN, centro: 1 }, "topo")).toBe("topo");
  });
});

describe("lerEnergiaDasBandas (saída do ffmpeg signalstats)", () => {
  it("tira a média de YAVG de cada banda", () => {
    const topo = "frame:0 pts:0\nlavfi.signalstats.YAVG=10\nframe:1 pts:1\nlavfi.signalstats.YAVG=20\n";
    const centro = "lavfi.signalstats.YAVG=4\n";
    expect(lerEnergiaDasBandas(topo, centro)).toEqual({ topo: 15, centro: 4 });
  });
  it("sem número devolve null", () => {
    expect(lerEnergiaDasBandas("", "lavfi.signalstats.YAVG=3")).toBeNull();
  });
});

describe("aplicarPosicaoLivre na edição", () => {
  const { edicao } = fixtureReal("ia-dev-gabcodes-18115345174800580");
  it("troca só a posição do gancho no estilo de edição, e nada mais", () => {
    const e = aplicarPosicaoLivre(edicao, { topo: LIMITE_OCUPADA + 8, centro: 2 });
    expect(e.estilo_edicao?.gancho.posicao).toBe("centro");
    expect({ ...e, estilo_edicao: null }).toEqual({ ...edicao, estilo_edicao: null });
    expect({ ...e.estilo_edicao!, gancho: null }).toEqual({ ...edicao.estilo_edicao!, gancho: null });
  });
  it("posição escolhida pelo founder (origem 'founder') não é trocada", () => {
    const f = { ...edicao, estilo_edicao: { ...edicao.estilo_edicao!, origem: "founder" as const, gancho: { ...edicao.estilo_edicao!.gancho, posicao: "topo" as const } } };
    expect(aplicarPosicaoLivre(f, { topo: LIMITE_OCUPADA + 8, centro: 2 })).toEqual(f);
  });
  it("sem estilo de edição devolve a edição como veio", () => {
    const antiga = { ...edicao, estilo_edicao: undefined };
    expect(aplicarPosicaoLivre(antiga, { topo: 40, centro: 1 })).toEqual(antiga);
  });
});
