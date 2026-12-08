// Rodada 18 (Lente), Frente D, etapa 4: os mockups dos três estilos de B-roll. Os quadros saem do vídeo do próprio founder; aqui só o que é regra: a ordem fixa dos estilos, a frase
// de cada um (calculada dos números do estilo), os instantes dos três quadros e o manifesto que a tela de escolha lê (formato combinado com a Vitral).
import { describe, expect, it } from "vitest";
import { ESTILOS_BROLL, IDS_ESTILO_BROLL } from "@/lib/video/broll/plano";
import { altDosQuadros, fraseDoEstilo, instantesDosQuadros, manifestoDoEstilo, ORDEM_DOS_ESTILOS } from "@/lib/video/broll/mockup";

describe("a ordem fixa dos estilos", () => {
  it("é muitas, poucas e vídeo dentro do vídeo, como a tela mostra", () => {
    expect([...ORDEM_DOS_ESTILOS]).toEqual(["muitas", "poucas", "video-no-video"]);
    expect([...ORDEM_DOS_ESTILOS].sort()).toEqual([...IDS_ESTILO_BROLL].sort());
  });
});

describe("a frase de cada estilo", () => {
  it("diz de quantos em quantos segundos entra uma imagem, calculado dos números do estilo, e onde ela fica", () => {
    expect(fraseDoEstilo("muitas")).toBe("Uma imagem a cada 6 a 9 segundos, na tela toda.");
    expect(fraseDoEstilo("poucas")).toBe("Uma imagem a cada 13 a 20 segundos, na tela toda.");
    expect(fraseDoEstilo("video-no-video")).toBe("Uma imagem a cada 10 a 15 segundos, na metade de cima, e você continua aparecendo embaixo.");
  });

  it("nunca leva travessão nem palavra de preço", () => {
    for (const id of IDS_ESTILO_BROLL) {
      const f = fraseDoEstilo(id);
      expect(f).not.toMatch(/—|–/);
      expect(f).not.toMatch(/gr[aá]tis|free|gratuit/i);
    }
  });
});

describe("os instantes dos três quadros", () => {
  it("rosto um segundo antes da primeira imagem e o meio de duas imagens seguidas", () => {
    const q = instantesDosQuadros([{ ini_ms: 7400, fim_ms: 9900 }, { ini_ms: 11900, fim_ms: 14400 }, { ini_ms: 16400, fim_ms: 18900 }]);
    expect(q).toEqual({ rosto_ms: 6400, broll_ms: [8650, 13150] });
  });

  it("com uma imagem só, pega o começo e o fim dela (30% e 85%)", () => {
    const q = instantesDosQuadros([{ ini_ms: 17900, fim_ms: 20600 }]);
    expect(q?.rosto_ms).toBe(16900);
    expect(q?.broll_ms[0]).toBeCloseTo(17900 + 0.3 * 2700, 0);
    expect(q?.broll_ms[1]).toBeCloseTo(17900 + 0.85 * 2700, 0);
  });

  it("o quadro do rosto não fica antes de meio segundo e sem imagem não há mockup", () => {
    expect(instantesDosQuadros([{ ini_ms: 900, fim_ms: 2900 }])?.rosto_ms).toBe(500);
    expect(instantesDosQuadros([])).toBeNull();
  });

  it("as imagens saem em ordem de tempo, mesmo que o plano venha embaralhado", () => {
    const q = instantesDosQuadros([{ ini_ms: 16400, fim_ms: 18900 }, { ini_ms: 7400, fim_ms: 9900 }, { ini_ms: 11900, fim_ms: 14400 }]);
    expect(q?.rosto_ms).toBe(6400);
    expect(q?.broll_ms).toEqual([8650, 13150]);
  });
});

describe("o texto alternativo de cada quadro", () => {
  it("tem três, em português, sem travessão, e diz a cobertura do estilo", () => {
    const cheia = altDosQuadros("muitas");
    const meia = altDosQuadros("video-no-video");
    expect(cheia).toHaveLength(3);
    expect(meia).toHaveLength(3);
    expect(cheia[1]).toMatch(/tela toda/);
    expect(meia[1]).toMatch(/metade de cima/);
    for (const a of [...cheia, ...meia]) {
      expect(a).not.toMatch(/—|–/);
      expect(a.length).toBeGreaterThan(20);
    }
  });
});

describe("o manifesto que a tela lê", () => {
  it("leva id, rótulo, frase, imagens por minuto, cobertura e os três quadros com texto alternativo", () => {
    const m = manifestoDoEstilo("poucas", ["poucas-1.jpg", "poucas-2.jpg", "poucas-3.jpg"]);
    expect(m).toEqual({
      id: "poucas",
      rotulo: ESTILOS_BROLL.poucas.rotulo,
      frase: fraseDoEstilo("poucas"),
      imagens_por_minuto: { min: 3, max: 4.5 },
      cobertura: "tela_cheia",
      quadros: [
        { arquivo: "poucas-1.jpg", alt: altDosQuadros("poucas")[0] },
        { arquivo: "poucas-2.jpg", alt: altDosQuadros("poucas")[1] },
        { arquivo: "poucas-3.jpg", alt: altDosQuadros("poucas")[2] },
      ],
    });
  });

  it("o vídeo dentro do vídeo é meia tela", () => {
    expect(manifestoDoEstilo("video-no-video", ["a.jpg", "b.jpg", "c.jpg"]).cobertura).toBe("meia_tela");
  });

  it("recusa nome de arquivo com caminho (a tela só lê arquivos da pasta do mockup)", () => {
    expect(() => manifestoDoEstilo("muitas", ["../x.jpg", "b.jpg", "c.jpg"])).toThrow();
    expect(() => manifestoDoEstilo("muitas", ["a/b.jpg", "b.jpg", "c.jpg"])).toThrow();
  });
});
