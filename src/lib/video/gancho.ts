// Gancho escrito na tela nos 3 primeiros segundos do vídeo final (Rodada 7). A ordem de escolha: o gancho_tela do
// roteiro (escrito para a tela), o gancho falado do roteiro encurtado, e sem roteiro a primeira frase dita depois
// do corte do começo. O texto nunca inventa: sai do roteiro do founder ou da fala dele.
import type { TipoGancho } from "@/lib/types";
import { GANCHOS } from "@/lib/virais/catalogo";
import { MAX_GANCHO_MS, type EdicaoVideo, type Palavra } from "./contrato";
import { MAX_CARACTERES_CAPA } from "./estilos-legenda";
import { frases } from "./cortes";

/** Cabe em duas linhas grandes dentro da área segura. */
export const MAX_CARACTERES_GANCHO = 60;

/** Sem travessão (regra de escrita do produto), sem espaço sobrando, cortado na palavra até `max` caracteres. */
export function limparGancho(texto: string, max = MAX_CARACTERES_GANCHO): string {
  let t = texto
    .replace(/\s*[—–]\s*/g, ": ")
    .replace(/\s+/g, " ")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
  if (t.length > max) {
    // Primeiro tenta parar numa pontuação dentro do limite; senão, na última palavra inteira.
    const ate = t.slice(0, max + 1);
    const pont = Math.max(ate.lastIndexOf("?"), ate.lastIndexOf("!"), ate.lastIndexOf("."), ate.lastIndexOf(":"));
    t = pont >= max * 0.5 ? ate.slice(0, pont + 1) : ate.slice(0, ate.lastIndexOf(" ") > 0 ? ate.lastIndexOf(" ") : max);
  }
  // Não termina em palavra solta ("contratar antes de ter" vira "contratar"; "há dez anos e" vira "há dez anos"),
  // cortado no limite ou quebrado por uma pausa no meio da frase.
  if (!/[.!?…]$/.test(t)) {
    const palavras = t.replace(/[,;:\s]+$/, "").split(" ");
    while (palavras.length > 3 && PALAVRA_SOLTA.test(palavras[palavras.length - 1].replace(/[^\p{L}]/gu, ""))) palavras.pop();
    t = palavras.join(" ");
  }
  return t.replace(/[,;:\s]+$/, "").trim();
}

/** Palavras que não fecham uma frase: artigo, preposição, conjunção e verbo auxiliar. */
export const PALAVRA_SOLTA = /^(a|o|as|os|um|uma|uns|umas|de|da|do|das|dos|em|na|no|nas|nos|para|pra|por|pelo|pela|com|sem|e|ou|mas|que|se|ao|aos|à|às|antes|depois|ter|ser|é|são|está|vai|seu|sua|meu|minha|eu|você|ele|ela|nós|me|te|lhe|já|não|há|quem|the|a|an|of|to|and|or|for|with|is|in|on|at|my|your|i|you|it|that|this|be|are|was|but|so)$/i;

export interface RoteiroParaEdicao {
  gancho: string;
  gancho_tela?: string;
  /** Título do roteiro: vira o texto da capa (tituloDaCapa). */
  titulo?: string;
  cenas: { fala: string }[];
}

/** Sem roteiro, o gancho vem da fala: mais curto que o do roteiro (a primeira ideia, não a frase inteira). */
export const MAX_CARACTERES_GANCHO_DA_FALA = 42;

/** Muleta de começo de fala: não abre gancho. */
export const MULETA = /^(entao|então|bom|olha|enfim|tipo|assim|gente|pessoal|galera|beleza|bem|ó|ai|aí|so|well|okay|ok|alright|like|um|uh|guys)$/;

const maiuscula = (t: string) => t.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase("pt-BR"));

/**
 * O texto do gancho na tela. Com roteiro: o gancho_tela, senão o gancho falado encurtado. Sem roteiro: a primeira
 * ideia dita (até a primeira vírgula depois de 3 palavras, se a frase for longa), com maiúscula no começo. Sem fala:
 * "" (a tela deixa o founder escrever).
 */
export function textoDoGancho(mantidas: Palavra[], roteiro?: RoteiroParaEdicao | null): string {
  return ganchoDaEdicao(mantidas, roteiro).texto;
}

/**
 * O gancho e de onde ele veio. Com roteiro, só vai para a tela o que o founder disse (decisão do Bruno depois da
 * banca de vídeos 2): o texto do roteiro quando ele disse todas as palavras dele; senão o trecho que ele FALOU no
 * lugar (alinhado à transcrição); se não disse o gancho, a primeira ideia da fala, como sem roteiro. Sem fala
 * transcrita, o texto do roteiro (não há como conferir).
 */
export function ganchoDaEdicao(mantidas: Palavra[], roteiro?: RoteiroParaEdicao | null): { texto: string; fonte: "roteiro" | "fala_do_roteiro" | "fala" } {
  const doRoteiro = [
    ...(roteiro?.gancho_tela?.trim() ? [{ texto: roteiro.gancho_tela, max: 90 }] : []),
    ...(roteiro?.gancho?.trim() ? [{ texto: roteiro.gancho, max: MAX_CARACTERES_GANCHO }] : []),
  ];
  if (doRoteiro.length && !mantidas.length) return { texto: maiuscula(limparGancho(doRoteiro[0].texto, doRoteiro[0].max)), fonte: "roteiro" };
  // Primeiro um texto do roteiro dito por inteiro (o gancho_tela, depois o gancho falado); só então o trecho falado.
  const achados = doRoteiro.map((c) => ganchoNaFala(c.texto, mantidas, c.max));
  const achado = achados.find((a) => a?.fonte === "roteiro") ?? achados.find(Boolean);
  if (achado) return achado;
  return { texto: primeiraIdeia(mantidas), fonte: "fala" };
}

const tokenGancho = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Palavras que abrem uma oração nova: onde dá para cortar um gancho falado longo sem deixar frase pela metade. */
const ABRE_ORACAO = new Set(["que", "e", "mas", "porque", "quando", "se", "pois", "entao", "which", "that", "and", "but", "because", "when", "if"]);

/**
 * O gancho do roteiro na fala do começo do vídeo. Todas as palavras ditas, na ordem (pode ter palavra a mais no meio):
 * o texto do roteiro. Mais da metade das palavras com conteúdo ditas, perto uma da outra: o trecho falado, do primeiro
 * ao último acerto, cortado numa oração se passar do limite. Menos que isso: null (o founder não disse o gancho).
 */
function ganchoNaFala(roteiro: string, mantidas: Palavra[], max: number): { texto: string; fonte: "roteiro" | "fala_do_roteiro" } | null {
  const c = roteiro.split(/\s+/).map(tokenGancho).filter(Boolean);
  if (!c.length) return null;
  // A fala do começo: umas palavras a mais que o gancho, nos primeiros 15 s do que ficou.
  const ini = mantidas[0].ini_ms;
  const fala = mantidas.filter((p) => p.ini_ms - ini <= 15000).slice(0, c.length + 10);
  const f = fala.map((p) => tokenGancho(p.texto));
  // Maior subsequência comum (roteiro x fala), com as posições na fala.
  const dp = Array.from({ length: c.length + 1 }, () => new Array<number>(f.length + 1).fill(0));
  for (let i = c.length - 1; i >= 0; i--) for (let j = f.length - 1; j >= 0; j--) dp[i][j] = c[i] && c[i] === f[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pares: [number, number][] = [];
  for (let i = 0, j = 0; i < c.length && j < f.length; ) {
    if (c[i] === f[j]) { pares.push([i, j]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  if (pares.length === c.length) return { texto: maiuscula(limparGancho(roteiro, max)), fonte: "roteiro" };
  const conteudo = (t: string) => t.length >= 3 && !SEM_CONTEUDO.has(t);
  const total = c.filter(conteudo).length;
  const acertos = pares.filter(([i]) => conteudo(c[i])).length;
  if (acertos < 2 || acertos < total * 0.6) return null;
  // As pontas do roteiro que não bateram ("3" dito "três", "clínicas" dito "clínica") ficam com as palavras faladas
  // no mesmo lugar: estende o trecho até esse tanto de palavras antes e depois.
  const de = Math.max(0, pares[0][1] - pares[0][0]);
  const ate = Math.min(fala.length - 1, pares[pares.length - 1][1] + (c.length - 1 - pares[pares.length - 1][0]));
  if (ate - de + 1 > c.length + 4) return null;
  const palavras = fala.slice(de, ate + 1).map((p) => p.texto.trim()).filter(Boolean);
  return { texto: maiuscula(cortarNaOracao(palavras, MAX_CARACTERES_GANCHO)), fonte: "fala_do_roteiro" };
}

/** Até `max` caracteres: se passar, corta antes da última palavra que abre oração ("que", "e", "mas") que caiba. */
function cortarNaOracao(palavras: string[], max: number): string {
  const texto = palavras.join(" ");
  if (texto.length <= max) return limparGancho(texto, max);
  for (let k = palavras.length - 1; k >= 3; k--) {
    if (!ABRE_ORACAO.has(tokenGancho(palavras[k]))) continue;
    const antes = palavras.slice(0, k).join(" ");
    if (antes.length <= max) return limparGancho(antes, max);
  }
  return limparGancho(texto, max);
}

/**
 * O texto da capa pelo título do roteiro: a primeira frase quando o título tem duas ("Funciona de verdade? Perguntar
 * é o certo" vira "Funciona de verdade?"), sem travessão, até MAX_CARACTERES_CAPA. O founder troca na tela.
 */
export function tituloDaCapa(titulo: string): string {
  const t = limparGancho(titulo, 200);
  const primeira = /^(.+?[?!.])\s+\S/.exec(t)?.[1];
  const texto = primeira && primeira.split(" ").length >= 2 ? primeira : t;
  return maiuscula(limparGancho(texto, MAX_CARACTERES_CAPA));
}

/**
 * O título aparece na fala? As palavras com conteúdo dele, na ordem e perto umas das outras (até 3 palavras a mais no
 * meio), em qualquer ponto do vídeo. Mesma raiz conta ("deixou" ouvido "deixa"): a transcrição troca a terminação.
 * Decisão do Bruno (01/10): a capa só usa o título quando ele foi dito; senão, o gancho da tela.
 */
export function tituloNaFala(titulo: string, mantidas: Palavra[]): boolean {
  const conteudo = (t: string) => t.length >= 3 && !SEM_CONTEUDO.has(t);
  const t = titulo.split(/\s+/).map(tokenGancho).filter(conteudo);
  if (!t.length) return false;
  const f = mantidas.map((p) => tokenGancho(p.texto));
  const igual = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 4) === b.slice(0, 4));
  for (let ini = 0; ini < f.length; ini++) {
    if (!igual(t[0], f[ini])) continue;
    let k = 1;
    for (let j = ini + 1; j < f.length && j - ini < t.length + 3 + (t.length - 1) * 2 && k < t.length; j++) if (igual(t[k], f[j])) k++;
    if (k === t.length) return true;
  }
  return false;
}

/** Sem roteiro (ou gancho não dito): a primeira ideia da fala. */
function primeiraIdeia(mantidas: Palavra[]): string {
  // A primeira ideia: pula a muleta do começo ("Então,", "Bom,", "Olha") e junta a frase seguinte quando sobra pouco
  // (a pausa de um "éé" cortado vira fim de frase e deixava o gancho em "Então").
  const fs = frases(mantidas);
  if (!fs.length) return "";
  let palavras: string[] = [];
  for (const f of fs) {
    palavras.push(...mantidas.slice(f.ini, f.fim + 1).map((p) => p.texto.trim()).filter(Boolean));
    while (palavras.length && MULETA.test(palavras[0].toLowerCase().replace(/[^\p{L}]/gu, ""))) palavras = palavras.slice(1);
    if (palavras.length >= 4) break;
  }
  if (!palavras.length) return "";
  let texto = palavras.join(" ");
  if (texto.length > MAX_CARACTERES_GANCHO_DA_FALA) {
    const virgula = palavras.findIndex((p, i) => i >= 2 && /[,;:]$/.test(p));
    if (virgula >= 0 && palavras.slice(0, virgula + 1).join(" ").length <= MAX_CARACTERES_GANCHO_DA_FALA) texto = palavras.slice(0, virgula + 1).join(" ");
  }
  return maiuscula(limparGancho(texto, MAX_CARACTERES_GANCHO_DA_FALA));
}

// ---------- O trecho se sustenta sozinho na tela? ----------

const normalGancho = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
/** Muleta de conversa: o trecho é fala solta, não frase de tela ("põe aí, ó", "chegou o dia né"). */
const MULETA_DE_CONVERSA = new Set(["ne", "hein", "uai", "po", "mano", "vei", "tipo", "bagulho", "yo", "uh", "um", "gonna"]);
/** Começo que aponta para o que veio antes, sem dizer o quê ("Ele falou...", "Isso é..."). */
const APONTA_PARA_TRAS = /^(ele|ela|eles|elas|isso|isto|esse|essa|este|esta|aquele|aquela|aquilo|la|ali|dele|dela|he|she|it|they|this|that|these|those|him|her)$/;
/**
 * Apresentação ou anúncio do assunto, sem o assunto ("Eu tenho uma agência pequena", "Deixa eu falar uma coisa
 * rápida", "Hoje eu quero falar de uma coisa"): a banca do gancho marcou todos. Sobre o texto sem acento.
 */
const APRESENTACAO =
  /^((ta|entao|bom|agora|e|ai|olha|oi|gente|pessoal|galera|so|ok|okay|well|now) )*(eu )?(sou (um |uma )?\w+( \w+)? (ha|faz)\b|tenho (uma|um) (\w+ )?(agencia|loja|marca|clinica|empresa|consultorio|escritorio|negocio|studio|estudio)\b|dou aula|trabalho (com|ha|faz)\b|atendo \w+ (ha|faz)\b|deixa eu (falar|contar|mostrar)|hoje (eu )?(quero|vou)|vou (te )?(falar|contar|mostrar)|quero (te )?(falar|contar|mostrar)|(i'?m|i am) \w+( \w+)? for\b|my name is|today i('?m| am| want| will)|let me (tell|show|talk))/;
/**
 * Saudação no começo ("Fala galera", "Boa noite, galera da Agrolink", "Hey guys") e quem está falando ("me chamo",
 * "estamos aqui com o Guilherme"): a banca de vídeos 2 pegou esses como gancho. "Fala" e "oi" só com o vocativo,
 * para não pegar "Fala menos e escuta mais".
 */
const SAUDACAO =
  /^((fala|oi|hey|hi|hello) (pessoal|galera|gente|turma|time|todos|todo mundo|guys|everyone|folks)|(ola|e ai|salve|bom dia|boa tarde|boa noite|good (morning|afternoon|evening))( |$))|^(\w+ )?(me chamo|meu nome e|estamos aqui com|to aqui com|tamo aqui com|aqui e o|aqui e a)\b/;
/** Palavras sem conteúdo (não contam como assunto). */
const SEM_CONTEUDO = new Set(
  ("a o as os um uma uns umas de da do das dos em na no nas nos por pelo pela pra para com sem e ou mas que se ao aos " +
    "eu voce tu ele ela nos eles elas me te se lhe meu minha seu sua isso isto esse essa aqui ai la ja so nao sim " +
    "e foi ser era tem ter tinha fica vai vou ta to ne o assim entao bem muito mais olha olhe olhem " +
    "the a an of to and or but in on at for with is are was be it this that i you he she we they my your so just look").split(" "),
);

/**
 * O gancho se sustenta sozinho na tela? Recusa o que a banca de vídeos de 30/09 marcou como "gancho sem sentido":
 * menos de 3 palavras ou de 2 com conteúdo; muleta de conversa ("ó", "né": "O dentinho assim, ó!"); frase repetida
 * dentro do trecho (3 palavras seguidas: "Chegou o dia né? Chegou o dia."); começo que aponta para trás ("Ele falou...", "Isso aí");
 * apresentação sem o assunto ("Eu tenho uma agência pequena").
 * Gancho com lacuna "[..]" também não vai para a tela. O julgamento de sentido fica com a IA (gancho-ia.ts).
 */
export function trechoSeSustenta(texto: string): { ok: boolean; motivo: string | null } {
  if (/\[[^\]]*\]/.test(texto)) return { ok: false, motivo: "lacuna para preencher" };
  const bruto = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ws = normalGancho(texto);
  if (ws.length < 3) return { ok: false, motivo: "curto demais" };
  if (ws.filter((w) => w.length >= 3 && !SEM_CONTEUDO.has(w)).length < 2) return { ok: false, motivo: "sem assunto" };
  if (/(^|[\s,])o[!.,?]*\s*$|(^|\s)o,/.test(bruto) || ws.some((w) => MULETA_DE_CONVERSA.has(w))) return { ok: false, motivo: "fala solta de conversa" };
  if (APONTA_PARA_TRAS.test(ws[0])) return { ok: false, motivo: "depende do que veio antes" };
  const limpo = bruto.replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
  if (SAUDACAO.test(limpo)) return { ok: false, motivo: "saudação, sem o assunto" };
  if (APRESENTACAO.test(limpo)) return { ok: false, motivo: "apresentação, sem o assunto" };
  // Três palavras seguidas repetidas ("chegou o dia ... chegou o dia"); paralelismo ("falta de tempo, falta de pausa") passa.
  const trincas = ws
    .slice(2)
    .map((w, i) => [ws[i], ws[i + 1], w])
    .filter((t) => t.filter((w) => !SEM_CONTEUDO.has(w)).length >= 2)
    .map((t) => t.join(" "));
  if (new Set(trincas).size < trincas.length) return { ok: false, motivo: "repete a mesma frase" };
  return { ok: true, motivo: null };
}

/** Até quando o gancho fica na tela: 3 s, ou o vídeo inteiro se ele for mais curto (mínimo de 0,5 s do contrato). */
export function fimDoGancho(duracaoFinalMs: number): number {
  return Math.max(500, Math.min(MAX_GANCHO_MS, duracaoFinalMs));
}

export type SugestaoGancho = NonNullable<EdicaoVideo["gancho_tela"]["sugestoes"]>[number];

/** O que as sugestões usam de um Reels do radar (o GanchoDoNicho de gancho-ia.ts). */
export interface ReelDoNicho {
  usuario: string;
  multiplo: number | null;
  visualizacoes: number | null;
  permalink: string | null;
  tipo_gancho: TipoGancho;
  fala: string | null;
  texto: string | null;
}

/** Tipos de gancho para sugerir quando o radar do nicho não tem Reels (ou tem poucos tipos). */
const SUGESTOES_PADRAO: TipoGancho[] = ["erro-comum", "pergunta", "historia-pessoal", "contraintuitivo", "numero"];

/**
 * 2 ou 3 sugestões para o founder escrever o gancho: tipos diferentes dos Reels do nicho no radar (modelos primeiro),
 * com o modelo de lacunas do catálogo, o exemplo e a prova do Reels; completa com os tipos padrão, sem prova.
 */
export function sugestoesDoNicho(ganchos: ReelDoNicho[] | null | undefined, max = 3): SugestaoGancho[] {
  const out: SugestaoGancho[] = [];
  const vistos = new Set<TipoGancho>();
  for (const g of ganchos ?? []) {
    if (out.length >= max || vistos.has(g.tipo_gancho)) continue;
    vistos.add(g.tipo_gancho);
    const exemplo = (g.texto ?? g.fala ?? "").trim().slice(0, 200);
    out.push({
      nome: `Gancho de ${GANCHOS[g.tipo_gancho].nome.toLowerCase()}`,
      modelo: GANCHOS[g.tipo_gancho].modelo.slice(0, 120),
      ...(exemplo ? { exemplo } : {}),
      prova: { usuario: g.usuario, multiplo: g.multiplo, visualizacoes: g.visualizacoes, permalink: g.permalink },
    });
  }
  // Com Reels do radar, completa só até 2; sem radar, os tipos padrão até o máximo.
  const alvo = out.length ? Math.max(2, out.length) : max;
  for (const tipo of SUGESTOES_PADRAO) {
    if (out.length >= alvo) break;
    if (vistos.has(tipo)) continue;
    vistos.add(tipo);
    out.push({ nome: `Gancho de ${GANCHOS[tipo].nome.toLowerCase()}`, modelo: GANCHOS[tipo].modelo.slice(0, 120) });
  }
  return out.slice(0, max);
}
