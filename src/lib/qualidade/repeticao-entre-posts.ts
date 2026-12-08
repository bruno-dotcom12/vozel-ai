// Rodada 19 (Prisma, item 6 da passagem): a repetição ENTRE posts da marca, em código, sem IA. O que o Bruno joga fora como
// "voz de IA" é, na maior parte, repetição: a mesma estrutura, o mesmo jeito de abrir, a mesma frase, o mesmo fecho, o mesmo
// nome de personagem (49 de 62 frases da R8 em docs/rodada-18/avaliador-hamel.md). Um juiz que lê um post de cada vez não vê
// isso; comparar o post novo com os últimos da marca, sim. Aqui só o que se confere por contagem, com o trecho e o post
// antigo. Regra geral: nenhuma frase, nicho ou caso das notas dele (memória motor-automatico-nao-sob-medida). Não decide
// nada: devolve achados; a engine os guarda como aviso (chave REPETICAO=1) e o estrategista pode ler o resumo de esqueletos.
// Complementa qualidade/repeticao.ts (fórmulas e assuntos da R10) e motor/repeticao.ts (trecho já publicado no Instagram).
import type { PostGerado } from "@/lib/types";
import { conteudo, moldeCopiado, tokens, trechoCopiado } from "./copia";

// ---------- O que se compara ----------

/** O que importa de um post para a comparação (de um PostGerado, de um roteiro ou de um post de teste). */
export interface PostParaComparar {
  id: string;
  /** carrossel, imagem-unica, roteiro... (esqueleto de formatos diferentes nunca se parece). */
  formato?: string;
  gancho: string;
  /** As lâminas do carrossel, a arte da imagem única ou as cenas do roteiro, em ordem. */
  laminas: { titulo?: string; texto?: string }[];
  legenda?: string;
  /** A chamada final, quando o post a guarda à parte. */
  chamada?: string;
}

export function dePostGerado(p: PostGerado): PostParaComparar {
  const legendas = Object.values(p.legendas ?? {}).filter(Boolean);
  const legenda = p.legendas?.[p.rede_principal] || legendas[0] || undefined;
  return {
    id: p.id,
    formato: p.formato,
    gancho: p.gancho,
    laminas: (p.slides ?? []).map((s) => ({ titulo: s.titulo, texto: s.texto })),
    ...(legenda ? { legenda } : {}),
    ...(p.chamada_final ? { chamada: p.chamada_final } : {}),
  };
}

// ---------- O esqueleto ----------

export type Papel = "capa" | "passo" | "pergunta" | "numero" | "convite" | "curta" | "media" | "longa";

export interface Esqueleto {
  formato: string;
  n_laminas: number;
  papeis: Papel[];
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const palavrasDe = (t: string) => (t.match(/[\p{L}\p{N}$%]+/gu) ?? []).length;

/** Verbo de chamada: salvar, comentar, mandar, compartilhar, chamar, seguir. */
const CONVITE = /(?<![\p{L}])(salv[ae]|coment[ae]|comenta|mand[ae]|compartilh\p{L}*|envi[ae]|me chama|chama no|segue|siga|clique|link na bio|marque|marca alguem|me conta|conta aqui|responda?)(?![\p{L}])/u;
/** Título que numera um passo: "1.", "2)", "Passo 3", "Primeiro". */
const PASSO = /^\s*(\d{1,2}\s*[.):\-]|passo\s*\d|primeiro(?![\p{L}])|segundo(?![\p{L}])|terceiro(?![\p{L}])|quarto(?![\p{L}])|quinto(?![\p{L}]))/u;

/** Tamanho do texto da lâmina em palavras: curta até 8, longa a partir de 30. */
const CURTA = 8;
const LONGA = 30;

function papelDaLamina(l: { titulo?: string; texto?: string }, i: number, ultima: boolean): Papel {
  if (i === 0) return "capa";
  const titulo = semAcento(l.titulo ?? "").trim();
  const corpo = semAcento(l.texto ?? "").trim();
  const todo = `${titulo} ${corpo}`.trim();
  const n = palavrasDe(todo);
  if (CONVITE.test(todo) && (ultima || n <= LONGA)) return "convite";
  if (PASSO.test(titulo)) return "passo";
  if (titulo.endsWith("?")) return "pergunta";
  if (/\d/.test(titulo) && palavrasDe(titulo) <= 6) return "numero";
  return n <= CURTA ? "curta" : n >= LONGA ? "longa" : "media";
}

/** O papel como o founder lê (com acento): os ids do código ("media", "numero") nunca vão para a tela. */
const NOME_DO_PAPEL: Record<Papel, string> = { capa: "capa", passo: "passo", pergunta: "pergunta", numero: "número", convite: "convite", curta: "curta", media: "média", longa: "longa" };

/** "7 lâminas (capa, média, passo, passo, passo, número, convite)". */
export const descricaoDoEsqueleto = (e: Esqueleto): string => `${e.n_laminas} ${e.n_laminas === 1 ? "lâmina" : "lâminas"} (${e.papeis.map((p) => NOME_DO_PAPEL[p]).join(", ")})`;

export function esqueletoDoPost(p: PostParaComparar): Esqueleto {
  const ls = p.laminas.length ? p.laminas : [{ titulo: p.gancho }];
  return { formato: p.formato ?? "carrossel", n_laminas: ls.length, papeis: ls.map((l, i) => papelDaLamina(l, i, i === ls.length - 1)) };
}

/** Distância de edição entre duas sequências de papéis. */
function distancia(a: Papel[], b: Papel[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Semelhança de 0 a 1 entre dois esqueletos (0 se o formato difere ou o tamanho difere em mais de uma lâmina). */
export function semelhancaDeEsqueleto(a: Esqueleto, b: Esqueleto): number {
  if (a.formato !== b.formato || Math.abs(a.n_laminas - b.n_laminas) > 1) return 0;
  const m = Math.max(a.papeis.length, b.papeis.length);
  return m ? 1 - distancia(a.papeis, b.papeis) / m : 0;
}

// ---------- Os achados ----------

export type TipoAchado = "esqueleto" | "gancho" | "frase" | "abertura" | "fecho" | "nome";
export type Gravidade = "alta" | "media" | "baixa";

export interface AchadoRepeticao {
  tipo: TipoAchado;
  gravidade: Gravidade;
  /** O que repete: a frase, o jeito de abrir, o nome, a estrutura. */
  trecho: string;
  /** O post anterior da marca em que já saiu. */
  post_antigo: string;
  /** Em português simples, para o painel e para a prova. */
  detalhe: string;
}

/** Quantos posts anteriores da marca entram na comparação, do mais novo para trás. */
export const ULTIMOS_PADRAO = 12;
/** Lâminas a partir das quais a estrutura diz alguma coisa (capa e uma lâmina, ou capa e três, são o comum de todo post). */
export const MIN_LAMINAS_ESQUELETO = 5;
/** Semelhança de esqueleto a partir da qual é a mesma estrutura. */
export const SEMELHANCA_ESQUELETO = 0.85;
/** Papéis diferentes que o esqueleto precisa ter para valer (todo carrossel só de lâminas médias se parece). */
export const MIN_PAPEIS_DIFERENTES = 4;
/** Palavras seguidas iguais, a partir das quais a frase se repete. */
export const PALAVRAS_DA_FRASE = 6;
/** Palavras seguidas iguais que fazem a frase repetida ser grave. */
export const PALAVRAS_DA_FRASE_GRAVE = 8;
/** Palavras do começo do gancho (e da legenda) que, iguais, são o mesmo jeito de abrir. */
export const PALAVRAS_DA_ABERTURA = 3;
export const PALAVRAS_DA_ABERTURA_LEGENDA = 4;
/** Palavras mínimas da última frase para valer como fecho (o "Salve este post." de toda legenda não conta). */
export const PALAVRAS_DO_FECHO = 5;
/** Fração das palavras de conteúdo do fecho que, repetidas, o fazem o mesmo fecho. */
export const FRACAO_DO_FECHO = 0.7;

const DIAS_E_MESES = new Set(
  `segunda terca quarta quinta sexta sabado domingo janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro
  brasil instagram whatsapp google youtube tiktok linkedin facebook pix deus`.split(/\s+/),
);

/** As frases do texto (por ponto final, interrogação, exclamação ou quebra de linha). */
function frases(t: string): string[] {
  return t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
}

/** A lâmina final que é só o convite (salve, comente, mande, chame no direct): o fecho do post, não o conteúdo dele. */
function conviteFinal(p: PostParaComparar): { titulo?: string; texto?: string } | null {
  const ls = p.laminas;
  return ls.length >= 2 && esqueletoDoPost(p).papeis.at(-1) === "convite" ? ls[ls.length - 1] : null;
}

/** O texto de conteúdo do post: as lâminas, menos o convite final. */
function corpoDoPost(p: PostParaComparar): string {
  const convite = conviteFinal(p);
  return p.laminas.filter((l) => l !== convite).flatMap((l) => [l.titulo ?? "", l.texto ?? ""]).filter(Boolean).join(" \n ");
}

/** A legenda sem as hashtags (a linha de hashtags não é uma frase). */
const semHashtags = (t: string) => t.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " ");

/**
 * A legenda dividida em abertura (1ª frase), fecho (a chamada, a última frase com 2+ frases ou o convite final) e o meio. A
 * última frase da legenda é sempre fecho, nunca meio: é onde o convite mora, e o convite repetido é o fecho que repete.
 */
function partesDaLegenda(p: PostParaComparar): { abertura: string; fecho: string; meio: string } {
  const fs = frases(semHashtags(p.legenda ?? ""));
  const convite = conviteFinal(p);
  const doConvite = convite ? [convite.titulo, convite.texto].filter(Boolean).join(". ") : "";
  const fecho = p.chamada?.trim() || (fs.length >= 2 ? fs[fs.length - 1] : "") || doConvite;
  return { abertura: fs[0] ?? "", fecho, meio: fs.slice(1, fs.length >= 2 ? -1 : undefined).join(" ") };
}

/** Os nomes próprios do texto: palavra com maiúscula no meio da frase (nem sigla, nem dia, nem mês), sem acento e em minúsculas → como vem escrita. */
function nomesDoTexto(t: string, ignorar: Set<string>): Map<string, string> {
  const nomes = new Map<string, string>();
  // A palavra inteira (sem colar numa maiúscula seguinte: "LinkedIn", "WhatsApp" não são nome de ninguém).
  for (const m of t.matchAll(/(?<![\p{L}\p{N}])(\p{Lu}[\p{Ll}]{2,})(?![\p{L}\p{N}])/gu)) {
    // Começo de frase (início do texto, depois de ponto final, interrogação, exclamação, dois-pontos ou quebra de linha,
    // com ou sem aspas, parêntese ou travessão no meio): não é nome.
    if (/(^|[.!?…:\n])[\s"“”'‘’(\[—–-]*$/u.test(t.slice(0, m.index))) continue;
    const chave = semAcento(m[1]);
    // Palavra comum do português (Não, Você, Quando) com maiúscula depois de emoji ou lista não é nome de ninguém.
    if (!conteudo(chave) || DIAS_E_MESES.has(chave) || ignorar.has(chave)) continue;
    if (!nomes.has(chave)) nomes.set(chave, m[1]);
  }
  return nomes;
}

/** O trecho como foi escrito (com acento e caixa), a partir das palavras normalizadas que `trechoCopiado` devolve. */
function trechoComoEscrito(texto: string, normalizado: string): string {
  const alvo = normalizado.split(" ");
  const ps = [...texto.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: semAcento(m[0]), i: m.index!, fim: m.index! + m[0].length }));
  for (let k = 0; k + alvo.length <= ps.length; k++) {
    if (alvo.every((w, j) => ps[k + j].w === w)) return texto.slice(ps[k].i, ps[k + alvo.length - 1].fim);
  }
  return normalizado;
}

const abertura = (t: string, n: number) => tokens(t).slice(0, n);
const temConteudo = (ws: string[]) => ws.some(conteudo);

const GRAVIDADE_ORDEM: Record<Gravidade, number> = { alta: 0, media: 1, baixa: 2 };
const TIPO_ORDEM: Record<TipoAchado, number> = { frase: 0, gancho: 1, fecho: 2, abertura: 3, esqueleto: 4, nome: 5 };

/**
 * O que o post novo repete de algum dos últimos posts anteriores da marca (do mais antigo ao mais novo em `anteriores`).
 * Nunca lança. Sem histórico, sem achado. `ignorar`: nomes que a marca repete de propósito (a marca, o founder).
 */
export function compararComHistorico(novo: PostParaComparar, anteriores: PostParaComparar[], op: { ultimos?: number; ignorar?: string[] } = {}): AchadoRepeticao[] {
  const historico = anteriores.filter((a) => a.id !== novo.id).slice(-(op.ultimos ?? ULTIMOS_PADRAO));
  if (!historico.length) return [];
  const ignorar = new Set((op.ignorar ?? []).flatMap((x) => tokens(x)));
  const esqNovo = esqueletoDoPost(novo);
  const lNovo = partesDaLegenda(novo);
  const textoNovo = [corpoDoPost(novo), lNovo.meio].filter(Boolean).join(" \n ");
  const nomesNovo = nomesDoTexto([corpoDoPost(novo), novo.legenda ?? ""].join(" \n "), ignorar);
  const achados: AchadoRepeticao[] = [];
  const poe = (a: AchadoRepeticao) => achados.push(a);

  for (const antigo of historico) {
    // Frase: palavras seguidas iguais no corpo (lâminas e meio da legenda).
    const lAntigo = partesDaLegenda(antigo);
    const textoAntigo = [corpoDoPost(antigo), lAntigo.meio].filter(Boolean).join(" \n ");
    const copiado = trechoCopiado(textoNovo, [textoAntigo], PALAVRAS_DA_FRASE);
    if (copiado) {
      const n = copiado.split(" ").length;
      const trecho = trechoComoEscrito(textoNovo, copiado);
      poe({ tipo: "frase", gravidade: n >= PALAVRAS_DA_FRASE_GRAVE ? "alta" : "media", trecho, post_antigo: antigo.id, detalhe: `a frase "${trecho}" já saiu em outro post (${n} palavras seguidas)` });
    }
    // Gancho: as mesmas palavras de conteúdo, ou o mesmo jeito de abrir.
    const mesmasPalavras = moldeCopiado(novo.gancho, antigo.gancho);
    if (mesmasPalavras) {
      poe({ tipo: "gancho", gravidade: "alta", trecho: mesmasPalavras.join(" "), post_antigo: antigo.id, detalhe: `o gancho repete as palavras do gancho de outro post: ${mesmasPalavras.join(", ")}` });
    } else {
      const a = abertura(novo.gancho, PALAVRAS_DA_ABERTURA);
      if (a.length === PALAVRAS_DA_ABERTURA && temConteudo(a) && a.join(" ") === abertura(antigo.gancho, PALAVRAS_DA_ABERTURA).join(" ")) {
        poe({ tipo: "gancho", gravidade: "media", trecho: a.join(" "), post_antigo: antigo.id, detalhe: `abre do mesmo jeito que outro post: "${a.join(" ")}..."` });
      }
    }
    // Abertura da legenda.
    const aL = abertura(lNovo.abertura, PALAVRAS_DA_ABERTURA_LEGENDA);
    if (aL.length === PALAVRAS_DA_ABERTURA_LEGENDA && temConteudo(aL) && aL.join(" ") === abertura(lAntigo.abertura, PALAVRAS_DA_ABERTURA_LEGENDA).join(" ")) {
      poe({ tipo: "abertura", gravidade: "media", trecho: aL.join(" "), post_antigo: antigo.id, detalhe: `a legenda começa igual à de outro post: "${aL.join(" ")}..."` });
    }
    // Fecho: a última frase da legenda (ou a chamada) quase igual.
    if (palavrasDe(lNovo.fecho) >= PALAVRAS_DO_FECHO && palavrasDe(lAntigo.fecho) >= PALAVRAS_DO_FECHO) {
      const tn = [...new Set(tokens(lNovo.fecho).filter(conteudo))];
      const ta = new Set(tokens(lAntigo.fecho).filter(conteudo));
      const comuns = tn.filter((w) => ta.has(w));
      if (tn.length && comuns.length / tn.length >= FRACAO_DO_FECHO && comuns.length >= 3) {
        poe({ tipo: "fecho", gravidade: "media", trecho: lNovo.fecho, post_antigo: antigo.id, detalhe: `o fecho é quase o mesmo de outro post: "${lNovo.fecho}"` });
      }
    }
    // Esqueleto: o mesmo formato, o mesmo tamanho e a mesma sequência de papéis.
    const esq = esqueletoDoPost(antigo);
    if (esqNovo.n_laminas >= MIN_LAMINAS_ESQUELETO && esq.n_laminas >= MIN_LAMINAS_ESQUELETO && new Set(esqNovo.papeis).size >= MIN_PAPEIS_DIFERENTES && new Set(esq.papeis).size >= MIN_PAPEIS_DIFERENTES && semelhancaDeEsqueleto(esqNovo, esq) >= SEMELHANCA_ESQUELETO) {
      poe({ tipo: "esqueleto", gravidade: "media", trecho: descricaoDoEsqueleto(esqNovo), post_antigo: antigo.id, detalhe: `a mesma estrutura de outro post: ${descricaoDoEsqueleto(esqNovo)}` });
    }
    // Nome de personagem: o mesmo nome próprio em outro post da marca.
    const nomesAntigo = nomesDoTexto([corpoDoPost(antigo), antigo.legenda ?? ""].join(" \n "), ignorar);
    for (const [chave, escrito] of nomesNovo) {
      if (nomesAntigo.has(chave)) poe({ tipo: "nome", gravidade: "baixa", trecho: escrito, post_antigo: antigo.id, detalhe: `o nome "${escrito}" já apareceu em outro post` });
    }
  }
  return achados.sort((a, b) => GRAVIDADE_ORDEM[a.gravidade] - GRAVIDADE_ORDEM[b.gravidade] || TIPO_ORDEM[a.tipo] - TIPO_ORDEM[b.tipo]);
}

/**
 * O resumo dos esqueletos dos últimos posts, para o estrategista ler ("2 de 3 seguem o mesmo esqueleto: carrossel de 7
 * lâminas..."). Vazio sem posts. Texto simples, sem travessão.
 */
export function resumoDeEsqueletos(posts: PostParaComparar[]): string {
  if (!posts.length) return "";
  const grupos = new Map<string, { esq: Esqueleto; n: number }>();
  for (const p of posts) {
    const e = esqueletoDoPost(p);
    const chave = `${e.formato}|${e.papeis.join(",")}`;
    grupos.set(chave, { esq: e, n: (grupos.get(chave)?.n ?? 0) + 1 });
  }
  const maior = [...grupos.values()].sort((a, b) => b.n - a.n)[0];
  if (maior.n < 2) return `Os ${posts.length} posts recentes da marca têm esqueletos diferentes.`;
  const forma = maior.esq.formato === "carrossel" ? "carrossel" : maior.esq.formato;
  return `${maior.n} de ${posts.length} posts recentes da marca seguem o mesmo esqueleto: ${forma} de ${descricaoDoEsqueleto(maior.esq)}. Traga outra estrutura.`;
}

// ---------- O portão de aviso (chave REPETICAO=1) ----------

/** A chave: desligada por padrão. Ligada, a engine guarda os achados no post e acrescenta o aviso; não reescreve nem descarta nada. */
export const repeticaoLigada = (env: Record<string, string | undefined> = process.env): boolean => env.REPETICAO === "1";

/** Quantos achados cada post guarda (os mais graves primeiro) e quantos avisos o founder lê por pauta. */
export const MAX_ACHADOS_POR_POST = 6;
export const MAX_AVISOS_POR_PAUTA = 3;

const curto = (t: string, n = 80) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t).replace(/\s+/g, " ");

/**
 * O aviso do post para o founder, a partir do achado mais grave (português simples, sem travessão); null quando só há achado
 * de gravidade baixa (o nome repetido fica no post, mas não vira aviso).
 */
export function avisoDaRepeticao(numero: number, achados: AchadoRepeticao[]): string | null {
  const a = [...achados].sort((x, y) => GRAVIDADE_ORDEM[x.gravidade] - GRAVIDADE_ORDEM[y.gravidade] || TIPO_ORDEM[x.tipo] - TIPO_ORDEM[y.tipo])[0];
  if (!a || a.gravidade === "baixa") return null;
  const post = `O post ${numero}`;
  switch (a.tipo) {
    case "frase":
      return `${post} repete uma frase de um post anterior: "${curto(a.trecho)}". Reescreva esse trecho antes de publicar.`;
    case "gancho":
      return `${post} abre do mesmo jeito que um post anterior ("${curto(a.trecho, 50)}..."). Troque o jeito de abrir antes de publicar.`;
    case "fecho":
      return `${post} termina quase igual a um post anterior. Mude o fecho antes de publicar.`;
    case "abertura":
      return `A legenda do post ${numero} começa igual à de um post anterior. Mude a primeira frase antes de publicar.`;
    case "esqueleto":
      return `${post} tem a mesma estrutura de um post anterior (${a.trecho.split(" (")[0]} na mesma ordem). Varie a estrutura se puder, antes de publicar.`;
    default:
      return null;
  }
}

/**
 * O portão de aviso: cada post do lote contra os posts anteriores da marca e contra os que vieram antes dele no mesmo lote.
 * Guarda os achados no post (`repeticao`) e devolve os avisos (um por post, só gravidade alta ou média, no máximo
 * MAX_AVISOS_POR_PAUTA, os mais graves primeiro). Não muda texto nenhum. `anteriores`: do mais antigo ao mais novo.
 */
export function aplicarRepeticao(posts: PostGerado[], anteriores: PostGerado[], op: { ignorar?: string[]; ultimos?: number } = {}): { posts: PostGerado[]; avisos: string[]; total: number } {
  const historico = anteriores.map(dePostGerado);
  const doLote = posts.map(dePostGerado);
  const avisos: { gravidade: Gravidade; texto: string; ordem: number }[] = [];
  let total = 0;
  const saida = posts.map((p, i) => {
    const achados = compararComHistorico(doLote[i], [...historico, ...doLote.slice(0, i)], op).slice(0, MAX_ACHADOS_POR_POST);
    if (!achados.length) return p;
    total += achados.length;
    const texto = avisoDaRepeticao(i + 1, achados);
    if (texto) avisos.push({ gravidade: achados.find((x) => x.gravidade !== "baixa")!.gravidade, texto, ordem: i });
    return { ...p, repeticao: achados };
  });
  return {
    posts: saida,
    avisos: avisos.sort((a, b) => GRAVIDADE_ORDEM[a.gravidade] - GRAVIDADE_ORDEM[b.gravidade] || a.ordem - b.ordem).slice(0, MAX_AVISOS_POR_PAUTA).map((a) => a.texto),
    total,
  };
}
