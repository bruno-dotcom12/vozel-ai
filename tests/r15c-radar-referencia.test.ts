import { describe, expect, it } from "vitest";
import { decidirReferencia, lerRespostaReferencia, PERGUNTAS_REFERENCIA, sinaisDeReferencia, type RespostaReferencia } from "@/lib/radar/referencia";
import { referenciaDoCandidato, viraisParaOLote, MIN_MODELOS_LOTE } from "@/lib/radar/origem";
import { referenciaDeTexto } from "@/lib/acervo/referencias";
import { SISTEMA_DNA } from "@/lib/radar/dna";
import { AGORA_R13, viral } from "./fixtures-r13";

const nao: RespostaReferencia = { vive_da_pessoa: "nao", temporario: "nao", historia_dos_criadores_sem_design: "nao", cara_de_ia: "nao", design_serve: "sim" };
const comArte = ["O erro que custa caro no fim do mês", "Primeiro passo: anote tudo por 30 dias", "Depois, corte o que não usa"];

describe("sinais em código", () => {
  it("casamento e luto valem em qualquer pessoa; prêmio e aniversário só quando quem posta fala de si", () => {
    expect(sinaisDeReferencia({ legenda: "O casal disse sim numa cerimônia à beira-mar", textosDaArte: [] }).evento_pessoal).toBe("casamento");
    expect(sinaisDeReferencia({ legenda: "Nossos profundos sentimentos aos familiares", textosDaArte: ["Fulano 1967 - 2026"] }).evento_pessoal).toBe("luto");
    expect(sinaisDeReferencia({ legenda: "Ser reconhecido no prêmio tem um significado especial pra mim", textosDaArte: comArte }).evento_pessoal).toBe("prêmio");
    expect(sinaisDeReferencia({ legenda: "O design brasileiro conquistou 84 prêmios no festival internacional", textosDaArte: comArte }).evento_pessoal).toBeNull();
    expect(sinaisDeReferencia({ legenda: "Feliz aniversário, amor", textosDaArte: [], tipoDeConta: "founder_pessoal" }).evento_pessoal).toBe("aniversário");
  });

  it("notícia com prazo: ato oficial, greve, eleição, regra nova, ou prazo com data; 'por 30 dias' não", () => {
    expect(sinaisDeReferencia({ legenda: "A Resolução nº 194 mudou as regras", textosDaArte: [] }).noticia_com_prazo).toBe("ato oficial");
    expect(sinaisDeReferencia({ legenda: "A greve chegou ao fim", textosDaArte: [] }).noticia_com_prazo).toBe("greve");
    expect(sinaisDeReferencia({ legenda: "O prazo foi adiado para março", textosDaArte: [] }).noticia_com_prazo).toBe("prazo");
    expect(sinaisDeReferencia({ legenda: "Anote tudo por 30 dias, antes que seja tarde", textosDaArte: comArte }).noticia_com_prazo).toBeNull();
    expect(sinaisDeReferencia({ legenda: "A IBM fez em 19 segundos uma tarefa de 110 anos", textosDaArte: comArte }).noticia_com_prazo).toBeNull();
  });

  it("arte sem texto, celebridade pelo DNA, perfil pessoal, múltiplo alto e o que exige", () => {
    const s = sinaisDeReferencia({ formato: "imagem", multiplo: 30, legenda: "Bom dia", textosDaArte: ["Obrigada!"], quemNaImagem: ["famoso", "criador"], exige: ["foto-founder", "foto-founder"] });
    expect(s).toMatchObject({ arte_sem_texto: true, celebridade: true, perfil_pessoal: true, multiplo_alto: true, insumo: ["foto-founder"] });
    expect(sinaisDeReferencia({ formato: "video", textosDaArte: [] }).arte_sem_texto).toBe(false);
  });
});

describe("resposta do modelo", () => {
  it("lê tolerante: sim, não, booleano e o que falta vira nao_sei", () => {
    expect(lerRespostaReferencia({ referencia: { vive_da_pessoa: "Sim", temporario: false, cara_de_ia: "não", design_serve: "talvez" } })).toEqual({
      vive_da_pessoa: "sim", temporario: "nao", historia_dos_criadores_sem_design: "nao_sei", cara_de_ia: "nao", design_serve: "nao_sei",
    });
    expect(lerRespostaReferencia({ outra: 1 })).toBeNull();
    expect(lerRespostaReferencia(null)).toBeNull();
  });

  it("as perguntas trazem o princípio do Bruno, sem travessão", () => {
    expect(PERGUNTAS_REFERENCIA).toMatch(/evento da vida pessoal/);
    expect(PERGUNTAS_REFERENCIA).toMatch(/Novidade que espanta qualquer pessoa/);
    expect(PERGUNTAS_REFERENCIA).not.toMatch(/—/);
  });

  it("vão no pedido da leitura do DNA (sem chamada a mais)", () => {
    expect(SISTEMA_DNA).toMatch(/"vive_da_pessoa"/);
    expect(SISTEMA_DNA).toMatch(/"referencia":\{"vive_da_pessoa":"nao"/);
  });
});

describe("decisão por dimensão", () => {
  const limpo = sinaisDeReferencia({ legenda: "Como dividir o salário", textosDaArte: comArte });

  it("sem sinal nem modelo, serve inteiro", () => {
    expect(decidirReferencia(limpo)).toEqual({ serve: { texto: true, design: true }, motivos: [] });
  });

  it("R1 pelo código sozinho: evento da vida pessoal sai inteiro", () => {
    const d = decidirReferencia(sinaisDeReferencia({ legenda: "O casal disse sim", textosDaArte: [] }));
    expect(d.serve).toEqual({ texto: false, design: false });
    expect(d.motivos[0]).toMatchObject({ codigo: "R1", por: "codigo" });
  });

  it("R1 pelo modelo: vive da pessoa, ou sem design nem história (design não serve e a arte não conta nada)", () => {
    expect(decidirReferencia(limpo, { ...nao, vive_da_pessoa: "sim" }).serve.texto).toBe(false);
    const semArte = sinaisDeReferencia({ formato: "imagem", legenda: "Bom sábado", textosDaArte: [] });
    expect(decidirReferencia(semArte, { ...nao, design_serve: "nao" })).toMatchObject({ serve: { texto: false, design: false }, motivos: [{ codigo: "R1", por: "modelo" }] });
    // Com texto na arte, o design que não serve só tira o design (R5), não o post.
    expect(decidirReferencia(limpo, { ...nao, design_serve: "nao" }).serve).toEqual({ texto: true, design: false });
  });

  it("R2 tira o texto e deixa o design", () => {
    expect(decidirReferencia(sinaisDeReferencia({ legenda: "A greve acabou", textosDaArte: comArte })).serve).toEqual({ texto: false, design: true });
    expect(decidirReferencia(limpo, { ...nao, temporario: "sim" }).serve).toEqual({ texto: false, design: true });
  });

  it("R3 sai inteiro; R4 e R6 só avisam", () => {
    expect(decidirReferencia(limpo, { ...nao, historia_dos_criadores_sem_design: "sim" }).serve).toEqual({ texto: false, design: false });
    const r4 = decidirReferencia(limpo, { ...nao, cara_de_ia: "sim" });
    expect(r4.serve).toEqual({ texto: true, design: true });
    expect(r4.motivos).toEqual([expect.objectContaining({ codigo: "R4", so_aviso: true })]);
    const r6 = decidirReferencia(sinaisDeReferencia({ legenda: "x", textosDaArte: comArte, exige: ["antes-depois-real"] }));
    expect(r6.serve.texto).toBe(true);
    expect(r6.motivos[0]).toMatchObject({ codigo: "R6", so_aviso: true });
  });

  it("o modelo não apaga o sinal forte do código", () => {
    const d = decidirReferencia(sinaisDeReferencia({ legenda: "O casal disse sim", textosDaArte: [] }), nao);
    expect(d.serve.texto).toBe(false);
    expect(d.motivos[0].por).toBe("codigo");
  });
});

describe("ligado no radar e no acervo", () => {
  it("o viral de origem lê a resposta do DNA", () => {
    const v = viral("v1") as Parameters<typeof referenciaDoCandidato>[0]["viral"];
    expect(referenciaDoCandidato({ viral: v }).serve.texto).toBe(true);
    const dna = { laminas: [], exige: [], referencia: { ...nao, temporario: "sim" } } as unknown as Parameters<typeof referenciaDoCandidato>[0]["dna"];
    expect(referenciaDoCandidato({ viral: v, dna }).serve).toEqual({ texto: false, design: true });
  });

  it("o lote tira o viral que vive da pessoa e fica com os outros", async () => {
    const bons = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`pt${i}`, { multiplo: 5 }));
    const casamento = { ...viral("casamento", { multiplo: 40 }), legenda_curta: "O casal disse sim numa noite memorável" };
    const r = await viraisParaOLote("fintech", { buscar: async () => [...bons, casamento], agora: AGORA_R13, dnas: async () => new Map(), embeddador: null });
    expect(r.posts.map((c) => c.viral.id)).not.toContain("casamento");
    expect(r.posts).toHaveLength(MIN_MODELOS_LOTE);
    expect(r.posts.every((c) => c.referencia?.serve.texto)).toBe(true);
  });

  it("as referências de escrita do acervo seguem o mesmo critério em código", () => {
    expect(referenciaDeTexto({ tipo_de_conta: "criador_especialista" }, { formato: "carrossel", multiplo: 9, legenda: "Como dividir um salário", laminas: comArte })).toBe(true);
    expect(referenciaDeTexto({ tipo_de_conta: "founder_pessoal" }, { formato: "carrossel", multiplo: 9, legenda: "Feliz aniversário, amor da minha vida", laminas: [] })).toBe(false);
    expect(referenciaDeTexto({ tipo_de_conta: "midia_noticia" }, { formato: "carrossel", multiplo: 9, legenda: "Greve dos bancários chega ao fim", laminas: comArte })).toBe(false);
  });
});
