import { describe, expect, it } from "vitest";
import {
  ajustePedidoSchema,
  aplicarOperacoes,
  naFronteira,
  nomeDaCor,
  resumoDasRecusas,
  tempoCurto,
  tempoNoFinal,
  tirarDosTrechos,
  unirTrechos,
  type Operacao,
} from "@/lib/video/ajuste";
import { duracaoFinalMs, edicaoVideoSchema, type EdicaoVideo, type Transcricao } from "@/lib/video/contrato";

// "o erro que eu mais vejo é o preço" dita em 0 a 20 s, uma palavra a cada 2 s (fala 1,5 s, pausa 0,5 s).
const texto = ["O", "erro", "que", "eu", "mais", "vejo", "é", "o", "preço", "caro"];
const t: Transcricao = {
  provedor: "whisper-1", idioma: "pt", texto: texto.join(" "),
  palavras: texto.map((p, i) => ({ texto: p, ini_ms: i * 2000, fim_ms: i * 2000 + 1500 })),
};
const DURACAO = 20_000;

const base = (): EdicaoVideo => ({
  versao: 3,
  trechos: [{ ini_ms: 0, fim_ms: 20_000 }],
  gancho_tela: { texto: "O erro que eu mais vejo", ini_ms: 0, fim_ms: 2500, padrao: { nome: "Erro comum", prova: { usuario: "x", multiplo: 6.2, visualizacoes: null, permalink: null }, por_que: "prende" } },
  legenda: { estilo: "destaque", cor_destaque: "#FFD400", fonte: "Inter", palavras_por_bloco: 3, correcoes: [] },
  duracao_alvo_s: 45,
  capa: { quadro_ms: 1000, texto: "O erro" },
  aparar: { inicio_ms: 0, fim_ms: 20_000 },
});

const aplicar = (ops: Operacao[], e = base()) => aplicarOperacoes(e, ops, t, DURACAO);

describe("banca 14: receita, tamanho e música", () => {
  it("troca a receita, o tamanho e a música, e a edição continua válida", () => {
    const r = aplicar([{ tipo: "legenda_receita", id: "editorial-serifa-em-caixa" }, { tipo: "legenda_tamanho_tela", tamanho: "G" }, { tipo: "musica", ativa: true, faixa: "180403" }]);
    expect(r.edicao.legenda).toMatchObject({ receita: "editorial-serifa-em-caixa", tamanho_pct: 125 });
    expect(r.edicao.musica).toEqual({ ativa: true, faixa: "180403" });
    expect(r.resumo).toEqual(["Jeito da legenda trocado", "Legenda no tamanho G", "Música trocada"]);
    expect(edicaoVideoSchema.safeParse(r.edicao).success).toBe(true);
  });
  it("som de teclado por voz", () => {
    const r = aplicar([{ tipo: "tique_teclado", ativo: false }]);
    expect(r.edicao.tique_teclado).toBe(false);
    expect(r.resumo).toEqual(["Som de teclado desligado"]);
  });
  it("desligar a música guarda a faixa de antes; \"nenhuma\" tira a receita", () => {
    const a = aplicar([{ tipo: "legenda_receita", id: "discreta-miuda" }, { tipo: "musica", ativa: true, faixa: "180403" }]).edicao;
    const b = aplicar([{ tipo: "musica", ativa: false }, { tipo: "legenda_receita", id: "nenhuma" }], a).edicao;
    expect(b.musica).toEqual({ ativa: false, faixa: "180403" });
    expect(b.legenda.receita).toBeUndefined();
  });
});

describe("trechos", () => {
  it("tira do meio, da ponta e de vários trechos", () => {
    expect(tirarDosTrechos([{ ini_ms: 0, fim_ms: 10 }], 3, 5)).toEqual([{ ini_ms: 0, fim_ms: 3 }, { ini_ms: 5, fim_ms: 10 }]);
    expect(tirarDosTrechos([{ ini_ms: 0, fim_ms: 10 }], 0, 5)).toEqual([{ ini_ms: 5, fim_ms: 10 }]);
    expect(tirarDosTrechos([{ ini_ms: 0, fim_ms: 4 }, { ini_ms: 6, fim_ms: 10 }], 3, 8)).toEqual([{ ini_ms: 0, fim_ms: 3 }, { ini_ms: 8, fim_ms: 10 }]);
  });

  it("junta o que se toca e ordena", () => {
    expect(unirTrechos([{ ini_ms: 8, fim_ms: 10 }, { ini_ms: 0, fim_ms: 3 }, { ini_ms: 3, fim_ms: 5 }, { ini_ms: 4, fim_ms: 6 }])).toEqual([{ ini_ms: 0, fim_ms: 6 }, { ini_ms: 8, fim_ms: 10 }]);
  });

  it("fronteira de palavra: começo e fim no meio de uma palavra levam a palavra inteira", () => {
    // "preço" vai de 16.000 a 17.500.
    expect(naFronteira(16_700, 17_200, t)).toEqual({ ini_ms: 16_000, fim_ms: 17_500 });
    // Na pausa entre palavras, fica onde está.
    expect(naFronteira(15_600, 17_800, t)).toEqual({ ini_ms: 15_600, fim_ms: 17_800 });
  });

  it("tempo curto", () => {
    expect(tempoCurto(12_400)).toBe("0:12");
    expect(tempoCurto(65_000)).toBe("1:05");
  });
});

describe("aplicar operações", () => {
  it("cortar a parte do preço: sai a palavra inteira, com resumo em segundos e tempos", () => {
    const r = aplicar([{ tipo: "cortar", ini_ms: 16_300, fim_ms: 17_400 }]);
    expect(r.edicao.trechos).toEqual([{ ini_ms: 0, fim_ms: 16_000 }, { ini_ms: 17_500, fim_ms: 20_000 }]);
    expect(r.resumo).toEqual(["Tirei 1,5 s, de 0:16 a 0:18"]);
    expect(r.aplicadas).toHaveLength(1);
    expect(r.edicao.versao).toBe(3);
    expect(edicaoVideoSchema.safeParse(r.edicao).success).toBe(true);
  });

  it("devolver um trecho cortado; devolver o que já está no vídeo é recusado", () => {
    const cortada = aplicar([{ tipo: "cortar", ini_ms: 4000, fim_ms: 8000 }]).edicao;
    const r = aplicar([{ tipo: "devolver", ini_ms: 4000, fim_ms: 8000 }], cortada);
    expect(r.edicao.trechos).toEqual([{ ini_ms: 0, fim_ms: 20_000 }]);
    expect(r.resumo[0]).toMatch(/^Voltei 4 s, de 0:04 a 0:08$/);
    expect(aplicar([{ tipo: "devolver", ini_ms: 0, fim_ms: 2000 }]).recusadas[0].motivo).toMatch(/já estava no vídeo/);
  });

  it("devolver fora do aparar estica o aparar", () => {
    const e = { ...base(), aparar: { inicio_ms: 4000, fim_ms: 20_000 } };
    const r = aplicar([{ tipo: "devolver", ini_ms: 0, fim_ms: 4000 }], e);
    expect(r.edicao.aparar.inicio_ms).toBe(0);
    expect(duracaoFinalMs(r.edicao)).toBe(20_000);
  });

  it("recusa corte fora do vídeo, invertido, repetido ou que esvazia o vídeo; as outras operações seguem", () => {
    const r = aplicar([
      { tipo: "cortar", ini_ms: 25_000, fim_ms: 30_000 },
      { tipo: "cortar", ini_ms: 5000, fim_ms: 4000 },
      { tipo: "cortar", ini_ms: 0, fim_ms: 20_000 },
      { tipo: "legenda_estilo", estilo: "caixa" },
      { tipo: "cortar", ini_ms: 2000, fim_ms: 3500 },
      { tipo: "cortar", ini_ms: 2000, fim_ms: 3500 },
    ]);
    expect(r.recusadas.map((x) => x.motivo)).toEqual([
      "Esse trecho não está dentro do vídeo.",
      "Esse trecho não está dentro do vídeo.",
      "Assim o vídeo ficaria vazio.",
      "Esse trecho já estava fora do vídeo.",
    ]);
    expect(r.aplicadas.map((x) => x.tipo)).toEqual(["legenda_estilo", "cortar"]);
    expect(r.edicao.legenda.estilo).toBe("caixa");
  });

  it("começa no 'o erro que eu mais vejo' e aparar em fronteira de palavra; resumo em segundos tirados ou devolvidos", () => {
    const r = aplicar([{ tipo: "aparar", inicio_ms: 2500, fim_ms: 17_000 }]);
    expect(r.edicao.aparar).toEqual({ inicio_ms: 2000, fim_ms: 17_500 });
    expect(r.resumo).toEqual(["Tirei 2 s do começo e 2,5 s do fim"]);
    const volta = aplicar([{ tipo: "aparar", inicio_ms: 0, fim_ms: 20_000 }], r.edicao);
    expect(volta.resumo).toEqual(["Voltei 2 s no começo e 2,5 s no fim"]);
    expect(aplicar([{ tipo: "aparar", inicio_ms: 9000, fim_ms: 3000 }]).recusadas).toHaveLength(1);
  });

  it("gancho com as regras de sempre (sem travessão, até 60 caracteres) e sem a prova do padrão", () => {
    const r = aplicar([{ tipo: "gancho", texto: "3 erros de quem abre MEI — e como evitar cada um deles sem gastar nada extra" }]);
    expect(r.edicao.gancho_tela.texto).not.toMatch(/—/);
    expect(r.edicao.gancho_tela.texto.length).toBeLessThanOrEqual(60);
    expect(r.edicao.gancho_tela.texto.startsWith("3 erros de quem abre MEI: e como")).toBe(true);
    expect(r.edicao.gancho_tela).not.toHaveProperty("padrao");
    expect(r.edicao.gancho_tela.fim_ms).toBe(2500);
    expect(aplicar([{ tipo: "gancho", texto: "—" }]).recusadas).toHaveLength(1);
  });

  it("gancho escrito pelo founder tira as sugestões do gancho vazio", () => {
    const vazio: EdicaoVideo = { ...base(), gancho_tela: { texto: "", ini_ms: 0, fim_ms: 2500, sugestoes: [{ nome: "Erro comum", modelo: "O erro que [quem] mais comete" }] } };
    const r = aplicar([{ tipo: "gancho", texto: "O erro que todo MEI comete" }], vazio);
    expect(r.edicao.gancho_tela).toMatchObject({ texto: "O erro que todo MEI comete" });
    expect(r.edicao.gancho_tela).not.toHaveProperty("sugestoes");
  });

  it("legenda: estilo, cor com nome no resumo, palavras por vez", () => {
    const r = aplicar([
      { tipo: "legenda_estilo", estilo: "salta" },
      { tipo: "legenda_cor", cor: "#ffd400" },
      { tipo: "palavras_por_bloco", n: 2 },
    ]);
    expect(r.edicao.legenda).toMatchObject({ estilo: "salta", cor_destaque: "#FFD400", palavras_por_bloco: 2 });
    expect(r.resumo).toEqual(["Legenda no estilo palavra que salta", "Cor de destaque da legenda: amarelo", "Legenda com 2 palavras por vez"]);
    expect(nomeDaCor("#123456")).toBe("#123456");
  });

  it("corrigir palavra: troca, apaga, substitui correção anterior; índice que não existe é recusado", () => {
    const e1 = aplicar([{ tipo: "corrigir_palavra", indice: 8, texto: "preço!" }]).edicao;
    const r = aplicar([{ tipo: "corrigir_palavra", indice: 8, texto: "valor" }, { tipo: "corrigir_palavra", indice: 9, texto: "" }, { tipo: "corrigir_palavra", indice: 99, texto: "x" }], e1);
    expect(r.edicao.legenda.correcoes).toEqual([{ indice: 8, texto: "valor" }, { indice: 9, texto: "" }]);
    expect(r.resumo).toEqual(['Troquei "preço" por "valor" na legenda', 'Tirei "caro" da legenda']);
    expect(r.recusadas[0].motivo).toMatch(/não está na fala/);
  });

  it("capa e duração alvo", () => {
    const r = aplicar([{ tipo: "capa", quadro_ms: 7000 }, { tipo: "duracao_alvo", s: 30 }, { tipo: "capa", quadro_ms: 99_000 }]);
    expect(r.edicao.capa.quadro_ms).toBe(7000);
    expect(r.edicao.duracao_alvo_s).toBe(30);
    expect(r.resumo).toEqual(["Capa no quadro de 0:07", "Duração alvo: 30 s"]);
    expect(r.recusadas).toHaveLength(1);
  });

  it("operação em formato errado (vinda da IA) é recusada sem quebrar", () => {
    const r = aplicar([{ tipo: "zoom", nivel: 2 } as unknown as Operacao, { tipo: "palavras_por_bloco", n: 9 } as Operacao]);
    expect(r.aplicadas).toEqual([]);
    expect(r.recusadas.map((x) => x.motivo)).toEqual(["Operação em formato inválido.", "Operação em formato inválido."]);
    expect(resumoDasRecusas(r.recusadas)).toEqual(["Não mudei: operação em formato inválido."]);
  });

  it("não mexe na edição de entrada e aplica em ordem (cortar depois devolver parte)", () => {
    const e = base();
    const r = aplicar([{ tipo: "cortar", ini_ms: 4000, fim_ms: 12_000 }, { tipo: "devolver", ini_ms: 6000, fim_ms: 8000 }], e);
    expect(e.trechos).toEqual([{ ini_ms: 0, fim_ms: 20_000 }]);
    expect(r.edicao.trechos).toEqual([{ ini_ms: 0, fim_ms: 4000 }, { ini_ms: 6000, fim_ms: 8000 }, { ini_ms: 12_000, fim_ms: 20_000 }]);
  });

  it("no máximo 12 operações por pedido", () => {
    const ops: Operacao[] = Array.from({ length: 20 }, () => ({ tipo: "duracao_alvo", s: 30 }));
    expect(aplicar(ops).aplicadas).toHaveLength(12);
  });
});

describe("pedido", () => {
  it("texto ou áudio, um de cada vez; versão e edição opcionais", () => {
    expect(ajustePedidoSchema.safeParse({ texto: "legenda amarela", versao: 3 }).success).toBe(true);
    expect(ajustePedidoSchema.safeParse({ gravacao_id: "44444444-4444-4444-8444-444444444444" }).success).toBe(true);
    expect(ajustePedidoSchema.safeParse({ texto: "oi", gravacao_id: "44444444-4444-4444-8444-444444444444" }).success).toBe(false);
    expect(ajustePedidoSchema.safeParse({}).success).toBe(false);
    expect(ajustePedidoSchema.safeParse({ texto: "ok", extra: 1 }).success).toBe(false);
    const escolha = { pedido: "corta o preço", pergunta: { texto: "Qual parte?", opcoes: ["0:04", "0:12", "As duas"] }, opcao: "As duas" };
    expect(ajustePedidoSchema.safeParse({ escolha, versao: 2 }).success).toBe(true);
    expect(ajustePedidoSchema.safeParse({ escolha, texto: "oi" }).success).toBe(false);
  });
});

describe("resumo no relógio do vídeo FINAL (o da prévia)", () => {
  // Vídeo final hoje: 0 a 6 s e 10 a 20 s do original (4 s cortados no meio).
  const comCorte = (): EdicaoVideo => ({ ...base(), trechos: [{ ini_ms: 0, fim_ms: 6000 }, { ini_ms: 10_000, fim_ms: 20_000 }] });

  it("tempoNoFinal: antes do corte igual; depois, descontando o que saiu; dentro do corte, no ponto do corte", () => {
    expect(tempoNoFinal(4000, comCorte())).toBe(4000);
    expect(tempoNoFinal(12_000, comCorte())).toBe(8000);
    expect(tempoNoFinal(8000, comCorte())).toBe(6000);
    const aparado = { ...comCorte(), aparar: { inicio_ms: 2000, fim_ms: 20_000 } };
    expect(tempoNoFinal(12_000, aparado)).toBe(6000);
  });

  it("cortar: tempos de antes do corte, como o founder viu na prévia", () => {
    // "preço" (16 a 17,5 s do original) está em 12 a 13,5 s do vídeo final.
    const r = aplicar([{ tipo: "cortar", ini_ms: 16_000, fim_ms: 17_500 }], comCorte());
    expect(r.resumo).toEqual(["Tirei 1,5 s, de 0:12 a 0:14"]);
  });

  it("devolver: tempos de depois, onde o trecho aparece agora", () => {
    const r = aplicar([{ tipo: "devolver", ini_ms: 6000, fim_ms: 10_000 }], comCorte());
    expect(r.resumo).toEqual(["Voltei 4 s, de 0:06 a 0:10"]);
  });

  it("capa no tempo do vídeo final", () => {
    expect(aplicar([{ tipo: "capa", quadro_ms: 14_000 }], comCorte()).resumo).toEqual(["Capa no quadro de 0:10"]);
  });
});

