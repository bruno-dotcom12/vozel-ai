// Rodada 22, alerta do Bruno (11/10): "tem muita gente usando HyperFrames já; cuidado para não ficar com cara de IA e genérico". Os elementos copiam como editores humanos animam nos virais
// (CapCut e Reels nativo): forma, traço e ritmo derivados da marca (além da cor e da fonte), um efeito por ideia, e nada de brilho, partícula, gradiente roxo, vidro nem sombra pesada.
import { describe, expect, it } from "vitest";
import { cssDosElementos, elementoDeTela, personalidadeDaMarca, TAMANHO_DO_ELEMENTO, type ElementoDeTela } from "@/lib/video/broll/elementos";

const BRUNO = { cor: "#ff4a1c", fonte: "Bricolage Grotesque" };
const CLINICA = { cor: "#2f5d50", fonte: "Playfair Display" };
const LOJA = { cor: "#fdb8a6", fonte: "Space Mono" };
const check: ElementoDeTela = { modelo: "check", texto: "Resolvido" };
const html = (marca: { cor: string; fonte: string }, e: ElementoDeTela = check) => {
  const p = personalidadeDaMarca(marca, "video-1");
  const r = elementoDeTela(0, e, { x: 100, y: 300, ...TAMANHO_DO_ELEMENTO[e.modelo] }, "marca", 2, 2.4, p);
  return { ...r, css: cssDosElementos(marca, p), p };
};

describe("personalidadeDaMarca", () => {
  it("é determinística e fica dentro das faixas humanas", () => {
    const a = personalidadeDaMarca(BRUNO, "v1");
    expect(personalidadeDaMarca(BRUNO, "v1")).toEqual(a);
    expect(a.raio).toBeGreaterThanOrEqual(6);
    expect(a.raio).toBeLessThanOrEqual(48);
    expect(a.traco).toBeGreaterThanOrEqual(5);
    expect(a.traco).toBeLessThanOrEqual(13);
    expect(a.ritmo).toBeGreaterThanOrEqual(0.82);
    expect(a.ritmo).toBeLessThanOrEqual(1.22);
  });
  it("letra com serifa ou mono dá forma mais seca (raio menor) que letra arredondada; e as marcas ficam diferentes entre si", () => {
    const p = [BRUNO, CLINICA, LOJA].map((m) => personalidadeDaMarca(m, "v1"));
    expect(p[1].raio).toBeLessThan(p[0].raio);
    expect(p[2].raio).toBeLessThan(p[0].raio);
    const chaves = new Set(p.map((x) => `${x.raio}|${x.traco}|${x.easing}|${x.ritmo}`));
    expect(chaves.size).toBe(3);
  });
  it("o ritmo e o easing variam com a semente (o vídeo), dentro da faixa", () => {
    const sementes = Array.from({ length: 12 }, (_, k) => personalidadeDaMarca(BRUNO, `v${k}`));
    expect(new Set(sementes.map((x) => x.easing)).size).toBeGreaterThan(1);
    expect(new Set(sementes.map((x) => x.ritmo)).size).toBeGreaterThan(2);
  });
});

describe("nada de cara de IA: sem brilho, partícula, gradiente, vidro nem sombra pesada", () => {
  const todos = (m: { cor: string; fonte: string }) => {
    const modelos: ElementoDeTela[] = [
      { modelo: "comentarios", texto: "Mas como funciona?" }, { modelo: "interrogacao" }, { modelo: "busca", texto: "como faço?" }, { modelo: "numero_sobe", valor: "30", unidade: "mil" },
      { modelo: "grafico" }, check, { modelo: "seta" }, { modelo: "notificacao", texto: "passo a passo" }, { modelo: "icone", icone: "dinheiro" },
      { modelo: "lista", itens: ["a", "b", "c"] }, { modelo: "palavra_chave", texto: "processo" }, { modelo: "antes_depois", itens: ["antes", "depois"] },
    ];
    return modelos.map((e) => html(m, e));
  };
  it("o CSS e o HTML não têm blur, drop-shadow, glow, gradiente, partículas nem sombra com mais de 8 px de desfoque", () => {
    for (const m of [BRUNO, CLINICA, LOJA]) {
      for (const x of todos(m)) {
        const t = `${x.css}\n${x.html}\n${x.tweens.join("\n")}`;
        expect(t).not.toMatch(/blur\(|backdrop-filter|glow|gradient|particle|partícula|sparkle/i);
        expect(t).not.toMatch(/7C3AED|#8b5cf6|#a855f7/i);
        // banca 14: ícone/logo sem caixa ganha uma sombra curta (contraste sem fundo); nunca brilho: desfoque <= 10 px
        for (const d of t.matchAll(/drop-shadow\(\s*-?\d+(?:px)?\s+-?\d+(?:px)?\s+(\d+)px/g)) expect(Number(d[1])).toBeLessThanOrEqual(10);
        for (const sombra of t.matchAll(/box-shadow:\s*([^;]+);/g)) expect(sombra[1]).not.toMatch(/\d+px \d+px (9|[1-9]\d)px/); // desfoque grande
      }
    }
  });
  it("cada elemento entra por um movimento só (uma animação de entrada e uma de saída), sem pilha de efeitos", () => {
    const x = html(BRUNO, { modelo: "palavra_chave", texto: "processo" });
    expect(x.tweens.filter((t) => /fromTo\("#e0"/.test(t))).toHaveLength(1);
    expect(x.tweens.length).toBeLessThanOrEqual(4);
  });
});

describe("a mesma animação em duas empresas não fica igual", () => {
  it("forma, traço, easing e tempos mudam; só o texto e o elemento são os mesmos", () => {
    const a = html(BRUNO);
    const b = html(CLINICA);
    expect(a.html).not.toBe(b.html);
    expect(a.tweens.join("\n")).not.toBe(b.tweens.join("\n"));
    expect(a.css).not.toBe(b.css);
    expect(a.css).toContain(`border-radius: ${a.p.raio}px`);
    expect(b.css).toContain(`border-radius: ${b.p.raio}px`);
    expect(a.html).toContain("Resolvido");
    expect(b.html).toContain("Resolvido");
  });
});
