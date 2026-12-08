import { describe, expect, it } from "vitest";
import { ESTILOS_LEGENDA, RENDER, type EdicaoVideo, type Transcricao } from "@/lib/video/contrato";
import { blocosDaLegenda, corAss, legendaAss, palavrasFinais, paraTempoFinal, tempoAss, textoAss } from "@/lib/video/legenda";
import { blocoCabe, contraste, corDaFalada, larguraEstimada, luminancia, posicoesPx, VISUAL_LEGENDA } from "@/lib/video/estilos-legenda";

const t: Transcricao = {
  provedor: "whisper-1",
  idioma: "pt",
  texto: "",
  palavras: [
    { texto: "Oi", ini_ms: 0, fim_ms: 300 },
    { texto: "Três", ini_ms: 2000, fim_ms: 2300 },
    { texto: "erros", ini_ms: 2400, fim_ms: 2700 },
    { texto: "que", ini_ms: 2800, fim_ms: 2900 },
    { texto: "quebram", ini_ms: 3000, fim_ms: 3400 },
    { texto: "clínica.", ini_ms: 3500, fim_ms: 4000 },
    { texto: "O", ini_ms: 6000, fim_ms: 6100 },
    { texto: "primeiro", ini_ms: 6200, fim_ms: 6600 },
  ],
};

const edicao = (extra: Partial<EdicaoVideo> = {}, legenda: Partial<EdicaoVideo["legenda"]> = {}): EdicaoVideo => ({
  versao: 1,
  trechos: [
    { ini_ms: 1900, fim_ms: 4200 },
    { ini_ms: 5900, fim_ms: 7000 },
  ],
  gancho_tela: { texto: "3 erros que quebram clínica", ini_ms: 0, fim_ms: 3000 },
  legenda: { estilo: "destaque", cor_destaque: "#FFD43B", fonte: "Sora", palavras_por_bloco: 3, correcoes: [], ...legenda },
  duracao_alvo_s: 45,
  capa: { quadro_ms: 2400, texto: "" },
  aparar: { inicio_ms: 0, fim_ms: 7000 },
  ...extra,
});

describe("tempo no vídeo final", () => {
  it("desconta os cortes e devolve null no que saiu", () => {
    const tr = [{ ini_ms: 1900, fim_ms: 4200 }, { ini_ms: 5900, fim_ms: 7000 }];
    expect(paraTempoFinal(2000, tr)).toBe(100);
    expect(paraTempoFinal(6000, tr)).toBe(2400);
    expect(paraTempoFinal(5000, tr)).toBeNull();
  });
  it("a palavra entra pelo meio (como a prévia): meio no corte, sai", () => {
    const ps = palavrasFinais(edicao({ trechos: [{ ini_ms: 2000, fim_ms: 2600 }] , aparar: { inicio_ms: 0, fim_ms: 7000 } }), t);
    expect(ps.map((p) => p.texto)).toEqual(["Três", "erros"]);
    expect(ps[1]).toMatchObject({ ini_ms: 400, fim_ms: 600 });
  });
  it("palavras finais: cortadas saem, correções valem, apagar some", () => {
    const ps = palavrasFinais(edicao({}, { correcoes: [{ indice: 2, texto: "erros!" }, { indice: 3, texto: "" }] }), t);
    expect(ps.map((p) => p.texto)).toEqual(["Três", "erros!", "quebram", "clínica.", "O", "primeiro"]);
    expect(ps[0]).toMatchObject({ indice: 1, ini_ms: 100, fim_ms: 400 });
    expect(ps[4]).toMatchObject({ ini_ms: 2400, fim_ms: 2500 });
  });
  it("palavra esticada com boa parte no vídeo fica na legenda (corte no silêncio real, banca de vídeos 2: 'Eu')", () => {
    const tt: Transcricao = { provedor: "whisper-1", idioma: "pt", texto: "você? Eu percebi", palavras: [
      { texto: "você?", ini_ms: 3980, fim_ms: 4960 },
      { texto: "Eu", ini_ms: 6240, fim_ms: 6760 },
      { texto: "percebi", ini_ms: 6760, fim_ms: 7020 },
    ] };
    const e = edicao({ trechos: [{ ini_ms: 0, fim_ms: 4680 }, { ini_ms: 6505, fim_ms: 8000 }], aparar: { inicio_ms: 0, fim_ms: 8000 } });
    expect(palavrasFinais(e, tt).map((p) => p.texto)).toEqual(["você?", "Eu", "percebi"]);
    // Pedaço pequeno de palavra que saiu não volta.
    const e2 = edicao({ trechos: [{ ini_ms: 0, fim_ms: 4680 }, { ini_ms: 6700, fim_ms: 8000 }], aparar: { inicio_ms: 0, fim_ms: 8000 } });
    expect(palavrasFinais(e2, tt).map((p) => p.texto)).toEqual(["você?", "percebi"]);
  });
  it("aparar vale por cima dos trechos", () => {
    const ps = palavrasFinais(edicao({ aparar: { inicio_ms: 2350, fim_ms: 7000 } }), t);
    expect(ps[0].texto).toBe("erros");
    expect(ps[0].ini_ms).toBe(50);
  });
});

describe("blocos", () => {
  const ps = palavrasFinais(edicao(), t);
  it("destaque: até 3 palavras, fecha no ponto final, segura 300 ms sem invadir o próximo", () => {
    const b = blocosDaLegenda(ps, "destaque", 3);
    expect(b.map((x) => x.palavras.map((p) => p.texto).join(" "))).toEqual(["Três erros que", "quebram clínica.", "O primeiro"]);
    expect(b[0].fim_ms).toBe(b[1].ini_ms);
    expect(b[1].fim_ms).toBe(2100 + 300);
  });
  it("frase: a frase inteira", () => {
    expect(blocosDaLegenda(ps, "frase", 3)[0].palavras.map((p) => p.texto).join(" ")).toBe("Três erros que quebram clínica.");
  });
});

describe("tabela única de estilos", () => {
  it("palavra falada legível: marca escura clareada sobre contorno, marca clara escurecida na caixa branca", () => {
    expect(luminancia(corDaFalada("#0B1F4B", "destaque"))).toBeGreaterThanOrEqual(0.2);
    // Roxo continua roxo vivo (não lilás lavado) e marca preta vira o amarelo padrão, não cinza.
    expect(corDaFalada("#7C3AED", "destaque")).toBe("#935CF2");
    expect(corDaFalada("#111111", "destaque")).toBe("#FFD43B");
    expect(corDaFalada("#FFD43B", "destaque")).toBe("#FFD43B");
    expect(contraste(corDaFalada("#FFD43B", "caixa"), "#FFFFFF")).toBeGreaterThanOrEqual(3);
    expect(corAss("#FFD43B")).toBe("&H003BD4FF");
    expect(corAss("#000000", 128)).toBe("&H80000000");
  });
  it("posições em px pela área segura (as mesmas % da prévia)", () => {
    const p = posicoesPx();
    expect(p.legendaBase("destaque")).toBe(RENDER.area_segura.base + Math.round(0.09 * RENDER.altura));
    expect(p.legendaBase("discreta")).toBe(RENDER.area_segura.base + Math.round(0.015 * RENDER.altura));
    expect(p.ganchoTopo).toBe(RENDER.area_segura.topo + Math.round(0.05 * RENDER.altura));
  });
});

describe("legendaAss", () => {
  it("tem o cabeçalho 1080x1920, os dois estilos dentro da área segura e o gancho de 0 a 3 s", () => {
    const ass = legendaAss(edicao(), t);
    expect(ass).toContain(`PlayResX: ${RENDER.largura}`);
    expect(ass).toContain(`PlayResY: ${RENDER.altura}`);
    const estilos = ass.split("\n").filter((l) => l.startsWith("Style: "));
    expect(estilos).toHaveLength(2);
    for (const e of estilos) {
      const c = e.split(",");
      expect(c[1]).toBe("Sora");
      // MarginL, MarginR, MarginV: nunca menos que a área segura.
      expect(Number(c[19])).toBeGreaterThanOrEqual(RENDER.area_segura.esquerda);
      expect(Number(c[20])).toBeGreaterThanOrEqual(RENDER.area_segura.direita);
      const alinhamento = Number(c[18]);
      expect(Number(c[21])).toBeGreaterThanOrEqual(alinhamento === 8 ? RENDER.area_segura.topo : RENDER.area_segura.base);
    }
    expect(ass).toContain("Dialogue: 1,0:00:00.00,0:00:03.00,Gancho,,0,0,0,,{\\fad(0,150)}3 erros que quebram clínica");
  });
  it("destaque: um evento por palavra, com a palavra falada na cor da marca", () => {
    const eventos = legendaAss(edicao(), t).split("\n").filter((l) => l.startsWith("Dialogue: 0"));
    expect(eventos).toHaveLength(7);
    expect(eventos[0]).toBe("Dialogue: 0,0:00:00.10,0:00:00.50,Legenda,,0,0,0,,{\\1c&H003BD4FF}Três{\\r} erros que");
  });
  it("os 5 estilos saem com eventos, e o salta tem escala", () => {
    for (const estilo of ESTILOS_LEGENDA) {
      const ass = legendaAss(edicao({}, { estilo }), t);
      expect(ass.split("\n").filter((l) => l.startsWith("Dialogue: 0")).length).toBeGreaterThan(0);
    }
    const salta = legendaAss(edicao({}, { estilo: "salta" }), t);
    expect(salta).toContain("{\\1c&H003BD4FF\\t(0,160,\\fscx122\\fscy122)}Três{\\r} {\\alpha&H73&}erros{\\r} {\\alpha&H73&}que{\\r}");
    // Caixa branca (BorderStyle 3), texto escuro, tamanho da tabela em px.
    expect(legendaAss(edicao({}, { estilo: "caixa" }), t)).toContain(`Style: Legenda,Sora,${Math.round(VISUAL_LEGENDA.caixa.tamanho * 10.8)},&H000F1316,&H000000FF,&H00FFFFFF,&H00FFFFFF,-1,0,0,0,100,100,0,0,3,15,0,2,`);
  });
  it("sem gancho escrito, sem evento de gancho", () => {
    expect(legendaAss(edicao({ gancho_tela: { texto: "", ini_ms: 0, fim_ms: 3000 } }), t)).not.toContain(",Gancho,,");
    // Modelo de sugestão com lacuna ainda por preencher nunca vai para o vídeo.
    expect(legendaAss(edicao({ gancho_tela: { texto: "O erro que [público] mais comete", ini_ms: 0, fim_ms: 3000 } }), t)).not.toContain(",Gancho,,");
  });
  it("texto seguro e tempo no formato do ASS", () => {
    expect(textoAss("a {b} \\N c\nd")).toBe("a (b) /N c d");
    expect(tempoAss(3_723_456)).toBe("1:02:03.46");
  });
});

describe("sem legenda empilhada", () => {
  it("nenhum par de eventos da legenda se sobrepõe no tempo, nem com palavra de duração zero do whisper", () => {
    const tz: Transcricao = {
      provedor: "whisper-1", idioma: "pt", texto: "",
      palavras: [
        { texto: "A", ini_ms: 16880, fim_ms: 17340 }, { texto: "gente", ini_ms: 17340, fim_ms: 17340 },
        { texto: "perdeu", ini_ms: 17340, fim_ms: 18020 }, { texto: "dinheiro", ini_ms: 18020, fim_ms: 18400 },
        { texto: "com", ini_ms: 18400, fim_ms: 18400 }, { texto: "isso.", ini_ms: 18400, fim_ms: 18900 },
        { texto: "Primeiro,", ini_ms: 19000, fim_ms: 19000 }, { texto: "escreva", ini_ms: 19000, fim_ms: 19500 },
      ],
    };
    for (const estilo of ESTILOS_LEGENDA) {
      const e = edicao({ trechos: [{ ini_ms: 16000, fim_ms: 20000 }], aparar: { inicio_ms: 0, fim_ms: 20000 } }, { estilo });
      const cs = (s: string) => { const [h, m, x] = s.split(":"); return Math.round((+h * 3600 + +m * 60 + +x) * 100); };
      const ev = legendaAss(e, tz).split("\n").filter((l) => l.startsWith("Dialogue: 0")).map((l) => l.split(",")).map((c) => [cs(c[1]), cs(c[2])]);
      for (let i = 1; i < ev.length; i++) expect(ev[i][0]).toBeGreaterThanOrEqual(ev[i - 1][1]);
      for (const [a, b] of ev) expect(b).toBeGreaterThan(a);
    }
  });
});

describe("tamanho 8,5% e largura segura", () => {
  const pf = (textos: string[]) => textos.map((texto, i) => ({ indice: i, texto, ini_ms: i * 300, fim_ms: i * 300 + 250 }));
  it("legenda a 8,5% da largura (a discreta continua pequena)", () => {
    for (const e of ["destaque", "frase", "caixa", "salta"] as const) expect(VISUAL_LEGENDA[e].tamanho).toBe(8.5);
    expect(VISUAL_LEGENDA.discreta.tamanho).toBeLessThan(5);
  });
  it("salta: 3 palavras curtas numa linha; 3 longas viram 2", () => {
    expect(blocosDaLegenda(pf(["o", "que", "faz"]), "salta", 3)[0].palavras).toHaveLength(3);
    const longas = blocosDaLegenda(pf(["contabilidade", "tributária", "empresarial"]), "salta", 3);
    expect(longas[0].palavras.length).toBeLessThanOrEqual(2);
    for (const b of longas) expect(blocoCabe(b.palavras.map((p) => p.texto), "salta") || b.palavras.length === 1).toBe(true);
  });
  it("nenhum bloco passa da largura segura nos 5 estilos", () => {
    const frase = pf("Quem abre clínica sem processo documentado perde dinheiro todos os meses sem perceber nada disso".split(" "));
    for (const e of ESTILOS_LEGENDA) for (const b of blocosDaLegenda(frase, e, 4)) expect(b.palavras.length === 1 || blocoCabe(b.palavras.map((p) => p.texto), e)).toBe(true);
    expect(larguraEstimada("MMM", 10)).toBeGreaterThan(larguraEstimada("iii", 10));
  });
});
