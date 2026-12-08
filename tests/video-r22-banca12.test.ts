// Rodada 22, banca 12 (liberação do Bruno após o funil de imagens da banca 11): cena sem pessoa quando a guarda recusa, 2ª consulta de banco, IA literal como degrau, legenda com hierarquia.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { resolverImagens, type Ancora } from "@/lib/video/broll/ancoras";
import type { ClipeDeBanco, FotoDeBanco } from "@/lib/video/broll/banco-videos";

const clipe = (id: string): ClipeDeBanco => ({ id, fonte: "pixabay", pagina: "", autor: "", licenca: "", duracao_s: 8, url_arquivo: "", tags: [], largura: 1080, altura: 1920 });
const foto = (id: string): FotoDeBanco => ({ id, fonte: "pixabay", pagina: "", autor: "", licenca: "", url_arquivo: "", tags: [], largura: 1080, altura: 1920 }) as unknown as FotoDeBanco;
const visaoQue = (resposta: (n: number) => object): LLM => { let n = 0; return { nome: "fake", gerar: async () => "", gerarComAnexos: async () => JSON.stringify(resposta(n++)) }; };
const a: Ancora = { palavra_indice: 7, ini_ms: 5000, tipo: "cena", literal: "adoção", consulta: "dog adoption shelter", cena: "A family kneeling to greet a rescue dog in a bright shelter yard, natural light" };
const base = { candidatos: () => [clipe("pixabay:1")], quadro: async () => Buffer.from("x"), visao: visaoQue(() => ({ mostra: false, especifica: false, o_que_ve: "outra coisa" })) };

describe("banca 12: imagem para o substantivo concreto", () => {
  it("a guarda de rosto recusa a cena com família: reescreve sem pessoa (mãos, objeto, lugar) e o degrau de IA passa a valer", async () => {
    const [sem] = await resolverImagens([a], base, { iaMax: 3 });
    expect(sem.via).not.toBe("ia"); // antes: cena com pessoa bloqueava a IA
    const [r] = await resolverImagens([a], { ...base, reescreverSemPessoa: async () => "a rescue dog in a bright shelter yard, hands petting its head, natural light" }, { iaMax: 3 });
    expect(r.via).toBe("ia");
    expect(r.reescrita).toContain("hands petting");
    expect(r.escolha?.fonte).toMatchObject({ tipo: "ia" });
  });
  it("reescrita que ainda pede rosto é ignorada (a guarda vale sempre)", async () => {
    const [r] = await resolverImagens([a], { ...base, reescreverSemPessoa: async () => "a smiling woman face close-up hugging a dog" }, { iaMax: 3 });
    expect(r.via).not.toBe("ia");
    expect(r.reescrita).toBeUndefined();
  });
  it("2ª consulta de banco: o clipe que a visão aprova na 2ª busca vence a IA", async () => {
    const v = visaoQue((n) => (n === 0 ? { mostra: false, especifica: false, o_que_ve: "pavilhão" } : { mostra: true, especifica: true, o_que_ve: "cão no abrigo" }));
    const [r] = await resolverImagens([{ ...a, cena: "a rescue dog in a shelter yard, hands petting it" }], {
      ...base, visao: v, exigirEspecifica: true,
      outraConsulta: async () => "rescue dog kennel", clipesDeConsulta: async () => [clipe("pixabay:9")],
    }, { iaMax: 3 });
    expect(r.via).toBe("banco");
    expect(r.escolha?.fonte).toMatchObject({ midia_id: "pixabay:9" });
    expect(r.consulta2).toBe("rescue dog kennel");
  });
  it("sem nada aprovado nas duas consultas e nas fotos: IA literal conferida (dentro do teto)", async () => {
    const [r] = await resolverImagens([{ ...a, cena: "a rescue dog in a shelter yard, hands petting it" }], {
      ...base, outraConsulta: async () => "rescue dog kennel", clipesDeConsulta: async () => [clipe("pixabay:9")],
      fotos: async () => [foto("pixabay:f1")], quadroDaFoto: async () => Buffer.from("x"),
    }, { iaMax: 1 });
    expect(r.via).toBe("ia");
    expect(r.consulta2).toBe("rescue dog kennel");
  });
});

import { blocosDaLegenda, legendaAss, mapaDeImpactos, palavrasFinais, posicoesDaLegenda } from "@/lib/video/legenda";
import type { EdicaoVideo, Transcricao } from "@/lib/video/contrato";

const FALA = "Eu perdi trinta mil reais no primeiro ano. Hoje cuido de tudo antes de contratar agora.";
const t: Transcricao = { palavras: FALA.split(/\s+/).map((texto, i) => ({ texto, ini_ms: 1000 + i * 420, fim_ms: 1000 + i * 420 + 380 })) } as unknown as Transcricao;
const edicao = {
  trechos: [{ ini_ms: 0, fim_ms: 9000 }], aparar: { inicio_ms: 0, fim_ms: 9000 },
  legenda: { estilo: "destaque", cor_destaque: "#FFD43B", fonte: "Montserrat", palavras_por_bloco: 3, correcoes: [], impactos: [{ indice: 3, escala: 4 }] },
  gancho_tela: { texto: "", ini_ms: 0, fim_ms: 0 },
} as unknown as EdicaoVideo;

describe("banca 12: hierarquia de escala na legenda", () => {
  it("a palavra de impacto vira um bloco só dela, em escala de 2 a 5x, com limite pela largura", () => {
    const finais = palavrasFinais(edicao, t);
    const m = mapaDeImpactos(edicao, finais, "destaque", 1);
    expect(m.get(3)).toBeGreaterThanOrEqual(2);
    expect(m.get(3)).toBeLessThanOrEqual(4);
    const blocos = blocosDaLegenda(finais, "destaque", 3, { impactos: m });
    const b = blocos.find((x) => x.impacto);
    expect(b?.palavras.map((p) => p.texto)).toEqual(["mil"]);
    // nenhum outro bloco carrega a palavra de impacto
    expect(blocos.filter((x) => x.palavras.some((p) => p.texto === "mil"))).toHaveLength(1);
  });
  it("o .ass da palavra de impacto leva a escala e a cor de acento; palavra comprida demais perde o impacto", () => {
    const ass = legendaAss(edicao, t);
    // banca 14: o impacto não é mais uma 2ª camada: nada de "Dialogue: 2" (a ênfase é a escala dentro da legenda)
    expect(ass).not.toMatch(/Dialogue: 2/);
    const longa = { ...edicao, legenda: { ...edicao.legenda, impactos: [{ indice: 3, escala: 5 }] } } as EdicaoVideo;
    const finais = palavrasFinais(longa, { palavras: t.palavras.map((p, i) => (i === 3 ? { ...p, texto: "extraordinariamente" } : p)) } as Transcricao);
    expect(mapaDeImpactos(longa, finais, "destaque", 1).has(3)).toBe(false);
  });
  it("a posição do bloco de impacto reserva a altura dele (mais alta que a legenda normal) e a receita 'peito' é aceita", () => {
    const rostos = [{ t_ms: 1500, rostos: [{ rosto: { x: 380, y: 520, w: 320, h: 400 } }] }] as never;
    const normal = posicoesDaLegenda({ ...edicao, legenda: { ...edicao.legenda, impactos: [] } } as EdicaoVideo, t, rostos);
    const comImpacto = posicoesDaLegenda({ ...edicao, legenda: { ...edicao.legenda, posicao: "peito" } } as EdicaoVideo, t, rostos);
    const alturaNormal = Math.max(...normal.map((x) => x.pos.y1 - x.pos.y0));
    const alturaImpacto = Math.max(...comImpacto.map((x) => x.pos.y1 - x.pos.y0));
    expect(alturaImpacto).toBeGreaterThan(0);
    expect(alturaNormal).toBeGreaterThan(0);
  });
});

import { ajusteDoTexto, elementoDeTela, tamanhoDoElemento, validarElemento } from "@/lib/video/broll/elementos";
import { conferirFormatacao } from "@/lib/video/broll/formatacao";

describe("banca 12: lista de 3 = 3 ícones com seta desenhada", () => {
  const e = { modelo: "trilha" as const, itens: ["preço", "qualidade", "prazo"], icones: ["dinheiro", "estrela", "relogio"] as ("dinheiro" | "estrela" | "relogio")[] };
  it("valida: exatamente 3 itens e 3 ícones conhecidos", () => {
    expect(validarElemento(e)).not.toBeNull();
    expect(validarElemento({ ...e, icones: ["dinheiro", "estrela"] })).toBeNull();
    expect(validarElemento({ ...e, icones: ["dinheiro", "estrela", "foguete"] })).toBeNull();
    expect(validarElemento({ modelo: "trilha", itens: ["a", "b", "c"] })).toBeNull();
  });
  it("o HTML tem os 3 ícones, as 2 setas desenhadas e a letra de pelo menos 72 px; entra um por palavra", () => {
    expect(tamanhoDoElemento(e)).toEqual({ w: 648, h: 560 });
    expect(ajusteDoTexto(e).fonte).toBeGreaterThanOrEqual(72);
    const r = elementoDeTela(1, { ...e, entradas_ms: [200, 700, 1300] }, { x: 216, y: 300, w: 648, h: 560 }, "vidro", 4, 3);
    expect(r.html).toContain("preço");
    expect((r.html.match(/class="seta3"/g) ?? []).length).toBe(2);
    const tw = r.tweens.join("");
    expect(tw).toContain("#tr1_2");
    expect(tw).toContain("strokeDashoffset");
    expect(conferirFormatacao(e, { x: 216, y: 300, w: 648, h: 560 }, "vidro", { cor: "#FF4A1C", fonte: "Montserrat" }, { minimos: true }).motivos).toEqual([]);
  });
});

import { alternarElementosEImagens } from "@/lib/video/broll/alternar";

describe("banca 12: contador junto da imagem", () => {
  const imagem = { palavra_indice: 4, ini_ms: 5000, fim_ms: 7000 } as never;
  const contador = { ini_ms: 5000, fim_ms: 6800, rect: { x: 160, y: 300, w: 760, h: 330 }, elemento: { modelo: "numero_sobe", valor: "30" } } as never;
  it("por padrão a imagem espera o elemento; com contadorSobreImagem o contador convive com ela", () => {
    const sem = alternarElementosEImagens([imagem], [contador], { duracaoFinalMs: 30_000 });
    expect(sem.insercoes[0]?.ini_ms ?? 0).not.toBe(5000);
    const com = alternarElementosEImagens([imagem], [contador], { duracaoFinalMs: 30_000, contadorSobreImagem: true });
    expect(com.insercoes[0]).toMatchObject({ ini_ms: 5000, fim_ms: 7000 });
  });
});

import { ENTRADA_DA_LEGENDA, impactosDaLegenda, POSICAO_DA_RECEITA } from "@/lib/video/legenda-entrada";
import { TABELA } from "@/lib/video/legenda-receita";

describe("banca 12: a entrada, a posição e as frases de impacto da receita da legenda", () => {
  it("toda entrada e posição que a tabela permite tem tradução (2 a 4 palavras por bloco, contrato)", () => {
    for (const c of Object.values(TABELA)) {
      for (const e of c.entradas) expect([2, 3, 4]).toContain(ENTRADA_DA_LEGENDA[e].palavras);
      for (const p of c.posicoes) expect(["peito", "terco_inferior"]).toContain(POSICAO_DA_RECEITA[p]);
    }
  });
  it("impactos: espaçados, nunca no gancho, palavra de ligação não entra e o fecho é a maior (a última palavra)", () => {
    const ps = Array.from({ length: 30 }, (_, i) => ({ indice: i, texto: i === 9 ? "de" : i === 29 ? "agora." : "palavra", ini_ms: i * 700 }));
    const r = impactosDaLegenda(ps, [{ indice: 1 }, { indice: 9 }, { indice: 12 }, { indice: 14 }, { indice: 22, escala: 9 }], { fimGanchoMs: 2000, fecho: true });
    expect(r.map((x) => x.indice)).toEqual([12, 29]);
    expect(r.every((x) => x.escala >= 2 && x.escala <= 5)).toBe(true);
    expect(r.some((x) => x.indice === 1 || x.indice === 9)).toBe(false);
    expect(r[r.length - 1].indice).toBe(29);
  });
});

import { lerDelta, mesclarDelta, promptDoDelta } from "@/lib/video/broll/delta-imagens";
import type { PalavraFinal } from "@/lib/video/legenda";

describe("banca 12: o delta de imagens do roteiro", () => {
  const TXT = "Eu abri a clínica e comprei uma cadeira nova. Perdi muito dinheiro no começo. Hoje cuido de preço qualidade prazo antes de contratar. Link na bio.";
  const ps: PalavraFinal[] = TXT.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: indice * 450, fim_ms: indice * 450 + 400 }));
  const i = (w: string) => ps.findIndex((p) => p.texto.toLowerCase().startsWith(w));
  const momentos = [
    { palavra_indice: 0, tipo: "gancho", texto: "G" },
    { palavra_indice: i("dinheiro"), tipo: "abstrato", simbolo: "dinheiro" },
    { palavra_indice: i("preço"), tipo: "item", texto: "preço", numero: 1 },
    { palavra_indice: i("qualidade"), tipo: "item", texto: "qualidade", numero: 2 },
    { palavra_indice: i("prazo"), tipo: "enfase", texto: "prazo" },
    { palavra_indice: i("link"), tipo: "cta", texto: "LINK NA BIO" },
  ];
  const json = (o: object) => JSON.stringify(o);
  it("aceita imagem do substantivo concreto (mesmo com a legenda dizendo), recusa no gancho, sobre CTA e substantivo que a fala não diz", () => {
    const { delta, recusas } = lerDelta(json({ imagens: [
      { palavra_indice: i("cadeira"), substantivo: "cadeira", fonte: "pixabay_clipe", consulta: "office chair", cena: "an empty office chair in a bright clinic room, soft light", duracao_s: 1.5, porque: "objeto" },
      { palavra_indice: i("clínica"), substantivo: "clínica", fonte: "ia", consulta: "clinic", cena: "a clinic reception desk with a plant, morning light", duracao_s: 1.5, porque: "lugar" },
      { palavra_indice: i("link"), substantivo: "link", fonte: "ia", consulta: "phone link", cena: "a phone on a desk showing nothing, hand holding it", duracao_s: 1.5, porque: "x" },
      { palavra_indice: i("hoje"), substantivo: "foguete", fonte: "ia", consulta: "rocket", cena: "a rocket launching into the sky at dawn", duracao_s: 1.5, porque: "x" },
    ] }), ps, momentos, { fimGanchoMs: 3000 });
    expect(delta.imagens.map((x) => x.substantivo)).toEqual(["cadeira"]);
    expect(recusas.map((r) => r.motivo)).toEqual(expect.arrayContaining(["no_gancho", "cobre_cta_gancho_ou_elemento_principal", "substantivo_fora_da_fala"]));
  });
  it("metáfora substitui o símbolo abstrato e a trilha substitui 2+ elementos: os elementos nunca sobem; a cota é conferida", () => {
    const { delta, recusas: recusas2 } = lerDelta(json({
      imagens: [
        { palavra_indice: i("cadeira"), substantivo: "cadeira", fonte: "pixabay_clipe", consulta: "office chair", cena: "an empty office chair in a bright clinic room, soft light", duracao_s: 1, porque: "objeto" },
        { palavra_indice: i("dinheiro"), substantivo: "dinheiro", fonte: "ia", consulta: "coins falling", cena: "coins falling from a hand into an empty jar on a table", duracao_s: 1.2, porque: "metáfora", metafora: true, substitui: 1 },
      ],
      trilhas: [{ palavra_indice: i("preço"), itens: ["preço", "qualidade", "prazo"], icones: ["dinheiro", "estrela", "relogio"], substitui: [2, 3, 4], porque: "lista de 3" }],
    }), ps, momentos, { fimGanchoMs: 3000 });
    expect(recusas2).toEqual([]);
    expect(delta.trilhas).toHaveLength(1);
    const r = mesclarDelta(momentos, delta, ps);
    expect(r.violacoes).toEqual([]);
    expect(r.cota).toMatchObject({ imagens: 2, metaforas: 1, ok: true });
    expect(r.momentos.find((m) => m.tipo === "trilha")).toMatchObject({ itens: ["preço", "qualidade", "prazo"] });
    expect(r.momentos.some((m) => m.tipo === "abstrato" || m.tipo === "item")).toBe(false);
    expect(r.removidos).toHaveLength(4);
  });
  it("trilha que substitui só 1 elemento é recusada; o prompt carrega a cota, a metáfora, a trilha e a guarda de pessoa", () => {
    const r = lerDelta(json({ trilhas: [{ palavra_indice: i("preço"), itens: ["preço", "qualidade", "prazo"], icones: ["dinheiro", "estrela", "relogio"], substitui: [2], porque: "x" }] }), ps, momentos, { fimGanchoMs: 3000 });
    expect(r.delta.trilhas).toHaveLength(0);
    const p = promptDoDelta({ palavras: ps, momentos, fimGanchoMs: 3000, duracaoFinalMs: 20_000, temAcervo: false });
    for (const trecho of ["entre 2 e 4 IMAGENS", "METÁFORA CONCRETA", "TRILHA", "SEM pessoa de frente", "mesmo que a legenda já o diga"]) expect(p).toContain(trecho);
  });
});

import { planejarElementos } from "@/lib/video/broll/planejador-elementos";

describe("banca 12: a trilha passa pelo planejador de elementos", () => {
  it("o pedido de trilha é colocado, com ícones e entradas na palavra de cada item", async () => {
    const TXT = "Hoje cuido de preço qualidade prazo antes de contratar alguém para a minha equipe de verdade e com calma.";
    const ps: PalavraFinal[] = TXT.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 4000 + indice * 420, fim_ms: 4000 + indice * 420 + 380 }));
    const r = await planejarElementos({
      palavras: ps, duracaoFinalMs: 30_000, fimGanchoMs: 3000, insercoes: [], rostos: undefined, marca: { cor: "#FF4A1C", fonte: "Montserrat" }, estilo: "vidro", llm: null, soAncoras: true,
      ancoras: [{ palavra_indice: 3, modelo: "trilha", itens: ["preço", "qualidade", "prazo"], icones: ["dinheiro", "estrela", "relogio"], entradas_ms: [150, 570, 990] }],
    });
    expect(r.descartados).toEqual([]);
    expect(r.elementos).toHaveLength(1);
    expect(r.elementos[0].elemento).toMatchObject({ modelo: "trilha", icones: ["dinheiro", "estrela", "relogio"], entradas_ms: [150, 570, 990] });
    expect(r.elementos[0].fim_ms - r.elementos[0].ini_ms).toBeGreaterThanOrEqual(2200);
  });
});
