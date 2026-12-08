// Rodada 22, banca 10 (notas do Bruno sobre a banca 8): enumeração em itens numerados, alternar elemento e imagem, auditoria de imagem genérica, movimento de câmera.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { auditarImagem, coerenciaDaCena } from "@/lib/video/broll/ancoras";
import { alternarElementosEImagens, tempoEmpilhadoMs } from "@/lib/video/broll/alternar";
import { itensPorOrdinais, lerConteudo, pedidosDoConteudo, promptDoConteudo } from "@/lib/video/broll/conteudo";
import { ajusteDoTexto, elementoDeTela, validarElemento } from "@/lib/video/broll/elementos";
import type { Insercao } from "@/lib/video/broll/plano";
import type { ElementoNoVideo } from "@/lib/video/tarefa-midia";
import type { PalavraFinal } from "@/lib/video/legenda";

const TEXTO = "Três coisas mudaram meu negócio. Primeiro preço justo para todos. Segundo prazo curto de entrega. Terceiro atendimento direto no zap.";
const palavras: PalavraFinal[] = TEXTO.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 3000 + indice * 400, fim_ms: 3000 + indice * 400 + 360 }));
const i = (w: string) => palavras.findIndex((p) => p.texto.toLowerCase().startsWith(w));

describe("enumeração: item numerado 01, 02, 03, sem caixa", () => {
  it("o conteúdo 'item' vira o elemento 'item' com o número; o texto tem de estar na fala", () => {
    const r = lerConteudo(JSON.stringify({ conteudos: [
      { palavra_indice: i("preço"), tipo: "item", texto: "preço justo para todos", numero: 1 },
      { palavra_indice: i("prazo"), tipo: "item", texto: "prazo curto de entrega", numero: 2 },
      { palavra_indice: i("atendimento"), tipo: "item", texto: "garantia de dez anos", numero: 3 },
    ] }), palavras);
    expect(pedidosDoConteudo(r.conteudos, palavras).map((p) => `${p.modelo}:${p.valor}:${p.texto}`)).toEqual(["item:1:preço justo para todos", "item:2:prazo curto de entrega"]);
    expect(r.recusados[0].motivo).toBe("item_invalido");
  });
  it("rede de segurança por código: 'primeiro... segundo... terceiro...' acha os 3 itens", () => {
    const c = itensPorOrdinais(palavras);
    expect(c.map((x) => `${x.numero}:${x.texto}`)).toEqual(["1:preço justo para todos", "2:prazo curto de entrega", "3:atendimento direto no zap"]);
    expect(itensPorOrdinais(palavras.slice(0, 8))).toEqual([]); // um ordinal só não é enumeração
  });
  it("o elemento: numeral que conta, texto que desliza, fio que se desenha; sem painel de fundo; valida", () => {
    const e = { modelo: "item" as const, texto: "preço justo e prazo", valor: "2" };
    expect(validarElemento(e)).not.toBeNull();
    expect(validarElemento({ modelo: "item", texto: "sem número" })).toBeNull();
    expect(ajusteDoTexto(e)).toMatchObject({ fonte: 72, cabe: true });
    const r = elementoDeTela(7, e, { x: 120, y: 300, w: 840, h: 200 }, "vidro", 4, 3.2);
    expect(r.html).toContain("02");
    expect(r.html).toContain("preço justo e prazo");
    // v3: o numeral nasce com o número final (sem count-up) e o texto entra junto
    expect(r.tweens.join("\n")).not.toMatch(/Math\.round\(o\.v\)/);
    expect(r.tweens.join("\n")).toContain('"#it');
    expect(r.tweens.join("\n")).toContain("scaleX: 0");
    expect(promptDoConteudo({ palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000 })).toMatch(/ENUMERAÇÃO/);
  });
});

describe("alternar: elemento e imagem nunca ao mesmo tempo; a imagem entra depois do elemento", () => {
  const img = (ini: number, fim: number, p = 1): Insercao => ({ ini_ms: ini, fim_ms: fim, palavra_indice: p, palavra: "x", categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "ia", pedido: "x" }, cobertura: "tela_cheia", movimento: "zoom-lento" });
  const el = (ini: number, fim: number): ElementoNoVideo => ({ ini_ms: ini, fim_ms: fim, estilo: "vidro", elemento: { modelo: "palavra_chave", texto: "x" }, rect: { x: 100, y: 300, w: 700, h: 240 } });
  it("elemento já na tela: a imagem espera acabar (até 0,9 s) e depois entra", () => {
    const r = alternarElementosEImagens([img(5000, 7000)], [el(4800, 5600)], { duracaoFinalMs: 40_000 });
    expect(r.insercoes[0].ini_ms).toBe(5720);
    expect(tempoEmpilhadoMs(r.insercoes, [el(4800, 5600)])).toBe(0);
  });
  it("esperaria mais que 0,9 s: a imagem sai (nada de imagem tarde)", () => {
    const r = alternarElementosEImagens([img(5000, 8000)], [el(4800, 6500)], { duracaoFinalMs: 40_000 });
    expect(r.insercoes).toEqual([]);
    expect(r.descartadas[0].motivo).toBe("atrasaria_demais");
  });
  it("elemento entra no meio da imagem: a imagem termina antes dele; sem 1 s, sai", () => {
    expect(alternarElementosEImagens([img(5000, 8000)], [el(6600, 7600)], { duracaoFinalMs: 40_000 }).insercoes[0].fim_ms).toBe(6480);
    expect(alternarElementosEImagens([img(5000, 8000)], [el(5500, 7600)], { duracaoFinalMs: 40_000 }).insercoes).toEqual([]);
  });
  it("sem conflito, nada muda", () => {
    const r = alternarElementosEImagens([img(5000, 7000)], [el(8000, 9000)], { duracaoFinalMs: 40_000 });
    expect(r.insercoes).toEqual([img(5000, 7000)]);
  });
});

describe("auditoria de imagem genérica", () => {
  const quadro = Buffer.from("x");
  const visao = (r: unknown): LLM => ({ nome: "falso", gerar: async () => "", gerarComAnexos: async () => JSON.stringify(r) });
  it("robô, data center e aperto de mão já caem pelas regras", () => {
    for (const c of ["a glowing humanoid robot in a data center", "two hands in a handshake", "a light bulb over a desk"]) expect(coerenciaDaCena(c, "fala qualquer")).toMatch(/genérica/);
    expect(coerenciaDaCena("a wooden ballot box on a table", "a urna")).toBeNull();
  });
  it("a visão julga contra o substantivo exato: específica passa, genérica é recusada com o porquê", async () => {
    const ok = await auditarImagem({ llm: visao({ o_que_ve: "urna de votação", mostra: true, especifica: true, generica: false, motivo: "é a urna dita" }), quadro, literal: "urna", frase: "vota na urna" });
    expect(ok.aprovada).toBe(true);
    const ruim = await auditarImagem({ llm: visao({ o_que_ve: "escritório vazio", mostra: false, especifica: false, generica: true, motivo: "estoque de escritório" }), quadro, literal: "urna", frase: "vota na urna" });
    expect(ruim).toMatchObject({ aprovada: false, generica: true, motivo: "estoque de escritório" });
    expect((await auditarImagem({ llm: null, quadro, literal: "x", frase: "x" })).aprovada).toBe(false);
  });
});
