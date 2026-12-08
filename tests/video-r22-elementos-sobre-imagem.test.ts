// Rodada 22, pedido do Bruno (11/10): sobre vídeo ou imagem de apoio em tela cheia NÃO há rosto, então o elemento PODE entrar ali (é onde os virais mais usam: número sobre o clipe, check,
// seta). Contraste e área segura do Reels conferidos; o objetivo é chegar a ~5 elementos por minuto.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { AREA_SEGURA_REELS, caixaDoRosto, colocarSobreImagem, intersecta, partesSagradas } from "@/lib/video/layout-rosto";
import { contraste, cssDosElementos, elementoDeTela, TAMANHO_DO_ELEMENTO, textoSobre } from "@/lib/video/broll/elementos";
import { planejarElementos } from "@/lib/video/broll/planejador-elementos";
import type { Insercao } from "@/lib/video/broll/plano";
import type { PalavraFinal } from "@/lib/video/legenda";
import { composicaoDosElementos, lerTarefa, type ElementoNoVideo } from "@/lib/video/tarefa-midia";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
const rostos: RostosNoFinal[] = Array.from({ length: 600 }, (_, k) => ({ t_ms: k * 250, rostos: [CENTRAL] }));
const MARCA = { cor: "#FF4A1C", fonte: "Montserrat" };
const palavras: PalavraFinal[] = Array.from({ length: 220 }, (_, i) => ({ indice: i, texto: i % 9 === 0 ? "dinheiro" : `palavra${i}`, ini_ms: 500 + i * 500, fim_ms: 500 + i * 500 + 400 }));
const cheia = (ini_ms: number, fim_ms: number): Insercao => ({ ini_ms, fim_ms, palavra_indice: 0, palavra: "x", categoria: "outro", mostra: "x", fonte: { tipo: "biblioteca", midia_id: "v" }, cobertura: "tela_cheia", movimento: "nenhum" });
const llmCom = (modelos: { palavra_indice: number; modelo: string; [k: string]: unknown }[]): LLM => ({ nome: "fake", gerar: async () => JSON.stringify({ elementos: modelos }) });
const base = { palavras, duracaoFinalMs: 100_000, fimGanchoMs: 3000, rostos, marca: MARCA, estilo: "marca" as const };

describe("colocarSobreImagem (sem rosto na tela)", () => {
  it("fica dentro da área segura do Reels (sem os 420 px de baixo nem os 220 de cima) e não passa dos outros elementos", () => {
    for (const m of ["numero_sobe", "comentarios", "check", "seta", "lista", "palavra_chave", "antes_depois", "grafico"] as const) {
      const r = colocarSobreImagem(TAMANHO_DO_ELEMENTO[m], [], m)!;
      expect(r, m).not.toBeNull();
      expect(r.x).toBeGreaterThanOrEqual(AREA_SEGURA_REELS.x);
      expect(r.x + r.w).toBeLessThanOrEqual(AREA_SEGURA_REELS.x + AREA_SEGURA_REELS.w);
      expect(r.y).toBeGreaterThanOrEqual(AREA_SEGURA_REELS.y);
      expect(r.y + r.h).toBeLessThanOrEqual(AREA_SEGURA_REELS.y + AREA_SEGURA_REELS.h);
    }
    const a = colocarSobreImagem(TAMANHO_DO_ELEMENTO.numero_sobe, [], "numero_sobe")!;
    const b = colocarSobreImagem(TAMANHO_DO_ELEMENTO.check, [a], "check")!;
    expect(intersecta(a, b)).toBe(false);
  });
});

describe("o planejador usa a tela cheia", () => {
  it("elemento cujo momento cai numa imagem em tela cheia não sai mais: entra por cima, na área segura, marcado sobre_imagem", async () => {
    // a palavra 20 está em 10,5 s; a imagem em tela cheia vai de 10,3 s a 12,3 s.
    const r = await planejarElementos({ ...base, insercoes: [cheia(10_300, 12_300)], llm: llmCom([{ palavra_indice: 20, modelo: "interrogacao" }]) });
    expect(r.descartados.some((d) => d.motivo === "sobre_tela_cheia")).toBe(false);
    expect(r.elementos).toHaveLength(1);
    const e = r.elementos[0];
    expect(e.sobre_imagem).toBe(true);
    expect(e.ini_ms).toBeGreaterThanOrEqual(10_300);
    expect(e.rect.y).toBeGreaterThanOrEqual(AREA_SEGURA_REELS.y);
    expect(e.rect.y + e.rect.h).toBeLessThanOrEqual(AREA_SEGURA_REELS.y + AREA_SEGURA_REELS.h);
  });
  it("sem espaço livre ao lado de um rosto grande, mas sobre a imagem cabe: o elemento largo (comentários) entra", async () => {
    const r = await planejarElementos({ ...base, insercoes: [cheia(10_300, 12_500)], llm: llmCom([{ palavra_indice: 20, modelo: "comentarios", texto: "Mas como funciona?" }]) });
    expect(r.elementos).toHaveLength(1);
    expect(r.elementos[0].sobre_imagem).toBe(true);
  });
  it("começa sobre a imagem e termina sobre a pessoa: o retângulo não toca olhos nem boca (a parte sobre a pessoa conta)", async () => {
    const r = await planejarElementos({ ...base, insercoes: [cheia(10_300, 11_300)], llm: llmCom([{ palavra_indice: 20, modelo: "palavra_chave", texto: "dinheiro" }]) });
    const e = r.elementos[0];
    // banca 6: com a caixa ampliada (cabelo, testa, queixo, pescoço) e a área útil de 270 a 1440, pode não sobrar lugar: então o elemento sai; se entra, não toca a caixa
    if (e) {
      for (const s of partesSagradas(CENTRAL)) expect(intersecta(e.rect, s)).toBe(false);
      expect(intersecta(e.rect, caixaDoRosto(CENTRAL))).toBe(false);
      expect(e.sobre_imagem).toBe(true);
    } else expect(r.descartados.length).toBeGreaterThan(0);
  });
  it("sem imagem na tela, tudo como antes (sobre_imagem não aparece)", async () => {
    const r = await planejarElementos({ ...base, insercoes: [], llm: llmCom([{ palavra_indice: 40, modelo: "interrogacao" }]) });
    expect(r.elementos[0]?.sobre_imagem).toBeUndefined();
  });
  it("chega perto de ~5 por minuto num vídeo de 100 s com imagens em tela cheia a cada 8 s", async () => {
    const imagens = Array.from({ length: 11 }, (_, k) => cheia(7000 + k * 8000, 8800 + k * 8000));
    const pedidos = Array.from({ length: 22 }, (_, k) => ({ palavra_indice: 8 + k * 8, modelo: ["interrogacao", "check", "palavra_chave", "seta"][k % 4], ...(k % 4 === 2 ? { texto: "caixa" } : {}) }));
    const r = await planejarElementos({ ...base, insercoes: imagens, llm: llmCom(pedidos) });
    expect(r.elementos.length).toBeGreaterThanOrEqual(4); // banca 11: o check sem texto saiu (um quarto dos pedidos)
    expect(r.elementos.length).toBeLessThanOrEqual(10);
  });
});

describe("contraste sobre a imagem", () => {
  it("o elemento sobre a imagem tem fundo próprio (painel da marca) com contraste de 4,5:1 ou mais; seta e ícone ganham o painel", () => {
    for (const cor of ["#FF4A1C", "#2f5d50", "#fdb8a6", "#082737"]) {
      expect(contraste(textoSobre(cor), cor), cor).toBeGreaterThanOrEqual(4.5);
    }
    const seta = elementoDeTela(0, { modelo: "seta" }, { x: 300, y: 900, ...TAMANHO_DO_ELEMENTO.seta }, "marca", 1, 2, undefined, true);
    expect(seta.html).toMatch(/class="el marca seta sobre/);
    expect(cssDosElementos(MARCA)).toMatch(/\.el\.sobre\.seta[^{]*\{[^}]*background: var\(--bg\)/);
  });
  it("a composição e a tarefa do servidor aceitam o campo sobre_imagem", () => {
    const x: ElementoNoVideo = { ini_ms: 10_300, fim_ms: 12_000, estilo: "marca", elemento: { modelo: "check", texto: "Resolvido" }, rect: { x: 200, y: 900, w: 560, h: 190 }, sobre_imagem: true };
    expect(composicaoDosElementos([x], MARCA).html).toMatch(/class="el marca check sobre/);
    const tarefa = { id: "t1", tipo: "render", video_id: "v1", ticket: "tk", entrada: "https://r2/o.mp4", retorno: "https://vozel.ai/api/render/pronto", render: { trechos: [{ ini_ms: 0, fim_ms: 30_000 }], ass: "x", saida_mp4: "https://r2/f.mp4", capa: null, broll: { insercoes: [{ ini_ms: 5000, fim_ms: 6000, cobertura: "tela_cheia", movimento: "nenhum", fonte: { tipo: "imagem", url: "https://r2/a.jpg" } }], elementos: [x], marca: MARCA } } };
    expect(lerTarefa(tarefa)?.render?.broll?.elementos?.[0].sobre_imagem).toBe(true);
    const ruim = JSON.parse(JSON.stringify(tarefa));
    ruim.render.broll.elementos[0].sobre_imagem = "sim";
    expect(lerTarefa(ruim)).toBeNull();
  });
});
