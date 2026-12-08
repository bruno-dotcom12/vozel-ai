// Rodada 22, banca 14: imagem cheia curta pode cobrir o rosto; alvo de rosto na tela 30-50%.
import { describe, expect, it } from "vitest";
import { rostoNaTela, vagasDeCobertura, ALVO_DE_ROSTO } from "@/lib/video/cobertura-alvo";
import type { PalavraFinal } from "@/lib/video/legenda";

const fala = (n: number, passo = 400): PalavraFinal[] => Array.from({ length: n }, (_, i) => ({ indice: i, texto: `p${i}`, ini_ms: i * passo, fim_ms: i * passo + passo - 40 }) as PalavraFinal);

describe("rosto na tela", () => {
  it("mede o que sobra depois das janelas cheias, sem contar duas vezes a sobreposição", () => {
    expect(rostoNaTela(10_000, [])).toBe(1);
    expect(rostoNaTela(10_000, [{ ini_ms: 0, fim_ms: 2000 }, { ini_ms: 1000, fim_ms: 3000 }])).toBeCloseTo(0.7);
  });
});

describe("vagas de cobertura cheia (1 a 3 s, entre palavras, fora do gancho)", () => {
  const ps = fala(150); // 60 s
  const base = { palavras: ps, duracaoMs: 60_000, fimGanchoMs: 2000, cheias: [], protegidas: [{ ini_ms: 20_000, fim_ms: 24_000 }, { ini_ms: 55_000, fim_ms: 60_000 }] };
  const v = vagasDeCobertura(base);
  it("leva o rosto até o teto do alvo (50%) sem passar dele", () => {
    const f = rostoNaTela(60_000, v);
    expect(f).toBeLessThanOrEqual(ALVO_DE_ROSTO.max + 0.001);
    expect(f).toBeGreaterThan(0.3);
  });
  it("cada vaga tem 1 a 3 s, começa e termina entre palavras, nada nos 2 s do gancho nem nas janelas protegidas", () => {
    for (const x of v) {
      expect(x.duracao_ms).toBeGreaterThanOrEqual(1000);
      expect(x.duracao_ms).toBeLessThanOrEqual(3000);
      expect(ps.some((p) => p.ini_ms === x.ini_ms)).toBe(true);
      expect(ps.some((p) => p.fim_ms === x.fim_ms)).toBe(true);
      expect(x.ini_ms).toBeGreaterThanOrEqual(2000);
      for (const p of base.protegidas) expect(x.ini_ms < p.fim_ms && x.fim_ms > p.ini_ms).toBe(false);
    }
  });
  it("respeita a folga entre coberturas e as que já existem, e espalha pelo vídeo", () => {
    const ja = [{ ini_ms: 10_000, fim_ms: 12_000 }];
    const w = vagasDeCobertura({ ...base, cheias: ja });
    for (const x of w) expect(x.ini_ms >= 12_700 || x.fim_ms <= 9_300).toBe(true);
    for (let i = 1; i < v.length; i++) expect(v[i].ini_ms - v[i - 1].fim_ms).toBeGreaterThanOrEqual(700);
  });
  it("já abaixo do alvo: não acrescenta nada", () => {
    expect(vagasDeCobertura({ ...base, cheias: [{ ini_ms: 3000, fim_ms: 40_000 }] })).toEqual([]);
  });
  it("prefere os momentos sem expressão do rosto", () => {
    const w = vagasDeCobertura({ ...base, maximoDeVagas: 1, momentosSemExpressao: [{ ini_ms: 40_000, fim_ms: 46_000 }] });
    expect(w[0].ini_ms).toBeGreaterThanOrEqual(40_000);
    expect(w[0].fim_ms).toBeLessThanOrEqual(46_000);
  });
});
