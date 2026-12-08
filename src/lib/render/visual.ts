// Contrato visual do slide (Rodada 10): o que cada slide do carrossel mostra além do texto. O motor pode dizer
// (slides[i].visual); quando não diz, o render deduz pelo texto, para os posts antigos também melhorarem.
// Puro (sem Node): o servidor usa ao desenhar a arte, o editor usa no navegador e o portão usa ao medir.
import { z } from "zod";
import type { IconeSlide, PostGerado, SlidePost, VisualSlide } from "@/lib/types";

export const ICONES_SLIDE = ["alerta", "check", "dinheiro", "relogio", "pergunta", "seta", "casa", "pessoa", "documento", "grafico"] as const satisfies readonly IconeSlide[];

/** Validação do campo `visual` (payload da arte e saída do motor). */
export const visualSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("numero"), destaque: z.string().min(1).max(40), legenda: z.string().max(200).optional() }),
  z.object({ tipo: z.literal("checklist"), itens: z.array(z.string().min(1).max(120)).min(2).max(6) }),
  z.object({ tipo: z.literal("passo"), numero: z.number().int().min(1).max(20), icone: z.enum(ICONES_SLIDE).optional() }),
  z.object({ tipo: z.literal("comparacao"), antes: z.string().min(1).max(200), depois: z.string().min(1).max(200) }),
  z.object({ tipo: z.literal("grifo"), trecho: z.string().min(1).max(160) }),
  z.object({ tipo: z.literal("foto"), midia_id: z.string().min(1).max(80), grifo: z.string().max(160).optional() }),
]) satisfies z.ZodType<VisualSlide>;

/** Molde de um slide do meio: um elemento visual ou o liso (título e texto). */
export type MoldeSlide = VisualSlide | { tipo: "liso" };
/** Plano do carrossel: capa, slides do meio e chamada final. */
export type PlanoSlide = { tipo: "capa" } | { tipo: "fim" } | MoldeSlide;

const espacos = (s: string) => s.replace(/\s+/g, " ").trim();
const palavras = (s: string) => espacos(s).split(" ").filter(Boolean);

// ---------------------------------------------------------------- passo

const PASSO = /^\s*(?:(passo|etapa|pergunta|checklist|dica|regra|sinal|confer[êe]ncia|erro)\s*(\d{1,2})\s*[.):\-–]?|(\d{1,2})\s*[.):\-–](?!\d))\s*(.*)$/i;

/** "1. Comece pelo cartão", "Passo 2: volte", "Pergunta 3: ...": número do passo e o resto do título. */
export function passoDoTitulo(titulo: string): { numero: number; resto: string; pergunta: boolean } | null {
  const m = titulo.match(PASSO);
  if (!m) return null;
  return { numero: Number(m[2] ?? m[3]), resto: espacos(m[4] ?? ""), pergunta: /^pergunta$/i.test(m[1] ?? "") };
}

const ASSUNTOS: [IconeSlide, RegExp][] = [
  ["dinheiro", /r\$|pre[çc]o|custo|caro|taxa|pag[aoue]|cobran|dinheiro|valor|reais|boleto|cart[ãa]o|caixa|multa|or[çc]amento|fatura/i],
  ["documento", /contrato|nota fiscal|documento|papel|ap[óo]lice|planilha|registro|por escrito|caderno|extrato|declara[çc]/i],
  ["relogio", /\bhoras?\b|minuto|prazo|\bdias?\b|semana|\bm[êe]s\b|tempo|cedo|agenda|hor[áa]rio|segunda|sexta/i],
  ["alerta", /\berro|cuidado|nunca|evite|risco|aten[çc][ãa]o|\bpare\b|perig/i],
  ["pessoa", /cliente|aluno|paciente|pessoa|equipe|filho|visita|tutor|fam[íi]lia|m[ée]dico|advogad/i],
  ["casa", /\bcasa\b|im[óo]vel|apartamento|c[ôo]modo|\bloja\b|\bsala\b|\bobra\b|cozinha/i],
  ["grafico", /subi[ru]|cresc|vend[ae]|resultado|m[ée]dia|m[ée]trica|%|aument/i],
];

/** Ícone do passo pelo assunto: primeiro o título, depois o texto; sem assunto claro, o visto. */
export function iconeDoTexto(titulo: string, texto = ""): IconeSlide {
  if (/\?\s*$/.test(titulo)) return "pergunta";
  for (const t of [titulo, texto]) for (const [icone, re] of ASSUNTOS) if (re.test(t)) return icone;
  return "check";
}

// ---------------------------------------------------------------- número em destaque

const ANO = /^(19|20)\d{2}$/;
const NUMEROS: ((t: string) => string | null)[] = [
  // "de 4 para 6,5" e "de R$ 280 mil para R$ 340 mil"
  (t) => {
    const m = t.match(/\bde\s+((?:R\$\s?)?\d[\d.,]*(?:\s?(?:%|mil))?)\s+(?:para|pra)\s+((?:R\$\s?)?\d[\d.,]*(?:\s?(?:%|mil))?)/i);
    return m ? `${m[1]} → ${m[2]}` : null;
  },
  // "De 11 pacientes, 9 ficaram"
  (t) => {
    const m = t.match(/\bde\s+(\d+)\s+[\p{L}]+,\s*(\d+)\b/iu);
    return m ? `${m[2]} de ${m[1]}` : null;
  },
  (t) => t.match(/\b\d+\s+(?:em cada|de cada|de)\s+\d+\b/i)?.[0] ?? null,
  (t) => t.match(/R\$\s?\d[\d.,]*(?:\s?(?:mil|milh[õo]es|mi|bi))?/i)?.[0] ?? null,
  (t) => t.match(/\b\d+(?:[.,]\d+)?\s?%/)?.[0] ?? null,
  (t) => t.match(/\b\d+(?:[.,]\d+)?\s(?:mil|milh[õo]es|bilh[õo]es)\b/i)?.[0] ?? null,
  // Inteiro com a palavra seguinte ("6 pessoas"), fora ano, ordinal e hora.
  (t) => {
    for (const m of t.matchAll(/(?<![\d.,ºª°h])\b(\d{1,4})(?![\d.,ºª°h:])\s+([\p{L}]{3,})/gu)) {
      if (!ANO.test(m[1]) && !/^(de|da|do|em|no|na|e|ou|para|por)$/i.test(m[2])) return `${m[1]} ${m[2]}`;
    }
    return null;
  },
];

/** Número de destaque do slide: no título, ou uma virada "de X para Y" no texto. */
export function numeroEmDestaque(titulo: string, texto = ""): string | null {
  for (const achar of NUMEROS) {
    const n = achar(titulo);
    if (n) return espacos(n);
  }
  return NUMEROS[0](texto);
}

// ---------------------------------------------------------------- listas e rótulos

/** Itens de uma lista escrita no texto: uma linha por item ou numeração "1. 2. 3.", sem o marcador. */
export function itensDoTexto(texto: string): string[] {
  const porLinha = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const partes = porLinha.length > 1 ? porLinha : texto.split(/\s(?=\d{1,2}[.)]\s)/).map((l) => l.trim()).filter(Boolean);
  return partes.map((l) => l.replace(/^(?:\d{1,2}[.)]|[-•–*])\s*/, "").trim()).filter(Boolean);
}

/**
 * R15B (revisão da Prisma, item 2): a lista de verdade, para deduzir o checklist. Depois da "frase por linha" do
 * pontuador, toda lâmina com 2 a 6 frases curtas tem uma frase por linha: isso é prosa, não lista. Lista é quando TODA
 * linha tem marcador (-, •, *, –) ou numeração (1. 2) 3.), ou a numeração corrida "1. ... 2. ..." numa linha só.
 */
export function itensMarcados(texto: string): string[] {
  const linhas = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const marcador = /^(?:\d{1,2}[.)]|[-•–*])\s+\S/;
  if (linhas.length >= 2 && linhas.every((l) => marcador.test(l))) return itensDoTexto(texto);
  if (linhas.length === 1 && /^\s*1[.)]\s/.test(linhas[0]) && /\s2[.)]\s/.test(linhas[0])) return itensDoTexto(texto);
  return [];
}

/**
 * Tira o rótulo repetido do começo ("Antes: reclamação" vira "reclamação"). Rótulo sozinho ou seguido só de um
 * complemento vazio ("Antes do projeto") some: o molde já escreve ANTES uma vez.
 */
export function semRotulo(texto: string, rotulo: string): string {
  const t = espacos(texto);
  const m = t.match(new RegExp(`^${rotulo}\\b\\s*[:\\-–]?\\s*(.*)$`, "i"));
  if (!m) return t;
  const resto = m[1].trim();
  if (/^(do|da|de|dos|das|no|na)\b/i.test(resto) && palavras(resto).length <= 3) return "";
  return resto;
}

function comparacaoDoTexto(texto: string): { antes: string; depois: string } | null {
  const antes = texto.match(/(?:^|\n|\.\s)antes\s*[:\-–]\s*([\s\S]+?)\s*(?=\n|depois\s*[:\-–]|$)/i)?.[1];
  const depois = texto.match(/(?:^|\n|\.\s)depois\s*[:\-–]\s*([\s\S]+?)\s*$/i)?.[1];
  return antes && depois ? { antes: espacos(antes), depois: espacos(depois) } : null;
}

// ---------------------------------------------------------------- grifo

/**
 * Juiz da amostra final da R15 (grifo "Desde 2022, todo cliente da Casa", cortando "Casa Certa"): o trecho grifado não
 * começa nem termina no meio de um nome (palavras seguidas com maiúscula).
 */
export function grifoCortaNome(texto: string, trecho: string): boolean {
  const t = trecho.trim().replace(/[.!?,;:]+$/, "");
  if (!t) return false;
  const i = texto.toLowerCase().indexOf(t.toLowerCase());
  if (i < 0) return false;
  const nome = (w: string | undefined) => !!w && /^\p{Lu}/u.test(w);
  const antes = texto.slice(0, i).match(/(\S+)\s+$/)?.[1];
  const depois = texto.slice(i + t.length).match(/^\s+(\S+)/)?.[1];
  const palavrasT = t.split(/\s+/);
  // Antes: palavra com maiúscula que não abre frase, colada ao começo do trecho que também começa com maiúscula.
  const cortaNoComeco = nome(antes) && !/[.!?:]$/.test(antes!) && nome(palavrasT[0]) && !/[,;]$/.test(antes!);
  const cortaNoFim = nome(depois) && nome(palavrasT[palavrasT.length - 1]) && !/[,.;:!?]$/.test(palavrasT[palavrasT.length - 1]);
  return cortaNoComeco || cortaNoFim;
}

/** Uma lâmina com 20 palavras ou mais é "longa": sempre leva um grifo (Bruno, fintech no B1: "grifaria algumas palavras e partes dos textos"). */
export const LAMINA_LONGA = 20;

/**
 * R19 (A3): o trecho que pesa numa lâmina, por princípio e nunca por caso: (1) o valor em reais, o percentual ou o número com a unidade, como está escrito
 * no texto; (2) a virada da última frase que tem pausa (a parte depois da última vírgula, ponto e vírgula ou dois-pontos, em 3 a 8 palavras; se a
 * parte é maior, as últimas palavras dela). Texto de menos de 8 palavras não ganha grifo por aqui; trecho que corta um nome ou cobre o texto quase todo também não.
 */
export function trechoQuePesa(texto: string): string | null {
  const t = espacos(texto);
  const total = palavras(t).length;
  if (total < 8) return null;
  const serve = (x: string, nome = true) => !!x && t.includes(x) && !(nome && grifoCortaNome(t, x)) && !grifoCobreTudo(x, t, 0.7, total);
  // O valor e o número não cortam nome ("Perdeu R$ 312": o "R" não é nome próprio colado a "Perdeu").
  for (const achar of NUMEROS) {
    const n = achar(t);
    if (n && serve(espacos(n), false)) return espacos(n);
  }
  const ultimaFrase = t.split(/(?<=[.!?])\s+/).filter(Boolean).pop() ?? "";
  const partes = ultimaFrase.replace(/[.!?]+$/, "").split(/[,;:]\s+/);
  if (partes.length < 2) return null;
  let ps = palavras(partes[partes.length - 1]);
  if (ps.length > 8) ps = ps.slice(-5);
  while (ps.length > 3 && /^\p{Ll}{1,3}$/u.test(ps[0])) ps = ps.slice(1);
  const virada = ps.join(" ");
  return ps.length >= 3 && serve(virada) ? virada : null;
}

/**
 * Trecho do texto para grifar: a frase mais curta com 3 a 12 palavras; sem ela, a parte final da frase mais longa (a
 * virada, depois da última vírgula). Juiz da amostra final da R15 ("Desde 2022, todo cliente da Casa"): nunca o começo
 * do texto cortado ao acaso nem um trecho que corta um nome no meio; sem trecho bom, sem grifo.
 */
export function trechoParaGrifo(texto: string): string | null {
  // R19 (A3): o que pesa (o valor ou número com a unidade, depois a virada) vem antes da frase curta.
  const pesa = trechoQuePesa(texto);
  if (pesa) return pesa;
  const frases = texto.split(/(?<=[.!?])\s+|\n+/).map((f) => espacos(f).replace(/[.!?;,:]+$/, "")).filter(Boolean);
  // R15C (Bruno, 06/10): o grifo destaca uma parte, nunca o corpo inteiro (no corpo de uma frase só, a virada dela).
  const total = palavras(texto).length;
  const inteiro = (t: string) => !grifoCortaNome(texto, t) && !grifoCobreTudo(t, texto, 0.7, total);
  const boas = frases.filter((f) => palavras(f).length >= 3 && palavras(f).length <= 12 && inteiro(f)).sort((a, b) => a.length - b.length);
  if (boas[0]) return boas[0];
  const virada = frases.map((f) => f.split(/[,;:]\s+/).pop()!.trim()).filter((f) => palavras(f).length >= 3 && palavras(f).length <= 8 && inteiro(f));
  if (virada.length) return virada[virada.length - 1];
  // Frase longa sem pausa: as últimas palavras dela (a virada fica no fim), sem começar em palavra vazia.
  for (const f of [...frases].reverse()) {
    let ps = f.split(/\s+/).filter(Boolean).slice(-4);
    while (ps.length > 2 && /^\p{Ll}{1,3}$/u.test(ps[0])) ps = ps.slice(1);
    const t = ps.join(" ");
    if (ps.length >= 2 && palavras(f).length > ps.length && inteiro(t)) return t;
  }
  return null;
}

/**
 * O trecho cobre o texto (quase) inteiro: o grifo deixa de destacar e vira a caixa no corpo todo (Bruno, 06/10: "fontes
 * mudando ao longo dos posts"). `fracao`: a parte das palavras do texto acima da qual o trecho já é o texto todo.
 */
export function grifoCobreTudo(trecho: string | null | undefined, texto: string, fracao = 0.85, total = palavras(texto).length): boolean {
  if (!trecho) return false;
  return total > 0 && palavras(trecho).length > Math.max(2, fracao * total);
}

// ---------------------------------------------------------------- dedução e plano

/** Molde de um slide do meio. O `visual` do motor vale; sem ele, deduz pelo texto. */
export function deduzirVisual(s: SlidePost): MoldeSlide {
  if (s.visual) return s.visual;
  const passo = passoDoTitulo(s.titulo);
  if (passo) return { tipo: "passo", numero: passo.numero, icone: passo.pergunta ? "pergunta" : iconeDoTexto(passo.resto, s.texto) };
  const comparacao = comparacaoDoTexto(s.texto);
  if (comparacao) return { tipo: "comparacao", ...comparacao };
  const itens = itensMarcados(s.texto);
  // Itens longos (frases inteiras) não viram caixinhas: ficam como texto em linhas.
  if (itens.length >= 2 && itens.length <= 6 && itens.every((it) => palavras(it).length <= 12)) return { tipo: "checklist", itens };
  const numero = numeroEmDestaque(s.titulo, s.texto);
  if (numero) return { tipo: "numero", destaque: numero };
  return { tipo: "liso" };
}

/**
 * Molde de cada slide do carrossel. Regra da Rodada 10: nunca o liso em todos os slides nem dois lisos seguidos;
 * o liso que sobra vira grifo num trecho do próprio texto.
 */
export function planoDoCarrossel(post: Pick<PostGerado, "slides">): PlanoSlide[] {
  const total = post.slides.length;
  const grifo = (i: number): MoldeSlide => {
    const trecho = trechoParaGrifo(post.slides[i].texto);
    return trecho ? { tipo: "grifo", trecho } : { tipo: "liso" };
  };
  const plano: PlanoSlide[] = [];
  for (let i = 0; i < total; i++) {
    if (i === 0) plano.push({ tipo: "capa" });
    // Último slide que é passo numerado ("4. Feche o mês") é o passo final, não a chamada: a sequência segue.
    else if (i === total - 1) plano.push(!post.slides[i].visual && passoDoTitulo(post.slides[i].titulo) ? deduzirVisual(post.slides[i]) : { tipo: "fim" });
    else {
      const v = deduzirVisual(post.slides[i]);
      // R19 (A3): o liso de 20 palavras ou mais também vira grifo, não só quando seguiria outro liso.
      plano.push(v.tipo === "liso" && (plano[i - 1]?.tipo === "liso" || palavras(post.slides[i].texto).length >= LAMINA_LONGA) ? grifo(i) : v);
    }
  }
  if (total > 2 && plano.slice(1, -1).every((v) => v.tipo === "liso")) plano[1] = grifo(1);
  return plano;
}

/**
 * R18: os moldes do meio do carrossel que desenham a imagem gerada da lâmina (a lista, o checklist e a comparação ficam no desenho
 * deles, sem foto). Uma regra só: a arte (templates.tsx) decide o que desenhar por ela e o plano de imagens (imagem/dna.ts) decide
 * onde pagar imagem por ela, para nunca gerar uma imagem que a arte não mostra. Com uma forma de foto atrás do texto, toda lâmina mostra.
 */
export const MOLDES_QUE_MOSTRAM_FOTO: ReadonlySet<string> = new Set(["liso", "grifo", "numero", "passo"]);

/**
 * R15C (consertos da auditoria da Fase 2, item 5 do Vitral): a lista e o checklist de uma imagem só ganham a foto da capa
 * numa faixa em cima quando cabem com ela (até 4 itens, com o corpo no piso de 36 px). Acima disso a capa não é pedida
 * (não se paga imagem que a arte não desenha). A mesma regra vale no pedido (client/capas.ts) e no desenho (templates).
 */
export const MAX_ITENS_LISTA_COM_FOTO = 4;
export const listaAceitaFoto = (post: Pick<PostGerado, "slides">) => Math.max(0, post.slides.length - 1) <= MAX_ITENS_LISTA_COM_FOTO;

