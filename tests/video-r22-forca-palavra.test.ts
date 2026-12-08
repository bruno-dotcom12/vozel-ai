// Rodada 22, banca 14: a legenda cresce com a força da palavra (RMS da fala).
import { describe, expect, it } from "vitest";
import { escalasPorForca, rmsDasPalavras, ESCALA_MAX, ESCALA_MIN } from "@/lib/video/forca-palavra";
import { legendaAss, type PalavraFinal } from "@/lib/video/legenda";
import { ehLigacao } from "@/lib/video/legenda-catalogo";
import type { EdicaoVideo, Transcricao } from "@/lib/video/contrato";

const tom = (amp: number, n: number) => Array.from({ length: n }, (_, i) => Math.round(amp * Math.sin(i / 5)));
describe("RMS por palavra", () => {
  it("palavra alta mede mais que a baixa, janela vazia é null", () => {
    const pcm = [...tom(20000, 8000), ...tom(2000, 8000)];
    const [a, b, c] = rmsDasPalavras(pcm, 8000, [{ ini_ms: 0, fim_ms: 1000 }, { ini_ms: 1000, fim_ms: 2000 }, { ini_ms: 5000, fim_ms: 5001 }]);
    expect(a!).toBeGreaterThan(b! + 15);
    expect(c).toBeNull();
  });
});
describe("escala pela força", () => {
  const ps = Array.from({ length: 12 }, (_, i) => ({ indice: i, texto: i === 5 ? "nunca" : i === 8 ? "de" : `palavra${i}`, ini_ms: i * 400, fim_ms: i * 400 + 380 }) as PalavraFinal);
  const base = Array.from({ length: 12 }, () => -24);
  it("a palavra forte cresce até o teto, a baixinha encolhe, ligação e fala uniforme não mudam", () => {
    const rms = [...base]; rms[5] = -10; rms[2] = -33; rms[8] = -8;
    const m = escalasPorForca(ps, rms, ehLigacao);
    expect(m.get(5)).toBe(ESCALA_MAX);
    expect(m.get(2)).toBe(ESCALA_MIN);
    expect(m.has(8)).toBe(false);
    expect(escalasPorForca(ps, base, ehLigacao).size).toBe(0);
  });
  it("entra no .ass da receita como fscx/fscy só na palavra falada", () => {
    const t = { palavras: ps.map((p) => ({ texto: p.texto, ini_ms: 1000 + p.ini_ms, fim_ms: 1000 + p.fim_ms })) } as unknown as Transcricao;
    const ed = { trechos: [{ ini_ms: 0, fim_ms: 20000 }], aparar: { inicio_ms: 0, fim_ms: 20000 }, legenda: { fonte: "Montserrat", correcoes: [], estilo: "destaque", cor_destaque: "#FF4A1C", palavras_por_bloco: 3, receita: "acumula-relato-intimo" }, gancho_tela: { texto: "", ini_ms: 0, fim_ms: 0 } } as unknown as EdicaoVideo;
    const sem = legendaAss(ed, t, {});
    const com = legendaAss(ed, t, { forcas: new Map([[5, 1.3]]) });
    expect(sem).not.toContain("\\fscx130");
    expect(com).toContain("\\fscx130\\fscy130");
  });
});
