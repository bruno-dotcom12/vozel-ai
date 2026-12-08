// Rodada 12 (Lente): revisão do vídeo gravado pelo founder antes da edição. O que é medida sai do código (não erra e
// não custa): enquadramento pelo ffprobe (com a rotação do celular), silêncio antes da primeira palavra, gancho do
// roteiro nos 3 primeiros segundos de fala, duração, fala rápida demais para a legenda, áudio baixo. O "o que regravar"
// da IA passa por um filtro: item que contradiz uma medida sai. Casos da R7 (docs/pesquisa/teste-revisao-video-gemini.md).
import { describe, expect, it } from "vitest";
import type { Palavra } from "@/lib/video/contrato";
import { checagensDaGravacao, fatosParaIA, regravarCoerente, revisaoFinal, rotacaoDoFfprobe, temaDoItem } from "@/lib/video/revisao";

/** Palavras com tempos: começa em `inicio` ms, `ms` por palavra. */
function fala(texto: string, inicio = 200, ms = 330): Palavra[] {
  return texto.split(/\s+/).map((t, i) => ({ texto: t, ini_ms: inicio + i * ms, fim_ms: inicio + i * ms + ms - 40 }));
}
const vertical = { duracao_ms: 40_000, largura: 1080, altura: 1920, tem_audio: true };
const ROTEIRO = { gancho: "Funciona mesmo? Testei por trinta dias.", duracao_seg: 40 };
const porCodigo = (c: ReturnType<typeof checagensDaGravacao>) => Object.fromEntries(c.map((x) => [x.codigo, x]));

describe("checagens em código", () => {
  it("vídeo bom: vertical, começa falando o gancho, duração e ritmo certos: nada a regravar", () => {
    const c = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala(`Funciona mesmo? Testei por trinta dias. ${"e deu certo para a minha rotina de trabalho ".repeat(8)}`), roteiro: ROTEIRO }));
    expect(Object.values(c).every((x) => x.nivel === "ok")).toBe(true);
    expect(c.gancho.medida).toMatchObject({ bate: true });
  });

  it("deitado: regravar em pé; 4:5 é ajuste; celular que grava deitado com rotação de 90 graus conta como em pé", () => {
    expect(porCodigo(checagensDaGravacao({ info: { ...vertical, largura: 1920, altura: 1080 }, palavras: fala("oi tudo bem") })).enquadramento.nivel).toBe("regravar");
    expect(porCodigo(checagensDaGravacao({ info: { ...vertical, largura: 1080, altura: 1350 }, palavras: fala("oi tudo bem") })).enquadramento.nivel).toBe("ajuste");
    expect(porCodigo(checagensDaGravacao({ info: { ...vertical, largura: 1920, altura: 1080, rotacao: -90 }, palavras: fala("oi tudo bem") })).enquadramento.nivel).toBe("ok");
    expect(rotacaoDoFfprobe(JSON.stringify({ streams: [{ codec_type: "video", side_data_list: [{ rotation: -90 }] }] }))).toBe(-90);
    expect(rotacaoDoFfprobe(JSON.stringify({ streams: [{ codec_type: "video", tags: { rotate: "90" } }] }))).toBe(90);
    expect(rotacaoDoFfprobe("{}")).toBe(0);
  });

  it("caso do Roteiro 1 da R7: 1,5 s calado antes de falar (ninguém pegou)", () => {
    const c = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("Funciona mesmo? Testei por trinta dias.", 1500), roteiro: ROTEIRO }));
    expect(c.silencio_inicio.nivel).toBe("ajuste");
    expect(c.silencio_inicio.mensagem).toMatch(/1,5 s/);
  });

  it("gancho: falado depois dos 3 primeiros segundos, ou não falado, é regravar; a medida traz o que foi dito", () => {
    const depois = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("Oi pessoal tudo bem com vocês hoje eu quero contar uma coisa Funciona mesmo? Testei por trinta dias."), roteiro: ROTEIRO }));
    expect(depois.gancho.nivel).toBe("regravar");
    expect(depois.gancho.mensagem).toMatch(/aos \d+(,\d)? s/);
    expect(depois.gancho.medida.dito_3s).toMatch(/^Oi pessoal/);
    const nunca = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("Hoje vou falar de outra coisa completamente diferente do roteiro"), roteiro: ROTEIRO }));
    expect(nunca.gancho.nivel).toBe("regravar");
    expect(nunca.gancho.mensagem).toMatch(/não falou o gancho/);
    // Caso do acervo (cc-en-rig-radio-01): a folga da janela engolia o gancho dito depois; o começo é a primeira palavra dele.
    const folga = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("I'm not interested in yelling in their hurricane I'm interested in being understood few people", 600), roteiro: { gancho: "I'm interested in being understood." } }));
    expect(folga.gancho.nivel).toBe("regravar");
    expect(folga.gancho.medida.gancho_em_ms).toBe(600 + 8 * 330);
    // Sem roteiro, não há gancho para comparar.
    expect(porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("oi tudo bem") })).gancho).toBeUndefined();
  });

  it("sem fala ou sem áudio: regravar; fala rápida demais para a legenda e áudio baixo: ajuste; longo demais: ajuste", () => {
    expect(porCodigo(checagensDaGravacao({ info: vertical, palavras: [] })).sem_fala.nivel).toBe("regravar");
    expect(porCodigo(checagensDaGravacao({ info: { ...vertical, tem_audio: false }, palavras: [] })).sem_fala.nivel).toBe("regravar");
    const rapida = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("uma duas três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze", 200, 200) }));
    expect(rapida.fala_rapida.nivel).toBe("ajuste");
    const baixo = porCodigo(checagensDaGravacao({ info: vertical, palavras: fala("oi tudo bem"), energia: { passo_ms: 100, db: [-48, -46, -47, -45, -120, -49] } }));
    expect(baixo.audio_baixo.nivel).toBe("ajuste");
    const longo = porCodigo(checagensDaGravacao({ info: { ...vertical, duracao_ms: 200_000 }, palavras: fala("palavra ".repeat(400).trim(), 200, 450), roteiro: ROTEIRO }));
    expect(longo.duracao.nivel).toBe("ajuste");
  });
});

describe("o que regravar da IA, filtrado pelas medidas", () => {
  it("cada item ganha um tema", () => {
    expect(temaDoItem("Grave com o celular em pé, no formato vertical.")).toBe("enquadramento");
    expect(temaDoItem("Procure um lugar com mais luz no rosto.")).toBe("luz");
    expect(temaDoItem("Tem barulho de fundo atrapalhando a fala.")).toBe("audio");
    expect(temaDoItem("Comece direto pela frase do gancho, sem cumprimentar.")).toBe("gancho");
    expect(temaDoItem("Evite repetir a frase e as pausas longas.")).toBe("hesitacao");
    expect(temaDoItem("Olhe para a lente da câmera.")).toBe("olhar");
    expect(temaDoItem("Tire o palavrão do fim.")).toBe("conteudo");
  });

  it("casos do acervo da R12: palavra inteira ('Decore' não é eco, 'evento' não é vento), marca e microfone no rosto", () => {
    expect(temaDoItem("Não explique a colinha nem olhe para baixo. Decore os pontos ou deixe a folha perto da câmera.")).toBe("olhar");
    expect(temaDoItem('Diga a frase de um jeito claro, por exemplo: "Hoje eu vou a um evento".')).toBe("outro");
    expect(temaDoItem('Fale a frase inteira sem travar e sem os "hum"; respire e recomece se errar.')).toBe("hesitacao");
    expect(temaDoItem("Tire ou cubra a marca RØDE do microfone, que aparece grande no vídeo.")).toBe("conteudo");
    expect(temaDoItem("Afaste o microfone para que ele não tape o rosto e a boca.")).toBe("enquadramento");
    expect(temaDoItem("Posicione os microfones de modo que não fiquem cobrindo o seu rosto.")).toBe("enquadramento");
    // O que é mesmo de áudio continua áudio.
    expect(temaDoItem("Grave em um cômodo sem eco, evitando paredes de azulejo.")).toBe("audio");
    expect(temaDoItem("Tem vento batendo no microfone.")).toBe("audio");
    // "logo" de "em seguida" não é logotipo; plural de palavrão; claridade é luz; música de fundo é conteúdo.
    expect(temaDoItem("Posicione a câmera de frente para o seu rosto logo no início.")).not.toBe("conteudo");
    expect(temaDoItem("Evite exibir marcas e logotipos de terceiros no fundo.")).toBe("conteudo");
    expect(temaDoItem("Evite falar palavrões durante a gravação.")).toBe("conteudo");
    expect(temaDoItem("Grave sem música de fundo.")).toBe("conteudo");
    expect(temaDoItem("Reduza a claridade da câmera para a imagem não ficar desbotada e esbranquiçada.")).toBe("luz");
    expect(temaDoItem("Posicione a câmera na altura dos olhos e de frente, sem deitar na cama.")).toBe("enquadramento");
  });

  it("item que contradiz a medida sai (vertical medido, gancho medido no começo); o resto fica", () => {
    const checagens = checagensDaGravacao({ info: vertical, palavras: fala(`Funciona mesmo? Testei por trinta dias. ${"e deu certo para mim ".repeat(6)}`), roteiro: ROTEIRO });
    const itens = ["Grave com o celular em pé.", "Comece direto pelo gancho.", "Procure mais luz no rosto."];
    expect(regravarCoerente(itens, checagens)).toEqual(["Procure mais luz no rosto."]);
    expect(fatosParaIA(checagens)).toMatch(/em pé/);
    expect(fatosParaIA(checagens)).toMatch(/gancho do roteiro foi falado/);
  });

  it("formato medido deitado: o 'grave em pé' da IA repete o achado do código e sai; o resto do enquadramento fica", () => {
    const checagens = checagensDaGravacao({ info: { ...vertical, largura: 1920, altura: 1080 }, palavras: fala("oi tudo bem") });
    const itens = ["Grave com o celular em pé, no formato vertical.", "Afaste o microfone para que ele não tape o rosto."];
    expect(regravarCoerente(itens, checagens)).toEqual(["Afaste o microfone para que ele não tape o rosto."]);
  });

  it("revisão final: medida que pede regravar vem primeiro; pronto só sem regravar", () => {
    const checagens = checagensDaGravacao({ info: { ...vertical, largura: 1920, altura: 1080 }, palavras: fala("Funciona mesmo? Testei por trinta dias."), roteiro: ROTEIRO });
    const r = revisaoFinal(checagens, { rosto_no_primeiro_segundo: true, gancho_falado: "Funciona mesmo?", gancho_bate: true, luz: "boa", audio: "bom", vertical_9x16: false, regravar: ["Procure mais luz no rosto."], pronto: false });
    expect(r.pronto).toBe(false);
    expect(r.regravar[0]).toMatchObject({ origem: "medida", texto: expect.stringMatching(/em pé/) });
    // Depois da medida, o que a IA viu; os ajustes medidos vêm por último.
    const ia = r.regravar.findIndex((x) => x.origem === "ia");
    expect(r.regravar[ia]).toMatchObject({ texto: "Procure mais luz no rosto.", nivel: "regravar" });
    expect(r.regravar.slice(ia + 1).every((x) => x.nivel === "ajuste")).toBe(true);
    const sem = revisaoFinal(checagensDaGravacao({ info: vertical, palavras: fala(`Funciona mesmo? Testei por trinta dias. ${"e deu certo ".repeat(10)}`), roteiro: ROTEIRO }), null);
    expect(sem).toMatchObject({ pronto: true, regravar: [], ia: false });
  });
});

describe("contrato da tela 'O que melhorar' (Vitral)", () => {
  it("achados ordenados: alta antes de media e baixa, código antes da IA; pode publicar só sem alta; sem nota", async () => {
    const { achadosDaRevisao } = await import("@/lib/video/revisao");
    const palavras = fala("Oi pessoal tudo bem com vocês hoje eu quero contar uma coisa Funciona mesmo? Testei por trinta dias.", 1500);
    const checagens = checagensDaGravacao({ info: vertical, palavras, roteiro: ROTEIRO });
    const ia = { rosto_no_primeiro_segundo: true, gancho_falado: "Oi pessoal", gancho_bate: false, luz: "escura" as const, audio: "bom" as const, vertical_9x16: true,
      regravar: ["Procure mais luz no rosto.", "Evite repetir a frase do meio."],
      pontos: [{ texto: "Procure mais luz no rosto.", segundo: null, trecho: null }, { texto: "Evite repetir a frase do meio.", segundo: 3, trecho: null }], pronto: false };
    const achados = achadosDaRevisao(checagens, ia, palavras);
    expect(achados[0]).toMatchObject({ origem: "codigo", gravidade: "alta", regravar_trecho: true, trecho: expect.stringMatching(/^Oi pessoal/) });
    expect(achados[0].inicio_s).toBeGreaterThan(3);
    expect(achados.find((a) => a.o_que_fazer === "Procure mais luz no rosto.")).toMatchObject({ origem: "gemini", gravidade: "alta", regravar_trecho: false, inicio_s: 0, fim_s: null });
    const repetir = achados.find((a) => a.o_que_fazer.startsWith("Evite repetir"))!;
    expect(repetir).toMatchObject({ gravidade: "media", regravar_trecho: true, inicio_s: 3 });
    expect(repetir.trecho).toBeTruthy();
    expect(achados.at(-1)).toMatchObject({ gravidade: "baixa" });
    const ordem = { alta: 0, media: 1, baixa: 2 };
    for (let i = 1; i < achados.length; i++) expect(ordem[achados[i].gravidade]).toBeGreaterThanOrEqual(ordem[achados[i - 1].gravidade]);
    expect(new Set(achados.map((a) => a.id)).size).toBe(achados.length);
    for (const a of achados) expect(a.o_que_fazer).not.toMatch(/[—–]|\d+\/10|nota/);
  });

  it("revisaoParaTela: pode publicar sem achado alto; sem IA, só o código", async () => {
    const { revisaoParaTela } = await import("@/lib/video/revisao");
    const bom = revisaoParaTela(checagensDaGravacao({ info: vertical, palavras: fala(`Funciona mesmo? Testei por trinta dias. ${"e deu certo ".repeat(10)}`), roteiro: ROTEIRO }), null, []);
    expect(bom).toEqual({ estado: "pronta", pode_publicar: true, achados: [] });
    const deitado = revisaoParaTela(checagensDaGravacao({ info: { ...vertical, largura: 1920, altura: 1080 }, palavras: fala("oi tudo bem") }), null, []);
    expect(deitado).toMatchObject({ estado: "pronta", pode_publicar: false });
    expect(deitado.achados[0]).toMatchObject({ origem: "codigo", gravidade: "alta", regravar_trecho: false });
  });
});
