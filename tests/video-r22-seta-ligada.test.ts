// Rodada 22, banca 14: elementos que sobem de baixo e setas ligadas à pessoa sem cobrir o rosto.
import { describe, expect, it } from "vitest";
import { setaDoCartaoAoRosto, ligadoAoFalante } from "@/lib/video/broll/seta-ligada";
import { caixaJusta, intersecta, partesSagradas } from "@/lib/video/layout-rosto";
import { ENTRADA_PADRAO, elementoDeTela, validarElemento } from "@/lib/video/broll/elementos";
import type { RostoEmPixels } from "@/lib/video/rosto-quadros";
import type { PalavraFinal } from "@/lib/video/legenda";

const rosto = (x: number, y: number, w: number, h: number): RostoEmPixels => ({ rosto: { x, y, w, h }, olhos: { x: x + w * 0.1, y: y + h * 0.25, w: w * 0.8, h: h * 0.2 }, boca: { x: x + w * 0.25, y: y + h * 0.65, w: w * 0.5, h: h * 0.2 } }) as RostoEmPixels;

describe("seta ligada à pessoa", () => {
  const R = [rosto(340, 760, 400, 400)];
  it("desce do cartão que está acima da cabeça e para fora do rosto, sem encostar nele", () => {
    const cartao = { x: 220, y: 230, w: 640, h: 200 };
    const s = setaDoCartaoAoRosto(cartao, R)!;
    expect(s).not.toBeNull();
    expect(intersecta(s.rect, caixaJusta(R[0]))).toBe(false);
    for (const p of partesSagradas(R[0])) expect(intersecta(s.rect, p)).toBe(false);
    const c = s.elemento.curva!;
    expect(c.y2).toBeGreaterThan(c.y1); // aponta para baixo, para a pessoa
    expect(validarElemento(s.elemento)).not.toBeNull();
  });
  it("sem espaço (cartão colado no rosto) ou sem rosto: sem seta, nunca seta por cima do rosto", () => {
    expect(setaDoCartaoAoRosto({ x: 220, y: 560, w: 640, h: 200 }, R)).toBeNull();
    expect(setaDoCartaoAoRosto({ x: 220, y: 280, w: 640, h: 200 }, [])).toBeNull();
  });
  it("só liga ao falante quando a fala diz 'meu/minha/eu'", () => {
    const ps = "no meu negócio o protocolo leve vende".split(" ").map((t, i) => ({ indice: i, texto: t, ini_ms: i * 300, fim_ms: i * 300 + 280 }) as PalavraFinal);
    expect(ligadoAoFalante(ps, 3)).toBe(true);
    expect(ligadoAoFalante(ps.slice(3).map((p, i) => ({ ...p, indice: i })), 1)).toBe(false);
  });
});

describe("entrada padrão: sobe de baixo", () => {
  it("a entrada vem de baixo (y positivo) e a saída segue para cima", () => {
    expect(ENTRADA_PADRAO.de).toContain("y: 150");
    expect(ENTRADA_PADRAO.sai).toContain("y: -70");
    const r = elementoDeTela(1, { modelo: "palavra_chave", texto: "NUNCA" }, { x: 200, y: 400, w: 648, h: 240 }, "vidro", 1, 2);
    expect(r.tweens.join("\n")).toContain("y: 150");
    const sl = elementoDeTela(2, { modelo: "seta_ligada", curva: { w: 200, h: 300, x1: 100, y1: 40, x2: 100, y2: 260 } }, { x: 400, y: 500, w: 200, h: 300 }, "vidro", 1, 2);
    expect(sl.html).toContain("seta_ligada");
    expect(sl.html).not.toContain('stroke-width="0"');
    expect(sl.html).toContain('stroke-width="10"');
    expect(sl.tweens.join("\n")).toContain("strokeDashoffset");
  });
});

import { ajusteDoTexto, elementoVazio, limpaPontuacaoSolta } from "@/lib/video/broll/elementos";
import { lerMapaDeItens } from "@/lib/video/broll/lista-falada";
describe("v3: palavra nunca se parte, cartão nunca vazio, pontuação solta", () => {
  it("item com palavra longa usa a caixa toda e cabe; palavra maior que a caixa é recusada (nunca quebrada)", () => {
    expect(ajusteDoTexto({ modelo: "item", texto: "empreendedorismo", valor: "3" }).cabe).toBe(true);
    expect(ajusteDoTexto({ modelo: "item", texto: "oftalmologicamente", valor: "3" }).cabe).toBe(false);
    const h = elementoDeTela(5, { modelo: "item", texto: "empreendedorismo", valor: "3" }, { x: 188, y: 1000, w: 648, h: 200 }, "vidro", 1, 2).html;
    expect(h).toContain("longo");
    expect(h).toContain("empreendedorismo");
  });
  it("cartão sem texto nem imagem é bloqueado; pontuação solta sai", () => {
    expect(elementoVazio({ modelo: "entidade", texto: " - " })).toBe(true);
    expect(elementoVazio({ modelo: "entidade", texto: "GNT" })).toBe(false);
    expect(() => elementoDeTela(6, { modelo: "entidade", texto: "·" }, { x: 188, y: 300, w: 648, h: 300 }, "vidro", 1, 2)).toThrow();
    expect(limpaPontuacaoSolta("LinkedIn -")).toBe("LinkedIn");
    expect(limpaPontuacaoSolta("— MANDA SUA PERGUNTA ·")).toBe("MANDA SUA PERGUNTA");
    expect(elementoDeTela(7, { modelo: "entidade", texto: "LinkedIn -" }, { x: 188, y: 300, w: 648, h: 300 }, "vidro", 1, 2).html).not.toContain("LinkedIn -");
  });
  it("o mapa de itens: título longo (6 palavras) e índice errado por poucas palavras entram; ligação na frente sai", () => {
    const f = "tem esse que é do chinês tem diário de banana tem de empreendedorismo o velho de vestidor tem vamos convencer alguém em 90 segundos".split(" ").map((t, i) => ({ indice: i, texto: t, ini_ms: i * 300, fim_ms: i * 300 + 280 }) as PalavraFinal);
    const r = lerMapaDeItens(JSON.stringify({ itens: [{ indice: 5, texto: "chinês" }, { indice: 7, texto: "diário de banana" }, { indice: 10, texto: "de empreendedorismo" }, { indice: 12, texto: "o velho de vestidor" }, { indice: 19, texto: "vamos convencer alguém em 90 segundos" }] }), f);
    expect(r.itens.map((x) => x.texto)).toEqual(["chinês", "diário de banana", "empreendedorismo", "velho de vestidor", "vamos convencer alguém em 90 segundos"]);
    expect(f[r.itens[2].palavra_indice].texto).toBe("empreendedorismo");
  });
});

describe("v3: seta sem separação vertical não existe (nada de traço solto ao lado do cartão)", () => {
  it("cartão que se sobrepõe verticalmente à pessoa: sem seta", () => {
    expect(setaDoCartaoAoRosto({ x: 188, y: 390, w: 648, h: 300 }, [rosto(340, 560, 400, 400)])).toBeNull();
  });
});
