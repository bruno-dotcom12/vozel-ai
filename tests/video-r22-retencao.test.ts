// Rodada 22, banca 3 do Bruno: reter até o fim. Mudança de ritmo a cada poucos segundos; promessa do começo entregue no fim (o elemento de check marca a entrega); a métrica diz
// quantas janelas de 5 s ficaram sem nenhuma mudança.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { medirImagens, METAS_VIRAIS } from "@/lib/video/broll/metricas";
import { elementoDeEntrega, planejarElementos } from "@/lib/video/broll/planejador-elementos";
import type { PalavraFinal } from "@/lib/video/legenda";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

describe("mudança a cada poucos segundos", () => {
  it("a meta é uma mudança a cada 5 s (o p75 do tempo de pessoa nos virais), não 8", () => {
    expect(METAS_VIRAIS.maior_parada_max_ms).toBe(5000);
  });
  it("a medida conta as janelas de 5 s sem nenhuma troca", () => {
    const parado = medirImagens({ duracao_ms: 30_000, cortes_ms: [], zooms: [], insercoes: [] });
    expect(parado.pct_janelas_5s_sem_mudanca).toBe(100);
    const vivo = medirImagens({ duracao_ms: 30_000, cortes_ms: [2000, 5000, 8000, 11_000, 14_000, 17_000, 20_000, 23_000, 26_000], zooms: [], insercoes: [] });
    expect(vivo.pct_janelas_5s_sem_mudanca).toBe(0);
    expect(vivo.maior_parada_ms).toBeLessThanOrEqual(5000);
  });
});

describe("a entrega da promessa vira um check na tela", () => {
  const TEXTO = "Perdi dinheiro porque contratei cedo demais. " + Array.from({ length: 70 }, (_, i) => `palavra${i}`).join(" ") + " Então organize a agenda antes de contratar. Esse é o caminho.";
  const palavras: PalavraFinal[] = TEXTO.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 500 + indice * 400, fim_ms: 500 + indice * 400 + 350 }));
  const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
  const rostos: RostosNoFinal[] = Array.from({ length: 200 }, (_, k) => ({ t_ms: k * 250, rostos: [CENTRAL] }));

  it("acha onde o vídeo entrega (a primeira palavra do trecho) e pede um check sem texto", () => {
    const p = elementoDeEntrega(palavras, "organize a agenda antes de contratar");
    expect(p).not.toBeNull();
    expect(p).toMatchObject({ modelo: "check" });
    expect(palavras[p!.palavra_indice].texto.toLowerCase()).toBe("organize");
    expect(p!.texto).toBeUndefined();
  });
  it("trecho que não está na fala, ou entrega no começo, não vira check", () => {
    expect(elementoDeEntrega(palavras, "contrate um consultor")).toBeNull();
    expect(elementoDeEntrega(palavras, "Perdi dinheiro porque contratei")).toBeNull();
  });
  it("banca 11: o check da entrega sem texto (parecia um interruptor vazio) não entra mais na tela", async () => {
    const duracaoFinalMs = palavras[palavras.length - 1].fim_ms + 2500;
    const llm: LLM = { nome: "fake", gerar: async () => JSON.stringify({ elementos: [] }) };
    const r = await planejarElementos({ palavras, duracaoFinalMs, fimGanchoMs: 3000, insercoes: [], rostos, marca: { cor: "#FF4A1C", fonte: "Montserrat" }, estilo: "marca", llm, entrega: "organize a agenda antes de contratar" });
    const check = r.elementos.find((e) => e.elemento.modelo === "check");
    expect(check).toBeUndefined();
    expect(r.descartados.some((d) => d.motivo === "check_sem_texto")).toBe(true);
  });
});
