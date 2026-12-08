// Rodada 22, banca 7: elementos com conteúdo derivado da fala e VARIADO (palavra, riscado, lista, antes→agora, digitado, ícone); pergunta só com a dúvida ainda aberta, sem fato novo e sem repetir a legenda.
import { describe, expect, it } from "vitest";
import { jaRespondida, lerConteudo, pedidosDoConteudo, promptDoConteudo, repeteALegenda } from "@/lib/video/broll/conteudo";
import type { PalavraFinal } from "@/lib/video/legenda";

const TEXTO = "Eu abri a clínica em dois mil e dezenove e contratei três recepcionistas antes de ter processo. Perdi 30 mil reais no primeiro ano. Hoje cuido de preço qualidade prazo antes de contratar. Nunca mais improviso nada com a equipe inteira.";
const palavras: PalavraFinal[] = TEXTO.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 3000 + indice * 400, fim_ms: 3000 + indice * 400 + 360 }));
const i = (w: string) => palavras.findIndex((p) => p.texto.toLowerCase().startsWith(w));
const ler = (c: unknown[]) => lerConteudo(JSON.stringify({ conteudos: c }), palavras);

describe("lerConteudo", () => {
  it("aceita pergunta curta que deriva da fala, não copia a legenda e ainda não foi respondida", () => {
    const r = ler([{ palavra_indice: i("improviso"), tipo: "pergunta", texto: "E se não houver processo?" }]);
    expect(r.conteudos[0]?.texto).toBe("E se não houver processo?");
  });
  it("recusa o que repete três palavras seguidas da fala, fato novo, número novo, formato e tipo desconhecido", () => {
    const r = ler([
      { palavra_indice: i("perdi"), tipo: "pergunta", texto: "Perdi 30 mil reais mesmo?" },
      { palavra_indice: i("perdi"), tipo: "pergunta", texto: "E se perder 50 mil reais?" },
      { palavra_indice: i("perdi"), tipo: "consequencia", texto: "Isso falira qualquer franquia?" },
      { palavra_indice: i("perdi"), tipo: "pergunta", texto: "Isso muda o quê" },
      { palavra_indice: i("perdi"), tipo: "pergunta", texto: "Mande sua dúvida nos comentários agora mesmo?" },
      { palavra_indice: i("perdi"), tipo: "desafio", texto: "Será?" },
    ]);
    expect(r.conteudos).toHaveLength(0);
    expect(r.recusados.map((x) => x.motivo.split(":")[0])).toEqual(["repete_a_legenda", "fato_novo", "fato_novo", "formato", "fato_novo", "tipo_desconhecido"]);
  });
  it("banca 6 do Bruno: não pergunta o que o fundador já está respondendo", () => {
    expect(jaRespondida("Por que contratar antes do processo?", i("contratei"), palavras)).toBe(true);
    const r = ler([{ palavra_indice: i("contratei"), tipo: "pergunta", texto: "Por que contratar antes do processo?" }]);
    expect(r.conteudos).toHaveLength(0);
    expect(r.recusados[0].motivo).toBe("ja_respondida");
    expect(jaRespondida("E se não houver processo?", i("improviso"), palavras)).toBe(false);
  });
  it("as perguntas são no máximo 20% dos elementos: o resto varia", () => {
    const r = ler([
      { palavra_indice: i("improviso"), tipo: "pergunta", texto: "E se não houver processo?" },
      { palavra_indice: i("hoje"), tipo: "consequencia", texto: "E se não houver processo?" },
      { palavra_indice: i("clínica"), tipo: "palavra_chave", texto: "clínica" },
      { palavra_indice: i("perdi"), tipo: "palavra_chave", texto: "Perdi" },
      { palavra_indice: i("equipe"), tipo: "palavra_chave", texto: "equipe" },
    ]);
    expect(r.conteudos.filter((c) => c.tipo === "pergunta" || c.tipo === "consequencia").length).toBeLessThanOrEqual(1);
    expect(r.recusados.map((x) => x.motivo)).toContain("pergunta_demais");
  });
  it("palavra-chave e riscado: a palavra tem de ser da fala (no máximo duas)", () => {
    const r = ler([
      { palavra_indice: i("clínica"), tipo: "palavra_chave", texto: "clínica" },
      { palavra_indice: i("improviso"), tipo: "riscado", texto: "improviso" },
      { palavra_indice: i("perdi"), tipo: "palavra_chave", texto: "faliu" },
      { palavra_indice: i("perdi"), tipo: "riscado", texto: "três palavras demais" },
    ]);
    expect(pedidosDoConteudo(r.conteudos, palavras).map((p) => `${p.modelo}:${p.texto}`)).toEqual(["palavra_chave:clínica", "riscado:improviso"]);
    expect(r.recusados.map((x) => x.motivo)).toEqual(["fora_da_fala", "fora_da_fala"]);
  });
  it("digitado: trecho exato da fala digitado numa caixa na velocidade em que é dito", () => {
    const r = ler([{ palavra_indice: i("hoje"), tipo: "digitado", texto: "cuido de preço qualidade prazo" }, { palavra_indice: i("hoje"), tipo: "digitado", texto: "cuido de tudo sozinho" }]);
    expect(r.conteudos).toHaveLength(1);
    const [p] = pedidosDoConteudo(r.conteudos, palavras);
    expect(p).toMatchObject({ modelo: "busca", texto: "cuido de preço qualidade prazo", digita_ms: 4 * 400 + 360 });
    expect(r.recusados[0].motivo).toBe("trecho_fora_da_fala");
  });
  it("ícone: o ícone da lista e a palavra da fala que o nomeia", () => {
    const r = ler([{ palavra_indice: i("reais"), tipo: "icone", icone: "dinheiro", texto: "reais" }, { palavra_indice: i("reais"), tipo: "icone", icone: "foguete", texto: "reais" }, { palavra_indice: i("reais"), tipo: "icone", icone: "dinheiro", texto: "ouro" }]);
    expect(pedidosDoConteudo(r.conteudos, palavras)).toEqual([{ palavra_indice: i("reais"), modelo: "icone", icone: "dinheiro" }]);
    expect(r.recusados).toHaveLength(2);
  });
  it("chips: itens da fala, na ordem, cada um entra no instante da palavra dele", () => {
    const r = ler([{ palavra_indice: i("hoje"), tipo: "chips", itens: ["preço", "qualidade", "prazo"] }]);
    expect(r.conteudos[0].indices).toEqual([i("preço"), i("qualidade"), i("prazo")]);
    const [p] = pedidosDoConteudo(r.conteudos, palavras);
    expect(p).toMatchObject({ modelo: "lista", itens: ["preço", "qualidade", "prazo"] });
    expect(p.entradas_ms).toEqual([200, 200 + 400, 200 + 800]);
    expect(ler([{ palavra_indice: 1, tipo: "chips", itens: ["prazo", "preço"] }]).recusados[0].motivo).toBe("itens_fora_de_ordem");
    expect(ler([{ palavra_indice: 1, tipo: "chips", itens: ["preço", "garantia"] }]).recusados[0].motivo).toBe("itens_fora_da_fala");
  });
  it("antes → agora: exatamente 2 itens da fala", () => {
    expect(ler([{ palavra_indice: i("contratei"), tipo: "antes_agora", itens: ["contratei", "cuido"] }]).conteudos).toHaveLength(1);
    expect(ler([{ palavra_indice: 1, tipo: "antes_agora", itens: ["contratei"] }]).recusados[0].motivo).toBe("itens_invalidos");
  });
  it("repeteALegenda e o prompt (tipos variados, pergunta só com dúvida aberta, nada de fato novo)", () => {
    expect(repeteALegenda("Perdi 30 mil reais?", palavras)).toBe(true);
    expect(repeteALegenda("Por que contratar antes?", palavras)).toBe(false);
    const p = promptDoConteudo({ palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000, perfil: "cartão no alto" });
    expect(p).toMatch(/dúvida ABERTA/);
    expect(p).toMatch(/NUNCA pergunte o que ela acabou de responder/);
    expect(p).toMatch(/VARIE/);
    expect(p).toMatch(/nenhum nome, número, preço/);
    expect(p).toContain("cartão no alto");
    for (const t of ["palavra_chave", "riscado", "antes_agora", "chips", "digitado", "icone"]) expect(p).toContain(t);
  });
});
