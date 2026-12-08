// Rodada 22, banca 14 (Bruno): o founder escolhe o jeito (receita) e o tamanho da legenda na edição. Este módulo é a parte pura: a lista das 11 receitas para a tela (nome simples, para que serve), os 4 tamanhos
// (P, M, G, GG = `legenda.tamanho_pct`, que o render já lê), qual é a recomendada e as trocas que mexem na edição sem perder o que o founder já corrigiu. Puro (sem Node, sem rede).
import type { EdicaoVideo } from "./contrato";
import { RECEITAS_DE_LEGENDA, RECEITAS_RECOMENDADAS, camposDaReceita, receitaDeLegenda, type IdDaReceitaDeLegenda } from "./legenda-catalogo";

/** Os 4 tamanhos da tela. M é o padrão do catálogo (80 px de linha no quadro de 1080); o render lê `tamanho_pct`. */
export const TAMANHOS_DA_TELA = [
  { id: "P", nome: "Pequena", pct: 85 },
  { id: "M", nome: "Média", pct: 100 },
  { id: "G", nome: "Grande", pct: 125 },
  { id: "GG", nome: "Enorme", pct: 150 },
] as const;
export type IdDoTamanho = (typeof TAMANHOS_DA_TELA)[number]["id"];

/** O tamanho da tela mais próximo do `tamanho_pct` da edição (sem valor, M). */
export function tamanhoDaEdicao(e: Pick<EdicaoVideo, "legenda">): IdDoTamanho {
  const pct = e.legenda.tamanho_pct ?? 100;
  return TAMANHOS_DA_TELA.reduce((m, t) => (Math.abs(t.pct - pct) < Math.abs(m.pct - pct) ? t : m)).id;
}

export function trocarTamanho(e: EdicaoVideo, id: IdDoTamanho): EdicaoVideo {
  const t = TAMANHOS_DA_TELA.find((x) => x.id === id)!;
  return { ...e, legenda: { ...e.legenda, tamanho_pct: t.pct } };
}

/** Nome de tela e "bom para" de cada receita, em palavras comuns (sem jargão do catálogo). */
export const TEXTOS_DA_RECEITA: Record<IdDaReceitaDeLegenda, { nome: string; bomPara: string }> = {
  "base-branca-sombra": { nome: "Clássica branca", bomPara: "Explicar, ensinar, entrevista. A palavra falada ganha cor." },
  "pilula-karaoke-caixa-alta": { nome: "Pílula que pula", bomPara: "Ritmo rápido e tecnologia. Um marcador salta de palavra em palavra." },
  "acende-e-italico-serifado": { nome: "A palavra acende", bomPara: "Fala calma e com conceitos. As próximas palavras aparecem apagadas." },
  "hierarquia-de-tamanho": { nome: "Palavra-chave grande", bomPara: "Números, nomes e vídeos curtos. As ligações ficam pequenas." },
  "caixa-alta-extranegrita-amarelo": { nome: "Letras fortes", bomPara: "Dinheiro, dados e ofertas. Tudo em maiúsculas, o número em destaque." },
  "editorial-serifa-em-caixa": { nome: "Editorial com fundo", bomPara: "Marca elegante e estética. Letra com serifa sobre uma caixa de fundo." },
  "acumula-relato-intimo": { nome: "Frase que se completa", bomPara: "Relato pessoal e bastidor. A frase vai se formando enquanto você fala." },
  "discreta-miuda": { nome: "Discreta", bomPara: "Quando há muita imagem na tela e a atenção deve ficar nela." },
  "caixa-cinematografica-lenta": { nome: "Cinematográfica", bomPara: "Reflexão e filme de marca. Caixa escura, ritmo lento." },
  "gigante-cinetica-uma-palavra": { nome: "Gigante, uma palavra", bomPara: "Só para frases de impacto: ocupa a tela e cobre o rosto." },
  "grande-aspiracional-blur": { nome: "Grande e suave", bomPara: "Opinião, executivo, investimento. Entra com um leve desfoque." },
};

export interface OpcaoDeLegenda { id: IdDaReceitaDeLegenda; nome: string; bomPara: string; recomendada: boolean; /** "virada" cobre o rosto: o motor só a usa na frase de impacto, mas o founder pode escolher. */ soImpacto: boolean }

/** A receita recomendada: a que o motor classificou para a fala; sem ela, as preferidas do catálogo (RECEITAS_RECOMENDADAS). */
export function receitasRecomendadas(e: Pick<EdicaoVideo, "legenda">): readonly IdDaReceitaDeLegenda[] {
  return e.legenda.receita_recomendada ? [e.legenda.receita_recomendada] : RECEITAS_RECOMENDADAS;
}

/** As 11 receitas, a recomendada primeiro e a escolhida logo depois; todas disponíveis. */
export function opcoesDeLegenda(e: Pick<EdicaoVideo, "legenda">): OpcaoDeLegenda[] {
  const rec = new Set<string>(receitasRecomendadas(e));
  const lista = RECEITAS_DE_LEGENDA.map((r) => ({ id: r.id, ...TEXTOS_DA_RECEITA[r.id], recomendada: rec.has(r.id), soImpacto: r.papel === "virada" }));
  const ordem = (o: OpcaoDeLegenda) => (o.recomendada ? 0 : o.id === e.legenda.receita ? 1 : o.soImpacto ? 3 : 2);
  return lista.map((o, i) => ({ o, i })).sort((a, b) => ordem(a.o) - ordem(b.o) || a.i - b.i).map((x) => x.o);
}

/** Troca a receita: aplica o que ela fixa (palavras por bloco, posição, janela) e mantém correções, tamanho, gancho e o resto. `null` volta ao estilo simples de antes. */
export function trocarReceita(e: EdicaoVideo, id: IdDaReceitaDeLegenda | null): EdicaoVideo {
  if (id === null) {
    const { receita: _r, posicao: _p, impactos: _i, conceitos: _c, ...resto } = e.legenda;
    void _r; void _p; void _i; void _c;
    return { ...e, legenda: resto };
  }
  const r = receitaDeLegenda(id);
  if (!r) return e;
  const { legenda, legenda_janela_ms } = camposDaReceita(r, { acento: e.legenda.cor_destaque, ...(e.legenda.impactos?.length ? { impactos: e.legenda.impactos } : {}), ...(e.legenda.conceitos?.length ? { conceitos: e.legenda.conceitos } : {}) });
  const { impactos: _i, conceitos: _c, ...limpa } = e.legenda;
  void _i; void _c;
  return {
    ...e,
    legenda: { ...limpa, ...legenda },
    ...(e.estilo_edicao ? { estilo_edicao: { ...e.estilo_edicao, legenda_janela_ms, origem: "founder" as const } } : {}),
  };
}
