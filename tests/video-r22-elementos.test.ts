// Rodada 22: biblioteca de elementos animados do HyperFrames (princípio 6 do Bruno), com a cor da marca e contraste garantido, e o caminho até o vídeo (transparência).
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cabeNoQuadro, contraste, cssDosElementos, elementoDeTela, esc, MODELOS_ELEMENTO, TAMANHO_DO_ELEMENTO, textoSobre, type ElementoDeTela } from "@/lib/video/broll/elementos";
import { argumentosRender, cadeiaDosElementos, composicaoDosElementos, lerTarefa, prepararBroll, type ElementoNoVideo, type TarefaMidia } from "@/lib/video/tarefa-midia";

const MARCA = { cor: "#FF4A1C", fonte: "Montserrat" };
const el = (ini_ms: number, fim_ms: number, elemento: ElementoDeTela, extra: Partial<ElementoNoVideo> = {}): ElementoNoVideo => ({ ini_ms, fim_ms, estilo: "marca", elemento, rect: { x: 120, y: 260, ...TAMANHO_DO_ELEMENTO[elemento.modelo] }, ...extra });

describe("contraste do texto sobre a cor da marca", () => {
  it("escolhe branco ou o tom escuro, o que passar de 4,5:1", () => {
    for (const cor of ["#FF4A1C", "#082737", "#7C3AED", "#fdb8a6", "#d7f25c", "#2f5d50", "#fc9648", "#591a25"]) {
      const t = textoSobre(cor);
      expect(contraste(t, cor), `${t} sobre ${cor}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(textoSobre("#FF4A1C")).toBe("#16130f"); // laranja do vozel.ai: branco só dá ~3,3
    expect(textoSobre("#082737")).toBe("#ffffff");
  });
  it("o CSS do estilo marca usa a cor da marca de fundo e o texto escolhido pelo contraste", () => {
    const css = cssDosElementos(MARCA);
    expect(css).toContain("#FF4A1C");
    expect(css).toMatch(/\.el\.marca \{[^}]*--fg: #16130f/);
    expect(cssDosElementos({ cor: "#082737", fonte: "Montserrat" })).toMatch(/\.el\.marca \{[^}]*--fg: #ffffff/);
  });
  it("sem cor roxa genérica em lugar nenhum do CSS quando a marca tem outra cor", () => {
    expect(cssDosElementos(MARCA)).not.toMatch(/7C3AED/i);
  });
});

describe("elementoDeTela", () => {
  it("há 21 modelos (12 até a banca 4, 3 da banca 5: riscado, tela cheia, cartão, a entidade da banca 8, o item numerado da banca 10 a trilha de 3 ícones da banca 12 e o numeral, os chips e o índice das receitas de lista), cada um com tamanho que cabe no quadro", () => {
    expect(MODELOS_ELEMENTO).toHaveLength(22);
    for (const m of MODELOS_ELEMENTO.filter((x) => x !== "tela_cheia")) expect(cabeNoQuadro({ x: 100, y: 240, ...TAMANHO_DO_ELEMENTO[m] })).toBe(true);
    expect(cabeNoQuadro({ x: 0, y: 0, ...TAMANHO_DO_ELEMENTO.tela_cheia })).toBe(true);
  });
  it("nasce visível (estado final) e a animação o traz; texto sempre escapado", () => {
    const r = elementoDeTela(0, { modelo: "comentarios", texto: "<img src=x onerror=alert(1)> & \"oi\"" }, { x: 100, y: 260, w: 840, h: 300 }, "marca", 2, 2.5);
    expect(r.html).not.toContain("<img");
    expect(r.html).toContain("&lt;img");
    expect(r.html).toContain("&amp;");
    expect(r.tweens[0]).toMatch(/fromTo\("#e0"/);
    expect(r.html).toMatch(/data-start="2"/);
  });
  it("o número sobe até o valor da fala (só dígitos), com a unidade; valor que não é número não anima", () => {
    const r = elementoDeTela(1, { modelo: "numero_sobe", valor: "30", unidade: "mil reais" }, { x: 120, y: 260, w: 760, h: 330 }, "marca", 1, 2.5);
    expect(r.tweens.join("\n")).toMatch(/v: 30/);
    expect(r.html).toContain("mil reais");
    const ruim = elementoDeTela(1, { modelo: "numero_sobe", valor: "30); alert(1" }, { x: 120, y: 260, w: 760, h: 330 }, "marca", 1, 2.5);
    expect(ruim.tweens.join("\n")).not.toMatch(/alert/);
  });
  it("num retângulo menor que o natural o elemento é reduzido por inteiro (nada transborda)", () => {
    const natural = TAMANHO_DO_ELEMENTO.comentarios;
    const r = elementoDeTela(0, { modelo: "comentarios", texto: "Mas como?" }, { x: 100, y: 240, w: Math.round(natural.w * 0.65), h: Math.round(natural.h * 0.65) }, "marca", 1, 2);
    expect(r.html).toMatch(/transform:scale\(0\.65\)/);
    expect(r.html).toContain(`width:${natural.w}px`);
    const cheio = elementoDeTela(0, { modelo: "comentarios", texto: "Mas como?" }, { x: 100, y: 240, ...natural }, "marca", 1, 2);
    expect(cheio.html).not.toMatch(/transform:scale/);
  });
  it("fora do quadro recusa", () => {
    expect(() => elementoDeTela(0, { modelo: "interrogacao" }, { x: 900, y: 1800, w: 300, h: 300 }, "marca", 0, 2)).toThrow();
  });
  it("esc() escapa o que importa", () => {
    expect(esc(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });
});

describe("composicaoDosElementos (HyperFrames com transparência)", () => {
  const r = composicaoDosElementos([el(4000, 6500, { modelo: "interrogacao" }, { rect: { x: 760, y: 700, w: 260, h: 260 } }), el(9000, 11500, { modelo: "comentarios", texto: "Mas como funciona?" })], MARCA);
  it("um depois do outro, sem os vãos, com as fatias dizendo onde cada um cai no vídeo final", () => {
    expect(r.duracao_ms).toBe(5000);
    expect(r.fatias).toEqual([
      { ini_ms: 4000, fim_ms: 6500, src_ini_ms: 0, cobertura: "tela_cheia" },
      { ini_ms: 9000, fim_ms: 11500, src_ini_ms: 2500, cobertura: "tela_cheia" },
    ]);
  });
  it("fundo transparente (nada de preto) e a fonte e a cor da marca", () => {
    expect(r.html).toMatch(/html, body \{[^}]*background: transparent/);
    expect(r.html).not.toMatch(/background: #000/);
    expect(r.html).toContain("#FF4A1C");
    expect(r.html).toMatch(/font-family: "Montserrat"/);
  });
  it("sem elemento ou sem marca, recusa", () => {
    expect(() => composicaoDosElementos([], MARCA)).toThrow();
  });
});

describe("cadeiaDosElementos e argumentosRender", () => {
  it("cada fatia é cortada do MOV, posta no instante dela e sobreposta com o alfa, em tela cheia (o elemento já está no lugar dele)", () => {
    const c = cadeiaDosElementos([{ ini_ms: 4000, fim_ms: 6500, src_ini_ms: 0, cobertura: "tela_cheia" }, { ini_ms: 9000, fim_ms: 11500, src_ini_ms: 2500, cobertura: "tela_cheia" }], 2, "vc", "vd");
    expect(c).toMatch(/\[2:v:0\]split=2/);
    expect(c).toMatch(/trim=start=2\.500:end=5\.000/);
    expect(c).toMatch(/\[vc\]\[x0\]overlay=0:0:format=auto:enable='between\(t,4\.000,6\.500\)'/);
    expect(c).toMatch(/\[vd\]/);
  });
  it("o render junta imagens e elementos nesta ordem: vídeo, imagens, elementos, legenda por cima", () => {
    const a = argumentosRender({
      entrada: "v.mp4", ass: "a.ass", fontes: "f", saida: "s.mp4", trechos: [{ ini_ms: 0, fim_ms: 20000 }], remoto: false,
      broll: { arquivo: "broll.mp4", fatias: [{ ini_ms: 7000, fim_ms: 9000, src_ini_ms: 0, cobertura: "tela_cheia" }], elementos: { arquivo: "el.mov", fatias: [{ ini_ms: 4000, fim_ms: 6500, src_ini_ms: 0, cobertura: "tela_cheia" }] } },
    });
    const j = a.join(" ");
    expect(j).toContain("broll.mp4");
    expect(j).toContain("el.mov");
    const fc = a[a.indexOf("-filter_complex") + 1];
    expect(fc.indexOf("[1:v:0]split")).toBeLessThan(fc.indexOf("[2:v:0]split"));
    expect(fc.indexOf("overlay=0:0")).toBeLessThan(fc.indexOf("ass="));
  });
  it("só elementos, sem imagens: o MOV é a segunda entrada", () => {
    const a = argumentosRender({ entrada: "v.mp4", ass: "a.ass", fontes: "f", saida: "s.mp4", trechos: [{ ini_ms: 0, fim_ms: 20000 }], remoto: false, broll: { arquivo: "", fatias: [], elementos: { arquivo: "el.mov", fatias: [{ ini_ms: 4000, fim_ms: 6500, src_ini_ms: 0, cobertura: "tela_cheia" }] } } });
    expect(a[a.indexOf("-filter_complex") + 1]).toMatch(/\[1:v:0\]split=1/);
  });
});

describe("lerTarefa com elementos", () => {
  const tarefa = (broll: unknown): unknown => ({
    id: "t1", tipo: "render", video_id: "v1", ticket: "tk", entrada: "https://conta.r2.cloudflarestorage.com/o.mp4", retorno: "https://vozel.ai/api/render/pronto",
    render: { trechos: [{ ini_ms: 0, fim_ms: 30_000 }], ass: "x", saida_mp4: "https://conta.r2.cloudflarestorage.com/f.mp4", capa: null, broll },
  });
  const bom = { marca: MARCA, insercoes: [], elementos: [el(4000, 6500, { modelo: "interrogacao" }, { rect: { x: 760, y: 700, w: 260, h: 260 } })] };
  it("aceita só elementos (sem imagens) com a marca", () => {
    const t = lerTarefa(tarefa(bom)) as TarefaMidia;
    expect(t.render?.broll?.elementos).toHaveLength(1);
  });
  it.each([
    ["sem marca", { ...bom, marca: undefined }],
    ["modelo inventado", { ...bom, elementos: [el(4000, 6500, { modelo: "video" as never })] }],
    ["estilo inventado", { ...bom, elementos: [el(4000, 6500, { modelo: "interrogacao" }, { estilo: "neon" as never })] }],
    ["fora do quadro", { ...bom, elementos: [el(4000, 6500, { modelo: "interrogacao" }, { rect: { x: 1000, y: 100, w: 300, h: 300 } })] }],
    ["texto com controle", { ...bom, elementos: [el(4000, 6500, { modelo: "busca", texto: "a\u0000b" })] }],
    ["texto enorme", { ...bom, elementos: [el(4000, 6500, { modelo: "busca", texto: "x".repeat(100) })] }],
    ["ícone inventado", { ...bom, elementos: [el(4000, 6500, { modelo: "icone", icone: "bomba" as never })] }],
    ["sobrepostos no tempo", { ...bom, elementos: [el(4000, 6500, { modelo: "interrogacao" }), el(6000, 8000, { modelo: "check" })] }],
    ["nada de imagem nem de elemento", { marca: MARCA, insercoes: [] }],
  ])("recusa: %s", (_n, broll) => {
    expect(lerTarefa(tarefa(broll))).toBeNull();
  });
});

describe("prepararBroll só com elementos", () => {
  it("renderiza o MOV com transparência pelo HyperFrames e devolve as fatias dos elementos, sem imagens", async () => {
    const pasta = mkdtempSync(path.join(os.tmpdir(), "r22-el-"));
    const gsap = path.join(pasta, "gsap.min.js");
    writeFileSync(gsap, "/* gsap */");
    const chamadas: { dir: string; saida: string }[] = [];
    const r = await prepararBroll({ marca: MARCA, insercoes: [], elementos: [el(4000, 6500, { modelo: "interrogacao" }, { rect: { x: 760, y: 700, w: 260, h: 260 } })] }, pasta, { fontes: pasta, gsap, hyperframes: ["hf"] } as never, {
      renderizar: async (dir, saida) => { chamadas.push({ dir, saida }); writeFileSync(saida, "mov"); return true; },
    });
    expect(r?.fatias).toEqual([]);
    expect(r?.elementos?.fatias).toHaveLength(1);
    expect(r?.elementos?.arquivo).toMatch(/elementos\.mov$/);
    expect(chamadas).toHaveLength(1);
  });
});
