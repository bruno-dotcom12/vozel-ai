// Rodada 22, banca 3 do Bruno: três modelos novos de elemento (lista de tópicos, palavra-chave grande, antes/depois). Só entram no plano depois do OK do Bruno ao PNG: o planejador
// os recusa até receber novos:true.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { cabeNoQuadro, elementoDeTela, MODELOS_ELEMENTO, MODELOS_NOVOS, TAMANHO_DO_ELEMENTO, validarElemento } from "@/lib/video/broll/elementos";
import { planejarElementos, promptDosElementos, validarPedido } from "@/lib/video/broll/planejador-elementos";
import type { PalavraFinal } from "@/lib/video/legenda";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

const FALA = "Eu perdi dinheiro porque contratei sem processo. Tinha agenda bagunçada, equipe perdida e caixa no vermelho. Antes eu improvisava, depois passei a organizar tudo.";

describe("os modelos novos", () => {
  it("existem, têm tamanho natural que cabe no quadro e ficam marcados como novos", () => {
    expect(MODELOS_NOVOS).toEqual(["lista", "palavra_chave", "antes_depois"]);
    for (const m of MODELOS_NOVOS) {
      expect(MODELOS_ELEMENTO).toContain(m);
      const t = TAMANHO_DO_ELEMENTO[m];
      expect(cabeNoQuadro({ x: 100, y: 200, ...t })).toBe(true);
    }
  });
  it("validarElemento: lista de 1 a 3 itens curtos, palavra-chave só texto, antes/depois com exatamente 2 itens", () => {
    expect(validarElemento({ modelo: "lista", itens: ["agenda bagunçada", "equipe perdida", "caixa no vermelho"] })).toMatchObject({ itens: ["agenda bagunçada", "equipe perdida", "caixa no vermelho"] });
    expect(validarElemento({ modelo: "lista", itens: [] })).toBeNull();
    expect(validarElemento({ modelo: "lista", itens: ["a", "b", "c", "d"] })).toBeNull();
    expect(validarElemento({ modelo: "lista", itens: ["x".repeat(40)] })).toBeNull();
    expect(validarElemento({ modelo: "palavra_chave", texto: "processo" })).toMatchObject({ texto: "processo" });
    expect(validarElemento({ modelo: "palavra_chave" })).toBeNull();
    expect(validarElemento({ modelo: "antes_depois", itens: ["improvisava", "organizar"] })).toMatchObject({ itens: ["improvisava", "organizar"] });
    expect(validarElemento({ modelo: "antes_depois", itens: ["só um"] })).toBeNull();
  });
  it("o HTML escapa o texto e traz o conteúdo; a prévia (sem animação) mostra o estado final", () => {
    const l = elementoDeTela(1, { modelo: "lista", itens: ["agenda <b>", "equipe", "caixa"] }, { x: 100, y: 200, ...TAMANHO_DO_ELEMENTO.lista }, "marca", 1, 3);
    expect(l.html).toContain("agenda &lt;b&gt;");
    expect(l.html).not.toContain("<b>");
    expect(l.tweens.length).toBeGreaterThan(2);
    const p = elementoDeTela(2, { modelo: "palavra_chave", texto: "processo" }, { x: 100, y: 200, ...TAMANHO_DO_ELEMENTO.palavra_chave }, "marca", 1, 2);
    expect(p.html).toContain("processo");
    const a = elementoDeTela(3, { modelo: "antes_depois", itens: ["improvisava", "organizar"] }, { x: 100, y: 200, ...TAMANHO_DO_ELEMENTO.antes_depois }, "marca", 1, 3);
    expect(a.html).toContain("Antes");
    expect(a.html).toContain("Depois");
    expect(a.html).toContain("improvisava");
  });
});

describe("planejador: os novos (liberados pelo OK do Bruno) só com palavras da fala", () => {
  it("validarPedido aceita os novos; { novos: false } os recusa", () => {
    expect(validarPedido({ palavra_indice: 3, modelo: "palavra_chave", texto: "processo" }, FALA, { novos: false })).toBeNull();
    expect(validarPedido({ palavra_indice: 3, modelo: "palavra_chave", texto: "processo" }, FALA)).toMatchObject({ modelo: "palavra_chave", texto: "processo" });
  });
  it("palavra que a fala não disse é recusada", () => {
    const v = (p: Parameters<typeof validarPedido>[0]) => validarPedido(p, FALA);
    expect(v({ palavra_indice: 3, modelo: "palavra_chave", texto: "lucro" })).toBeNull();
    expect(v({ palavra_indice: 3, modelo: "lista", itens: ["agenda bagunçada", "equipe perdida", "caixa no vermelho"] })).not.toBeNull();
    expect(v({ palavra_indice: 3, modelo: "lista", itens: ["agenda bagunçada", "equipe feliz"] })).toBeNull();
    expect(v({ palavra_indice: 3, modelo: "antes_depois", itens: ["improvisava", "organizar"] })).not.toBeNull();
    expect(v({ palavra_indice: 3, modelo: "antes_depois", itens: ["improvisava", "faturei muito"] })).toBeNull();
  });
  it("o pedido ao modelo fala dos novos, a menos que desligados", () => {
    const palavras: PalavraFinal[] = FALA.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 2000 + indice * 420, fim_ms: 2000 + indice * 420 + 380 }));
    const base = { palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000 };
    expect(promptDosElementos(base)).toContain("palavra_chave");
    expect(promptDosElementos({ ...base, novos: false })).not.toContain("palavra_chave");
  });
  it("o plano usa um novo, a menos que desligado", async () => {
    const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
    const rostos: RostosNoFinal[] = Array.from({ length: 200 }, (_, k) => ({ t_ms: k * 250, rostos: [CENTRAL] }));
    const palavras: PalavraFinal[] = FALA.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 2000 + indice * 420, fim_ms: 2000 + indice * 420 + 380 }));
    const llm: LLM = { nome: "fake", gerar: async () => JSON.stringify({ elementos: [{ palavra_indice: 11, modelo: "palavra_chave", texto: "caixa" }] }) };
    const base = { palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000, insercoes: [], rostos, marca: { cor: "#FF4A1C", fonte: "Montserrat" }, estilo: "marca" as const, llm };
    expect((await planejarElementos({ ...base, novos: false })).elementos.some((e) => e.elemento.modelo === "palavra_chave")).toBe(false);
    expect((await planejarElementos(base)).elementos.some((e) => e.elemento.modelo === "palavra_chave")).toBe(true);
  });
});

describe("elemento pelo potencial viral do momento, não por variedade (decisão do Bruno, 11/10)", () => {
  const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
  const rostos: RostosNoFinal[] = Array.from({ length: 400 }, (_, k) => ({ t_ms: k * 250, rostos: [CENTRAL] }));
  const longa: PalavraFinal[] = Array.from({ length: 220 }, (_, i) => ({ indice: i, texto: i % 17 === 0 ? "dinheiro" : `palavra${i}`, ini_ms: 500 + i * 500, fim_ms: 500 + i * 500 + 400 }));
  it("os novos estão liberados por padrão (o Bruno aprovou os 3 PNG) e podem ser desligados", () => {
    expect(validarPedido({ palavra_indice: 3, modelo: "palavra_chave", texto: "processo" }, FALA)).not.toBeNull();
    expect(validarPedido({ palavra_indice: 3, modelo: "palavra_chave", texto: "processo" }, FALA, { novos: false })).toBeNull();
  });
  it("o pedido ao modelo manda escolher pelo potencial viral e pela provocação, sem variedade pela variedade", () => {
    const p = promptDosElementos({ palavras: longa, duracaoFinalMs: 100_000, fimGanchoMs: 3000 });
    expect(p).toMatch(/potencial viral/i);
    expect(p).toMatch(/provoca/i);
    expect(p).not.toMatch(/Misture os modelos/);
    expect(p).toMatch(/da mais importante para a menos/);
  });
  it("estourou a meta do momento: ficam os que o modelo pôs primeiro (mais potencial), não os que vêm antes no tempo", async () => {
    // seis pedidos no contexto (de 3 s a 31 s do vídeo de 100 s), a meta do contexto é 2; o modelo lista primeiro os dois do FIM do trecho.
    const idx = [40, 52, 4, 16, 28, 34].map((x) => x); // 40 e 52 estão no contexto? 500 + 40*500 = 20,5 s e 26,5 s
    const llm: LLM = { nome: "fake", gerar: async () => JSON.stringify({ elementos: idx.map((i) => ({ palavra_indice: i, modelo: "interrogacao" })) }) };
    const r = await planejarElementos({ palavras: longa, duracaoFinalMs: 100_000, fimGanchoMs: 3000, insercoes: [], rostos, marca: { cor: "#FF4A1C", fonte: "Montserrat" }, estilo: "marca", llm });
    const doContexto = r.elementos.filter((e) => e.ini_ms < 31_000).map((e) => e.ini_ms);
    expect(doContexto.length).toBeLessThanOrEqual(2);
    expect(doContexto.some((t) => t > 20_000)).toBe(true); // os dois primeiros da lista (20,5 s e 26,5 s) ficaram
    expect(doContexto.some((t) => t < 6000)).toBe(false); // o de 4,5 s, listado em terceiro, saiu
  });
});
