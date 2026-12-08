// Rodada 13: a régua das notas do Bruno no portão. Rótulo que repete o destaque, dinheiro sem R$, rodapé longo na
// capa, lista numerada em mais de um post do lote, post que fugiu do esqueleto do viral de origem e cenário batido. O
// que dá para resolver em código sai resolvido (consertosDeCodigo, consertarListasDoLote).
import { describe, expect, it, vi } from "vitest";
import type { PostGerado, Rede } from "@/lib/types";
import { marcarPortao, portao, type ContextoPortao } from "@/lib/qualidade/portao";
import { consertarListasDoLote, consertosDeCodigo } from "@/lib/qualidade/portao-consertos";
import { viralOrigemDe, type CandidatoOrigem } from "@/lib/radar/origem";
import { aplicarPortaoComIa } from "@/lib/qualidade/portao-ia";
import type { LLM } from "@/lib/llm";
import { comChamadaDoMaterial } from "@/lib/motor/chamada-material";
import { receita, viral } from "./fixtures-r13";

/** Rodada 15, volta 2 (decisão do Bruno): o material por comentário só no post salvável que a pauta marcou (pode_lista). */
const doMaterial = <T extends object>(p: T): T => ({ ...p, pode_lista: true });

// Juiz da amostra final da R15: o post limpo termina com chamada na última lâmina e na legenda.
const LEGENDA = "Uma cliente perdeu o controle do caixa em março.\n\nHoje ela fecha o mês em 2 dias.\n\nE você? Conta nos comentários.";
const post = (extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Você sabe quanto cada boleto custa?",
  slides: [
    { titulo: "Você sabe quanto cada boleto custa?", texto: "" },
    { titulo: "A cliente abriu a planilha", texto: "E viu o buraco." },
    { titulo: "O que mudou", texto: "Ela passou a cobrar no dia." },
    { titulo: "E você?", texto: "Conta nos comentários." },
  ],
  legendas: { instagram: LEGENDA } as Record<Rede, string>, hashtags: [], padrao_inspirador: "", por_que: "", leitor: "decisor_empresa",
  gatilho_compartilhar: "identidade", ...extra,
});
const codigos = (p: PostGerado, ctx: ContextoPortao = {}) => portao(p, ctx).map((r) => r.codigo);

describe("rótulo que repete o destaque", () => {
  const p = post({ slides: [post().slides[0], { titulo: "O mês fechava em 8 dias úteis", texto: "Hoje fecha em 2.", visual: { tipo: "numero", destaque: "8 dias úteis" } }, ...post().slides.slice(2)] });
  // Últimos consertos da R15 (lâmina sem título no meio do carrossel): o título fica e o destaque repetido sai.
  it("reprova e o conserto tira o número em destaque repetido (o título fica)", () => {
    expect(codigos(p)).toContain("rotulo-repete-destaque");
    const c = consertosDeCodigo(p);
    expect(c.slides[1].titulo).toBe("O mês fechava em 8 dias úteis");
    expect(c.slides[1].visual).toBeUndefined();
    expect(c.slides[1].texto).toBe("Hoje fecha em 2.");
    expect(codigos(c)).not.toContain("rotulo-repete-destaque");
  });
  it("título que não repete o número passa", () => {
    const ok = post({ slides: [post().slides[0], { titulo: "Era assim antes", texto: "x", visual: { tipo: "numero", destaque: "8 dias úteis" } }, ...post().slides.slice(2)] });
    expect(codigos(ok)).not.toContain("rotulo-repete-destaque");
  });
});

describe("dinheiro sempre com R$", () => {
  it("'11 mil reais', 'perdeu 11 mil em' e o número em destaque de dinheiro ganham R$", () => {
    const p = post({
      gancho: "Ela perdeu 11 mil em 3 meses.",
      slides: [
        { titulo: "Ela perdeu 11 mil em 3 meses.", texto: "" },
        { titulo: "O custo do atraso", texto: "Eram 300 reais por boleto.", visual: { tipo: "numero", destaque: "11 mil", legenda: "de prejuízo" } },
        ...post().slides.slice(2),
      ],
      legendas: { instagram: "Ela perdeu 11 mil reais.\n\nHoje fatura 2 milhões.\n\nE você? Conta nos comentários." } as Record<Rede, string>,
    });
    expect(codigos(p)).toContain("dinheiro-sem-moeda");
    const c = consertosDeCodigo(p);
    expect(c.gancho).toBe("Ela perdeu R$ 11 mil em 3 meses.");
    expect(c.slides[1].texto).toBe("Eram R$ 300 por boleto.");
    expect(c.slides[1].visual).toEqual({ tipo: "numero", destaque: "R$ 11 mil", legenda: "de prejuízo" });
    expect(c.legendas.instagram).toBe("Ela perdeu R$ 11 mil.\n\nHoje fatura R$ 2 milhões.\n\nE você? Conta nos comentários.");
    expect(codigos(c)).not.toContain("dinheiro-sem-moeda");
  });
  it("número que não é dinheiro fica", () => {
    const p = post({ gancho: "Ela perdeu 11 mil seguidores em 3 meses.", slides: [{ titulo: "Perdi 5 em cada 10 clientes.", texto: "Custa 30 minutos por dia." }, ...post().slides.slice(1)] });
    expect(codigos(p)).not.toContain("dinheiro-sem-moeda");
    expect(consertosDeCodigo(p)).toEqual(p);
    expect(codigos(post({ gancho: "Ela perdeu R$ 11 mil em 3 meses." }))).not.toContain("dinheiro-sem-moeda");
  });
});

describe("rodapé longo na capa", () => {
  it("o subtítulo da capa com mais de 10 palavras sai (a história vai no texto grande)", () => {
    const p = post({ slides: [{ titulo: "Você sabe quanto cada boleto custa?", texto: "Neste carrossel eu mostro como a minha cliente descobriu o tamanho do buraco no caixa." }, ...post().slides.slice(1)] });
    expect(codigos(p)).toContain("capa-rodape-longo");
    expect(consertosDeCodigo(p).slides[0].texto).toBe("");
    expect(codigos(post({ slides: [{ titulo: "Você sabe quanto cada boleto custa?", texto: "A conta da minha cliente." }, ...post().slides.slice(1)] }))).not.toContain("capa-rodape-longo");
  });
});

describe("esqueleto do viral de origem", () => {
  const v = viral("orig", { laminas: 8 });
  const o = viralOrigemDe({ viral: v, emprestado: false } as CandidatoOrigem);
  const ctx: ContextoPortao = { receitaDe: (id) => (id === "orig" ? v.receita! : undefined) };
  it("post de 4 slides para um viral de 8 lâminas: reescrita com a sequência", () => {
    const r = portao(post({ viral_origem: o }), ctx).find((x) => x.codigo === "esqueleto-diferente");
    expect(r?.corrigir).toMatch(/8 lâminas/);
    expect(r?.corrigir).toMatch(/de 5 a 8 slides/);
  });
  // Rodada 14: menos lâminas que o viral passa até 60% dele (nunca esticar); abaixo disso, ou acima do viral, volta.
  it("dentro da faixa (até 60% do viral) passa; abaixo volta; sem viral de origem, a regra não roda", () => {
    const v6 = { ...v, receita: receita({ laminas: 6 }) };
    const v7 = { ...v, receita: receita({ laminas: 7 }) };
    expect(codigos(post({ viral_origem: o }), { receitaDe: () => v6.receita })).not.toContain("esqueleto-diferente");
    expect(codigos(post({ viral_origem: o }), { receitaDe: () => v7.receita })).toContain("esqueleto-diferente");
    expect(codigos(post(), ctx)).not.toContain("esqueleto-diferente");
  });
});

describe("item para salvar só quando o viral salva por lista", () => {
  it("post de viral que se sustenta pelo compartilhar não precisa de lista", () => {
    const o = viralOrigemDe({ viral: viral("orig"), emprestado: false } as CandidatoOrigem);
    expect(codigos(post({ viral_origem: o, gatilho_salvar: "nenhum" }))).not.toContain("sem-item-salvavel");
    // Sem viral de origem, a regra de antes vale.
    expect(codigos(post())).toContain("sem-item-salvavel");
    // Viral que salva por checklist: precisa do item.
    expect(codigos(post({ viral_origem: o, gatilho_salvar: "checklist" }))).toContain("sem-item-salvavel");
  });
});

describe("lista numerada em mais de um post do lote", () => {
  const comLista = (id: string) => post({ id, legendas: { instagram: "Antes de assinar, pergunte:\n\n1. Quem paga a multa?\n2. Qual é o prazo\n3. Tem reajuste?\n\n#contrato" } as Record<Rede, string> });
  // Pauta de verificação da R13: lista repetida no lote é régua interna (log), sem aviso ao founder.
  it("o segundo post com lista conta no log, sem aviso; o conserto junta a lista numa frase", () => {
    const lote = [comLista("a"), comLista("b"), post({ id: "c" })];
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const marcados = marcarPortao(lote, {});
    expect(log.mock.calls.flat().join("\n")).toMatch(/interno: b .*lista_repetida_no_lote_apos_reescrita/);
    expect(log.mock.calls.flat().join("\n")).not.toMatch(/interno: a .*lista_repetida/);
    log.mockRestore();
    expect(marcados[1].precisa_revisao?.join(" ") ?? "").not.toMatch(/lista numerada/);
    expect(marcados[0].precisa_revisao?.join(" ") ?? "").not.toMatch(/lista numerada/);
    const c = consertarListasDoLote(lote);
    expect(c[0]).toBe(lote[0]);
    expect(c[1].legendas.instagram).toBe("Antes de assinar, pergunte:\n\nQuem paga a multa? Qual é o prazo. Tem reajuste?\n\n#contrato");
    expect(marcarPortao(c, {})[1].precisa_revisao?.join(" ") ?? "").not.toMatch(/lista numerada/);
  });
});

describe("o que o código resolve não vai ao modelo", () => {
  it("post só com dinheiro sem R$: consertado sem chamada, e a primeira passada conta o código", async () => {
    let chamadas = 0;
    const llm: LLM = { nome: "f", gerar: async () => { chamadas++; return "{}"; } };
    // Rodada 15B: a legenda sem número (o "2 dias" só na legenda reprovaria por prova-so-na-legenda, que vai ao modelo).
    // Rodada 15C: a última lâmina com uma chamada específica ("Conta nos comentários" agora é chamada genérica e vai ao modelo).
    // Rodada 16, texto claro: o título "O que mudou" é rótulo de papel (molde-a-mostra, que vai ao modelo); aqui a lâmina
    // conta o fato.
    const meio = post().slides.slice(1, -1).map((x) => (x.titulo === "O que mudou" ? { ...x, titulo: "Ela mudou o dia da cobrança" } : x));
    const p = post({ id: "p1", gancho: "Ela perdeu 11 mil em 3 meses.", slides: [{ titulo: "Ela perdeu 11 mil em 3 meses.", texto: "" }, ...meio, { titulo: "E você?", texto: "Manda para a sócia que confere os boletos." }], gatilho_salvar: "nenhum",
      legendas: { instagram: "Uma cliente perdeu o controle do caixa.\n\nManda para a sócia que confere os boletos." } as Record<Rede, string>,
      viral_origem: viralOrigemDe({ viral: viral("orig"), emprestado: false } as CandidatoOrigem) });
    const r = await aplicarPortaoComIa([p], llm, {}, { checar: async () => [] });
    expect(chamadas).toBe(0);
    expect(r.posts[0].gancho).toBe("Ela perdeu R$ 11 mil em 3 meses.");
    expect(r.primeiraPassada.get("p1")).toContain("dinheiro-sem-moeda");
    expect(r.posts[0].precisa_revisao ?? []).toEqual([]);
  });
});

describe("chamada do material por DM só no post de viral que salva por lista", () => {
  const comItens = (extra: Partial<PostGerado>) => post({ template: "lista", slides: [{ titulo: "Antes de assinar", texto: "" }, { titulo: "1. Multa", texto: "" }, { titulo: "2. Prazo", texto: "" }, { titulo: "3. Reajuste", texto: "" }], assunto: "contrato de aluguel", ...extra });
  const o = viralOrigemDe({ viral: viral("orig"), emprestado: false } as CandidatoOrigem);
  it("viral que vive do compartilhar: o convite fica o do post", () => {
    const p = comItens({ viral_origem: o, gatilho_salvar: "nenhum" });
    expect(comChamadaDoMaterial(p)).toBe(p);
  });
  it("viral que salva por checklist, ou post sem viral: a chamada entra como antes", () => {
    expect(comChamadaDoMaterial(doMaterial(comItens({ viral_origem: o, gatilho_salvar: "checklist" }))).legendas.instagram).toMatch(/Comenta \S+ que eu te mando em PDF/);
    expect(comChamadaDoMaterial(doMaterial(comItens({}))).legendas.instagram).toMatch(/Comenta \S+ que eu te mando em PDF/);
  });
});

describe("cenário inventado (regra geral, sem lista; mais casos em r13-motor-geral)", () => {
  it("cenário contado como caso real fora dos materiais da marca reprova; com ele nos materiais, passa", () => {
    const p = post({ gancho: "O dono de uma distribuidora de bebidas me ligou às 22h." });
    expect(codigos(p, { fontes: "Atendemos clínicas." })).toContain("cenario-inventado");
    expect(codigos(p, { fontes: "Atendemos a distribuidora de bebidas do Zé." })).not.toContain("cenario-inventado");
  });
});
