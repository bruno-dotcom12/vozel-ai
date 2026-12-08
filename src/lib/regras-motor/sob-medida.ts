// Trava "sob medida" das regras do motor (Rodada 17, Frente A; Forja). A regra é do motor inteiro, nunca de um caso: o
// princípio e a pergunta não podem trazer pedaço da nota do Bruno, do texto do post, nome da marca, nicho, nome próprio
// nem número do caso (memória motor-automatico-nao-sob-medida). Puro, sem rede e sem IA; roda no proponente (com o post)
// e na edição do Bruno em /admin/regras (só com o que a regra guarda em origem[], porque a Vercel não leva o post).
//
// Calibragem (06/10, contra as REGRA_* da régua e as 16 notas e 26 textos da R16): zero coincidências nas REGRA_*. Os
// três jeitos de medir "3 palavras seguidas" deram zero; fica o mais sensível (palavras vazias tiradas dentro da
// frase), que pega "brincadeira que esquentava" copiado como "a brincadeira esquentava".
import { nichoDoMotor } from "@/lib/motor/mapa";
import { normalizar, PALAVRAS_VAZIAS } from "@/lib/qualidade/medidas";
import type { Origem, Proposta, SobMedida } from "./contrato";

export const LIMITE_TERMOS = 60;
const LIMITE_ACHADOS = 12;

export interface ContextoSobMedida {
  /** As frases do Bruno da nota (a do post inteiro e as das lâminas). */
  frases?: readonly string[];
  /** O texto do post (gancho, lâminas, legenda, falas): só o proponente o tem. */
  textoDoPost?: string;
  /** O nome da marca (inteiro; o curto entra pelas janelas). */
  marca?: readonly string[];
  /** Nomes próprios do post: pessoas, personagens, cidades. */
  nomes?: readonly string[];
  /** Números do caso, com a unidade quando houver ("40 minutos", "312"). */
  numeros?: readonly string[];
  /** Termos do caso sem tipo (é o que a regra guarda em origem[].termos). */
  termos?: readonly string[];
  /** O nicho da nota ("pets", "saas-b2b"). */
  nicho?: string;
}

interface Token {
  raw: string;
  norm: string;
  ini: number;
  fim: number;
  /** Número da frase (a pontuação forte troca de frase). */
  frase: number;
  /** Primeira palavra de uma frase ou de uma citação (depois de pontuação forte, aspas ou parêntese). */
  abre: boolean;
}

const RE_TOKEN = /\p{N}+(?:[.,]\p{N}+)*%?|[\p{L}$][\p{L}\p{N}$%]*(?:[-'’][\p{L}\p{N}]+)*/gu;
const RE_FIM_DE_FRASE = /[.!?;:…\n]/;
const RE_ABRE = /[.!?;:…\n"“”«»()[\]–—]/;

function tokenizar(texto: string): Token[] {
  const out: Token[] = [];
  let frase = 0;
  let fim = 0;
  for (const m of texto.matchAll(RE_TOKEN)) {
    const ini = m.index ?? 0;
    const gap = texto.slice(fim, ini);
    if (out.length && RE_FIM_DE_FRASE.test(gap)) frase++;
    out.push({ raw: m[0], norm: normalizar(m[0]), ini, fim: ini + m[0].length, frase, abre: out.length === 0 || RE_ABRE.test(gap) });
    fim = ini + m[0].length;
  }
  return out;
}

const temDigito = (s: string) => /\d/.test(s);
const ehConteudo = (n: string) => n.length >= 3 && !temDigito(n) && !PALAVRAS_VAZIAS.has(n);

/** Palavras do vocabulário do motor e canais: nunca valem como nome próprio de um caso. */
const EXCECOES_DE_NOME: ReadonlySet<string> = new Set(
  "lamina laminas gancho post posts capa legenda chamada roteiro carrossel fala cena texto titulo historia causa slide marca reels stories direct instagram whatsapp linkedin tiktok youtube facebook google pix twitter".split(" "),
);

// ---------- 1. Palavras seguidas ----------

/** Cada trio de palavras de conteúdo seguidas dentro de uma frase (as vazias saem), com o trecho que ele cobre no texto. */
function trigramas(tokens: Token[]): { chave: string; ini: number; fim: number }[] {
  const out: { chave: string; ini: number; fim: number }[] = [];
  const porFrase = new Map<number, Token[]>();
  for (const t of tokens) if (ehConteudo(t.norm)) porFrase.set(t.frase, [...(porFrase.get(t.frase) ?? []), t]);
  for (const ws of porFrase.values()) {
    for (let i = 0; i + 2 < ws.length; i++) out.push({ chave: `${ws[i].norm} ${ws[i + 1].norm} ${ws[i + 2].norm}`, ini: ws[i].ini, fim: ws[i + 2].fim });
  }
  return out;
}

const chavesDe = (texto: string) => new Set(trigramas(tokenizar(texto)).map((g) => g.chave));

/** Trechos do texto cujos trios estão na base; trios que se emendam viram um trecho só. */
function trechosEmComum(texto: string, tokens: Token[], base: ReadonlySet<string>): string[] {
  const hits = trigramas(tokens).filter((g) => base.has(g.chave)).sort((a, b) => a.ini - b.ini);
  const juntos: { ini: number; fim: number }[] = [];
  for (const h of hits) {
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && h.ini <= ultimo.fim) ultimo.fim = Math.max(ultimo.fim, h.fim);
    else juntos.push({ ini: h.ini, fim: h.fim });
  }
  return juntos.map((j) => texto.slice(j.ini, j.fim));
}

/** Frase curta da nota (4 a 8 palavras, as vazias contam) que o texto traz inteira: o trio de conteúdo não a vê quando quase tudo nela é vazio. */
const FRASE_CURTA = { min: 4, max: 8 } as const;

function frasesCurtasCopiadas(texto: string, tokens: Token[], frasesDaNota: readonly string[]): string[] {
  const achadas: string[] = [];
  for (const nota of frasesDaNota) {
    const porFrase = new Map<number, string[]>();
    for (const t of tokenizar(nota)) porFrase.set(t.frase, [...(porFrase.get(t.frase) ?? []), t.norm]);
    for (const seq of porFrase.values()) {
      if (seq.length < FRASE_CURTA.min || seq.length > FRASE_CURTA.max) continue;
      const pos = acharSequencia(tokens, seq);
      if (pos) achadas.push(texto.slice(pos[0], pos[1]));
    }
  }
  return achadas;
}

// ---------- 2. Termos do caso: marca, nomes, números ----------

/** Sequências do termo que valem como achado: ele inteiro e, nos nomes compridos, os pedaços de 2 palavras ou mais. */
function sequenciasDoTermo(termo: string): string[][] {
  const ns = tokenizar(termo).map((t) => t.norm);
  if (!ns.length) return [];
  if (ns.some(temDigito)) return [ns];
  if (ns.length === 1) return ns[0].length >= 3 && !PALAVRAS_VAZIAS.has(ns[0]) ? [ns] : [];
  const out: string[][] = [ns];
  for (let i = 0; i < ns.length; i++) {
    for (let j = i + 1; j < ns.length; j++) {
      if (i === 0 && j === ns.length - 1) continue;
      const s = ns.slice(i, j + 1);
      if (ehConteudo(s[0]) && ehConteudo(s[s.length - 1])) out.push(s);
    }
  }
  return out;
}

function acharSequencia(tokens: Token[], seq: string[]): [number, number] | null {
  for (let i = 0; i + seq.length <= tokens.length; i++) {
    if (seq.every((n, k) => tokens[i + k].norm === n)) return [tokens[i].ini, tokens[i + seq.length - 1].fim];
  }
  return null;
}

/**
 * Nomes próprios por maiúscula no meio da frase, sem rótulo com número ("Passo 1"). Uma palavra sozinha só vale se o
 * texto nunca a escreve em minúscula (título de lâmina em maiúscula não conta). Duas ou mais seguidas já são um nome
 * ("Passo Firme", "Boa Viagem") e valem inteiras, nunca as palavras soltas: "passo" e "firme" são palavras comuns.
 */
function nomesPorMaiuscula(texto: string): string[] {
  const tokens = tokenizar(texto);
  const minusculas = new Set(tokens.filter((t) => /^\p{Ll}/u.test(t.raw)).map((t) => t.norm));
  const maiuscula = (i: number) => {
    const t = tokens[i];
    return !!t && /^\p{Lu}/u.test(t.raw) && !t.abre && ehConteudo(t.norm) && !EXCECOES_DE_NOME.has(t.norm) && !/^\d/.test(tokens[i + 1]?.norm ?? "");
  };
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!maiuscula(i)) continue;
    let j = i;
    while (maiuscula(j + 1) && tokens[j + 1].frase === tokens[i].frase) j++;
    if (j > i) out.push(tokens.slice(i, j + 1).map((t) => t.raw).join(" "));
    else if (!minusculas.has(tokens[i].norm)) out.push(tokens[i].raw);
    i = j;
  }
  return out;
}

/**
 * Números do caso: com unidade ("40 minutos"), com "%" ou com três dígitos ou mais ("312", "4.800"); número pequeno sem
 * unidade ("20", "9") fica de fora, porque as réguas do motor usam esses ("até 20 palavras").
 */
function numerosDoCaso(texto: string): string[] {
  const tokens = tokenizar(texto);
  const out: string[] = [];
  tokens.forEach((t, i) => {
    if (!/^\d/.test(t.norm)) return;
    const digitos = t.norm.replace(/\D/g, "");
    const seguinte = tokens[i + 1];
    const unidade = seguinte && seguinte.frase === t.frase && ehConteudo(seguinte.norm) ? seguinte.raw : null;
    const dinheiro = tokens[i - 1]?.norm === "r$";
    if (t.norm.endsWith("%") || digitos.length >= 3) out.push(t.raw);
    else if (dinheiro) out.push(`R$ ${t.raw}`);
    else if (unidade) out.push(`${t.raw} ${unidade}`);
  });
  return out;
}

/** O primeiro nome de quem assina ou aparece (os sobrenomes são palavras comuns: "Campos", "Santos"). */
const primeiroNome = (nome: string) => tokenizar(nome).filter((t) => ehConteudo(t.norm)).map((t) => t.raw).slice(0, 1);

export interface PostParaTermos {
  marca?: string | null;
  autor?: string | null;
  personagens?: readonly { quem: string }[] | null;
  texto?: string;
}

/**
 * Os termos do caso para guardar em origem[].termos: a marca, o autor e os personagens (como a pauta os diz), os nomes
 * por maiúscula e os números do post e da frase da nota. Sem repetição, no máximo LIMITE_TERMOS (os primeiros pesam mais).
 */
export function termosDoCaso(post: PostParaTermos, frasesDaNota: readonly string[] = []): string[] {
  const texto = [post.texto ?? "", ...frasesDaNota].join("\n");
  const brutos = [
    ...(post.marca ? [post.marca] : []),
    ...(post.autor ? [post.autor, ...primeiroNome(post.autor)] : []),
    ...(post.personagens ?? []).flatMap((p) => [p.quem, ...primeiroNome(p.quem)]),
    ...nomesPorMaiuscula(post.texto ?? ""),
    ...frasesDaNota.flatMap(nomesPorMaiuscula),
    ...numerosDoCaso(texto),
  ];
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const b of brutos) {
    const termo = b.trim();
    const chave = tokenizar(termo).map((t) => t.norm).join(" ");
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(termo);
  }
  return out.slice(0, LIMITE_TERMOS);
}

// ---------- 3. Nicho ----------

/** O nicho vira o id inteiro e, nos de uma palavra só, os apelidos do mapa do motor (pets: pet, petshop; fitness: academia). */
function termosDoNicho(nicho: string): string[] {
  const id = normalizar(nicho).replace(/-/g, " ").trim();
  const partes = id.split(/\s+/);
  return [id, ...(partes.length > 1 ? partes.filter((p) => p.length >= 4 && !PALAVRAS_VAZIAS.has(p)) : [])];
}

const ehApelidoDoNicho = (palavra: string, nicho: string) => !nicho.includes("-") && nichoDoMotor(palavra) === nicho;

// ---------- A trava ----------

type Achado = SobMedida["achados"][number];

export function checarSobMedida(texto: string, ctx: ContextoSobMedida = {}): SobMedida {
  const tokens = tokenizar(texto);
  const achados: Achado[] = [];
  const achar = (de_onde: string, trechos: string[]) => trechos.forEach((trecho) => achados.push({ trecho, de_onde }));

  if (ctx.frases?.length) {
    achar("frase da nota copiada", frasesCurtasCopiadas(texto, tokens, ctx.frases));
    achar("3 palavras seguidas da frase da nota", trechosEmComum(texto, tokens, chavesDe(ctx.frases.join("\n"))));
  }
  if (ctx.textoDoPost) achar("3 palavras seguidas do texto do post", trechosEmComum(texto, tokens, chavesDe(ctx.textoDoPost)));

  const porTermo = (de_onde: string, termos: readonly string[]) => {
    for (const termo of termos) {
      for (const seq of sequenciasDoTermo(termo)) {
        const pos = acharSequencia(tokens, seq);
        if (pos) {
          achados.push({ trecho: texto.slice(pos[0], pos[1]), de_onde });
          break;
        }
      }
    }
  };
  porTermo("nome da marca", ctx.marca ?? []);
  porTermo("nome próprio do post", [...(ctx.nomes ?? []), ...nomesPorMaiuscula(ctx.textoDoPost ?? ""), ...(ctx.frases ?? []).flatMap(nomesPorMaiuscula)]);
  porTermo("número do post", [...(ctx.numeros ?? []), ...numerosDoCaso([ctx.textoDoPost ?? "", ...(ctx.frases ?? [])].join("\n"))]);

  if (ctx.nicho) {
    porTermo("nicho", termosDoNicho(ctx.nicho));
    for (const t of tokens) if (ehApelidoDoNicho(t.norm, ctx.nicho)) achados.push({ trecho: t.raw, de_onde: "nicho" });
  }
  porTermo("nome, marca ou número do caso", ctx.termos ?? []);

  // O mesmo trecho achado por dois caminhos aparece uma vez só (vale o primeiro, que é o mais específico).
  const vistos = new Set<string>();
  const unicos = achados.filter((a) => {
    const chave = normalizar(a.trecho);
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  return { passou: unicos.length === 0, achados: unicos.slice(0, LIMITE_ACHADOS) };
}

/** O princípio e a pergunta nova do avaliador: os dois passam pela trava, e o achado da pergunta diz onde está. */
export function checarProposta(p: Pick<Proposta, "principio"> & { pergunta?: { texto: string } | null }, ctx: ContextoSobMedida = {}): SobMedida {
  const noPrincipio = checarSobMedida(p.principio, ctx).achados;
  const naPergunta = p.pergunta ? checarSobMedida(p.pergunta.texto, ctx).achados.map((a) => ({ ...a, de_onde: `${a.de_onde} (na pergunta)` })) : [];
  const achados = [...noPrincipio, ...naPergunta].slice(0, LIMITE_ACHADOS);
  return { passou: achados.length === 0, achados };
}

/** O contexto da trava na edição do Bruno: só o que a regra guarda (a frase da nota, o nicho e os termos do caso). */
export function contextoDaOrigem(origem: readonly Origem[]): ContextoSobMedida {
  const termos: string[] = [];
  for (const o of origem) for (const t of o.termos ?? []) if (!termos.includes(t)) termos.push(t);
  return { frases: origem.map((o) => o.frase), nicho: origem.find((o) => o.nicho)?.nicho, termos };
}
