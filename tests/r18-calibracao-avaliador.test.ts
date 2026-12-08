// Rodada 18, Fase 2 (Prisma, parte 1): a calibração do avaliador. As regras do portão (texto_confuso e voz_ia) são puras: dadas as
// respostas do modelo e o texto do post, dizem se o portão abre. A regra "producao" tem de ser a de hoje (notasDasRespostas);
// as outras só mudam o limiar de citação e quem precisa dizer não. Só o texto do post (sem rede).
import { describe, expect, it } from "vitest";
import { abrePorNiveis, abreTextoConfuso, abreVozIa, avaliadorCalibrado, citacoesDistintas, escolherRegra, pontosDeClareza, REGRAS_POR_NIVEIS, REGRAS_TEXTO_CONFUSO, REGRAS_VOZ_IA, type RespostasDoPost } from "@/lib/qualidade/avaliador/calibracao";
import { notasDasRespostas, type RespostaModelo } from "@/lib/qualidade/avaliador/perguntas";

const TEXTO = `Lâmina 1\nO Seu Nelson mandou um kit de presente\nLâmina 2\nO filho me escreveu no WhatsApp perguntando por que a erva queimava\nLâmina 3\nEu tiro a água do fogo antes de ferver e sirvo a cuia\nLegenda\nTrês semanas depois ele assinou a mensal`;

const resp = (r: Record<string, "sim" | "nao" | "nao_sei" | undefined>, motivo: Record<string, string | undefined> = {}): RespostasDoPost => ({ r, motivo });

describe("citacoesDistintas", () => {
  it("conta só as frases entre aspas que existem no texto, sem repetir", () => {
    const m = `"O filho me escreveu no WhatsApp perguntando" e de novo "O filho me escreveu no WhatsApp perguntando", mas "frase que não está no post inteiro"`;
    expect(citacoesDistintas([m], TEXTO)).toHaveLength(1);
  });

  it("junta as citações de vários motivos e conta cada frase uma vez", () => {
    const a = `"O Seu Nelson mandou um kit de presente"`;
    const b = `"Eu tiro a água do fogo antes de ferver" e "O Seu Nelson mandou um kit de presente"`;
    expect(citacoesDistintas([a, b], TEXTO)).toHaveLength(2);
  });

  it("citação de menos de três palavras não vale", () => {
    expect(citacoesDistintas([`"Seu Nelson"`], TEXTO)).toHaveLength(0);
  });
});

describe("regras do portão texto_confuso", () => {
  const uma = `"O filho me escreveu no WhatsApp perguntando por que a erva queimava"`;
  const duas = `${uma} e "Eu tiro a água do fogo antes de ferver e sirvo a cuia"`;

  it("producao: K1 não com uma citação que existe abre; sem citação não abre", () => {
    expect(abreTextoConfuso("producao", resp({ K1: "nao" }, { K1: uma }), TEXTO)).toBe(true);
    expect(abreTextoConfuso("producao", resp({ K1: "nao" }, { K1: "o leitor se perde" }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("producao", resp({ K1: "sim", K2: "sim" }, {}), TEXTO)).toBe(false);
  });

  it("producao: K2 não também abre (K4 e K5 nunca abrem o portão)", () => {
    expect(abreTextoConfuso("producao", resp({ K2: "nao" }, { K2: uma }), TEXTO)).toBe(true);
    expect(abreTextoConfuso("producao", resp({ K4: "nao", K5: "nao" }, { K4: uma, K5: uma }), TEXTO)).toBe(false);
  });

  it("duas_citacoes: uma frase só não abre; duas frases diferentes (de K1 e K2 juntas) abrem", () => {
    expect(abreTextoConfuso("duas_citacoes", resp({ K1: "nao" }, { K1: uma }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("duas_citacoes", resp({ K1: "nao" }, { K1: duas }), TEXTO)).toBe(true);
    expect(abreTextoConfuso("duas_citacoes", resp({ K1: "nao", K2: "nao" }, { K1: uma, K2: `"Eu tiro a água do fogo antes de ferver e sirvo a cuia"` }), TEXTO)).toBe(true);
  });

  it("k1_e_k2: só abre quando as duas dizem não, cada uma com a sua citação", () => {
    expect(abreTextoConfuso("k1_e_k2", resp({ K1: "nao", K2: "sim" }, { K1: uma }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("k1_e_k2", resp({ K1: "nao", K2: "nao" }, { K1: uma, K2: uma }), TEXTO)).toBe(true);
  });

  it("n_de_cinco: precisa de n não com frase citada entre K1, K2, K4, K5 e H11 (sinal sem citação não conta)", () => {
    const todos = resp({ K1: "nao", K2: "nao", K4: "nao", K5: "nao", H11: "nao" }, { K1: uma, K2: uma, K4: uma, K5: uma, H11: uma });
    expect(abreTextoConfuso("dois_de_cinco", resp({ K1: "nao" }, { K1: uma }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("dois_de_cinco", resp({ K1: "nao", K4: "nao" }, { K1: uma, K4: uma }), TEXTO)).toBe(true);
    expect(abreTextoConfuso("dois_de_cinco", resp({ K1: "nao", H11: "nao" }, { K1: uma, H11: "a causa fica no ar" }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("tres_de_cinco", resp({ K1: "nao", K4: "nao" }, { K1: uma, K4: uma }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("tres_de_cinco", resp({ K1: "nao", K4: "nao", K5: "nao" }, { K1: uma, K4: uma, K5: uma }), TEXTO)).toBe(true);
    expect(abreTextoConfuso("quatro_de_cinco", resp({ K1: "nao", K2: "nao", K4: "nao" }, { K1: uma, K2: uma, K4: uma }), TEXTO)).toBe(false);
    expect(abreTextoConfuso("quatro_de_cinco", resp({ ...todos.r, H11: "sim" }, todos.motivo), TEXTO)).toBe(true);
    expect(abreTextoConfuso("cinco_de_cinco", resp({ ...todos.r, H11: "sim" }, todos.motivo), TEXTO)).toBe(false);
    expect(abreTextoConfuso("cinco_de_cinco", todos, TEXTO)).toBe(true);
  });

  it("a regra de hoje é a de notasDasRespostas: o mesmo resultado em todas as combinações de K1 e K2", () => {
    const motivos = [uma, "o leitor se perde"];
    for (const k1 of ["sim", "nao", "nao_sei"] as const) {
      for (const k2 of ["sim", "nao", "nao_sei"] as const) {
        for (const m1 of motivos) {
          for (const m2 of motivos) {
            const respostas: RespostaModelo[] = [{ id: "K1", r: k1, motivo: m1 }, { id: "K2", r: k2, motivo: m2 }];
            const hoje = notasDasRespostas(respostas, null, TEXTO).portao.some((p) => p.regra === "texto_confuso");
            expect(abreTextoConfuso("producao", resp({ K1: k1, K2: k2 }, { K1: m1, K2: m2 }), TEXTO), `${k1} ${k2} ${m1.slice(0, 8)} ${m2.slice(0, 8)}`).toBe(hoje);
          }
        }
      }
    }
  });

  it("toda regra existe na lista que o script percorre", () => {
    expect(REGRAS_TEXTO_CONFUSO).toEqual(["producao", "duas_citacoes", "k1_e_k2", "dois_de_cinco", "tres_de_cinco", "quatro_de_cinco", "cinco_de_cinco"]);
  });
});

describe("regras do portão voz_ia", () => {
  const um = `"Eu tiro a água do fogo antes de ferver e sirvo a cuia"`;
  const dois = `${um} e "O Seu Nelson mandou um kit de presente"`;

  it("producao: V1 e V5 dizem sim e há uma citação que existe", () => {
    expect(abreVozIa("producao", resp({ V1: "sim", V5: "sim" }, { V1: um, V5: "" }), TEXTO)).toBe(true);
    expect(abreVozIa("producao", resp({ V1: "sim", V5: "nao" }, { V1: um }), TEXTO)).toBe(false);
    expect(abreVozIa("producao", resp({ V1: "sim", V5: "sim" }, { V1: "tem cara de IA", V5: "se anuncia" }), TEXTO)).toBe(false);
  });

  it("duas_citacoes: uma frase marcada não abre; duas frases diferentes abrem", () => {
    expect(abreVozIa("duas_citacoes", resp({ V1: "sim", V5: "sim" }, { V1: um, V5: um }), TEXTO)).toBe(false);
    expect(abreVozIa("duas_citacoes", resp({ V1: "sim", V5: "sim" }, { V1: dois, V5: "" }), TEXTO)).toBe(true);
  });

  it("a regra de hoje é a de notasDasRespostas em todas as combinações de V1 e V5", () => {
    const motivos = [um, "tem cara de IA"];
    for (const v1 of ["sim", "nao", "nao_sei"] as const) {
      for (const v5 of ["sim", "nao", "nao_sei"] as const) {
        for (const m1 of motivos) {
          for (const m5 of motivos) {
            const respostas: RespostaModelo[] = [{ id: "V1", r: v1, motivo: m1 }, { id: "V5", r: v5, motivo: m5 }];
            const hoje = notasDasRespostas(respostas, null, TEXTO).portao.some((p) => p.regra === "voz_ia");
            expect(abreVozIa("producao", resp({ V1: v1, V5: v5 }, { V1: m1, V5: m5 }), TEXTO), `${v1} ${v5}`).toBe(hoje);
          }
        }
      }
    }
  });

  it("toda regra existe na lista que o script percorre", () => {
    expect(REGRAS_VOZ_IA).toEqual(["producao", "duas_citacoes"]);
  });
});

describe("o avaliador de produção com a calibração ligada (notasDasRespostas)", () => {
  const uma = `"O filho me escreveu no WhatsApp perguntando por que a erva queimava"`;
  const ids = ["K1", "K2", "K4", "K5", "H11"] as const;
  const dizNao = (quais: readonly string[], comCitacao = true): RespostaModelo[] => ids.map((id) => ({ id, r: quais.includes(id) ? "nao" : "sim", motivo: quais.includes(id) && comCitacao ? uma : "" }));
  const abre = (rs: RespostaModelo[], regra: "producao" | "quatro_de_cinco") => notasDasRespostas(rs, null, TEXTO, {}, [], regra).portao.some((p) => p.regra === "texto_confuso");

  it("sem a chave, tudo igual a hoje: K1 sozinha com frase citada abre o portão (o padrão é a regra de produção)", () => {
    const rs = dizNao(["K1"]);
    expect(notasDasRespostas(rs, null, TEXTO).portao.some((p) => p.regra === "texto_confuso")).toBe(true);
    expect(abre(rs, "producao")).toBe(true);
  });

  it("com a calibração, um sinal só não abre; quatro sinais com frase citada abrem", () => {
    expect(abre(dizNao(["K1"]), "quatro_de_cinco")).toBe(false);
    expect(abre(dizNao(["K1", "K2", "K4"]), "quatro_de_cinco")).toBe(false);
    expect(abre(dizNao(["K1", "K2", "K4", "K5"]), "quatro_de_cinco")).toBe(true);
  });

  it("os quatro sinais sem frase citada não abrem (portão sem citação nunca abre)", () => {
    expect(abre(dizNao(["K1", "K2", "K4", "K5", "H11"], false), "quatro_de_cinco")).toBe(false);
  });

  it("o motivo do portão calibrado junta as frases dos sinais, para a cirurgia achar as lâminas", () => {
    const p = notasDasRespostas(dizNao(["K1", "K2", "K4", "K5"]), null, TEXTO, {}, [], "quatro_de_cinco").portao.find((x) => x.regra === "texto_confuso");
    expect(p?.motivo).toContain("O filho me escreveu no WhatsApp");
  });

  it("a regra calibrada de notasDasRespostas é a mesma de abreTextoConfuso nas combinações de sinais", () => {
    const sub = (m: number) => ids.filter((_, i) => m & (1 << i));
    for (let m = 0; m < 32; m++) {
      const quais = sub(m);
      const respostas = dizNao(quais);
      const x = resp(Object.fromEntries(ids.map((id) => [id, quais.includes(id) ? "nao" : "sim"])) as Record<string, "sim" | "nao">, Object.fromEntries(quais.map((id) => [id, uma])));
      expect(abre(respostas, "quatro_de_cinco"), `sinais ${quais.join(",")}`).toBe(abreTextoConfuso("quatro_de_cinco", x, TEXTO));
    }
  });

  it("a chave AVALIADOR_CALIBRADO=1 liga a calibração; sem ela, desligada", () => {
    const antes = process.env.AVALIADOR_CALIBRADO;
    try {
      delete process.env.AVALIADOR_CALIBRADO;
      expect(avaliadorCalibrado()).toBe(false);
      process.env.AVALIADOR_CALIBRADO = "1";
      expect(avaliadorCalibrado()).toBe(true);
      process.env.AVALIADOR_CALIBRADO = "0";
      expect(avaliadorCalibrado()).toBe(false);
    } finally {
      if (antes === undefined) delete process.env.AVALIADOR_CALIBRADO;
      else process.env.AVALIADOR_CALIBRADO = antes;
    }
  });
});

describe("clareza em três níveis (ok, melhora, impede)", () => {
  const N = (o: Partial<Record<"K1" | "K2" | "K4" | "K5" | "H11", "ok" | "melhora" | "impede" | "nao_sei">>) => ({ K1: "ok", K2: "ok", K4: "ok", K5: "ok", H11: "ok", ...o }) as Record<"K1" | "K2" | "K4" | "K5" | "H11", "ok" | "melhora" | "impede" | "nao_sei">;

  it("a pontuação soma 0 para ok, 1 para melhora e 2 para impede; não sei não pesa", () => {
    expect(pontosDeClareza(N({}))).toBe(0);
    expect(pontosDeClareza(N({ K1: "melhora", K2: "impede", K4: "nao_sei" }))).toBe(3);
    expect(pontosDeClareza(N({ K1: "impede", K2: "impede", K4: "impede", K5: "impede", H11: "impede" }))).toBe(10);
  });

  it("impede_1, impede_2 e impede_3 contam só os sinais que impedem de entender", () => {
    expect(abrePorNiveis("impede_1", N({ K1: "impede" }))).toBe(true);
    expect(abrePorNiveis("impede_1", N({ K1: "melhora", K2: "melhora", K4: "melhora", K5: "melhora", H11: "melhora" }))).toBe(false);
    expect(abrePorNiveis("impede_2", N({ K1: "impede" }))).toBe(false);
    expect(abrePorNiveis("impede_2", N({ K1: "impede", H11: "impede" }))).toBe(true);
    expect(abrePorNiveis("impede_3", N({ K1: "impede", K2: "impede" }))).toBe(false);
    expect(abrePorNiveis("impede_3", N({ K1: "impede", K2: "impede", K5: "impede" }))).toBe(true);
  });

  it("pontos_n abre quando a pontuação chega a n: o impede pesa o dobro do melhora", () => {
    expect(abrePorNiveis("pontos_6", N({ K1: "impede", K2: "impede", K4: "melhora", K5: "melhora" }))).toBe(true);
    expect(abrePorNiveis("pontos_6", N({ K1: "impede", K2: "impede", K4: "melhora" }))).toBe(false);
    expect(abrePorNiveis("pontos_4", N({ K1: "melhora", K2: "melhora", K4: "melhora", K5: "melhora" }))).toBe(true);
  });

  it("toda regra existe na lista que o script percorre", () => {
    expect(REGRAS_POR_NIVEIS).toEqual(["impede_1", "impede_2", "impede_3", "pontos_3", "pontos_4", "pontos_5", "pontos_6", "pontos_7", "pontos_8"]);
  });
});

describe("escolherRegra (a escolha do pré-registro, só com o treino)", () => {
  it("fica com a de maior acerto quando ela está sozinha no topo", () => {
    expect(escolherRegra([{ regra: "a", acerto: 0.7, seguraAprovados: 0.4 }, { regra: "b", acerto: 0.6, seguraAprovados: 0.1 }])).toBe("a");
  });

  it("entre as que ficam a até 0,05 do topo, vence a que segura menos aprovados", () => {
    expect(escolherRegra([{ regra: "a", acerto: 0.7, seguraAprovados: 0.4 }, { regra: "b", acerto: 0.68, seguraAprovados: 0.2 }, { regra: "c", acerto: 0.65, seguraAprovados: 0.2 }])).toBe("b");
  });

  it("empate em aprovados segurados: a de maior acerto; empate total: a que vem antes", () => {
    expect(escolherRegra([{ regra: "a", acerto: 0.66, seguraAprovados: 0.2 }, { regra: "b", acerto: 0.68, seguraAprovados: 0.2 }])).toBe("b");
    expect(escolherRegra([{ regra: "a", acerto: 0.66, seguraAprovados: 0.2 }, { regra: "b", acerto: 0.66, seguraAprovados: 0.2 }])).toBe("a");
  });

  it("sem acerto calculável não escolhe nada", () => {
    expect(escolherRegra([{ regra: "a", acerto: NaN, seguraAprovados: 0 }])).toBeNull();
  });
});
