import { describe, expect, it } from "vitest";
import { edicaoVideoSchema, trechosFinais, type Palavra, type Transcricao } from "@/lib/video/contrato";
import { acharRepeticoes, acharRetakes, acharTakesRepetidos, ajustarCortesAoSilencio, cortarAutomatico, ehHesitacao, inicioNoGancho, juntarCortesCurtos, trechosDasPalavras } from "@/lib/video/cortes";
import { avisoDeDuracao, comPisoDeDuracao, edicaoAutomatica, resumoDosCortes } from "@/lib/video/edicao-auto";
import { fimDoGancho, limparGancho, textoDoGancho } from "@/lib/video/gancho";
import { lerCortesScdet, lerEnergia, lerInfoFfprobe, lerSilencios } from "@/lib/video/ffmpeg";

/** Palavras a partir de "texto@ini-fim" (ms), ou só "texto" com 300 ms cada e 100 ms entre elas. */
function fala(spec: string, inicio = 0): Palavra[] {
  let t = inicio;
  return spec.split(/\s+/).filter(Boolean).map((tok) => {
    const m = tok.match(/^(.*)@(\d+)-(\d+)$/);
    if (m) {
      t = Number(m[3]) + 100;
      return { texto: m[1].replace(/_/g, " "), ini_ms: Number(m[2]), fim_ms: Number(m[3]) };
    }
    const p = { texto: tok, ini_ms: t, fim_ms: t + 300 };
    t += 400;
    return p;
  });
}
const transcricao = (palavras: Palavra[]): Transcricao => ({ provedor: "whisper-1", idioma: "pt", palavras, texto: palavras.map((p) => p.texto).join(" ") });
const textos = (ps: Palavra[], fora: Set<number>) => ps.filter((_, i) => !fora.has(i)).map((p) => p.texto).join(" ");

describe("hesitação", () => {
  it("tira éé, hã e hum sempre; mantém 'um' (artigo) e 'há' (verbo)", () => {
    const ps = fala("Éé eu tenho um cliente, hã, que há anos hum usa");
    const tirar = new Set(ps.map((_, i) => i).filter((i) => ehHesitacao(ps, i)));
    expect(textos(ps, tirar)).toBe("eu tenho um cliente, que há anos usa");
  });
  it("'é' só sai com reticências, sozinho como frase ou isolado por pausas; duração não conta (whisper estica)", () => {
    const verbo = fala("isso@0-350 é@400-550 importante@600-900");
    expect(ehHesitacao(verbo, 1)).toBe(false);
    const artigoEsticado = fala("ano.@15760-16020 A@16880-17340 gente@17340-17340 perdeu@17340-18020");
    expect(ehHesitacao(artigoEsticado, 1)).toBe(false);
    expect(ehHesitacao(fala("pessoal.@0-800 É.@3000-3400 O@4180-4400"), 1)).toBe(true);
    expect(ehHesitacao(fala("então@0-300 é...@350-900 o@950-1000"), 1)).toBe(true);
    expect(ehHesitacao(fala("certo@0-300 e@700-800 depois@1200-1500"), 1)).toBe(true);
  });
  it("gancho cortado não termina em palavra solta", () => {
    expect(limparGancho("O maior erro de quem reabre clínica é contratar antes de ter processo.")).toBe("O maior erro de quem reabre clínica é contratar");
  });
});

describe("repetição", () => {
  it("tira a primeira de duas palavras iguais seguidas e o recomeço curto", () => {
    const ps = fala("eu eu acho que a gente vai a gente vai fazer isso");
    expect(textos(ps, acharRepeticoes(ps))).toBe("eu acho que a gente vai fazer isso");
  });
  it("mantém a frase repetida depois de ponto final (ênfase)", () => {
    const ps = fala("promoção toda semana. Toda semana! E aí");
    expect(acharRepeticoes(ps).size).toBe(0);
  });
  it("mantém ênfase com vírgula", () => {
    const ps = fala("muito, muito caro");
    expect(acharRepeticoes(ps).size).toBe(0);
  });
});

describe("take regravado", () => {
  it("fica a última tentativa quando a primeira foi abandonada", () => {
    const ps = [
      ...fala("O maior erro de quem abre@0-1500"), // sem ponto final: parou no meio
      ...fala("O@3000-3100 maior@3150-3400 erro@3450-3700 de@3750-3800 quem@3850-4000 abre@4050-4300 clínica@4350-4800 é@4850-4950 contratar.@5000-5600"),
    ];
    const tirar = acharRetakes(ps);
    expect(textos(ps, tirar)).toBe("O maior erro de quem abre clínica é contratar.");
  });
  it("não corta anáfora de propósito", () => {
    const ps = fala("Você não precisa de agência. Você não precisa de designer.");
    expect(acharRetakes(ps).size).toBe(0);
  });
});

describe("começo no gancho", () => {
  it("pula a saudação", () => {
    const ps = fala("Oi pessoal, tudo bem? Três erros que quebram clínica.");
    expect(ps[inicioNoGancho(ps)].texto).toBe("Três");
  });
  it("não pula frase que só começa com 'fala' mas tem conteúdo", () => {
    const ps = fala("Fala sério, ninguém te conta isso.");
    expect(inicioNoGancho(ps)).toBe(0);
  });
  it("com roteiro, começa na última vez que o gancho foi dito", () => {
    const ps = fala("Então vamos lá. Ninguém te conta isso sobre frete. Ninguém te conta isso sobre frete grátis. E aí");
    const i = inicioNoGancho(ps, "Ninguém te conta isso sobre frete grátis");
    expect(ps.slice(i).map((p) => p.texto).join(" ")).toBe("Ninguém te conta isso sobre frete grátis. E aí");
  });
});

describe("trechos", () => {
  it("junta pausas curtas, corta silêncio longo deixando respiro e segura o fim", () => {
    const ps = fala("a@1000-1300 b@1500-1800 c@4000-4300");
    expect(trechosDasPalavras(ps, 10_000)).toEqual([
      { ini_ms: 880, fim_ms: 1980 },
      { ini_ms: 3880, fim_ms: 4750 },
    ]);
  });
  it("tira silêncio do ffmpeg dentro de palavra esticada", () => {
    const ps = fala("longa@1000-5000 fim@5100-5400");
    const t = trechosDasPalavras(ps, 8000, [{ ini_ms: 2000, fim_ms: 4500 }]);
    expect(t).toEqual([
      { ini_ms: 880, fim_ms: 2180 },
      { ini_ms: 4380, fim_ms: 5850 },
    ]);
  });
  it("silêncio do ffmpeg com palavra inteira dentro fica (fala baixa; 'incrivelmente.' com duração zero na banca 2)", () => {
    const ps = fala("menos,@30880-31240 incrivelmente.@32180-32180 E@33660-33840");
    const t = trechosDasPalavras(ps, 40000, [{ ini_ms: 31300, fim_ms: 33600 }]);
    expect(t).toHaveLength(1);
    expect(t[0].ini_ms).toBeLessThan(32180);
    expect(t[0].fim_ms).toBeGreaterThan(33840);
  });
  it("palavra de duração zero colada na fala ou na ponta do silêncio não impede o corte (o whisper dá isso a 10-15% das palavras)", () => {
    const ps = fala("vai@15000-15500 empresa.@15600-15600 Aqui@17800-17860 na@17900-18200");
    const t = trechosDasPalavras(ps, 20000, [{ ini_ms: 15500, fim_ms: 17700 }]);
    expect(t).toHaveLength(2);
    expect(t[0].fim_ms).toBeLessThan(16200);
    expect(t[1].ini_ms).toBeGreaterThan(17200);
  });
  it("sem fala, fica o vídeo inteiro", () => {
    expect(trechosDasPalavras([], 5000)).toEqual([{ ini_ms: 0, fim_ms: 5000 }]);
  });
});

describe("edicaoAutomatica", () => {
  const ps = [
    ...fala("Oi@0-300 pessoal.@400-900"),
    ...fala("Éé@2500-3200 três@3300-3600 erros@3700-4000 que@4100-4200 quebram@4300-4700 clínica.@4800-5400"),
    ...fala("O@7000-7100 primeiro@7200-7600 é@7700-7800 o@7900-7950 o@8000-8050 preço.@8100-8600"),
  ];
  const t = transcricao(ps);
  const e = edicaoAutomatica(t, { duracao_s: 10, marca: { cor: "#1a2b3c", fonte: "Sora" } });

  it("sai válida no contrato, versão 1, estilo padrão e cor da marca", () => {
    expect(edicaoVideoSchema.safeParse(e).success).toBe(true);
    expect(e.versao).toBe(1);
    expect(e.legenda.estilo).toBe("destaque");
    expect(e.legenda.cor_destaque).toBe("#1A2B3C");
    expect(e.legenda.fonte).toBe("Sora");
    expect(e.aparar).toEqual({ inicio_ms: 0, fim_ms: 10_000 });
  });
  it("começa no gancho (sem a saudação e sem o éé) e o gancho vai para a tela", () => {
    expect(e.trechos[0].ini_ms).toBe(3180);
    expect(e.gancho_tela.texto).toBe("Três erros que quebram clínica.");
    expect(e.gancho_tela.fim_ms).toBe(3000);
  });
  it("com roteiro, o gancho_tela manda quando foi dito; senão o gancho dito igual (nunca palavra não dita)", () => {
    const dito = edicaoAutomatica(t, { duracao_s: 10, marca: { cor: "#fff", fonte: "" }, roteiro: { gancho: "Três erros que quebram clínica", gancho_tela: "Três erros — clínica", cenas: [] } });
    expect(dito.gancho_tela.texto).toBe("Três erros: clínica");
    const r = edicaoAutomatica(t, { duracao_s: 10, marca: { cor: "#fff", fonte: "" }, roteiro: { gancho: "Três erros que quebram clínica", gancho_tela: "3 erros que quebram — clínicas", cenas: [] } });
    expect(r.gancho_tela.texto).toBe("Três erros que quebram clínica");
    expect(r.legenda.cor_destaque).toBe("#FFFFFF");
    expect(r.legenda.fonte).toBe("Inter");
  });
  it("resumo e aviso de duração", () => {
    const r = resumoDosCortes(t, { duracao_s: 10 });
    expect(r.palavras).toMatchObject({ antes_do_gancho: 2, hesitacao: 1, repeticao: 1 });
    expect(avisoDeDuracao(e)).toMatch(/a partir de 15 s/);
    expect(avisoDeDuracao({ ...e, trechos: [{ ini_ms: 0, fim_ms: 70_000 }], aparar: { inicio_ms: 0, fim_ms: 70_000 } })).toMatch(/70 s; o alvo é 30 a 45 s/);
  });
  it("vídeo sem fala: inteiro, gancho vazio", () => {
    const v = edicaoAutomatica(transcricao([]), { duracao_s: 20, marca: { cor: "#FF0000", fonte: "Inter" } });
    expect(trechosFinais(v)).toEqual([{ ini_ms: 0, fim_ms: 20_000 }]);
    expect(v.gancho_tela.texto).toBe("");
  });
  it("cortarAutomatico não inventa nem reordena palavras", () => {
    const r = cortarAutomatico(ps, { duracaoMs: 10_000 });
    const idx = ps.map((_, i) => i).filter((i) => !r.removidas.has(i));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });
});

describe("gancho", () => {
  it("corta no limite sem quebrar palavra e sem vírgula no fim", () => {
    expect(limparGancho("Ninguém te conta isso, mas o frete grátis está comendo a margem da sua loja inteira", 40)).toBe("Ninguém te conta isso, mas o frete");
    expect(textoDoGancho([], null)).toBe("");
    expect(fimDoGancho(1200)).toBe(1200);
    expect(fimDoGancho(200)).toBe(500);
    expect(fimDoGancho(60_000)).toBe(3000);
  });
});

describe("leitura do ffmpeg", () => {
  it("ffprobe, scdet e silencedetect", () => {
    const info = lerInfoFfprobe(JSON.stringify({ format: { duration: "31.436961" }, streams: [{ codec_type: "video", width: 720, height: 1280, r_frame_rate: "2997/125" }, { codec_type: "audio" }] }));
    expect(info).toEqual({ duracao_ms: 31437, largura: 720, altura: 1280, fps: 23.98, tem_audio: true });
    expect(lerCortesScdet("x lavfi.scd.time=6.506507\ny lavfi.scd.time=1.2\nlavfi.scd.time=1.2")).toEqual([1200, 6507]);
    expect(lerSilencios("[silencedetect] silence_start: 1.5\n[silencedetect] silence_end: 2.75 | silence_duration: 1.25\nsilence_start: 9.1", 10_000)).toEqual([
      { ini_ms: 1500, fim_ms: 2750 },
      { ini_ms: 9100, fim_ms: 10_000 },
    ]);
  });
});

describe("corte no ponto quieto", () => {
  // 20 ms por janela: fala alta até 3,30 s, cauda até 3,46 s, silêncio depois; o próximo trecho volta em 3,66 s.
  const db = Array.from({ length: 300 }, (_, i) => (i < 165 ? -14 : i < 173 ? -19 : i < 183 ? -26 : i < 190 ? -33 : -14));
  const energia = { passo_ms: 20, db };
  it("o fim avança até o mais quieto sem invadir o próximo trecho; o começo recua", () => {
    const t = ajustarCortesAoSilencio([{ ini_ms: 1300, fim_ms: 3300 }, { ini_ms: 3660, fim_ms: 5000 }], energia, 6000);
    expect(t[0].ini_ms).toBe(1300); // fala alta em volta: não mexe
    expect(t[0].fim_ms).toBeGreaterThan(3440);
    expect(t[0].fim_ms).toBeLessThanOrEqual(3660);
    // O começo do segundo já estava no silêncio: não mexe; e nunca antes do fim ajustado do primeiro.
    expect(t[1].ini_ms).toBe(3660);
    expect(t[1].ini_ms).toBeGreaterThanOrEqual(t[0].fim_ms);
    const colados = ajustarCortesAoSilencio([{ ini_ms: 1000, fim_ms: 3300 }, { ini_ms: 3400, fim_ms: 5000 }], { passo_ms: 20, db: db.map((v, i) => (i >= 165 && i < 170 ? -40 : v)) }, 6000);
    expect(colados[1].ini_ms).toBeGreaterThanOrEqual(colados[0].fim_ms);
  });
  it("sem energia, ou sem ganho de 3 dB, fica como está; começo e fim do vídeo não mexem", () => {
    const tr = [{ ini_ms: 0, fim_ms: 6000 }];
    expect(ajustarCortesAoSilencio(tr, energia, 6000)).toEqual(tr);
    expect(ajustarCortesAoSilencio([{ ini_ms: 500, fim_ms: 1000 }], null, 6000)).toEqual([{ ini_ms: 500, fim_ms: 1000 }]);
    expect(ajustarCortesAoSilencio([{ ini_ms: 500, fim_ms: 1000 }], { passo_ms: 20, db: new Array(300).fill(-14) }, 6000)).toEqual([{ ini_ms: 500, fim_ms: 1000 }]);
  });
  it("lê o astats do ffmpeg", () => {
    expect(lerEnergia("x lavfi.astats.Overall.RMS_level=-17.75\ny lavfi.astats.Overall.RMS_level=-inf", 20)).toEqual({ passo_ms: 20, db: [-17.7, -120] });
  });
});

describe("gancho sem roteiro (vídeo real de 30/09)", () => {
  it("a primeira ideia, curta e com maiúscula", () => {
    const ps = fala("aqui o bagulho ó, põe aí pai, põe a senha, põe, põe.");
    expect(textoDoGancho(ps, null)).toBe("Aqui o bagulho ó,".replace(/,$/, ""));
  });
});

describe("idioma do vídeo (inglês)", () => {
  it("hesitação em inglês: um, uh, er, hmm; 'a' e 'I' ficam", () => {
    const ps = fala("Um I have a uh store and er hmm it works");
    const tirar = new Set(ps.map((_, i) => i).filter((i) => ehHesitacao(ps, i, "en")));
    expect(textos(ps, tirar)).toBe("I have a store and it works");
    // Em português "um" é artigo.
    expect(ehHesitacao(fala("tenho um cliente"), 1, "pt")).toBe(false);
  });
  it("saudação em inglês sai do começo", () => {
    const ps = fala("Hey guys, welcome back. Three mistakes that break a clinic.");
    expect(ps[inicioNoGancho(ps)].texto).toBe("Three");
  });
});

describe("cena regravada inteira", () => {
  const take = "Aqui o bagulho, põe a senha. Chegou o dia, finalmente chegou. Manda você acertar assim, calma aí.";
  it("o mesmo bloco dito 3 vezes: fica só a última", () => {
    const ps = fala(`${take} ${take} ${take}`);
    const tirar = acharTakesRepetidos(ps);
    expect(textos(ps, tirar)).toBe(take);
  });
  it("frase curta repetida (ênfase) e anáfora não viram take", () => {
    expect(acharTakesRepetidos(fala("Toda semana. Toda semana! E aí vendeu.")).size).toBe(0);
    expect(acharTakesRepetidos(fala("Você não precisa de agência. Você não precisa de designer. Precisa de processo.")).size).toBe(0);
  });
});

describe("banca de vídeos (30/09)", () => {
  const take = "Aqui o bagulho, põe a senha. Chegou o dia, finalmente chegou. Manda você acertar assim, calma aí.";
  it("recomeço abandonado no fim sai: o vídeo não termina no meio da frase", () => {
    const ps = fala(`${take} ${take} Aqui o bagulho, põe a senha. Chegou o`);
    expect(textos(ps, acharTakesRepetidos(ps))).toBe(take);
  });
  it("piso de 15 s: estende o fim e depois o começo, só por imagem sem fala, sem passar do original", () => {
    expect(comPisoDeDuracao([{ ini_ms: 400, fim_ms: 9000 }], 15_000)).toEqual([{ ini_ms: 0, fim_ms: 15_000 }]);
    // Fala cortada antes (saudação) e depois (recomeço): não volta.
    expect(comPisoDeDuracao([{ ini_ms: 3000, fim_ms: 9000 }], 20_000, [{ ini_ms: 500, fim_ms: 2800 }, { ini_ms: 3100, fim_ms: 8800 }, { ini_ms: 11_000, fim_ms: 12_000 }]))
      .toEqual([{ ini_ms: 2800, fim_ms: 11_000 }]);
    expect(comPisoDeDuracao([{ ini_ms: 2000, fim_ms: 6000 }, { ini_ms: 8000, fim_ms: 12_000 }], 30_000)).toEqual([{ ini_ms: 2000, fim_ms: 6000 }, { ini_ms: 8000, fim_ms: 19_000 }]);
    expect(comPisoDeDuracao([{ ini_ms: 0, fim_ms: 20_000 }], 30_000)).toEqual([{ ini_ms: 0, fim_ms: 20_000 }]);
  });
});

describe("corte curto de pausa (banca 30/09)", () => {
  it("junta trechos separados por menos de 0,3 s de pausa; corte que tirou fala fica", () => {
    const tr = [{ ini_ms: 0, fim_ms: 1000 }, { ini_ms: 1240, fim_ms: 3000 }, { ini_ms: 3200, fim_ms: 5000 }];
    expect(juntarCortesCurtos(tr, () => false)).toEqual([{ ini_ms: 0, fim_ms: 5000 }]);
    expect(juntarCortesCurtos(tr, (ini) => ini === 3000)).toEqual([{ ini_ms: 0, fim_ms: 3000 }, { ini_ms: 3200, fim_ms: 5000 }]);
  });
});
