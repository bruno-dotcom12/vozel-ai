// R15C, antes do deploy (Bruno, 06/10; docs/rodada-15c/pedido-pessoas.md): pessoas na foto. A gente anônima com o rosto
// natural entra no plano, no prompt e na conferência; o founder só pela foto real; cliente real, pose de estúdio e cara
// forte de IA ficam de fora.
import { describe, expect, it } from "vitest";
import { GENTE_EN, genteDaPreferencia, pessoaRealNaCena, poseDeEstudio } from "@/lib/imagem/cena";
import { cenaDoSlide, genteDoPost, planoSemDna } from "@/lib/imagem/dna";
import { direcaoPorRegra, genteDaCapa, montarPromptDirecao, montarPromptImagem, problemasDaCena, type EntradaImagem } from "@/lib/imagem/direcao";
import { SISTEMA_CONFERIR_COM_GENTE, recusaVale } from "@/lib/imagem/conferir";
import { DEMOS } from "@/lib/engine/demo";

const entrada = (preferencia?: string): EntradaImagem => ({
  post: { id: "p", gancho: "Cliente devendo três meses e você ainda pede desculpa", slides: [{ titulo: "Cliente devendo três meses", texto: "" }], formato: "carrossel", rede_principal: "instagram", template: "capa-gancho" },
  brand: { nome: "Cobra Fácil", dominio: "cobrafacil.com.br", paleta: DEMOS[0].brand.paleta },
  contexto: { nicho: "fintech" },
  ...(preferencia ? { gente: { preferencia } } : {}),
});

describe("quem aparece", () => {
  it("automático e 'pessoas': gente anônima; 'eu': sem rosto (o rosto é do founder, só foto real); 'objetos': ninguém", () => {
    expect(genteDaPreferencia(undefined)).toBe("generica");
    expect(genteDaPreferencia("automatico")).toBe("generica");
    expect(genteDaPreferencia("pessoas")).toBe("generica");
    expect(genteDaPreferencia("eu")).toBe("sem-rosto");
    expect(genteDaPreferencia("objetos")).toBe("nenhuma");
    // Post de caso (cliente real): sem rosto.
    expect(genteDoPost({ tipo_pauta: "caso" }, "automatico")).toBe("sem-rosto");
    expect(genteDoPost({ tipo_pauta: "opiniao" }, "automatico")).toBe("generica");
  });

  it("o prompt da gente anônima pede rosto natural, pego no meio da ação, nunca posando; nunca criança nem gente real", () => {
    expect(GENTE_EN.generica).toMatch(/natural face/);
    expect(GENTE_EN.generica).toMatch(/in profile, in motion, from behind, partly in the frame, or facing the camera only when the moment calls for it/);
    expect(GENTE_EN.generica).toMatch(/never posing for the camera, never a studio portrait or stock-photo look/);
    expect(GENTE_EN.generica).toMatch(/must not resemble any real or famous person/);
    expect(GENTE_EN.generica).toMatch(/Never a child/);
  });
});

describe("a cena", () => {
  it("pessoa real e pose de estúdio são achadas; gente comum, não", () => {
    expect(pessoaRealNaCena("the founder smiling at his desk")).toEqual(["founder"]);
    expect(pessoaRealNaCena("a woman who looks like a famous singer")).toEqual(["famous singer"]);
    expect(pessoaRealNaCena("a shop owner in his fifties at the counter")).toEqual([]);
    expect(pessoaRealNaCena("a man resembling the CEO")).toEqual(["resembling", "ceo"]);
    expect(poseDeEstudio("a woman posing for the camera with a perfect smile")).toEqual(["posing for the camera", "perfect smile"]);
    expect(poseDeEstudio("a shop owner in his fifties leaning on the counter, mid-sentence")).toEqual([]);
  });

  it("a cena do escritor com gente de frente vai direto na lâmina de gente anônima; com o founder ou pose, vai para a direção", () => {
    const comCena = (c: string) => ({ slides: [{ titulo: "", texto: "", cena: c }] });
    const frente = "Candid phone photo: a shop owner in his fifties leaning on the counter of an auto repair shop, looking at an unpaid order. Light: dusk.";
    expect(cenaDoSlide(comCena(frente), 0, "generica")).not.toBeNull();
    expect(cenaDoSlide(comCena(frente), 0, "sem-rosto")).toBeNull();
    expect(cenaDoSlide(comCena("Candid phone photo: the founder at the counter of his shop, talking to a client. Light: dusk."), 0, "generica")).toBeNull();
    expect(cenaDoSlide(comCena("Candid phone photo: a woman posing for the camera in a bright office with plants. Light: window."), 0, "generica")).toBeNull();
  });

  it("o plano sem DNA leva a cena do escritor com gente direto no automático", () => {
    const slides = [
      { titulo: "Cliente devendo três meses", texto: "", cena: "Candid phone photo: a shop owner in his fifties waiting at the counter of a small auto repair shop, arms crossed. Light: dusk." },
      { titulo: "Segunda, o cliente ainda não pagou", texto: "Você abre a conversa.", cena: "Candid phone photo: a woman in her forties sitting at a wooden table in a small school office, pen in hand. Light: window." },
      { titulo: "Me chama no direct", texto: "" },
    ];
    const p = planoSemDna({ id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as never)!;
    const gerar = p.itens.filter((x) => x.fonte === "gerar") as { gente: string; cena?: string }[];
    expect(gerar.map((x) => x.gente)).toEqual(["generica", "generica"]);
    expect(gerar.every((x) => !!x.cena)).toBe(true);
  });
});

describe("a capa sem DNA", () => {
  it("a direção recebe 'gente' e a regra da capa com gente do gancho; o prompt final segue a escolha da conta", () => {
    expect(JSON.parse(montarPromptDirecao(entrada())).gente).toBe("generica");
    expect(JSON.parse(montarPromptDirecao(entrada("eu"))).gente).toBe("sem-rosto");
    expect(genteDaCapa(entrada("objetos"))).toBe("nenhuma");
    const d = { estilo: "fotografia" as const, cena: "Candid phone photo: x", origem: "ia" as const };
    expect(montarPromptImagem(entrada(), d)).toContain(GENTE_EN.generica);
    expect(montarPromptImagem(entrada("eu"), d)).toContain(GENTE_EN["sem-rosto"]);
    expect(montarPromptImagem(entrada(), d)).toMatch(/No real people: never depict, imitate or resemble a specific real person/);
    expect(direcaoPorRegra(entrada()).cena).toMatch(/ordinary person the sentence is about caught mid-action/);
    expect(direcaoPorRegra(entrada("eu")).cena).toMatch(/no face/);
  });

  it("rosto na cena só reescreve a capa sem rosto; pessoa real e pose reescrevem sempre", () => {
    const rosto = "a woman with a tired face at the counter of a small shop";
    expect(problemasDaCena(rosto, entrada())).toEqual([]);
    expect(problemasDaCena(rosto, entrada("eu"))).toContain("face");
    expect(problemasDaCena("the founder smiling at the counter", entrada())).toContain("founder");
    expect(problemasDaCena("a man posing for the camera at the counter", entrada())).toContain("posing for the camera");
  });
});

describe("a conferência", () => {
  it("a lâmina com gente aceita rosto natural; recusa estúdio, cara forte de IA, texto e criança", () => {
    expect(SISTEMA_CONFERIR_COM_GENTE).toMatch(/cara de estúdio ou de banco de imagem/);
    expect(SISTEMA_CONFERIR_COM_GENTE).toMatch(/cara forte de IA/);
    expect(recusaVale("Rosto humano em close", true)).toBe(false);
    expect(recusaVale("Pessoa de frente olhando para a câmera", true)).toBe(false);
    expect(recusaVale("Pessoa posando para a câmera, cara de banco de imagem", true)).toBe(true);
    expect(recusaVale("Rosto com aparência artificial de IA, pele de plástico", true)).toBe(true);
    expect(recusaVale("Mão deformada com dedos a mais", true)).toBe(true);
    expect(recusaVale("Texto legível na placa", true)).toBe(true);
    expect(recusaVale("Mostra uma criança", true)).toBe(true);
    // A lâmina sem rosto continua recusando o rosto.
    expect(recusaVale("Rosto humano em close", false)).toBe(true);
  });
});
