// Rodada 22, banca 12: o CATÁLOGO DE LEGENDAS dos virais (Prisma, 12/10: docs/rodada-22-video/catalogo-legendas-virais.json, 11 receitas) como receitas de legenda do motor. Cada receita define fonte, tamanho,
// caixa, posição, entrada e o MECANISMO do grifo; o grifo palavra a palavra é constante em TODAS (grifo_universal): a palavra falada naquele instante, nunca artigo ou conector. A escolha é por vídeo/contexto,
// com semente da pauta, veto das últimas 5 combinações da conta (receita + acento + posição) e veto das receitas que outro vídeo da mesma banca já usou. A frase de impacto é camada própria (legenda.ts).
// Puro (sem Node, sem rede).
import { createHash } from "./hash-puro";
import { IDS_DE_RECEITA_DE_LEGENDA, type IdDaReceitaDeLegenda } from "./legenda-catalogo-ids";
import { contrasteDeCores } from "./legenda-receita";

export { IDS_DE_RECEITA_DE_LEGENDA, type IdDaReceitaDeLegenda };

export type MecanismoDoGrifo = "cor" | "cor_escala" | "pilula" | "escala_peso" | "acende" | "peso" | "peso_cor" | "acumula" | "opacidade";
export type ContextoDoCatalogo = "tutorial técnico / IA / ferramenta" | "finanças / dados / notícia" | "marca premium / estética" | "relato pessoal / bastidor / saúde" | "narrativa, filme de marca" | "gancho e momentos de virada" | "podcast / executivo" | "muito elemento ou B-roll";

export interface ReceitaDeLegenda {
  id: IdDaReceitaDeLegenda;
  nome: string;
  /** Banca 13 (Bruno): false = só OPÇÃO que o founder escolhe (o motor nunca a recomenda sozinho). */
  automatica: boolean;
  /** "base": pode ser a legenda do vídeo; "virada": só a frase de impacto (a tela cheia gigante cobre o rosto: o Bruno proíbe). */
  papel: "base" | "virada";
  /** O nome que o libass resolve na pasta assets/fonts (nome completo da família do .ttf) e se liga o negrito do estilo. */
  fonte: { ass: string; negrito: boolean; arquivo: string; pedida: string; substituicao?: string };
  /** A fonte do peso forte do grifo (palavra falada) e a das ligações, quando mudam. */
  fonteForte?: { ass: string; arquivo: string };
  fonteLeve?: { ass: string; arquivo: string };
  /** Serifa itálica do conceito (Instrument Serif: o .ttf tem só o regular; o itálico é sintetizado pelo libass). */
  fonteConceito?: { ass: string; arquivo: string };
  caixaAlta: boolean;
  /** Altura da linha (px a 1080x1920) da receita; o corpo da letra (Fontsize do .ass) é essa altura / 0,8. Banca 13 (Bruno: "legenda pequena"): as receitas que ficaram abaixo da mediana dos virais (63 px medidos no OCR, que lê ~0,9 do valor) subiram para 70; a discreta, miúda por definição, para 63. */
  linhaPx: number;
  /** Palavras por tela (2 a 4: o contrato limita) e permanência do bloco (s). */
  palavras: 2 | 3 | 4;
  permanenciaS: number;
  posicao: "peito" | "terco_inferior";
  corTexto: string;
  contornoPx: number;
  sombra: boolean;
  caixa: { cor: string; opacidade: number } | null;
  grifo: {
    mecanismo: MecanismoDoGrifo;
    /** A cor do catálogo; `marca`: o acento da marca (corrigido para >= 4,5:1) vale no lugar dela. */
    cor: string | null;
    usaCorDaMarca: boolean;
    escalaFalada: number;
    /** Opacidade das palavras ainda não ditas (1 = visíveis; 0 = só aparecem quando ditas) e das já ditas. */
    opacidadeFuturas: number;
    opacidadeJa: number;
    /** Texto sobre a pílula (>= 4,5:1). */
    textoDaPilula?: string;
  };
  impacto: { existe: boolean; escalaMax: number; duracaoS: number };
  entrada: "seca" | "blur" | "fade";
  contextos: ContextoDoCatalogo[];
  evitarEm: ContextoDoCatalogo[];
  servePara: string;
  /** O que o motor NÃO faz como o viral (limite honesto). */
  aproximacoes: string[];
}

const F = (ass: string, arquivo: string) => ({ ass, arquivo });
const CT = (c: ContextoDoCatalogo) => c;
const TUT = CT("tutorial técnico / IA / ferramenta"), FIN = CT("finanças / dados / notícia"), PRE = CT("marca premium / estética"), REL = CT("relato pessoal / bastidor / saúde");
const NAR = CT("narrativa, filme de marca"), VIR = CT("gancho e momentos de virada"), POD = CT("podcast / executivo"), ELE = CT("muito elemento ou B-roll");

export const LINHA_PADRAO_PX = 80;
export const RECEITAS_DE_LEGENDA: readonly ReceitaDeLegenda[] = [
  {
    id: "base-branca-sombra", nome: "Base branca com sombra, acento por cor", papel: "base", automatica: true,
    fonte: { ass: "Inter", negrito: true, arquivo: "Inter-700", pedida: "Inter 700" }, caixaAlta: false, linhaPx: LINHA_PADRAO_PX, palavras: 3, permanenciaS: 0.6, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 2, sombra: true, caixa: null,
    grifo: { mecanismo: "cor", cor: "#FFD700", usaCorDaMarca: true, escalaFalada: 1, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 2.0, duracaoS: 1.2 }, entrada: "seca",
    contextos: [TUT, FIN, POD, ELE], evitarEm: [REL, PRE], servePara: "explicação direta, negócio, tutorial curto, entrevista; legenda neutra quando já há muito elemento", aproximacoes: [],
  },
  {
    id: "pilula-karaoke-caixa-alta", nome: "Pílula que salta de palavra em palavra (caixa alta)", papel: "base", automatica: true,
    fonte: { ass: "Montserrat ExtraBold", negrito: false, arquivo: "Montserrat-800", pedida: "Montserrat 800" }, caixaAlta: true, linhaPx: LINHA_PADRAO_PX, palavras: 3, permanenciaS: 0.4, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 3, sombra: false, caixa: null,
    grifo: { mecanismo: "pilula", cor: "#E5B95C", usaCorDaMarca: true, escalaFalada: 1, opacidadeFuturas: 1, opacidadeJa: 1, textoDaPilula: "#111111" }, impacto: { existe: true, escalaMax: 2.0, duracaoS: 1.2 }, entrada: "seca",
    contextos: [TUT], evitarEm: [REL, PRE, NAR], servePara: "tutorial técnico, explicação com ferramenta, ritmo rápido, founder de IA/tecnologia", aproximacoes: ["a pílula aparece sem o pop de 0,1 s (corte seco)"],
  },
  {
    id: "acende-e-italico-serifado", nome: "A palavra acende; conceito em itálico serifado", papel: "base", automatica: true,
    fonte: { ass: "Inter", negrito: true, arquivo: "Inter-700", pedida: "Inter 700" }, fonteConceito: F("Instrument Serif", "InstrumentSerif-400"), caixaAlta: false, linhaPx: LINHA_PADRAO_PX, palavras: 3, permanenciaS: 0.3, posicao: "terco_inferior", corTexto: "#FFFFFF", contornoPx: 0, sombra: true, caixa: null,
    grifo: { mecanismo: "acende", cor: "#FFFFFF", usaCorDaMarca: false, escalaFalada: 1, opacidadeFuturas: 0.55, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 2.5, duracaoS: 1.0 }, entrada: "seca",
    contextos: [PRE, POD], evitarEm: [FIN], servePara: "educativo premium, tecnologia calma, founder que fala devagar e com conceitos", aproximacoes: ["catálogo: 2,5 palavras por tela, aqui 3", "o itálico serifado é sintetizado (o .ttf do Instrument Serif tem só o regular)", "palavras futuras a 55% (o catálogo mediu 40%, que falha 4,5:1)"],
  },
  {
    id: "hierarquia-de-tamanho", nome: "Hierarquia de tamanho: palavra-chave grande, ligações pequenas", papel: "base", automatica: true,
    fonte: { ass: "Inter ExtraBold", negrito: false, arquivo: "Inter-800", pedida: "Inter 900", substituicao: "Inter 900 → Inter 800 (não há o 900 em assets/fonts)" }, fonteLeve: F("Inter", "Inter-400"), caixaAlta: false, linhaPx: LINHA_PADRAO_PX, palavras: 2, permanenciaS: 0.4, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 0, sombra: true, caixa: null,
    grifo: { mecanismo: "escala_peso", cor: "#F8C818", usaCorDaMarca: true, escalaFalada: 1.8, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 2.5, duracaoS: 0.8 }, entrada: "seca",
    contextos: [VIR, TUT, FIN], evitarEm: [POD], servePara: "introdução de pessoa, números e nomes, vídeos curtos e de ritmo alto", aproximacoes: ["a palavra-chave não vai ao lado do rosto (fica no bloco)", "Inter 900 → Inter 800"],
  },
  {
    id: "caixa-alta-extranegrita-amarelo", nome: "Caixa alta extranegrita com palavra de dado em amarelo", papel: "base", automatica: true,
    fonte: { ass: "Montserrat Black", negrito: false, arquivo: "Montserrat-900", pedida: "Montserrat 900" }, caixaAlta: true, linhaPx: LINHA_PADRAO_PX, palavras: 2, permanenciaS: 0.4, posicao: "terco_inferior", corTexto: "#FFFFFF", contornoPx: 4, sombra: true, caixa: null,
    grifo: { mecanismo: "cor_escala", cor: "#FFD700", usaCorDaMarca: true, escalaFalada: 1.12, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 2.5, duracaoS: 1.2 }, entrada: "seca",
    contextos: [FIN, TUT], evitarEm: [REL, PRE], servePara: "finanças, dados, notícia de mercado, tutorial com número", aproximacoes: ["o número que 'conta' (contador na legenda) não existe: o número só ganha cor e 1,4×"],
  },
  {
    id: "editorial-serifa-em-caixa", nome: "Editorial: serifa regular em caixa escura", papel: "base", automatica: false,
    fonte: { ass: "Instrument Serif", negrito: false, arquivo: "InstrumentSerif-400", pedida: "Instrument Serif 400" }, caixaAlta: false, linhaPx: LINHA_PADRAO_PX, palavras: 4, permanenciaS: 0.4, posicao: "terco_inferior", corTexto: "#E7EDE4", contornoPx: 0, sombra: false, caixa: { cor: "#1F3D2E", opacidade: 0.92 },
    grifo: { mecanismo: "cor", cor: "#A9C9B4", usaCorDaMarca: false, escalaFalada: 1, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 3.0, duracaoS: 1.5 }, entrada: "seca",
    contextos: [PRE], evitarEm: [FIN, TUT], servePara: "marca premium, estética, tecnologia calma, conteúdo educativo elegante", aproximacoes: ["a caixa aparece inteira com o bloco (não cresce palavra a palavra)", "o grifo é sálvia #A9C9B4 (o tom medido #6E8F7A falha 4,5:1)", "a frase de impacto fica na camada própria, não atrás do apresentador"],
  },
  {
    id: "acumula-relato-intimo", nome: "Frase que se acumula (relato íntimo)", papel: "base", automatica: true,
    fonte: { ass: "Plus Jakarta Sans ExtraBold", negrito: false, arquivo: "PlusJakartaSans-800", pedida: "Plus Jakarta Sans 700", substituicao: "Plus Jakarta Sans 700 → 800 (não há o 700 em assets/fonts)" }, caixaAlta: false, linhaPx: LINHA_PADRAO_PX, palavras: 3, permanenciaS: 0.3, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 0, sombra: true, caixa: null,
    grifo: { mecanismo: "acumula", cor: "#FFFF55", usaCorDaMarca: true, escalaFalada: 1, opacidadeFuturas: 0, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 1.5, duracaoS: 2.0 }, entrada: "seca",
    contextos: [REL], evitarEm: [TUT], servePara: "relato pessoal, bastidor, história de origem, ritmo calmo ou médio", aproximacoes: ["Plus Jakarta Sans 700 → 800", "a palavra entra sem o fade de 0,08 s"],
  },
  {
    id: "discreta-miuda", nome: "Discreta e miúda (a atenção fica nos elementos)", papel: "base", automatica: true,
    fonte: { ass: "Inter Medium", negrito: false, arquivo: "Inter-500", pedida: "Inter 400 a 500" }, caixaAlta: false, linhaPx: 63, palavras: 3, permanenciaS: 0.4, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 2, sombra: true, caixa: null,
    grifo: { mecanismo: "opacidade", cor: "#FFFFFF", usaCorDaMarca: false, escalaFalada: 1, opacidadeFuturas: 0.7, opacidadeJa: 0.7 }, impacto: { existe: false, escalaMax: 1, duracaoS: 0 }, entrada: "seca",
    contextos: [ELE, REL], evitarEm: [], servePara: "vídeo com muito elemento, B-roll ou numeração; relato com imagens", aproximacoes: ["grifo por opacidade (palavra falada a 100%, as outras a 70%): contraste do grifo é só a luz, não a cor"],
  },
  {
    id: "caixa-cinematografica-lenta", nome: "Cinematográfica: caixa escura, lenta, 4 palavras", papel: "base", automatica: true,
    fonte: { ass: "Inter Medium", negrito: false, arquivo: "Inter-500", pedida: "Inter 600" }, fonteForte: F("Inter ExtraBold", "Inter-800"), caixaAlta: false, linhaPx: LINHA_PADRAO_PX, palavras: 4, permanenciaS: 1.1, posicao: "terco_inferior", corTexto: "#FFFFFF", contornoPx: 0, sombra: false, caixa: { cor: "#1C1C1C", opacidade: 0.85 },
    grifo: { mecanismo: "peso_cor", cor: "#E5C158", usaCorDaMarca: false, escalaFalada: 1, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: false, escalaMax: 1, duracaoS: 0 }, entrada: "fade",
    contextos: [NAR, PRE], evitarEm: [VIR, FIN, TUT], servePara: "documentário, filme de marca, narrativa reflexiva, voz em off, tom calmo", aproximacoes: ["catálogo: 4 a 5 palavras, o contrato limita a 4", "a tela inteira de citação do catálogo não existe (muda o plano)"],
  },
  {
    id: "gigante-cinetica-uma-palavra", nome: "Tipografia cinética gigante, 1 a 2 palavras por batida", papel: "virada", automatica: false,
    fonte: { ass: "Inter ExtraBold", negrito: false, arquivo: "Inter-800", pedida: "Inter Tight 800", substituicao: "Inter Tight 800 → Inter 800 (não há a Inter Tight em assets/fonts)" }, caixaAlta: true, linhaPx: 112, palavras: 2, permanenciaS: 0.2, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 4, sombra: true, caixa: null,
    grifo: { mecanismo: "escala_peso", cor: null, usaCorDaMarca: true, escalaFalada: 1, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: true, escalaMax: 4, duracaoS: 0.5 }, entrada: "seca",
    contextos: [VIR], evitarEm: [], servePara: "gancho de 3 a 4 s, momentos de virada", aproximacoes: ["só vira a FRASE DE IMPACTO (camada própria): a tela cheia de cor e o branco sobre magenta (3,5:1, só texto gigante) cobrem o rosto e o Bruno reprovou tela de cor parada; fica como pergunta"],
  },
  {
    id: "grande-aspiracional-blur", nome: "Grande e média, entrada com desfoque (aspiracional)", papel: "base", automatica: true,
    fonte: { ass: "Inter Medium", negrito: false, arquivo: "Inter-500", pedida: "Inter Tight 500", substituicao: "Inter Tight 500 → Inter 500 (não há a Inter Tight em assets/fonts)" }, fonteForte: F("Inter", "Inter-700"), caixaAlta: false, linhaPx: 95, palavras: 3, permanenciaS: 0.3, posicao: "peito", corTexto: "#FFFFFF", contornoPx: 0, sombra: true, caixa: null,
    grifo: { mecanismo: "peso", cor: "#FFFFFF", usaCorDaMarca: false, escalaFalada: 1, opacidadeFuturas: 1, opacidadeJa: 1 }, impacto: { existe: false, escalaMax: 1, duracaoS: 0 }, entrada: "blur",
    contextos: [POD], evitarEm: [ELE], servePara: "podcast cortado, executivo, investimento, tom sóbrio e aspiracional", aproximacoes: ["Inter Tight 500 → Inter 500", "catálogo: 2,5 palavras por tela, aqui 3"],
  },
];

export const receitaDeLegenda = (id: string): ReceitaDeLegenda | undefined => RECEITAS_DE_LEGENDA.find((r) => r.id === id);

/** Banca 13 (Bruno): a legenda padrão tem 80 px de linha no quadro de 1080 (o founder muda com `tamanho_pct`); a discreta (63) e a aspiracional (95) são variações de propósito. */
/** As receitas que o motor RECOMENDA primeiro: a legenda que vai se completando e grifando a palavra enquanto a pessoa fala (a preferida do Bruno na banca 13). */
export const RECEITAS_RECOMENDADAS: readonly IdDaReceitaDeLegenda[] = ["acumula-relato-intimo", "acende-e-italico-serifado"];

// ---------------------------------------------------------------- contexto → receitas permitidas
/** selecao.por_contexto do catálogo: as receitas que cada contexto permite (ordem de preferência da Prisma). */
export const POR_CONTEXTO: Record<ContextoDoCatalogo, IdDaReceitaDeLegenda[]> = {
  "tutorial técnico / IA / ferramenta": ["pilula-karaoke-caixa-alta", "base-branca-sombra"],
  "finanças / dados / notícia": ["caixa-alta-extranegrita-amarelo", "base-branca-sombra"],
  "marca premium / estética": ["editorial-serifa-em-caixa", "acende-e-italico-serifado"],
  "relato pessoal / bastidor / saúde": ["acumula-relato-intimo", "discreta-miuda"],
  "narrativa, filme de marca": ["caixa-cinematografica-lenta"],
  "gancho e momentos de virada": ["gigante-cinetica-uma-palavra", "hierarquia-de-tamanho"],
  "podcast / executivo": ["grande-aspiracional-blur", "base-branca-sombra"],
  "muito elemento ou B-roll": ["discreta-miuda"],
};
/** Os contextos do motor (legenda-receita.ts, banca 11) nos do catálogo. */
export const CONTEXTO_DO_MOTOR: Record<string, ContextoDoCatalogo> = {
  tutorial_tecnico: "tutorial técnico / IA / ferramenta", dinheiro_oferta: "finanças / dados / notícia", narrativa_intima: "relato pessoal / bastidor / saúde", relato_muito_elemento: "muito elemento ou B-roll",
  entrevista_reflexao: "podcast / executivo", cinematografico_premium: "narrativa, filme de marca", estetica_editorial: "marca premium / estética",
};
/** Vizinhos de tom: quando todas as receitas do contexto já foram usadas (veto), o próximo anel; a troca é registrada (`trocouDeContexto`). Só entra receita cujo `evitarEm` não cita o contexto de origem. */
const VIZINHOS: Record<ContextoDoCatalogo, ContextoDoCatalogo[]> = {
  "tutorial técnico / IA / ferramenta": ["finanças / dados / notícia", "podcast / executivo"],
  "finanças / dados / notícia": ["tutorial técnico / IA / ferramenta", "podcast / executivo"],
  "marca premium / estética": ["podcast / executivo", "narrativa, filme de marca", "relato pessoal / bastidor / saúde"],
  "relato pessoal / bastidor / saúde": ["muito elemento ou B-roll", "marca premium / estética", "narrativa, filme de marca"],
  "narrativa, filme de marca": ["marca premium / estética", "relato pessoal / bastidor / saúde"],
  "gancho e momentos de virada": ["tutorial técnico / IA / ferramenta", "finanças / dados / notícia"],
  "podcast / executivo": ["marca premium / estética", "tutorial técnico / IA / ferramenta", "relato pessoal / bastidor / saúde"],
  "muito elemento ou B-roll": ["relato pessoal / bastidor / saúde"],
};

const sorteio = (semente: string, n: number): number => (n <= 1 ? 0 : parseInt(createHash(semente).slice(0, 8), 16) % n);
/** A combinação que o veto das últimas 5 guarda: receita + cor de acento + posição. */
export const combinacaoDeLegenda = (id: string, acento: string, posicao: string): string => `${id}|${acento.toUpperCase()}|${posicao}`;

export interface EscolhaDeLegenda { receita: ReceitaDeLegenda; contextoDoCatalogo: ContextoDoCatalogo; contextoUsado: ContextoDoCatalogo; trocouDeContexto: boolean; candidatas: IdDaReceitaDeLegenda[]; vetadas: { id: string; motivo: string }[]; semente: string }

/**
 * Escolhe a receita de legenda do vídeo. Candidatas = as do contexto (só papel "base"); tira as vetadas (a combinação receita+acento+posição está entre as últimas 5 da conta; a receita já foi usada por
 * outro vídeo desta banca) e sorteia com a semente da pauta. Sem candidata, vai para o contexto vizinho (registrado). Tudo vetado até no vizinho: a menos usada entre as do contexto.
 */
export function escolherReceitaDeLegenda(op: { contexto: string; semente: string; acento: string; ultimas: readonly string[]; usadasNaBanca: ReadonlySet<string> }): EscolhaDeLegenda {
  const origem = CONTEXTO_DO_MOTOR[op.contexto] ?? (op.contexto as ContextoDoCatalogo);
  const veto = new Set(op.ultimas.slice(-5));
  const vetadas: { id: string; motivo: string }[] = [];
  const livres = (c: ContextoDoCatalogo): IdDaReceitaDeLegenda[] =>
    (POR_CONTEXTO[c] ?? []).filter((id) => {
      const r = receitaDeLegenda(id)!;
      if (r.papel !== "base" || !r.automatica) return false;
      if (c !== origem && r.evitarEm.includes(origem)) return false;
      const posicao = r.posicao;
      if (veto.has(combinacaoDeLegenda(id, op.acento, posicao))) { vetadas.push({ id, motivo: "combinação entre as últimas 5 da conta" }); return false; }
      if (op.usadasNaBanca.has(id)) { vetadas.push({ id, motivo: "outro vídeo desta banca já usa" }); return false; }
      return true;
    });
  // a receita recomendada (completa e grifa a palavra enquanto a pessoa fala) vem primeiro em qualquer contexto que não a evite; sem nenhuma livre, vale o sorteio do contexto
  const recomendadasLivres = RECEITAS_RECOMENDADAS.filter((id) => {
    const r = receitaDeLegenda(id)!;
    return r.automatica && !r.evitarEm.includes(origem) && !veto.has(combinacaoDeLegenda(id, op.acento, r.posicao)) && !op.usadasNaBanca.has(id);
  });
  if (recomendadasLivres.length) return { receita: receitaDeLegenda(recomendadasLivres[sorteio(`${op.semente}|recomendadas`, recomendadasLivres.length)])!, contextoDoCatalogo: origem, contextoUsado: origem, trocouDeContexto: false, candidatas: [...recomendadasLivres], vetadas, semente: op.semente };
  for (const c of [origem, ...(VIZINHOS[origem] ?? [])]) {
    const l = livres(c);
    if (l.length) return { receita: receitaDeLegenda(l[sorteio(`${op.semente}|${c}`, l.length)])!, contextoDoCatalogo: origem, contextoUsado: c, trocouDeContexto: c !== origem, candidatas: l, vetadas, semente: op.semente };
  }
  const todas = (POR_CONTEXTO[origem] ?? []).filter((id) => receitaDeLegenda(id)!.papel === "base" && receitaDeLegenda(id)!.automatica);
  const id = todas[sorteio(op.semente, todas.length)] ?? "base-branca-sombra";
  return { receita: receitaDeLegenda(id)!, contextoDoCatalogo: origem, contextoUsado: origem, trocouDeContexto: false, candidatas: [], vetadas, semente: op.semente };
}

// ---------------------------------------------------------------- cores com contraste
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const hex = (c: number[]) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const misturar = (a: string, b: string, t: number) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));
/** Clareia `cor` até ter `minimo`:1 sobre `fundo`. */
export function clarearAte(cor: string, fundo: string, minimo = 4.5): string {
  let c = cor.toUpperCase();
  for (let i = 0; i < 25 && contrasteDeCores(c, fundo) < minimo; i++) c = misturar(c, "#FFFFFF", 0.1);
  return c;
}
/** Escurece `cor` até ter `minimo`:1 contra o branco (texto claro sobre ela). */
export function escurecerAte(cor: string, minimo = 4.5): string {
  let c = cor.toUpperCase();
  for (let i = 0; i < 25 && contrasteDeCores("#FFFFFF", c) < minimo; i++) c = misturar(c, "#000000", 0.1);
  return c;
}

export interface VisualResolvido {
  id: IdDaReceitaDeLegenda;
  /** O acento do grifo para esta receita, já com contraste >= 4,5:1 contra o fundo em que ele é lido. */
  acento: string;
  /** Fundo contra o qual o acento foi conferido (a caixa, ou o contorno escuro). */
  fundoDoAcento: string;
  contraste: number;
  /** Pílula: cor e texto (>= 4,5:1). */
  pilula: { fundo: string; texto: string } | null;
  caixa: { cor: string; opacidade: number } | null;
  alertas: string[];
}
const ESCURO = "#0F1316";

/**
 * As cores finais da receita para a marca. Alertas do catálogo aplicados: sálvia #6E8F7A → #A9C9B4 sobre a caixa verde; palavra futura a 55% (não 40%); branco sobre magenta só gigante (a receita 10 não é base).
 * Receitas com cor própria (sálvia, dourado, branco) mantêm a do catálogo; as demais usam o acento da marca, clareado até 4,5:1 sobre o fundo.
 */
/** Saturação HSL (0 a 1) de #RRGGBB. */
export function saturacaoDe(hexc: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexc.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
}
export function visualDaReceita(r: ReceitaDeLegenda, acentoDaMarca: string): VisualResolvido {
  const alertas: string[] = [];
  const caixa = r.caixa ? { ...r.caixa } : null;
  const fundo = caixa?.cor ?? ESCURO;
  const marca = /^#[0-9a-fA-F]{6}$/.test(acentoDaMarca) ? acentoDaMarca.toUpperCase() : "#FFD700";
  let acento = r.grifo.usaCorDaMarca ? marca : (r.grifo.cor ?? "#FFFFFF").toUpperCase();
  // v3.1: marca de tom neutro (cinza, bege) vira um acento pálido que não se distingue do branco da legenda: usa a cor própria da receita (ou o amarelo padrão)
  if (r.grifo.usaCorDaMarca && r.grifo.mecanismo !== "pilula" && saturacaoDe(acento) < 0.35) { alertas.push(`acento da marca ${acento} é neutro demais para grifar; usada a cor da receita`); acento = (r.grifo.cor ?? "#FFD700").toUpperCase(); }
  if (r.grifo.usaCorDaMarca && r.grifo.mecanismo !== "pilula") {
    const c = contrasteDeCores(acento, fundo);
    if (c < 4.5) { alertas.push(`acento da marca ${acento} tinha ${c.toFixed(1)}:1; clareado`); acento = clarearAte(acento, fundo); }
  }
  if (!r.grifo.usaCorDaMarca && contrasteDeCores(acento, fundo) < 4.5) { alertas.push(`${acento} sobre ${fundo} falha 4,5:1; clareado`); acento = clarearAte(acento, fundo); }
  let pilula: VisualResolvido["pilula"] = null;
  if (r.grifo.mecanismo === "pilula") {
    const fundoP = marca;
    const texto = contrasteDeCores("#111111", fundoP) >= 4.5 ? "#111111" : contrasteDeCores("#FFFFFF", fundoP) >= 4.5 ? "#FFFFFF" : "#111111";
    let f = fundoP;
    if (contrasteDeCores(texto, f) < 4.5) f = texto === "#111111" ? clarearAte(f, "#111111") : escurecerAte(f);
    pilula = { fundo: f, texto };
    if (f !== fundoP) alertas.push(`pílula ${fundoP} ajustada para ${f} (texto ${texto} >= 4,5:1)`);
    acento = f;
  }
  // pílula: o que se lê é o texto sobre a cor dela; as demais: o acento sobre o fundo em que aparece
  const contraste = pilula ? contrasteDeCores(pilula.texto, pilula.fundo) : contrasteDeCores(acento, fundo);
  return { id: r.id, acento, fundoDoAcento: pilula ? pilula.fundo : fundo, contraste: Math.round(contraste * 10) / 10, pilula, caixa, alertas };
}

/** A palavra que o grifo NÃO pode destacar (artigo, conector): a regra do grifo universal. */
const LIGACAO = new Set("a o as os um uma uns umas de da do das dos em no na nos nas e ou que se por para pra com mas é eu me te ao à".split(" "));
export const ehLigacao = (t: string): boolean => { const n = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, ""); return n.length <= 2 || LIGACAO.has(n); };

/** Os campos da edição que a receita fixa: estilo-base "destaque" (o grifo vem do mecanismo da receita), palavras por bloco, posição, janela do bloco, impactos (só se a receita os tem) e as palavras de conceito. */
export function camposDaReceita(r: ReceitaDeLegenda, op: { acento: string; impactos?: { indice: number; escala: number }[]; conceitos?: number[] }): { legenda: { estilo: "destaque"; cor_destaque: string; palavras_por_bloco: 2 | 3 | 4; posicao: "peito" | "terco_inferior"; receita: IdDaReceitaDeLegenda; tamanho_pct?: number; impactos?: { indice: number; escala: number }[]; conceitos?: number[] }; legenda_janela_ms: number } {
  return {
    legenda: { estilo: "destaque", cor_destaque: op.acento, palavras_por_bloco: r.palavras, posicao: r.posicao, receita: r.id, ...(r.impacto.existe && op.impactos?.length ? { impactos: op.impactos } : {}), ...(r.fonteConceito && op.conceitos?.length ? { conceitos: op.conceitos.slice(0, 40) } : {}) },
    legenda_janela_ms: Math.min(2000, Math.max(800, Math.round(r.permanenciaS * 1800))),
  };
}
