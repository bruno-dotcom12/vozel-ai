// Rodada 22: as metas dos virais medidas no vídeo final (trocas por minuto, maior parada, % com imagem, % com a pessoa).
import { describe, expect, it } from "vitest";
import { medirImagens, medirRostoCoberto, METAS_VIRAIS, tempoComImagemOuElemento } from "@/lib/video/broll/metricas";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

describe("medirImagens", () => {
  const base = { duracao_ms: 60_000, cortes_ms: [] as number[], zooms: [] as { ini_ms: number; fim_ms: number; seco?: boolean }[], insercoes: [] as { ini_ms: number; fim_ms: number; cobertura: "tela_cheia" | "meia_tela" | "janela" }[] };
  it("sem nada: nenhuma troca, parado o vídeo inteiro, 100% pessoa, 0% imagem", () => {
    expect(medirImagens(base)).toEqual({ trocas_por_min: 0, maior_parada_ms: 60_000, pct_imagem: 0, pct_pessoa: 100, maior_ausencia_ms: 0, pct_janelas_5s_sem_mudanca: 100 });
  });
  it("cada imagem conta duas trocas (entra e sai); tela cheia esconde a pessoa, meia tela e janela não", () => {
    const m = medirImagens({ ...base, insercoes: [{ ini_ms: 10_000, fim_ms: 15_000, cobertura: "tela_cheia" }, { ini_ms: 30_000, fim_ms: 35_000, cobertura: "janela" }] });
    expect(m.trocas_por_min).toBe(4);
    expect(m.pct_imagem).toBeCloseTo(16.7, 1);
    expect(m.pct_pessoa).toBeCloseTo(91.7, 1);
    expect(m.maior_parada_ms).toBe(25_000);
  });
  it("zoom sob imagem em tela cheia não conta (ninguém vê), fora dela conta", () => {
    const ins = [{ ini_ms: 10_000, fim_ms: 20_000, cobertura: "tela_cheia" as const }];
    const m = medirImagens({ ...base, insercoes: ins, zooms: [{ ini_ms: 12_000, fim_ms: 14_000 }, { ini_ms: 40_000, fim_ms: 42_000 }] });
    expect(m.trocas_por_min).toBe(2 + 2);
  });
  it("elemento animado também é troca: entra e sai (se a pessoa está na tela)", () => {
    expect(medirImagens({ ...base, elementos: [{ ini_ms: 10_000, fim_ms: 12_000 }] }).trocas_por_min).toBe(2);
  });
  it("cortes de fala contam como troca", () => {
    expect(medirImagens({ ...base, cortes_ms: [10_000, 20_000, 40_000] }).maior_parada_ms).toBe(20_000);
  });
  it("as metas dos virais (metade mais viral, relatório da Forja de 11/10)", () => {
    expect(METAS_VIRAIS).toEqual({ trocas_por_min_min: 15, maior_parada_max_ms: 5000, pct_imagem: { min: 50, max: 60 }, pct_pessoa_min: 45 });
  });
});

const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
const rostos: RostosNoFinal[] = Array.from({ length: 100 }, (_, k) => ({ t_ms: k * 200, rostos: [CENTRAL] }));
const el = (ini_ms: number, fim_ms: number, rect: { x: number; y: number; w: number; h: number }) => ({ ini_ms, fim_ms, estilo: "marca" as const, elemento: { modelo: "interrogacao" as const }, rect });

describe("rosto coberto (a métrica nova do Bruno: 0 quadros)", () => {
  it("banca 6: encostar na caixa ampliada (cabelo e testa) já conta, mesmo sem tocar olhos e boca", () => {
    // caixa ampliada do CENTRAL começa em 799 - 256 - 41 = 502; um cartão até y=560 toca a testa sem chegar nos olhos (848)
    const m = medirRostoCoberto({ duracao_ms: 20_000, rostos, insercoes: [], elementos: [el(1000, 3000, { x: 120, y: 260, w: 840, h: 300 })] });
    expect(m.cobertos).toBeGreaterThanOrEqual(10);
  });
  it("elemento acima da cabeça e tela cheia: 0 quadros cobertos", () => {
    const m = medirRostoCoberto({ duracao_ms: 20_000, rostos, insercoes: [{ ini_ms: 5000, fim_ms: 7000, cobertura: "tela_cheia" }], elementos: [el(1000, 3000, { x: 120, y: 240, w: 840, h: 240 })] });
    expect(m.cobertos).toBe(0);
    expect(m.quadros).toBeGreaterThan(50);
  });
  it("elemento sobre os olhos conta os quadros dele; meia tela sobre o rosto também; tela cheia não conta (corte limpo)", () => {
    const m = medirRostoCoberto({ duracao_ms: 20_000, rostos, insercoes: [{ ini_ms: 10_000, fim_ms: 12_000, cobertura: "meia_tela" }, { ini_ms: 15_000, fim_ms: 17_000, cobertura: "tela_cheia" }], elementos: [el(1000, 2000, { x: 300, y: 850, w: 500, h: 200 })] });
    expect(m.cobertos).toBeGreaterThanOrEqual(5 + 10); // 1 s do elemento e 2 s da meia tela, a 5 quadros por segundo
    expect(m.cobertos).toBeLessThanOrEqual(5 + 10 + 2);
  });
  it("sem rosto detectado não há o que cobrir", () => {
    expect(medirRostoCoberto({ duracao_ms: 10_000, rostos: [], insercoes: [{ ini_ms: 1000, fim_ms: 3000, cobertura: "meia_tela" }], elementos: [] }).cobertos).toBe(0);
  });
});

describe("tempoComImagemOuElemento", () => {
  it("é a união dos intervalos (imagem e elemento sobrepostos contam uma vez)", () => {
    expect(tempoComImagemOuElemento(60_000, [{ ini_ms: 0, fim_ms: 10_000 }, { ini_ms: 20_000, fim_ms: 30_000 }], [{ ini_ms: 5000, fim_ms: 15_000 }])).toEqual({ ms: 25_000, pct: 41.7 });
  });
});
