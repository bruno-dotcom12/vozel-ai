// Checagens antes de publicar da Rodada 8 (onda A, item 4), sem rede e sem banco. No LinkedIn, a isca de engajamento
// ("comente SIM") bloqueia: o feed rebaixa desde 12/03/2026. No Instagram, a primeira linha da legenda deve ter a
// palavra que o cliente busca (aviso, não bloqueia; o teto de 5 hashtags já está em regras.ts). Nas duas redes,
// marca d'água de outro app e conteúdo de terceiro sem camada autoral bloqueiam: pela regra de originalidade do
// Instagram (30/04/2026), repost com crédito não conta como transformação.
import { termosDoPublico } from "@/lib/aprendizado/tiques";
import type { PostGerado } from "@/lib/types";
import type { RedeZernio } from "./zernio";

export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * "Comente SIM", "digite EU QUERO", "escreva 'pdf'": o verbo de comentar seguido logo da palavra-senha (em maiúsculas,
 * entre aspas ou sim/quero). Pergunta de verdade ("Comente aqui qual é a sua dúvida") não casa.
 */
const SENHA = /(?:^|[^\p{L}])(?:[Cc]oment(?:e|a|em)|[Dd]igit(?:e|a|em)|[Ee]screv(?:a|e|am)|[Dd]eix(?:e|a)|[Mm]and(?:e|a))\s+(?:(?:a palavra|aqui|abaixo|s[oó])\s+)?(?!DM\b)(?:["“'«‘][^"”'»’\n]{1,24}["”'»’]|\p{Lu}{2,}(?:\s\p{Lu}{2,})?(?![\p{Ll}])|sim\b|eu quero\b|quero\b)/u;
const ISCAS: RegExp[] = [
  /\b(curta|curte|de um like|da um like|deixe (seu|um) like|deixa (seu|um) like|reaja|reage)\b[^.!?\n]{0,30}\b(se|caso)\b/,
  /\b(compartilhe|compartilha|reposte|reposta)\b[^.!?\n]{0,10}\b(se|caso)\b/,
  /\b(marque|marca|marquem)\b[^.!?\n]{0,15}\b(\d+|um|uma|dois|duas|tres) (amig\w*|pessoas?|colegas?)\b/,
  /\b(quem concorda|concorda\?)[^.!?\n]{0,20}\b(curte|curta|like|comenta|comente)\b/,
];

/** As frases do texto que pedem interação como isca. */
export function iscasDeEngajamento(texto: string): string[] {
  const frases = texto.split(/(?<=[.!?])\s+|\n+/).map((f) => f.trim()).filter(Boolean);
  return frases.filter((f) => SENHA.test(f) || ISCAS.some((re) => re.test(semAcento(f))));
}

/** A primeira linha da legenda, como aparece antes do "mais" (até 125 caracteres no Instagram). */
export function primeiraLinha(legenda: string): string {
  return (legenda.trim().split(/\n/)[0] ?? "").slice(0, 125);
}

const PALAVRAS_VAZIAS = new Set(["para", "como", "mais", "voce", "voces", "quem", "sobre", "sua", "seu", "suas", "seus", "dicas", "dica", "post", "brasil"]);

/**
 * Palavras que o cliente busca: as hashtags do post (separadas: #saudedamulher vira "saudedamulher") e os termos do
 * público. Sem acento, só as de 4 letras ou mais.
 */
export function palavrasDeBusca(post: Pick<PostGerado, "hashtags">, publico?: string | null): string[] {
  const das = post.hashtags.map((h) => semAcento(h.replace(/^#/, ""))).filter(Boolean);
  const doPublico = publico ? termosDoPublico(publico) : [];
  return [...new Set([...das, ...doPublico].map((p) => p.trim()).filter((p) => p.length >= 4 && !PALAVRAS_VAZIAS.has(p)))];
}

/** Raiz curta (5 ou 6 letras) para casar "menopausa" com "menopáusicas" e "clínica" com "clínicas". */
const raiz = (p: string) => semAcento(p).slice(0, Math.max(5, Math.min(p.length - 1, 6)));

/**
 * A primeira linha tem alguma das palavras, escrita no texto (hashtag não conta)? Por raiz; a palavra de uma hashtag
 * colada ("saudedamulher") vale se um pedaço dela aparece na linha ("saúde").
 */
export function primeiraLinhaTemPalavra(legenda: string, palavras: string[]): boolean {
  const linha = semAcento(primeiraLinha(legenda)).replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " ").replace(/[^\p{L}\p{N} ]/gu, " ");
  const tokens = linha.split(/\s+/).filter((t) => t.length >= 4);
  return palavras.some((p) => {
    const r = raiz(p);
    return tokens.some((t) => t.startsWith(r) || (t.length >= 5 && (r.startsWith(raiz(t)) || (p.length > 10 && p.includes(raiz(t))))));
  });
}

/** Crédito a outro perfil ou repost: o conteúdo (ou parte dele) é de terceiro. */
const TERCEIRO = /\b(repost|regram|reposted|creditos?|credits?|via @|fonte: ?@|video (de|do|da) @|foto (de|do|da) @|por @|📸 ?:? ?@|🎥 ?:? ?@)/;

/** O conteúdo veio de terceiro, pela legenda ou pelo que o founder marcou. */
export function ehDeTerceiro(legenda: string, marcado = false): boolean {
  return marcado || TERCEIRO.test(semAcento(legenda).replace(/\s+/g, " "));
}

/** Palavras do founder na legenda, tirando crédito, menção, hashtag e linha de crédito. */
export function palavrasAutorais(legenda: string): number {
  return legenda
    .split(/\n/)
    .filter((l) => !TERCEIRO.test(semAcento(l)))
    .join(" ")
    .replace(/(^|\s)[#@][\p{L}\p{N}_.]+/gu, " ")
    .split(/\s+/)
    .filter((w) => /\p{L}{2,}/u.test(w)).length;
}

/** Abaixo disto, a legenda de um conteúdo de terceiro não é camada autoral (só crédito e uma frase). */
export const MIN_PALAVRAS_AUTORAIS = 40;

/** Marca d'água de app ou banco de imagens no que a visão leu (texto da imagem e marcas). */
const MARCA_DAGUA = /\b(tiktok|tik tok|capcut|kwai|snapchat|likee|inshot|vn video|shutterstock|getty ?images|istock|depositphotos|adobe stock|freepik|dreamstime|123rf|alamy|envato)\b/;

/** Marca d'água pelo que a visão leu na mídia (texto_na_imagem e marcas da análise da mídia). */
export function marcaDaguaNoTexto(...textos: (string | null | undefined)[]): string | null {
  const t = semAcento(textos.filter(Boolean).join(" "));
  return MARCA_DAGUA.exec(t)?.[0] ?? null;
}

export type CodigoA4 = "isca_engajamento" | "primeira_linha" | "marca_dagua" | "sem_camada_autoral" | "tema_do_video";

export interface ProblemaA4 {
  codigo: CodigoA4;
  mensagem: string;
  bloqueia: boolean;
}

export interface EntradaA4 {
  rede: RedeZernio;
  /** Texto que vai para a rede (legenda do post ou do vídeo). */
  legenda: string;
  /** Textos da peça que a pessoa lê (gancho, lâminas): a isca também conta lá. */
  textos?: string[];
  /** Palavras que o cliente busca (palavrasDeBusca); sem palavras, a checagem da primeira linha não roda. */
  palavras?: string[];
  /** Marca d'água achada pela visão (no vídeo ou nas imagens): o nome do app. */
  marcaDagua?: string | null;
  /** O founder marcou que o conteúdo é de outra pessoa. */
  deTerceiro?: boolean;
  /** Vídeo: o tema do texto bate com a fala? false: não bate; null/ausente: não conferido. */
  temaBate?: boolean | null;
}

/** Os problemas da onda A4, em português, uma frase por problema. */
export function checagensA4(e: EntradaA4): ProblemaA4[] {
  const out: ProblemaA4[] = [];
  const p = (codigo: CodigoA4, mensagem: string, bloqueia: boolean) => out.push({ codigo, mensagem, bloqueia });
  if (e.rede === "linkedin") {
    const iscas = [e.legenda, ...(e.textos ?? [])].flatMap(iscasDeEngajamento);
    if (iscas.length) p("isca_engajamento", `O LinkedIn mostra menos o post que pede comentário ou curtida como isca ("${iscas[0].slice(0, 80)}"). Troque por uma pergunta de verdade sobre o assunto.`, true);
    if (e.temaBate === false) p("tema_do_video", "O texto do post fala de outra coisa que o vídeo. O LinkedIn mostra menos o vídeo que não conversa com o texto. Use o texto feito da sua fala.", false);
  }
  if (e.rede === "instagram" && e.palavras?.length && e.legenda.trim() && !primeiraLinhaTemPalavra(e.legenda, e.palavras)) {
    p("primeira_linha", `A primeira linha da legenda não tem a palavra que o seu cliente busca (por exemplo, "${e.palavras[0]}"). O Instagram usa essa linha na busca.`, false);
  }
  if (e.marcaDagua) p("marca_dagua", `A mídia tem a marca d'água do ${e.marcaDagua}. O Instagram mostra menos conteúdo com marca de outro app. Use o arquivo original, sem a marca.`, true);
  if (ehDeTerceiro(e.legenda, e.deTerceiro) && palavrasAutorais(e.legenda) < MIN_PALAVRAS_AUTORAIS) {
    p("sem_camada_autoral", "Esse conteúdo é de outra pessoa, e só o crédito não basta: o Instagram trata como repost. Acrescente a sua parte (o que você pensa, a sua experiência ou como aplicar).", true);
  }
  return out;
}
