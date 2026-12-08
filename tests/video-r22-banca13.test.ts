// Rodada 22, banca 13: gancho forte conferido, jump cuts com zoom alternado, fotos de web aberta com crédito, substantivo abstrato fora do delta de imagens.
import { describe, expect, it } from "vitest";
import { lerGanchosFortes, MAX_CARACTERES_GANCHO_FORTE } from "@/lib/video/gancho-forte";
import { planoDeJumpCuts, rosto_com_zoom, zoomDosRostos } from "@/lib/video/jump-cuts";
import { fotosDoCommons, creditoDaFoto } from "@/lib/video/broll/commons-fotos";
import { lerDelta, cotaDeImagens } from "@/lib/video/broll/delta-imagens";
import type { PalavraFinal } from "@/lib/video/legenda";

const FALA = "Quando tá frio no país inteiro o protocolo da menopausa leve não vende nada e isso é interessante. A pessoa sente menos os efeitos, e se isso também acontece com você, tudo bem.";

describe("gancho forte: só fato da fala, grifo do próprio gancho, sem promessa de cura", () => {
  const json = (g: object[]) => JSON.stringify({ ganchos: g });
  it("aceita pergunta específica com grifo e fato copiado", () => {
    const r = lerGanchosFortes(json([{ tipo: "pergunta", texto: "Por que o protocolo da menopausa leve não vende no frio?", grifo: "não vende", fatos: ["não vende nada"], porque: "x" }]), FALA, "Eu percebi uma coisa");
    expect(r.ganchos).toHaveLength(1);
    expect(r.recusas).toHaveLength(0);
  });
  it("recusa fato novo, promessa de cura, grifo fora do gancho, tamanho e fato que a fala não tem", () => {
    const r = lerGanchosFortes(json([
      { tipo: "promessa", texto: "O protocolo cura a menopausa em 30 dias", grifo: "cura", fatos: ["não vende nada"] },
      { tipo: "pergunta", texto: "Por que o frio não vende?", grifo: "outra coisa", fatos: ["não vende nada"] },
      { tipo: "pergunta", texto: "Por que o frio não vende?", grifo: "não vende", fatos: ["frase que ninguém disse"] },
      { tipo: "contraste", texto: "x".repeat(MAX_CARACTERES_GANCHO_FORTE + 1), grifo: "x", fatos: ["não vende nada"] },
    ]), FALA, "atual");
    expect(r.ganchos).toHaveLength(0);
    expect(r.recusas.map((x) => x.motivo.split(":")[0])).toEqual(["promessa de cura, resultado garantido ou eliminação", "o grifo não é um trecho de 1 a 3 palavras seguidas do próprio gancho", "nenhum fato copiado da fala sustenta o gancho", `passou de ${MAX_CARACTERES_GANCHO_FORTE} caracteres`]);
  });
});

describe("jump cuts: zoom 1,0/1,15 alternado entre frases, no silêncio, nunca no meio de palavra", () => {
  // 40 s de fala: palavras de 300 ms, pausa de 250 ms a cada 8 palavras (fim de frase)
  const ps: PalavraFinal[] = [];
  let t = 500;
  for (let i = 0; i < 120; i++) { ps.push({ indice: i, texto: i % 8 === 7 ? "fim." : "palavra", ini_ms: t, fim_ms: t + 300 } as PalavraFinal); t += 300 + (i % 8 === 7 ? 250 : 20); }
  it("alterna trechos em zoom 1,15 (seco) e os cortes caem entre palavras, depois do gancho", () => {
    const s = planoDeJumpCuts(ps, { duracaoMs: t, fimGanchoMs: 3000 });
    expect(s.length).toBeGreaterThanOrEqual(3);
    for (const z of s) {
      expect(z).toMatchObject({ escala: 1.15, seco: true });
      expect(z.ini_ms).toBeGreaterThanOrEqual(3000);
      for (const limite of [z.ini_ms, z.fim_ms]) expect(ps.some((p) => limite > p.ini_ms && limite < p.fim_ms), `corte em ${limite} no meio de palavra`).toBe(false);
    }
    for (let k = 1; k < s.length; k++) expect(s[k].ini_ms).toBeGreaterThan(s[k - 1].fim_ms); // há um trecho normal entre dois em zoom
  });
  it("o rosto segue o zoom: o centro continua no centro e o tamanho cresce 15%", () => {
    const r = { rosto: { x: 440, y: 800, w: 200, h: 260 }, olhos: null, boca: null } as never;
    const z = rosto_com_zoom(r, 1.15) as { rosto: { x: number; w: number; h: number } };
    expect(z.rosto.w).toBeCloseTo(230, 0);
    expect(z.rosto.h).toBeCloseTo(299, 0);
    expect(z.rosto.x + z.rosto.w / 2).toBeCloseTo(540, 0);
    const lista = zoomDosRostos([{ t_ms: 4000, rostos: [r] }, { t_ms: 1000, rostos: [r] }] as never, [{ ini_ms: 3000, fim_ms: 6000, escala: 1.15, seco: true }]);
    expect((lista[0].rostos[0] as { rosto: { w: number } }).rosto.w).toBeCloseTo(230, 0);
    expect((lista[1].rostos[0] as { rosto: { w: number } }).rosto.w).toBe(200);
  });
});

describe("fotos do Commons: só licença aberta, nunca pessoa, com crédito", () => {
  const pagina = (id: number, titulo: string, lic: string, cats: string[] = [], w = 1200) => ({ pageid: id, title: `File:${titulo}.jpg`, categories: cats.map((c) => ({ title: `Category:${c}` })), imageinfo: [{ thumburl: `https://upload.wikimedia.org/x${id}.jpg`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${titulo}`, width: w, height: 900, mime: "image/jpeg", extmetadata: { LicenseShortName: { value: lic }, Artist: { value: "<a>Fulano</a>" } } }] });
  it("filtra licença fechada, pessoa e foto pequena; devolve autor e licença", async () => {
    const corpo = { query: { pages: { 1: pagina(1, "Rua vazia", "CC BY-SA 2.0"), 2: pagina(2, "Foto", "All rights reserved"), 3: pagina(3, "Retrato", "CC0", ["Portrait photographs"]), 4: pagina(4, "Pequena", "CC0", [], 300), 5: pagina(5, "Estante", "Public domain") } } };
    const fotos = await fotosDoCommons("shelf", async () => ({ status: 200, json: async () => corpo }));
    // banca 14 (Bruno): CC BY e CC BY-SA exigem crédito: descartadas; só CC0 e domínio público passam
    expect(fotos.map((f) => f.id)).toEqual(["commons:5"]);
    expect(creditoDaFoto(fotos[0])).toMatch(/^Foto: .* \/ Public domain$/);
  });
});

describe("delta de imagens da banca 13: substantivo abstrato não se filma e a cota é de 4 por minuto", () => {
  const ps: PalavraFinal[] = "Quando tá frio no país inteiro a cadeira nova chegou e a estante ficou cheia de livros bonitos agora".split(" ").map((texto, i) => ({ indice: i, texto, ini_ms: 4000 + i * 450, fim_ms: 4000 + i * 450 + 400 }) as PalavraFinal);
  it("recusa país e aceita cadeira", () => {
    const j = JSON.stringify({ imagens: [
      { palavra_indice: 5, substantivo: "país", fonte: "pixabay_clipe", consulta: "country map", cena: "A wide map of a country on a table, no text", duracao_s: 1.4 },
      { palavra_indice: 7, substantivo: "cadeira", fonte: "web_aberta", consulta: "wooden chair", cena: "A wooden chair in a bright room, no people, no text", duracao_s: 1.4 },
    ] });
    const r = lerDelta(j, ps, [], { fimGanchoMs: 3000, duracaoFinalMs: 40_000 });
    expect(r.delta.imagens.map((x) => x.substantivo)).toEqual(["cadeira"]);
    expect(r.delta.imagens[0].fonte).toBe("web_aberta");
    expect(r.recusas.map((x) => x.motivo)).toContain("substantivo_abstrato_nao_se_filma");
  });
  it("4 por minuto: 55 s pedem 4 e 41 s pedem 3", () => {
    expect(cotaDeImagens(55_000, 4).min).toBe(4);
    expect(cotaDeImagens(41_000, 4).min).toBe(3);
  });
});
