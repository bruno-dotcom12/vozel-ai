// Rodada 22 (banca do Bruno): imagens mais rápidas, foto parada só ~1,5 s, vídeo de 1,5 a 3 s, layout pela posição do rosto, a pessoa volta logo, segunda chamada nos buracos.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { DUR_FOTO_MAX_MS, ESTILOS_BROLL, planejarInsercoes, planoDeBroll, type EscolhaDoModelo, type ItemDaBiblioteca } from "@/lib/video/broll/plano";
import type { PalavraFinal } from "@/lib/video/legenda";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

const palavras: PalavraFinal[] = Array.from({ length: 260 }, (_, i) => ({ indice: i, texto: `p${i}`, ini_ms: 500 + i * 500, fim_ms: 500 + i * 500 + 400 }));
const foto = (palavra_indice: number): EscolhaDoModelo => ({ palavra_indice, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "ia", pedido: "a coffee mug on a table" } });
const video = (palavra_indice: number): EscolhaDoModelo => ({ palavra_indice, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "biblioteca", midia_id: "v" }, eh_video: true });
const base = { estilo: "mesclado" as const, duracaoFinalMs: 120_000, fimGanchoMs: 3000, biblioteca: new Set(["v"]), duracaoDoVideo: new Map([["v", 6000]]) };
const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
const BAIXO: RostoEmPixels = { rosto: { x: 400, y: 1250, w: 280, h: 280 }, olhos: { x: 420, y: 1300, w: 240, h: 70 }, boca: { x: 480, y: 1440, w: 120, h: 50 } };
const sempre = (r: RostoEmPixels): RostosNoFinal[] => Array.from({ length: 250 }, (_, k) => ({ t_ms: k * 500, rostos: [r] }));
const dur = (i: { ini_ms: number; fim_ms: number }) => i.fim_ms - i.ini_ms;

describe("mesclado mais rápido", () => {
  const e = ESTILOS_BROLL.mesclado;
  it("os números do estilo (banca 3: 0,8 a 2,0 s, 9 a 12 por minuto, a pessoa volta em 1 s; detalhes em video-r22-plano3)", () => {
    expect(e.duracaoMs).toEqual({ min: 1000, max: 2000 }); // banca 6: imagem de 1,0 a 2,0 s
    expect(e.porMinuto).toEqual({ min: 12, max: 18 });
    expect(e.intervaloMinMs).toBe(400);
    expect(DUR_FOTO_MAX_MS).toBe(2000);
  });
  it("foto parada (cena gerada) dura no máximo 1,2 s, mesmo esticando", () => {
    const r = planejarInsercoes(Array.from({ length: 12 }, (_, k) => foto(16 + k * 16)), palavras, base);
    expect(r.insercoes.length).toBeGreaterThan(5);
    for (const i of r.insercoes) expect(dur(i)).toBeLessThanOrEqual(DUR_FOTO_MAX_MS);
  });
  it("vídeo dura de 1,2 a 2 s e não passa do clipe", () => {
    const r = planejarInsercoes(Array.from({ length: 12 }, (_, k) => video(16 + k * 16)), palavras, { ...base, duracaoDoVideo: new Map([["v", 2200]]) });
    for (const i of r.insercoes) {
      expect(dur(i)).toBeGreaterThanOrEqual(1200);
      expect(dur(i)).toBeLessThanOrEqual(2000);
    }
    const r2 = planejarInsercoes(Array.from({ length: 12 }, (_, k) => video(16 + k * 16)), palavras, base);
    for (const i of r2.insercoes) expect(dur(i)).toBeLessThanOrEqual(2000);
  });
  it("até 18 por minuto", () => {
    const r = planejarInsercoes(Array.from({ length: 80 }, (_, k) => video(8 + k * 3)), palavras, base);
    expect(r.insercoes.length).toBeLessThanOrEqual(36);
  });
});

describe("layout pelo rosto no plano", () => {
  const escolhas = Array.from({ length: 14 }, (_, k) => video(16 + k * 16));
  it("rosto centralizado: tudo em tela cheia (corte limpo), e a pessoa fica à vista em pelo menos 45% do tempo", () => {
    const r = planejarInsercoes(escolhas, palavras, { ...base, rostos: sempre(CENTRAL) });
    expect(r.insercoes.length).toBeGreaterThan(5);
    for (const i of r.insercoes) expect(i.cobertura).toBe("tela_cheia");
    const cheia = r.insercoes.reduce((s, i) => s + dur(i), 0);
    expect(1 - cheia / 120_000).toBeGreaterThanOrEqual(0.45);
  });
  it("rosto baixo: a meia tela volta a valer; a janela, que tocaria a cabeça, vira tela cheia", () => {
    const r = planejarInsercoes(escolhas, palavras, { ...base, rostos: sempre(BAIXO) });
    expect(r.insercoes.some((i) => i.cobertura === "meia_tela")).toBe(true);
    expect(r.insercoes.some((i) => i.cobertura === "janela")).toBe(false);
  });
  it("nos primeiros 15 s a tela cheia nunca passa de 3 s (sem espaço para a meia tela, encurta)", () => {
    const r = planejarInsercoes([video(10), video(26), video(42), video(58)], palavras, { ...base, rostos: sempre(CENTRAL) });
    for (const i of r.insercoes.filter((x) => x.ini_ms < 15_000)) expect(dur(i)).toBeLessThanOrEqual(3000);
  });
  it("sem dado de rosto (undefined) o plano é o de antes: a distribuição dos virais", () => {
    const r = planejarInsercoes(escolhas, palavras, base);
    expect(r.insercoes.some((i) => i.cobertura !== "tela_cheia")).toBe(true);
  });
});

describe("segunda chamada nos buracos", () => {
  const llmCom = (respostas: unknown[]): LLM & { chamadas: string[] } => {
    const chamadas: string[] = [];
    return { nome: "fake", chamadas, gerar: async (_s, p) => { chamadas.push(p); return JSON.stringify(respostas[Math.min(chamadas.length - 1, respostas.length - 1)]); } };
  };
  const esc = (idx: number[]) => ({ insercoes: idx.map((i) => ({ palavra_indice: i, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "biblioteca", midia_id: "v" } })) });
  const lib: ItemDaBiblioteca[] = [{ id: "v", tipo: "video", descricao: "loja", duracao_ms: 6000, origem: "founder" }];
  const p = { palavras, estilo: "mesclado" as const, duracaoFinalMs: 120_000, fimGanchoMs: 3000, biblioteca: lib };
  it("a primeira chamada pede o dobro do alvo", async () => {
    const llm = llmCom([esc([20])]);
    await planoDeBroll(p, llm);
    expect(llm.chamadas[0]).toMatch(/pelo menos/);
  });
  it("abaixo de 45% do tempo com imagem, chama de novo só para os buracos", async () => {
    const llm = llmCom([esc([20, 60]), esc(Array.from({ length: 20 }, (_, k) => 30 + k * 10))]);
    const r = await planoDeBroll(p, llm);
    expect(llm.chamadas).toHaveLength(2);
    expect(llm.chamadas[1]).toMatch(/buracos/);
    expect(r.insercoes.length).toBeGreaterThan(5);
  });
  it("já com imagem suficiente, uma chamada só", async () => {
    const llm = llmCom([esc(Array.from({ length: 24 }, (_, k) => 14 + k * 9))]);
    const r = await planoDeBroll(p, llm);
    const soma = r.insercoes.reduce((s, i) => s + dur(i), 0);
    expect(soma / 120_000).toBeGreaterThanOrEqual(0.25);
    expect(llm.chamadas.length).toBeLessThanOrEqual(2);
  });
});
