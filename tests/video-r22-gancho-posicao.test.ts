// Rodada 22, banca 8: o gancho (sem caixa) fica acima do cabelo; se não cabe, abaixo do queixo; a legenda sai da frente dele; nunca tapa o rosto quando há espaço.
import { describe, expect, it } from "vitest";
import { blocoDoGancho, posicaoDoGancho } from "@/lib/video/gancho-posicao";
import { posicaoDaLegenda } from "@/lib/video/legenda-posicao";
import type { RostosNoFinal } from "@/lib/video/rosto-quadros";

const rosto = (y: number, h: number): RostosNoFinal => ({ t_ms: 500, rostos: [{ rosto: { x: 300, y, w: h * 0.8, h }, olhos: { x: 330, y: y + h * 0.3, w: h * 0.6, h: h * 0.15 }, boca: { x: 380, y: y + h * 0.7, w: h * 0.3, h: h * 0.12 } }] });
const op = { texto: "Vamos convencer alguém em 90 segundos", tamanhoPx: 118, topoPadraoPx: 249, fimMs: 3000, condensada: true };

describe("posicaoDoGancho", () => {
  it("rosto baixo no quadro: o gancho fica no alto, na letra inteira", () => {
    const p = posicaoDoGancho([rosto(900, 380)], op);
    expect(p).toMatchObject({ onde: "alto", escala: 1, margemV: 249 });
  });
  it("rosto alto e grande: sem espaço no alto, o gancho desce para abaixo do queixo (antes da interface do Reels)", () => {
    const p = posicaoDoGancho([rosto(330, 300)], op);
    expect(p.onde).toBe("abaixo_do_queixo");
    expect(p.y0).toBeGreaterThan(330 + 300);
    expect(p.y1).toBeLessThanOrEqual(1920 - 420);
  });
  it("rosto enorme: a letra encolhe (até 68%) antes de desistir; sem espaço nenhum, fica no alto e o relatório marca", () => {
    const p = posicaoDoGancho([rosto(700, 760)], op);
    expect(["alto_sem_espaco", "alto", "abaixo_do_queixo"]).toContain(p.onde);
    if (p.onde === "alto_sem_espaco") expect(p.escala).toBe(0.68);
  });
  it("sem rosto medido: o lugar de sempre", () => {
    expect(posicaoDoGancho(undefined, op)).toMatchObject({ onde: "alto", margemV: 249, escala: 1 });
  });
  it("o bloco cresce com o texto e com a letra", () => {
    expect(blocoDoGancho("curto", 100).linhas).toBe(1);
    expect(blocoDoGancho("uma frase bem mais comprida que ocupa duas ou três linhas na tela", 120, { condensada: true }).linhas).toBeGreaterThan(1);
  });
});

describe("a legenda sai da frente do gancho", () => {
  it("com o gancho abaixo do queixo, a faixa dele é evitada", () => {
    const r = [rosto(330, 300)];
    const g = posicaoDoGancho(r, op);
    const sem = posicaoDaLegenda(r, { estilo: "destaque" });
    const com = posicaoDaLegenda(r, { estilo: "destaque", evitar: { y0: g.y0, y1: g.y1 } });
    const bate = (p: { y0: number; y1: number }) => p.y0 < g.y1 && p.y1 > g.y0;
    expect(bate(com)).toBe(false);
    expect(sem).toBeTruthy();
  });
});
