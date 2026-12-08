// Rodada 22, banca 5, modo B: cartões escuros no terço de cima, acima da cabeça, nunca tela cheia.
import { describe, expect, it } from "vitest";
import { elementosNoTopo, TOPO_DO_CARTAO } from "@/lib/video/broll/modo-b";
import type { ElementoNoVideo } from "@/lib/video/tarefa-midia";
import { caixaDoRosto } from "@/lib/video/layout-rosto";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

const rostoEm = (y: number): RostoEmPixels => ({ rosto: { x: 359, y, w: 512, h: 512 }, olhos: { x: 393, y: y + 50, w: 402, h: 143 }, boca: { x: 519, y: y + 366, w: 217, h: 102 } });
/** Rostos cuja CAIXA (com cabelo e margem) começa em `topo`. */
const rostosComTopo = (topo: number): RostosNoFinal[] => rostos(topo + (rostoEm(1000).rosto.y - caixaDoRosto(rostoEm(1000)).y));
const rostos = (y: number): RostosNoFinal[] => Array.from({ length: 100 }, (_, k) => ({ t_ms: k * 250, rostos: [rostoEm(y)] }));
const el = (modelo: ElementoNoVideo["elemento"]["modelo"], extra: Partial<ElementoNoVideo["elemento"]> = {}): ElementoNoVideo => ({ ini_ms: 4000, fim_ms: 6000, estilo: "marca", elemento: { modelo, ...extra }, rect: { x: 0, y: 900, w: 760, h: 330 } });

describe("elementosNoTopo (modo B)", () => {
  it("põe o cartão na faixa do topo, escuro, centralizado e acima da cabeça", () => {
    const r = elementosNoTopo([el("numero_sobe", { valor: "30", unidade: "mil reais" })], rostos(800));
    expect(r.elementos).toHaveLength(1);
    const x = r.elementos[0];
    expect(x.estilo).toBe("vidro");
    expect(x.rect.y).toBe(TOPO_DO_CARTAO);
    expect(x.rect.x + x.rect.w / 2).toBe(540);
    expect(x.rect.y + x.rect.h).toBeLessThanOrEqual(caixaDoRosto(rostoEm(800)).y);
  });
  it("tela cheia vira cartão com o começo da frase; o resto não é mudado", () => {
    const r = elementosNoTopo([el("tela_cheia", { texto: "por que não você ter o seu próprio negócio hoje" })], rostos(800));
    expect(r.elementos[0].elemento).toMatchObject({ modelo: "notificacao", texto: "por que não você ter o" });
  });
  it("reduz o cartão para caber e descarta o que não cabe acima da cabeça", () => {
    const apertado = elementosNoTopo([el("lista", { itens: ["a", "b", "c"] })], rostosComTopo(640));
    expect(apertado.elementos).toHaveLength(1);
    expect(apertado.elementos[0].rect.w).toBeLessThan(840);
    const sem = elementosNoTopo([el("lista", { itens: ["a", "b", "c"] })], rostosComTopo(450));
    expect(sem.elementos).toHaveLength(0);
    expect(sem.descartados[0].motivo).toBe("sem_espaco_acima_da_cabeca");
  });
  it("sem rosto medido no intervalo, descarta (nunca arrisca cobrir)", () => {
    const r = elementosNoTopo([el("palavra_chave", { texto: "crescer" })], []);
    expect(r.elementos).toHaveLength(0);
    expect(r.descartados[0].motivo).toBe("sem_rosto_medido");
  });
});

describe("rosto coberto e tela cheia de elemento (modo A)", () => {
  it("elemento em tela cheia é corte limpo (a pessoa nem aparece) e não conta como rosto coberto; cartão sobre os olhos conta", async () => {
    const { medirRostoCoberto } = await import("@/lib/video/broll/metricas");
    const base = { duracao_ms: 4000, rostos: rostos(800), insercoes: [] };
    const cheio = { ini_ms: 1000, fim_ms: 3000, rect: { x: 0, y: 0, w: 1080, h: 1920 } };
    expect(medirRostoCoberto({ ...base, elementos: [cheio] }).cobertos).toBe(0);
    expect(medirRostoCoberto({ ...base, elementos: [{ ini_ms: 1000, fim_ms: 3000, rect: { x: 300, y: 850, w: 500, h: 300 } }] }).cobertos).toBeGreaterThan(0);
  });
});
