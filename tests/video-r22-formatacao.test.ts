// Rodada 22, banca 6: fonte, tamanho, contraste e área segura conferidos por código.
import { describe, expect, it } from "vitest";
import { conferirFormatacao, FONTE_MINIMA } from "@/lib/video/broll/formatacao";

const MARCA = { cor: "#FF4A1C", fonte: "Bricolage Grotesque" };
describe("conferirFormatacao", () => {
  it("elemento no tamanho natural, dentro da área segura e com contraste passa", () => {
    const r = conferirFormatacao({ modelo: "comentarios", texto: "Mas como evitar isso?" }, { x: 80, y: 280, w: 840, h: 300 }, "vidro", MARCA);
    expect(r.ok).toBe(true);
    expect(r.fonte_px).toBe(46);
  });
  it("fora da área segura (topo da interface do Reels, direita dos ícones) reprova", () => {
    expect(conferirFormatacao({ modelo: "comentarios", texto: "Como?" }, { x: 120, y: 100, w: 840, h: 300 }, "app", MARCA).motivos).toContain("fora_da_area_segura");
    expect(conferirFormatacao({ modelo: "comentarios", texto: "Como?" }, { x: 300, y: 300, w: 840, h: 300 }, "app", MARCA).motivos).toContain("fora_da_area_segura");
  });
  it("encolhido demais (escala < 0,6) ou fonte efetiva pequena reprova; destaque exige mais que texto", () => {
    const peq = conferirFormatacao({ modelo: "lista", itens: ["a", "b"] }, { x: 100, y: 300, w: 400, h: 200 }, "app", MARCA);
    expect(peq.ok).toBe(false);
    expect(peq.motivos.some((m) => m.startsWith("escala_"))).toBe(true);
    const k65 = conferirFormatacao({ modelo: "palavra_chave", texto: "recepcionista" }, { x: 100, y: 300, w: Math.round(760 * 0.65), h: 156 }, "app", MARCA);
    expect(k65.motivos.some((m) => m.endsWith("px_pequena"))).toBe(true); // banca 11: mínimo de 60 px (era 96); palavra longa a 65% fica em ~41 px: pequena demais
    const k80 = conferirFormatacao({ modelo: "palavra_chave", texto: "crescer" }, { x: 100, y: 300, w: Math.round(760 * 0.85), h: 204 }, "app", MARCA);
    expect(k80.fonte_px).toBeGreaterThanOrEqual(FONTE_MINIMA.destaque);
  });
  it("texto com mais de 8 palavras reprova", () => {
    const r = conferirFormatacao({ modelo: "comentarios", texto: "uma duas tres quatro cinco seis sete oito nove?" }, { x: 80, y: 280, w: 840, h: 300 }, "app", MARCA);
    expect(r.motivos.some((m) => m.endsWith("_palavras"))).toBe(true);
  });
  it("a cor da marca clara demais cai no tom escuro (contraste do destaque garantido), e cor chapada exige texto legível", () => {
    expect(conferirFormatacao({ modelo: "palavra_chave", texto: "preço" }, { x: 100, y: 300, w: 760, h: 240 }, "app", { cor: "#FFFF66", fonte: "Inter" }).ok).toBe(true);
    expect(conferirFormatacao({ modelo: "palavra_chave", texto: "preço" }, { x: 100, y: 300, w: 760, h: 240 }, "marca", { cor: "#777777", fonte: "Inter" }).motivos).toContain("contraste_do_texto_baixo");
  });
});
