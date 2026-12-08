// Rodada 14 ("o motor que fala como gente", docs/rodada-14-motor-viral.md e docs/pesquisa/r14-auditoria/texto.md): as
// marcas de texto gerado por IA que o Bruno critica ("a frase inicial nem faz sentido", "voz humanizada, que dê pra
// entender lendo de uma vez só", "não está conectando com o interlocutor"), conferidas em código, sem IA, em TODA peça
// (com conta ou sem). Antes, na amostra r13, a checagem de voz nem rodava no lote sem conta (engine/index.ts, soSaude).
//
// Princípios (regras gerais, nunca frase de um caso, empresa ou nicho):
// - frase de efeito ou aforismo e conclusão moral no fim (lição como sentença geral);
// - negar para afirmar em todas as formas ("não é X, é Y", "X não é Y. É Z", "Não era X. Era Y", "X, não Y", "mais do
//   que X, é Y", "não só X, mas Y", "não toma X. Toma Y", "X não é X");
// - trio ritmado (anáfora, três gerúndios, três itens empilhados), pergunta de ponte em mais de uma lâmina, ponte de
//   revelação ("O resultado?", "Por quê? Porque"), staccato de fragmentos, sinceridade anunciada;
// - chamada dupla, fecho morto ("e você, o que acha?"), isca de engajamento ("comenta SIM");
// - travessão, emoji de enfeite, caractere invisível, hashtag em print de tweet;
// - frase longa demais para ler de uma vez e jargão sem explicação;
// - o placar do gancho (5 sinais medidos em ganchos reais: dá para dizer em menos de 3 s, tem algo concreto, tem algo
//   em jogo, a carga vem na frente, mira um leitor). O placar separa gancho fraco de gancho bom; nunca prevê qual de
//   dois bons vai viralizar.
// Densidade, não lista: uma palavra solta "de IA" não reprova; o trio natural com itens concretos fica. Módulo puro.
import { fragmentosDeRitmo, ritmoPorFraseLigado } from "./marcas-ia-frases";
import { TAXA_HUMANA_CALIBRADA } from "./marcas-calibracao";
import { notasR19Ligada } from "@/lib/motor/notas-r19";

/** As marcas que o detector acha (cada uma vira um código interno do portão). */
export const MARCAS_IA = [
  "frase-de-efeito",
  "conclusao-moral",
  "nega-para-afirmar",
  "trio-ritmado",
  "pergunta-de-ponte",
  "ponte-de-revelacao",
  "staccato",
  "sinceridade-anunciada",
  "chamada-dupla",
  "fecho-morto",
  "travessao",
  "emoji-enfeite",
  "caractere-invisivel",
  "hashtag-no-print",
  "frase-longa",
  "jargao",
  "gancho-fraco",
  "ritmo-de-ia",
] as const;
export type MarcaIa = (typeof MARCAS_IA)[number];

export interface AchadoIa {
  marca: MarcaIa;
  /** Onde ("no gancho", "no slide 3", "na legenda"). */
  onde: string;
  /** O trecho que disparou (até ~90 caracteres). */
  trecho: string;
  /** Rodada 14: a forma do padrão (cada forma tem a própria taxa humana: "nega-para-afirmar:se-explica"). */
  forma?: string;
}

/** A peça como o detector lê: post (gancho, lâminas, legenda) ou roteiro (gancho, cenas, legenda). */
export interface PecaParaMarcas {
  gancho?: string;
  /** Lâminas ou cenas, na ordem (a primeira é a capa no post). */
  laminas?: { titulo?: string; texto?: string }[];
  /** A legenda da rede principal (as outras redes repetem a mesma voz). */
  legenda?: string;
  /** Chamada final escrita à parte (roteiro). */
  chamada_final?: string;
  template?: string;
  hashtags?: string[];
  /** "roteiro": as cenas são faladas (a ponte entre cenas segue a mesma régua). */
  tipo?: "post" | "roteiro";
}

/**
 * Palavras por frase acima disto não se leem de uma vez (lâmina, gancho, fala). Rodada 15: de 22 para 30, porque a
 * frase ligada ("só que", "e foi aí que") passava de 22 e a reescrita picotava a costura (feedback do Bruno: "os textos
 * não se batem", "tem que ter ligação entre as frases").
 */
export const MAX_PALAVRAS_FRASE = 30;
/** Lâminas do meio (ou cenas) terminando em pergunta: mais que isto é a pergunta de ponte em série. */
export const MAX_PONTES_PERGUNTA = 1;
/** Nota do gancho (0 a 100) abaixo disto vai para a reescrita. */
export const NOTA_MINIMA_GANCHO = 45;
/** Fragmentos soltos (frases de até 3 palavras) seguidos: a partir disto é staccato. */
const FRAGMENTOS_EM_FILA = 3;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/**
 * Sem acento e minúsculo, mas o verbo "é" vira "eh": sem isso, "é" (o verbo do slogan) e "e" (a conjunção) ficam
 * iguais e "pressão alta e colesterol" parece definição.
 */
const norm = (t: string) => semAcento(t.replace(/(^|[^\p{L}])[éÉ](?=[^\p{L}]|$)/gu, "$1eh"));
const palavrasDe = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const curto = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n).trimEnd()}...` : t);
const SO_HASHTAGS = /^\s*(#[\p{L}\p{N}_]+\s*)+$/u;

/** As frases de um texto (ponto, exclamação, interrogação, reticências ou quebra de linha). */
export function frasesDe(t: string): string[] {
  return t
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((f) => f.trim())
    .filter((f) => palavrasDe(f).length > 0 && !SO_HASHTAGS.test(f));
}

/** Os parágrafos da legenda, sem os de hashtag. */
const paragrafos = (t: string) => t.split(/\n\s*\n/).map((x) => x.trim()).filter((x) => x && !SO_HASHTAGS.test(x));

// ---------- Chamada (o que pede ação de quem lê) ----------

// Rodada 14 (auditoria independente, achado 1): a chamada de verdade é a frase que ABRE com o verbo no imperativo (depois
// de um emoji, de "Então"/"E agora" ou de um "Se ..., "). Verbo de ação no meio de uma frase narrada ("a cliente manda
// para a gente o extrato", "a certidão salva o comprador", "com um clique") nunca é chamada. Vale para a troca da
// chamada pelo material (motor/chamada-material.ts) e para a chamada dupla daqui.
/** O que pode vir antes do verbo da chamada: símbolo ou emoji, "Então", "E agora", "Se ..., ". */
const ANTES_DO_VERBO = /^[^\p{L}\p{N}]*(?:(?:e|entao|agora|ai|bora|ja|so|por isso)\b[\s,]*)*(?:se [^,.!?]{1,80},\s*)?/u;
/** O verbo da chamada no imperativo, no começo da frase (sem acento, minúsculo). */
const IMPERATIVO = new RegExp(
  "^(?:" +
    [
      "comenta|comente|comentem",
      "salva|salve|salvem|guarda|guarde",
      "manda|mande|envia|envie|encaminha|encaminhe",
      "compartilha|compartilhe|compartilhem",
      "marca|marque|marquem",
      "clica|clique|cliquem|toca no|toque no|acessa|acesse|visita|visite|baixa|baixe|arrasta|arraste",
      "agenda|agende|reserva|reserve|garanta|garante",
      "segue|siga|sigam|me segue|nos segue",
      "escreve|escreva|responde|responda|digita|digite",
      "chama|chame|me chama|me chame|nos chama|fala com|fale com",
      "conta (?:pra|para|aqui|nos|a sua|sua)|conte (?:pra|para|aqui|nos|a sua|sua)|me conta|me conte",
      "deixa (?:seu|sua|aqui|nos|um|uma|o seu|a sua)|deixe (?:seu|sua|aqui|nos|um|uma|o seu|a sua)",
      "link na bio|o link (?:esta|ta) na bio",
    ].join("|") +
    ")\\b",
);
/** Depois desses verbos, só o que é chamada (marca alguém, agenda a consulta, segue o perfil, chama no direct). */
const COMPLEMENTO_DA_CHAMADA: [RegExp, RegExp][] = [
  [/^(?:marca|marque|marquem)\b/, /^\S+\s+(?:aqui|alguem|quem|a |o |um |uma |sua|seu|aquel|ela|ele|essa|esse|@)/],
  [/^(?:agenda|agende|reserva|reserve)\b/, /^\S+\s+(?:a |o |um |uma |sua|seu|ja|agora|aqui|pelo|pela|no |na |hoje|horario|consulta|avaliacao|visita)/],
  [/^(?:segue|siga|sigam)\b/, /^\S+\s+(?:o |a |aqui|@|pra|para|a gente|nosso|nossa|me|nos|o perfil)|^\S+\s*[.!]?$/],
  [/^(?:chama|chame)\b/, /^\S+\s+(?:no |na |a gente|aqui|pelo|pela|nos |no direct|agora)/],
];
/** A chamada inteira do motor ("Comenta PALAVRA que eu te mando..."). */
const CHAMADA_DO_MOTOR_IA = /^Comenta \S{2,30} que (?:eu te mando|a gente te manda)/u;
const ITEM_DE_LISTA = /^\s*(\d+[.)]|[-•✓])\s/m;

/** A frase é uma chamada de verdade: começa com o verbo de chamada no imperativo (ou é a chamada do motor). Puro. */
export function ehFraseDeChamada(frase: string): boolean {
  const f = frase.trim();
  if (!f || ITEM_DE_LISTA.test(f)) return false;
  if (CHAMADA_DO_MOTOR_IA.test(f)) return true;
  const s = semAcento(f).replace(ANTES_DO_VERBO, "");
  if (!IMPERATIVO.test(s)) return false;
  const regra = COMPLEMENTO_DA_CHAMADA.find(([verbo]) => verbo.test(s));
  return !regra || regra[1].test(s);
}

/** Pedidos de ação por tipo (a mesma ação dita duas vezes é uma; duas ações diferentes são chamada dupla). */
const ACOES: [string, RegExp][] = [
  ["comentar", /\b(?:comenta|comente|comentem|escreva|escreve|responda|me conta|me conte|conta aqui|conte aqui|conta pra gente|diz aqui|diga aqui)\b|\b(?:conta|deixa|deixe|escreve|escreva) (?:aqui )?nos coment/],
  ["salvar", /\b(salva|salve|salvem|guarda esse|guarde esse|guarda este|guarde este)\b/],
  ["mandar", /\b(manda (?:pra|para|esse|este)|mande (?:pra|para|esse|este)|envia (?:pra|para)|envie (?:pra|para)|compartilha|compartilhe|marca (?:aqui|alguem|quem|a |o |um |uma )|marque (?:aqui|alguem|quem|a |o |um |uma ))/],
  ["contato", /\b(chama (?:no|a gente|aqui)|chame (?:no|a gente)|me chama|nos chama|fala com a gente|fale com a gente|manda (?:uma )?mensagem|mande (?:uma )?mensagem|no direct|na dm\b|link na bio|clique|clica|agende|agenda (?:a|uma|sua)|acesse|acessa|visite|marque (?:uma|sua) (?:consulta|avaliacao|visita))/],
  ["seguir", /\b(segue (?:o|a|aqui)|siga (?:o|a|aqui)|me segue|nos segue)\b/],
];
/** A palavra pedida em caixa alta num "Comenta PALAVRA" ou "Escreva X ou Y". */
const PALAVRA_PEDIDA = /\b(?:[Cc]oment[ae]|[Ee]screv[ae]|[Rr]espond[ae]|[Dd]igit[ae])\s+["“]?([A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,})/u;

function acoesDe(t: string): Set<string> {
  const s = semAcento(t);
  return new Set(ACOES.filter(([, re]) => re.test(s)).map(([k]) => k));
}
/** Os tipos de pedido de ação de um texto (comentar, salvar, mandar, contato, seguir): vazio sem pedido. */
export const pedidosDeAcao = (t: string): Set<string> => acoesDe(t);

// ---------- Detectores ----------

/** Passado e narrativa: frase com isto conta um fato, não é aforismo. */
const PASSADO = /\b(\p{L}{2,}(?:ei|ou|amos|aram|eram|iram|ava|avam|ia|iam|ira|aria)|foi|era|eram|tinha|tinham|estava|estavam|disse|fiz|fez|vi|viu|quis|pude|pode|teve|tive)\b/u;
/** Primeira pessoa: quem conta o que viveu. */
const PRIMEIRA_PESSOA = /\b(eu|me|meu|minha|meus|minhas|comigo|mim|a gente|nos|nosso|nossa|nossos|nossas)\b/;
/** Assinaturas do aforismo: definição genérica, quantificador universal, "quem X, Y" e construções de slogan. */
const AFORISMO = [
  /^quem [^?]+$/,
  /\b(todo mundo|ninguem|de ninguem|nunca|sempre|qualquer um|poucos|a maioria)\b/,
  // "X é Y" / "X são Y" com sujeito genérico (sem artigo definido de algo já contado: "o cliente", "esse dia"), nem
  // advérbio de tempo, nem número por extenso ("Hoje são sete produtores" é fato).
  /^(?!(?:o|a|os|as|esse|essa|este|esta|isso|aquele|aquela|ele|ela|eles|elas|voce|seu|sua|hoje|agora|ontem|amanha|la|aqui|mas|e|so)\b)(?![\p{L} ]*\b(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|vinte|trinta|cem|mil)\b)[\p{L} ]{3,40}? (?:eh|sao|vira|viram|evita|evitam|resolve|pesa|pesam|espera|esperam|responde|demora) [\p{L} ,]{2,60}$/u,
];
/** Construções de slogan: valem mesmo com passado ou primeira pessoa na frase ("começa por saber quem pagou"). */
const SLOGAN = /\bou nao funciona\b|\bcomeca (?:por|com|quando)\b|\bvem (?:antes|depois|junto)\b|\bnao se explica\b|\beh o (?:jeito|caminho|segredo|que)\b|\beh isso\s*:|\bfaz toda a diferenca\b|\bfala mais (?:alto|que)\b|\bvale mais (?:que|do que)\b|\bo resto (?:eh|vem)\b|\bnao precisa (?:ser|levar|custar)\b|\btambem eh\b|\beh o jeito mais\b/;
/** Pedido de ação: não conta como aforismo (é a chamada). */
const EH_CHAMADA = (s: string) => acoesDe(s).size > 0;

/** A frase é um aforismo: curta, sem número, sem nome, sem passado, sem primeira pessoa, com assinatura de slogan. */
export function ehAforismo(frase: string): boolean {
  const f = frase.trim();
  if (!f || /[?]$/.test(f) || /\d/.test(f)) return false;
  const n = palavrasDe(f).length;
  if (n < 3 || n > 14) return false;
  // Nome próprio fora do começo: é caso, não máxima.
  if (/\s\p{Lu}\p{Ll}{2,}/u.test(f.slice(1))) return false;
  const s = norm(f).replace(/[.!…]+$/, "").trim();
  if (EH_CHAMADA(s)) return false;
  if (SLOGAN.test(s)) return true;
  if (PASSADO.test(s) || PRIMEIRA_PESSOA.test(s)) return false;
  return AFORISMO.some((re) => re.test(s));
}

/** Conclusão moral: a lição dita como sentença ("Aprendi que", "Foi aí que entendi", "A lição é"). */
const MORAL = /\b(aprendi (?:que|uma coisa|com isso)|entendi que|percebi que|descobri que|foi (?:a[ií]|ali|nesse dia|naquele dia|quando) que (?:eu )?(?:entendi|aprendi|percebi|descobri)|a licao (?:eh|que fica|foi)|o que fica (?:eh|disso)|moral da historia|no fim das contas|a verdade eh que|isso mostra que|isso prova que|eh por isso que|eh isso que eu quero|o que importa (?:mesmo )?eh|nao eh a toa que)\b|(?:^|\n)\s*(?:resumindo|em resumo|a licao|moral|conclusao|lembre-se|fica a dica)\s*:/;

/**
 * Conclusão moral de verdade: a lição como sentença. Rodada 14 (calibração contra texto humano): "descobri que" e
 * "percebi que" seguidos de um FATO (número ou verbo no passado: "Descobri que o problema era fração, do 6º ano") são
 * narração, não lição.
 */
function ehMoral(frase: string): boolean {
  const s = norm(frase);
  const m = MORAL.exec(s);
  if (!m) return false;
  if (/\b(?:descobri|percebi) que\b/.test(m[0])) {
    const resto = s.slice((m.index ?? 0) + m[0].length);
    if (/\d/.test(resto) || /\b(era|eram|foi|foram|estava|estavam|tinha|tinham|havia|ia|iam|\p{L}{2,}(?:ava|avam|ou|aram|eram|iram))\b/u.test(resto)) return false;
  }
  return true;
}

/** Contraste em fôrma de slogan: a segunda metade é curta e fecha a frase ("é método.", "era ele chegando."). */
const CONTRASTE_CURTO = 6;
/** Verbo narrado (passado, imperfeito, 1ª pessoa do presente comum): depois de "X, não", é fato, não slogan. */
const VERBO_NARRADO = /^(?:\p{L}{2,}(?:ava|avam|ia|iam|ou|ei|aram|eram|iram|amos)|pego|faco|tenho|sei|vou|posso|quero|consigo|aceito|atendo|cobro|vendo|abro|fecho)$/u;

/**
 * O "não" é narração com fato: sujeito explícito antes do "não" (pronome, nome, "o cliente") e verbo no passado
 * ("Ela não era cliente, era minha vizinha de porta"), ou "não foi fácil, mas ..." seguido de frase longa.
 */
function negacaoNarrada(trecho: string, original: string): boolean {
  const m = /^(.*?)\bnao (eh|sao|foi|era|eram|seria|estava|tinha)\b/.exec(trecho);
  if (!m) return false;
  const antes = m[1].trim().split(/\s+/).filter(Boolean);
  const passado = ["foi", "era", "eram", "estava", "tinha"].includes(m[2]);
  // Sujeito antes do "não" no mesmo trecho, com o verbo no passado: um fato sobre alguém ou algo já contado.
  if (passado && antes.length >= 1 && antes.length <= 4 && !/^(?:mas|e|so|entao|ou)$/.test(antes[antes.length - 1])) return true;
  void original;
  return false;
}

/** Uma negação para afirmar achada: o trecho e a forma (cada forma tem a própria taxa humana). */
export interface Negacao {
  trecho: string;
  forma: string;
}

/** As formas fixas de negar para afirmar, cada uma com nome (a calibração mede cada uma contra o texto humano). */
const FORMAS_NEGACAO: [string, RegExp][] = [
  // "não é só X, é Y", "não só X, mas Y", "não apenas X, mas também Y".
  ["nao-so", /\bnao (?:eh )?(?:so|apenas|somente)\b[^.!?\n]{1,60}?[,;.]\s*(?:mas|eh|sao)\b/],
  // "mais do que X, é Y".
  ["mais-do-que", /\bmais (?:do )?que [^.!?\n]{1,60}?[,;:]\s*(?:eh|sao|era)\b/],
  // "X não se explica, se sente".
  ["se-explica", /\bnao se (\p{L}+)[,;]\s*se (\p{L}+)\b/u],
  // "X é uma coisa, Y é outra".
  ["uma-coisa-outra", /\beh uma coisa[,;.]\s*[^.!?\n]{1,60}\beh outra\b/],
  // "Não é frescura." sozinha (frase de até 4 palavras que só nega).
  ["nega-curta", /(?:^|[.!?]\s+|\n)nao (?:eh|era|sao) (?:\p{L}+ ?){1,3}[.!](?=\s|$)/u],
  // "Caro não é X. O que sai caro é Y".
  ["o-que-eh", /\bnao (?:eh|sao|era)\b[^.!?\n]{1,60}[.;]\s*o que\b[^.!?\n]{1,40}\b(?:eh|sao)\b/],
  // Arco em fôrma: "deixou de ser X e virou Y".
  ["deixou-de-ser", /\bdeixou de ser\b[^.!?\n]{1,60}\b(?:e )?(?:se tornou|virou|passou a ser)\b/],
  // Positiva: "é mais do que um X. É Y", "vai muito além de X".
  ["vai-alem", /\beh mais do que\b[^.!?\n]{1,60}[.;]\s*eh\b|\bvai muito alem d/],
  // Modal: "não precisa ser X, pode ser Y", "não deveria ser X. Deveria ser Y".
  ["modal", /\bnao (?:precisa|deve|deveria|tem que) ser\b[^.!?\n]{1,60}[,;.]\s*(?:pode|deve|deveria|tem que|eh)\b/],
  // "X não é tudo", "A pergunta não é se. É quando".
  ["nao-eh-tudo", /\bnao eh tudo\b|\ba pergunta nao eh\b/],
  // Aposta pós-posta: a negação sozinha depois da frase ("Você tem um calendário. Não uma estratégia.").
  ["pos-posta", /[.!]\s+nao (?:uma?|o|a|os|as|so|apenas) (?:\p{L}+ ?){1,3}[.!](?=\s|$)/u],
  // Contrafactual: "X, quando deveria Y".
  ["contrafactual", /, quando deveria\b/],
];

/** Negar para afirmar, com a forma. null sem. Olha a estrutura, não a palavra "não". */
export function negacaoDe(texto: string): Negacao | null {
  const t = norm(texto);
  const limpo = (x: string) => x.replace(/^[.!?\s]+/, "").trim();
  // Rodada 14 (calibração contra texto humano): a primeira forma só conta quando a afirmação depois do conector é curta
  // e fecha a frase (fôrma de slogan: "Não é sorte, é método."). "Não foi fácil, mas a gente abriu a segunda loja em
  // março" é narração. E o "não" com sujeito e verbo no passado é fato ("Ela não era cliente, era minha vizinha").
  for (const m of t.matchAll(/(?:^|[.!?]\s+|\n)?([^.!?\n]{0,40}?)\bnao (?:eh|sao|foi|era|eram|seria|se trata)\b[^.!?\n]{1,80}?[,;:.]\s*(?:eh|sao|foi|era|eram|mas|e sim)\b([^.!?\n,;]*)/g)) {
    const resto = m[2].trim().split(/\s+/).filter(Boolean);
    if (resto.length > CONTRASTE_CURTO) continue;
    if (negacaoNarrada(limpo(m[0]), texto)) continue;
    return { trecho: limpo(m[0]), forma: "nao-eh-x-eh-y" };
  }
  // "X, não Y." no fim de frase curta (contraste de slogan: "lembrado, não cobrado"). Frase longa, condicional ("Se não
  // fecha em uma semana, não pego o projeto") ou Y que é verbo narrado ("com 4 anos, não falava na roda") é fato.
  for (const m of t.matchAll(/(?:^|[.!?]\s+|\n)([^.!?\n]*?\p{L}{3,}), nao ((?:\p{L}+ ?){1,3})(?:[.!](?=\s|$)|$)/gmu)) {
    const frase = `${m[1]}, nao ${m[2]}`.trim();
    if (palavrasDe(frase).length > 8 || /^(?:se|quando|caso|enquanto)\b/.test(frase)) continue;
    if (VERBO_NARRADO.test(m[2].trim().split(/\s+/)[0])) continue;
    return { trecho: limpo(m[0]), forma: "x-nao-y" };
  }
  for (const [forma, re] of FORMAS_NEGACAO) {
    const m = re.exec(t);
    if (m) return { trecho: m[0].trim(), forma };
  }
  // "Check-up não toma dias. Toma uma manhã.": o verbo negado volta afirmado na frase seguinte.
  for (const m of t.matchAll(/\bnao (\p{L}{3,})\b[^.!?\n]{0,60}[.;]\s+(\p{L}{3,})\b/gu)) if (m[1] === m[2]) return { trecho: m[0].trim(), forma: "verbo-volta" };
  // "Reforço que cobra e some não é reforço.": o sujeito volta como predicado negado.
  for (const m of t.matchAll(/(?:^|[.!?]\s+|\n)(\p{L}{4,})\b[^.!?\n]{0,50}\bnao (?:eh|sao) (?:um |uma |o |a )?(\p{L}{4,})\b/gu)) {
    if (m[1].slice(0, 5) === m[2].slice(0, 5)) return { trecho: limpo(m[0]), forma: "sujeito-volta" };
  }
  return null;
}

/** Negar para afirmar, em todas as formas. Devolve o trecho ou null. */
export const negaParaAfirmar = (texto: string): string | null => negacaoDe(texto)?.trecho ?? null;

/** Trio ritmado: anáfora de 3 ("sem X, sem Y, sem Z"), três gerúndios ou três itens curtos empilhados. */
/** Palavra abstrata (qualidade, sentimento, conceito) pela terminação. */
const ABSTRATA = /(?:dade|cao|coes|encia|ancia|mento|eza|ismo|ivo|iva|oso|osa|avel|ivel|ude|agem)$/;
/** A frase (entre pontos) em volta da posição. */
function fraseEmVolta(t: string, i: number): string {
  const ini = Math.max(t.lastIndexOf(".", i), t.lastIndexOf("!", i), t.lastIndexOf("?", i), t.lastIndexOf("\n", i)) + 1;
  const fins = [".", "!", "?", "\n"].map((c) => t.indexOf(c, i)).filter((x) => x >= 0);
  return t.slice(ini, fins.length ? Math.min(...fins) : t.length);
}
/** Primeira pessoa contando o que fez (verbo no passado em 1ª pessoa: abri, montei, fiz, comecei). */
const PRIMEIRA_PESSOA_PASSADO = /(?:^|\s)(?:eu |a gente )?(?!(?:aqui|ali|daqui|dali|ai|lei|rei|frei)\b)(?:\p{L}{2,}(?:ei|i)|fiz|tive|pude|quis|fui|estive|abrimos|montamos|comecamos|fizemos)\b/u;

export function triosDe(texto: string): string[] {
  // "é" vira "eh": sem isso, o verbo vira a conjunção e "prazo não é opinião" parecia um trio.
  const t = norm(texto);
  const out: string[] = [];
  // Anáfora: a mesma palavra abre três pedaços seguidos. Rodada 14 (calibração contra texto humano): na frase de quem
  // conta o que viveu, em primeira pessoa e no passado ("Abri o escritório sozinha, sem sócio, sem dinheiro e sem
  // cliente"), a anáfora é o fato, não o ritmo.
  for (const m of t.matchAll(/\b(\p{L}{2,}) [^,.;:!?\n]{1,30}, \1 [^,.;:!?\n]{1,30},? (?:e )?\1 [^,.;:!?\n]{1,30}/gu)) {
    const frase = fraseEmVolta(t, m.index ?? 0);
    if (PRIMEIRA_PESSOA_PASSADO.test(frase)) continue;
    out.push(m[0]);
  }
  // Três gerúndios em fila.
  for (const m of t.matchAll(/\b\p{L}+ndo, \p{L}+ndo,? (?:e )?\p{L}+ndo\b/gu)) out.push(m[0]);
  // Três itens de uma palavra com vírgula e "e", fechando a frase, abstratos (qualidade, sentimento, conceito: "clareza,
  // constância e resultado"). Rodada 14 (calibração contra texto humano): lista de coisas concretas ("goiaba, abacaxi e
  // mamão", "na Varig, na Transbrasil e na United") é o jeito normal de escrever, não ritmo de IA.
  for (const m of t.matchAll(/(?:^|[:\s])(\p{L}+), (\p{L}+),? e (\p{L}+)(?=[.!?;\n]|$)/gu)) {
    if ([m[1], m[2], m[3]].filter((w) => ABSTRATA.test(w)).length >= 2) out.push(m[0].trim());
  }
  return [...new Set(out)];
}

/** Ponte de revelação: pergunta curta que o próprio texto responde em seguida ("O resultado? ...", "Por quê? Porque"). */
const REVELACAO = /(?:^|[.!?]\s+|\n)(?:o resultado|a resposta|o motivo|o segredo|o problema|a diferenca|sabe o que (?:aconteceu|mudou)|e sabe o que|adivinha|por que|o que mudou|quer saber)\?\s*\S/;
/** Sinceridade anunciada e hesitação de fachada. */
const SINCERIDADE = /\b(vou ser (?:sincer[oa]|honest[oa])|sendo (?:sincer[oa]|honest[oa])|verdade seja dita|opiniao impopular|real oficial|papo reto|vou te contar um segredo|posso estar errad[oa]|nao vou mentir|confesso que|k{3,})\b|^gente,/;
/** Fecho morto e isca de engajamento (o Instagram rebaixa; ninguém responde). */
const FECHO_MORTO = /\b(e voce,? o que acha|o que voces acham|concorda\??$|comenta (?:sim|eu quero|quero)\b|digite (?:sim|eu quero)\b|da (?:dois|2) toques|deixa (?:seu|o seu) like|curte se|marca (?:3|tres) amigos)\b/;
/** Caracteres invisíveis que nenhuma pessoa digita (sempre saem). */
const INVISIVEIS = /[​-‍⁠﻿­]/;
const TRAVESSAO = /[—–]/;
const EMOJI = /\p{Extended_Pictographic}/gu;

/**
 * Jargão de escritório que quem rola o feed não usa (regra geral, sem nicho nem caso): termo de gestão em inglês e
 * buzzword. Rodada 14 (auditoria, achado 7): saíram as palavras dos casos fictícios (conciliar, inadimplência, SaaS,
 * B2B) e o termo só conta quando NÃO está no vocabulário da conta (público, site, falas do founder): para um público que
 * fala "pipeline" no dia a dia, a palavra é dele. Vale quando aparece sem explicação na mesma frase.
 */
const JARGAO = /\b(churn|roi|kpi|kpis|cac|ltv|mrr|upsell|cross-?sell|pipeline|compliance|benchmark|insight|insights|budget|deadline|follow-?up|stakeholders?|parametriz\p{L}*|alavanc\p{L}*|escalabilidade|sinergia|performar|framework|workflow|core business|expertise)\b/u;
/** A frase explica o termo: parêntese, "ou seja", "isto é", "que é", "quer dizer". */
const EXPLICA = /\(|\bou seja\b|\bisto e\b|\bque e\b|\bquer dizer\b|\bque significa\b/;
/** Sigla de 3 a 5 letras sem explicação (as do dia a dia não contam). */
export const SIGLAS_COMUNS = new Set(["PIX", "CPF", "CNPJ", "MEI", "SUS", "INSS", "FGTS", "CLT", "CEP", "RG", "IPTU", "IPVA", "ONG", "TV", "PDF", "WHATSAPP", "UTI", "ENEM", "PIB", "DM", "CEO", "RH", "TI", "IA", "OK", "EUA", "USP", "SP", "RJ", "BH", "MG", "PR", "RS", "SC", "BA", "PE", "CE", "GO", "DF"]);

// ---------- Placar do gancho ----------

/**
 * Rodada 15 (feedback do Bruno: "Dois dias atrás descobri R$ 312..." não é gancho; "por que eu perdi 312 reais
 * ontem?" é): o concreto conta tempo, lugar e nome, mas o número sozinho não ganha prêmio; o gancho precisa bater no
 * emocional (sente na pele) e abrir um mistério que só o fim resolve.
 */
const MARCADOR_CONCRETO = /\b(ontem|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|mes|meses|ano|anos|dia|dias|hora|horas|minutos|noite|madrugada|manha|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|casa|loja|balcao|cliente|filho|filha|mae|pai|chefe|banco|conta|boleto|caixa|cunhad\p{L}*|irmao|irma|socio|socia|esposa|marido|vizinh\p{L}*|avo|tio|tia|amig\p{L}*|funcionari\p{L}*|cachorr\p{L}*|gato|gata)\b/u;
/** Número ou dinheiro (sem prêmio no concreto; só conta como concreto quando o gancho também sente ou intriga). */
const NUMERO_NO_GANCHO = /\d|r\$/;
/** O que se sente na pele: perda, medo, vergonha, raiva, cansaço, desejo, alívio (palavras de gente, não de relatório). */
const SENTE = /\b(perd\p{L}*|perdi|cust\p{L}*|paguei|sumiu|sumir|sumiram|medo|vergonha|raiva|culpa|chor\p{L}*|dor|doeu|doi|cansad\p{L}*|cansei|desist\p{L}*|odei\p{L}*|odio|saudade|alivio|aliviad\p{L}*|sonh\p{L}*|vontade|amo|amei|amor|feliz|triste|sozinh\p{L}*|ansi\p{L}*|estress\p{L}*|preocup\p{L}*|frustr\p{L}*|humilh\p{L}*|demit\p{L}*|golpe|prejuizo|falt\p{L}*|atras\p{L}*|devendo|divida|multa|caro|brig\p{L}*|erro|errei|errou|errad\p{L}*|quebr\p{L}*|sufoc\p{L}*|nervos\p{L}*|susto|panico|desesper\p{L}*|insonia|calote|enganad\p{L}*|arrepend\p{L}*|orgulho|coragem|nunca|sozinho|ninguem|pior|odeia|detest\p{L}*|chato|cansa|assusta\p{L}*|apavor\p{L}*|morri|morrendo|pesadelo|socorro|fracass\p{L}*|desist\p{L}*)\b/u;
/** O que abre um mistério: pergunta, "por que", "o que aconteceu", "até que", "descobri", promessa de mostrar. */
const MISTERIO = /\b(por que|porque eu|o que (?:aconteceu|eu|ninguem|mudou|fiz|faltava)|como (?:eu|a gente|voce|perdi|ganhei)|descobri|ate que|foi quando|o motivo|o segredo|ninguem (?:te )?(?:conta|fala|ve|percebe)|quase|venha ver|vem ver|olha o que|deixa eu te contar|o dia em que|antes de|depois que|nao imaginava|nunca pensei|adivinha|sabe o que|qual e o|escond\p{L}*|ninguem viu)\b|\.\.\.|…|:$/u;
const LEITOR = /\b(voce|voces|seu|sua|seus|suas|te|vc|tu)\b/;
const ABERTURA_FRACA = /^(oi|ola|bom dia|boa tarde|boa noite|e ai|entao|bom|olha|gente|pessoal|hoje (?:eu )?vou|neste post|nesse post|neste video|nesse video|vou te (?:mostrar|contar|explicar)|voce sabia|vamos falar|sabe aquele|tem uma coisa|existe uma)\b/;

/** Frases com pelo menos uma palavra (pontuação forte ou quebra de linha), sem hashtags. */
const frasesDoRitmo = (t: string) => t.replace(/(?:^|\s)#\S+/g, " ").split(/(?<=[.!?…])\s+|\n+/).map((f) => f.trim()).filter((f) => /[\p{L}\p{N}]/u.test(f));
/** Acima disto (fração das frases com ponto final) e abaixo da variação de tamanho, o ritmo é de máquina. */
export const RITMO_PONTO = 0.9;
export const RITMO_VARIACAO = 0.45;
/**
 * O texto tem o ritmo de máquina? 5 frases ou mais, 90% ou mais terminando em ponto final e o tamanho das frases quase
 * igual (desvio sobre a média abaixo de 0,45). Devolve o trecho para o log, ou null.
 */
export function ritmoDeIa(texto: string): string | null {
  const fs = frasesDoRitmo(texto);
  if (fs.length < 5) return null;
  const ponto = fs.filter((f) => /\.$/.test(f) && !/\.\.\.$/.test(f)).length / fs.length;
  const tam = fs.map((f) => palavrasDe(f).length);
  const media = tam.reduce((a, b) => a + b, 0) / tam.length;
  const desvio = Math.sqrt(tam.reduce((a, b) => a + (b - media) ** 2, 0) / tam.length);
  if (ponto < RITMO_PONTO || desvio / Math.max(1, media) >= RITMO_VARIACAO) return null;
  return fs.slice(0, 3).join(" ").slice(0, 90);
}

export interface PlacarGancho {
  nota: number;
  /** Cada sinal de 0 a 100. */
  sinais: { tamanho: number; concreto: number; sente_na_pele: number; misterio: number; na_frente: number; leitor: number };
  /** O que derruba o gancho de cara (saudação, preâmbulo, hashtag, emoji); null sem. */
  veto: string | null;
}

/**
 * O placar do gancho (6 sinais, cada um de 0 a 100; nota = média, menos a pena do gancho que só anuncia um dado).
 * Mede o que ganchos que seguram a atenção têm em comum; não prevê alcance. `publico`: palavras do público da marca
 * (nomear o público conta como mirar o leitor).
 */
export function placarDoGancho(gancho: string, publico: string[] = []): PlacarGancho {
  const g = gancho.trim();
  const s = semAcento(g);
  const ps = palavrasDe(g);
  const n = ps.length;
  const tamanho = n >= 4 && n <= 12 ? 100 : n < 4 ? Math.max(0, 100 - (4 - n) * 25) : Math.max(0, 100 - (n - 12) * 12);
  const nomes = (g.slice(1).match(/\s\p{Lu}\p{Ll}{2,}/gu) ?? []).length;
  const concretos = (s.match(new RegExp(MARCADOR_CONCRETO.source, "gu")) ?? []).length + nomes;
  const concreto = concretos ? Math.min(100, 45 + concretos * 30) : 15;
  const sentes = (s.match(new RegExp(SENTE.source, "gu")) ?? []).length;
  const sente_na_pele = sentes === 0 ? 20 : sentes === 1 ? 70 : 100;
  const pergunta = /\?\s*$/.test(g);
  const intrigas = (s.match(new RegExp(MISTERIO.source, "gu")) ?? []).length;
  const misterio = intrigas >= 2 || (intrigas && pergunta) ? 100 : intrigas ? 75 : pergunta ? 60 : 30;
  // A carga na frente: o primeiro sinal do que se sente ou do mistério aparece na primeira metade das palavras.
  const metade = semAcento(ps.slice(0, Math.max(2, Math.ceil(n / 2))).join(" "));
  const na_frente = SENTE.test(metade) || MISTERIO.test(metade) ? 100 : 35;
  const nomeiaPublico = publico.some((p) => p.length >= 4 && s.includes(semAcento(p)));
  // Primeira pessoa contando o que viveu também mira (quem lê se põe no lugar); o "você" ou o público nomeado, mais.
  const leitor = LEITOR.test(s) || nomeiaPublico ? 100 : PRIMEIRA_PESSOA.test(s) || /^(?!(?:aqui|ali|daqui|dali|ai|lei|rei|frei)\b)\p{L}+(?:ei|i)\b/u.test(s) ? 70 : 30;
  const veto = ABERTURA_FRACA.test(s)
    ? "abre com saudação ou preâmbulo"
    : /(?:^|\s)#\p{L}/u.test(g)
      ? "hashtag no gancho"
      : EMOJI.test(g)
        ? "emoji no gancho"
        : null;
  EMOJI.lastIndex = 0;
  const sinais = { tamanho, concreto, sente_na_pele, misterio, na_frente, leitor };
  // Gancho de dado: o número é a carga e não há o que sentir nem mistério ("97% das cobranças pagas em 3 dias").
  const soDado = NUMERO_NO_GANCHO.test(s) && sentes === 0 && !intrigas && !pergunta ? 15 : 0;
  const nota = Math.max(0, Math.round((tamanho + concreto + sente_na_pele + misterio + na_frente + leitor) / 6) - soDado);
  return { nota, sinais, veto };
}

// ---------- A peça inteira ----------

interface Texto {
  onde: string;
  texto: string;
  tipo: "gancho" | "titulo" | "texto" | "legenda" | "chamada";
  /** Índice da lâmina (0 = capa); -1 fora das lâminas. */
  i: number;
}

function textosDa(p: PecaParaMarcas): Texto[] {
  const cena = p.tipo === "roteiro";
  const n = p.laminas?.length ?? 0;
  return [
    { onde: "no gancho", texto: p.gancho ?? "", tipo: "gancho" as const, i: -1 },
    ...(p.laminas ?? []).flatMap((l, i) => [
      { onde: cena ? `na cena ${i + 1}` : i === 0 ? "no título da capa" : `no título do slide ${i + 1}`, texto: l.titulo ?? "", tipo: "titulo" as const, i },
      { onde: cena ? `na cena ${i + 1}` : i === 0 ? "no texto da capa" : `no slide ${i + 1}`, texto: l.texto ?? "", tipo: "texto" as const, i },
    ]),
    { onde: "na legenda", texto: p.legenda ?? "", tipo: "legenda" as const, i: n },
    { onde: "na chamada final", texto: p.chamada_final ?? "", tipo: "chamada" as const, i: n },
  ].filter((t) => t.texto.trim());
}

/** A última afirmação de um texto: sem a chamada e sem a pergunta que o fecham. */
function ultimaAfirmacao(t: string): string | null {
  const fs = frasesDe(t).filter((f) => !/\?\s*$/.test(f) && !EH_CHAMADA(semAcento(f)));
  return fs.at(-1) ?? null;
}

/** Linha de lista (número, marcador): item de lista não é fecho nem chamada. */
const LINHA_DE_LISTA = /^\s*(\d{1,2}\s*[.)º°-]|[-•▪●✅✔☑]|\d️?⃣)\s*\S/mu;

/** O fim de cada lâmina e de cada parágrafo da legenda (onde mora a frase de efeito e a moral). */
function fins(p: PecaParaMarcas): { onde: string; frase: string }[] {
  const out: { onde: string; frase: string }[] = [];
  const cena = p.tipo === "roteiro";
  (p.laminas ?? []).forEach((l, i) => {
    if (!cena && i === 0) return; // a capa é o gancho
    const f = ultimaAfirmacao([l.titulo, l.texto].filter(Boolean).join("\n"));
    if (f) out.push({ onde: cena ? `na cena ${i + 1}` : `no slide ${i + 1}`, frase: f });
  });
  for (const par of paragrafos(p.legenda ?? "")) {
    if (LINHA_DE_LISTA.test(par)) continue;
    const f = ultimaAfirmacao(par);
    if (f) out.push({ onde: "na legenda", frase: f });
  }
  return out;
}

/**
 * Todas as ocorrências CRUAS de cada padrão na peça, sem o corte pela taxa humana (cada frase conta). Puro. Serve à
 * calibração (scripts/r14-calibrar-marcas.ts), à humanização (o que limpar) e, com o corte, a marcasDaPeca.
 */
export function ocorrenciasDaPeca(p: PecaParaMarcas, op: OpcoesMarcas = {}): AchadoIa[] {
  const out: AchadoIa[] = [];
  const achou = (marca: MarcaIa, onde: string, trecho: string, forma?: string) => out.push({ marca, onde, trecho: curto(trecho.trim()), ...(forma ? { forma } : {}) });
  const textos = textosDa(p);
  const roteiro = p.tipo === "roteiro";
  const vocabulario = new Set((semAcento(op.vocabulario ?? "").match(/[\p{L}-]{2,}/gu) ?? []));

  // Frase de efeito e moral no fim de lâmina ou parágrafo (e a moral em qualquer lugar).
  for (const f of fins(p)) if (ehAforismo(f.frase)) achou("frase-de-efeito", f.onde, f.frase, SLOGAN.test(norm(f.frase).replace(/[.!…]+$/, "").trim()) ? "slogan" : "aforismo");
  for (const t of textos) {
    for (const f of frasesDe(t.texto)) if (ehMoral(f)) achou("conclusao-moral", t.onde, f);
  }
  // Negar para afirmar.
  for (const t of textos) for (const nx of negacoesDe(t.texto)) achou("nega-para-afirmar", t.onde, nx.trecho, nx.forma);
  // Trio: anáfora, gerúndio e três abstratos em fila (a lista de coisas concretas fica de fora; o corte é pela taxa humana).
  const trios = textos.flatMap((t) => triosDe(t.texto).map((x) => ({ onde: t.onde, x })));
  const ritmados = trios.filter((t) => /(\b\p{L}{2,}\b) .*, \1 /u.test(t.x) || /ndo, \p{L}+ndo/u.test(t.x));
  for (const t of ritmados) achou("trio-ritmado", t.onde, t.x);
  for (const t of trios.filter((x) => !ritmados.includes(x))) achou("trio-ritmado", t.onde, t.x);

  // Pergunta de ponte: lâminas do meio (ou cenas) que terminam em pergunta.
  const meio = (p.laminas ?? []).map((l, i) => ({ l, i })).filter(({ i }) => (roteiro ? i < (p.laminas?.length ?? 0) - 1 : i > 0 && i < (p.laminas?.length ?? 0) - 1));
  const pontes = meio.filter(({ l }) => /\?\s*$/.test((l.texto?.trim() || l.titulo?.trim()) ?? ""));
  if (pontes.length > MAX_PONTES_PERGUNTA) {
    const exemplos = pontes.map(({ l }) => frasesDe((l.texto?.trim() || l.titulo?.trim()) ?? "").at(-1) ?? "").slice(0, 3);
    achou("pergunta-de-ponte", pontes.map(({ i }) => (roteiro ? `cena ${i + 1}` : `slide ${i + 1}`)).join(", "), exemplos.join(" / "));
  }
  for (const t of textos) {
    const s = semAcento(t.texto);
    // Cada ocorrência conta (o corte pela taxa humana olha quantas são).
    for (const m of s.matchAll(new RegExp(REVELACAO.source, "g"))) achou("ponte-de-revelacao", t.onde, m[0]);
    for (const m of s.matchAll(new RegExp(SINCERIDADE.source, "gm"))) achou("sinceridade-anunciada", t.onde, m[0]);
    if (TRAVESSAO.test(t.texto)) achou("travessao", t.onde, t.texto.slice(Math.max(0, t.texto.search(TRAVESSAO) - 30), t.texto.search(TRAVESSAO) + 30));
    if (INVISIVEIS.test(t.texto)) achou("caractere-invisivel", t.onde, "caractere invisível");
    // Staccato: três ou mais fragmentos de até 3 palavras seguidos.
    let fila = 0;
    for (const f of frasesDe(t.texto)) {
      fila = palavrasDe(f).length <= 3 && !/\?$/.test(f) ? fila + 1 : 0;
      if (fila === FRAGMENTOS_EM_FILA) {
        achou("staccato", t.onde, frasesDe(t.texto).join(" "));
        break;
      }
    }
    // Frase longa demais para ler de uma vez, na arte (gancho, lâminas, cenas): regra da casa, uma por campo. Rodada 14
    // (calibração contra texto humano): na legenda, que se lê com calma, a frase longa é o jeito normal de escrever
    // (0,27 por 100 palavras nas legendas humanas, mais que qualquer marca de IA): não marca.
    if (t.tipo !== "legenda") {
      const longa = frasesDe(t.texto).find((f) => palavrasDe(f).length > MAX_PALAVRAS_FRASE);
      if (longa) achou("frase-longa", t.onde, longa);
    }
    // Jargão sem explicação (no gancho e nas lâminas; a legenda tem espaço para explicar e a regra olha a frase).
    if (t.tipo !== "legenda") {
      for (const f of frasesDe(t.texto)) {
        const sf = semAcento(f);
        const j = JARGAO.exec(sf);
        if (j && !EXPLICA.test(sf) && !vocabulario.has(j[0])) {
          achou("jargao", t.onde, j[0]);
          break;
        }
        const sigla = (f.match(/\b[A-Z]{3,5}\b/g) ?? []).find((x) => !SIGLAS_COMUNS.has(x) && !EXPLICA.test(sf) && !PALAVRA_PEDIDA.test(f));
        if (sigla && t.tipo === "gancho") {
          achou("jargao", t.onde, sigla);
          break;
        }
      }
    }
  }
  // Emoji de enfeite: na arte (gancho, títulos e textos das lâminas) e em excesso na legenda.
  const emojisArte = textos.filter((t) => t.tipo !== "legenda" && t.tipo !== "chamada" && (t.texto.match(EMOJI) ?? []).length > 0);
  for (const t of emojisArte.slice(0, 2)) achou("emoji-enfeite", t.onde, t.texto);
  if ((p.legenda?.match(EMOJI) ?? []).length > 3) achou("emoji-enfeite", "na legenda", `${(p.legenda?.match(EMOJI) ?? []).length} emojis`);
  // Hashtag no print de tweet (o tweet real não tem; a legenda curta também não).
  if (p.template === "print-x" && ((p.hashtags?.length ?? 0) > 0 || /(?:^|\s)#\p{L}/u.test(p.legenda ?? "") || textos.some((t) => t.tipo !== "legenda" && /(?:^|\s)#\p{L}/u.test(t.texto)))) {
    achou("hashtag-no-print", "no print", (p.hashtags ?? []).map((h) => `#${h.replace(/^#/, "")}`).join(" ") || "hashtag");
  }
  // Chamada: duas ações diferentes, ou duas palavras pedidas, entre o fim da peça (última lâmina, chamada) e a legenda.
  // No roteiro, a fala final e a legenda são dois lugares (o vídeo pede uma coisa, a legenda pode pedir outra); cada um
  // com uma chamada só. No post, o fim da peça e a legenda são um lugar só. Rodada 14 (auditoria, achado 1): só a
  // frase de chamada de verdade conta (imperativo no começo); verbo de ação narrado no meio da história, não.
  const chamadasDe = (t: string) => frasesDe(t).filter((f) => !LINHA_DE_LISTA.test(f) && ehFraseDeChamada(f));
  const ultima = p.laminas?.at(-1);
  const fimDaPeca = chamadasDe([roteiro ? "" : [ultima?.titulo, ultima?.texto].filter(Boolean).join("\n"), p.chamada_final ?? ""].join("\n"));
  const daLegenda = paragrafos(p.legenda ?? "").filter((x) => !LINHA_DE_LISTA.test(x)).flatMap(chamadasDe);
  const chaveDaFrase = (f: string) => semAcento(f).replace(/[^\p{L}\p{N} ]/gu, "").trim();
  const grupos = roteiro ? [fimDaPeca, daLegenda] : [[...fimDaPeca, ...daLegenda]];
  for (const g of grupos) {
    const unicas = [...new Map(g.map((f) => [chaveDaFrase(f), f] as const)).values()];
    const acoes = new Set(unicas.flatMap((x) => [...acoesDe(x)]));
    const palavrasPedidas = new Set(unicas.flatMap((x) => [...x.matchAll(new RegExp(PALAVRA_PEDIDA.source, "gu"))].map((m) => semAcento(m[1]))));
    // A mesma chamada repetida no último slide e na legenda é uma só; duas frases de chamada na legenda são duas.
    const naLegenda = new Set((roteiro ? g : daLegenda).map(chaveDaFrase).filter((k) => roteiro || !fimDaPeca.some((f) => chaveDaFrase(f) === k))).size;
    if (acoes.size >= 2 || palavrasPedidas.size >= 2 || naLegenda >= 2) {
      achou("chamada-dupla", "no fim", [...acoes].join(" + ") || [...palavrasPedidas].join(" + "));
      break;
    }
  }
  for (const t of textos) {
    const s = semAcento(t.texto);
    for (const m of s.matchAll(new RegExp(FECHO_MORTO.source, "g"))) achou("fecho-morto", t.onde, m[0]);
  }
  // Volta final (feedback do Bruno: "muito IA, muito ponto final, frases pequenas"): o ritmo de máquina, medido contra
  // 604 legendas humanas do acervo: quase toda frase com ponto final e todas do mesmo tamanho (humanos: 9% dos textos;
  // amostra v1: 54%). Vale na legenda, nas falas do roteiro e no texto das lâminas.
  const fala = roteiro ? (p.laminas ?? []).map((l) => l.texto ?? "").join("\n") : (p.laminas ?? []).slice(1).map((l) => l.texto ?? "").join("\n");
  // Rodada 19, Onda 5 (NOTAS_R19=1, T5): nas lâminas do carrossel cada lâmina é uma frase com ponto, então o detector dispara quase por construção
  // (5 de 6 posts que o Bruno postaria): com a chave ele fica na legenda e nas falas do roteiro, onde foi calibrado.
  const ritmos: (readonly [string, string])[] = [["na legenda", p.legenda ?? ""]];
  if (roteiro || !notasR19Ligada()) ritmos.push([roteiro ? "nas falas" : "nas lâminas", fala]);
  if (ritmoPorFraseLigado()) {
    // Avalia cada campo individualmente: uma frase completa por lâmina nunca vira uma sequência artificial.
    for (const campo of textos) {
      for (const fragmento of fragmentosDeRitmo(campo.texto)) {
        achou("ritmo-de-ia", `${campo.onde}, frase ${fragmento.indice + 1}`, fragmento.frase, "fragmentos-por-frase");
      }
    }
  } else {
    for (const [onde, texto] of ritmos) {
      const r = ritmoDeIa(texto);
      if (r) achou("ritmo-de-ia", onde, r);
    }
  }
  // O gancho: o placar e o veto.
  if (p.gancho?.trim()) {
    const pl = placarDoGancho(p.gancho, op.publico);
    if (pl.veto || pl.nota < NOTA_MINIMA_GANCHO) achou("gancho-fraco", "no gancho", `${p.gancho.trim()} (nota ${pl.nota}${pl.veto ? `; ${pl.veto}` : ""})`);
  }
  // Uma marca do mesmo tipo no mesmo lugar conta uma vez.
  const vistos = new Set<string>();
  return out.filter((a) => {
    const k = `${a.marca}|${a.onde}|${a.trecho}`;
    return vistos.has(k) ? false : (vistos.add(k), true);
  });
}


/** Opções do detector. */
export interface OpcoesMarcas {
  /** Palavras do público da marca (nomear o público conta como mirar o leitor, no placar do gancho). */
  publico?: string[];
  /**
   * Rodada 14: o vocabulário da conta (público, site, falas e materiais do founder). Termo técnico que está aqui é do
   * dia a dia de quem lê: não é jargão.
   */
  vocabulario?: string;
}

// ---------- O corte pela taxa humana (Rodada 14, método do Zero-Lero) ----------
//
// Medido em texto HUMANO real em português (scripts/r14-calibrar-marcas.ts; números em
// data/qualidade/r14/calibracao-marcas.json): as legendas dos virais do radar (nicho_posts, idioma pt) e as peças que o
// Bruno avaliou bem (notas-bruno-r8b.json, nota 7 ou mais), metade para calibrar e metade para testar. Cada padrão de
// VOZ só vira marca quando a densidade na peça passa de FATOR_SOBRE_HUMANO vezes a taxa humana; padrão que gente quase
// nunca escreve (taxa perto de zero) marca com 1 ocorrência; o resto pede pelo menos 2. As REGRAS DA CASA (travessão,
// caractere invisível, hashtag no print, emoji na arte, uma chamada só, o gancho que não para ninguém, frase longa na
// arte) são decisões do Bruno e valem sempre, com 1 ocorrência.

/** Os padrões de VOZ (cortados pela taxa humana); as outras marcas são regras da casa. */
export const MARCAS_DE_VOZ: MarcaIa[] = ["frase-de-efeito", "conclusao-moral", "nega-para-afirmar", "trio-ritmado", "pergunta-de-ponte", "ponte-de-revelacao", "staccato", "sinceridade-anunciada", "fecho-morto", "jargao"];
/** As formas de cada padrão de voz que têm taxa própria (a forma rara entre humanos marca sozinha). */
export const FORMAS_DA_MARCA: Partial<Record<MarcaIa, string[]>> = {
  "nega-para-afirmar": ["nao-eh-x-eh-y", "x-nao-y", ...FORMAS_NEGACAO.map(([f]) => f), "verbo-volta", "sujeito-volta"],
  "frase-de-efeito": ["slogan", "aforismo"],
};

/** Ocorrências por 100 palavras no corpus humano de calibração (scripts/r14-calibrar-marcas.ts). */
export const TAXA_HUMANA: Readonly<Record<string, number>> = TAXA_HUMANA_CALIBRADA;
/** Acima de quantas vezes a taxa humana a densidade vira marca. */
export const FATOR_SOBRE_HUMANO = 3;
/** Taxa humana abaixo disto (por 100 palavras; 1 em 10 mil palavras) é "quase zero": 1 ocorrência basta. */
export const TAXA_QUASE_ZERO = 0.01;

/**
 * A chave da taxa de um achado: a forma, quando a tabela tem a taxa dela ("nega-para-afirmar:se-explica"); senão, o
 * padrão. Frase longa na arte é regra da casa (sem taxa).
 */
export function chaveDaTaxa(a: AchadoIa): string {
  const daForma = a.forma ? `${a.marca}:${a.forma}` : null;
  return daForma && TAXA_HUMANA[daForma] !== undefined ? daForma : a.marca;
}

/** Quantas ocorrências distintas de um padrão de voz viram marca numa peça de `palavras` palavras. */
export function limiarDaMarca(taxa: number, palavras: number): number {
  const minimo = taxa < TAXA_QUASE_ZERO ? 1 : 2;
  return Math.max(minimo, Math.floor((FATOR_SOBRE_HUMANO * taxa * Math.max(1, palavras)) / 100) + 1);
}

/** Palavras da peça (cada campo uma vez; o gancho igual à capa conta uma vez). */
function palavrasDaPeca(p: PecaParaMarcas): number {
  const textos = textosDa(p);
  const vistos = new Set<string>();
  let n = 0;
  for (const t of textos) {
    const k = semAcento(t.texto).trim();
    if (vistos.has(k)) continue;
    vistos.add(k);
    n += palavrasDe(t.texto).length;
  }
  return n;
}

/**
 * As marcas de IA da peça (lista vazia: limpa). Puro. As regras da casa marcam sempre; os padrões de voz só quando a
 * densidade passa de 3 vezes a taxa humana (ocorrências distintas: a mesma frase no gancho, na capa e na legenda conta
 * uma vez).
 */
export function marcasDaPeca(p: PecaParaMarcas, op: OpcoesMarcas = {}): AchadoIa[] {
  const brutas = ocorrenciasDaPeca(p, op);
  if (!brutas.length) return brutas;
  const palavras = palavrasDaPeca(p);
  const distintas = new Map<string, Set<string>>();
  for (const a of brutas) {
    const k = chaveDaTaxa(a);
    if (TAXA_HUMANA[k] === undefined) continue;
    const trecho = semAcento(a.trecho).replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
    distintas.set(k, (distintas.get(k) ?? new Set()).add(trecho));
  }
  return brutas.filter((a) => {
    const k = chaveDaTaxa(a);
    const taxa = TAXA_HUMANA[k];
    return taxa === undefined || (distintas.get(k)?.size ?? 0) >= limiarDaMarca(taxa, palavras);
  });
}

/** As ocorrências de "negar para afirmar" num texto, uma por construção (frase sozinha ou com a seguinte). */
export function negacoesDe(texto: string): Negacao[] {
  const fs = frasesDe(texto);
  const out = new Map<string, Negacao>();
  for (let i = 0; i < fs.length; i++) {
    const so = negacaoDe(fs[i]);
    if (so) {
      out.set(so.trecho, so);
      continue;
    }
    if (i + 1 < fs.length) {
      const par = negacaoDe(`${fs[i]} ${fs[i + 1]}`);
      if (par && !negacaoDe(fs[i + 1])) {
        out.set(par.trecho, par);
        i++;
      }
    }
  }
  return [...out.values()];
}

/** O que a reescrita faz com cada marca (regra geral; nunca frase pronta). */
export const COMO_CORRIGIR: Record<MarcaIa, string> = {
  "frase-de-efeito": "a lâmina ou o parágrafo termina em frase de efeito (máxima, slogan): termine no fato, na cena ou no que a pessoa fez, sem sentença geral",
  "conclusao-moral": "conclusão moral (a lição dita como sentença): tire a lição; se precisar, diga o que a pessoa passou a fazer diferente, com o fato",
  "nega-para-afirmar": "negar para afirmar (\"não é X, é Y\" e variações, inclusive em duas frases ou com vírgula): reescreva a frase inteira dizendo o que é, com o MESMO sentido; nunca apague só o \"não\" (isso inverte o sentido e faz a frase dizer o contrário)",
  "trio-ritmado": "trio ritmado (três itens, três verbos ou a mesma palavra três vezes só pelo ritmo): fique com o item mais concreto ou conte o fato",
  "pergunta-de-ponte": "pergunta de ponte em várias lâminas: a ponte é a história andando (um fato que abre lacuna, uma frase cortada, o próximo acontecimento, um número); no máximo uma pergunta na peça, e só se for a que quem lê faria",
  "ponte-de-revelacao": "pergunta que o próprio texto responde logo depois (\"O resultado? ...\"): diga o fato direto",
  staccato: "fragmentos curtos em fila para dar drama: junte numa frase normal, como a pessoa falaria",
  "sinceridade-anunciada": "sinceridade anunciada ou hesitação de fachada: tire e diga o fato seco",
  "chamada-dupla": "mais de uma chamada (comentar, salvar, mandar, chamar no WhatsApp): fique com uma só, no fim",
  "fecho-morto": "fecho morto ou isca de engajamento (\"e você, o que acha?\", \"comenta SIM\"): termine numa aterrissagem concreta ou na chamada única do post",
  travessao: "travessão: troque por vírgula, ponto ou dois-pontos",
  "emoji-enfeite": "emoji de enfeite: tire da arte; na legenda, no máximo 3",
  "caractere-invisivel": "caractere invisível no texto: tire",
  "hashtag-no-print": "hashtag em print de tweet: tire todas (um tweet de verdade não tem)",
  "ritmo-de-ia": "o texto tem ritmo de máquina (quase toda frase termina em ponto final e todas têm o mesmo tamanho): junte frases como a gente fala, com vírgula, \"e\", \"porque\", \"só que\"; varie o tamanho; deixe uma pergunta, uma exclamação ou a quebra de linha fechar uma ou outra frase, sem picotar e sem mudar os fatos",
  "frase-longa": "frase longa demais para ler de uma vez: divida no ponto natural e mantenha a ligação entre as duas (então, mas, só que, porque); nunca em pedaços soltos",
  jargao: "jargão sem explicação: troque pela palavra que o cliente usa no dia a dia, ou explique na mesma frase",
  "gancho-fraco": "o gancho não para ninguém: em até 12 palavras, com algo concreto (número das fontes, nome, tempo, lugar) e algo em jogo (perda, erro, custo) logo no começo, falando com quem lê ou contando o que você viveu; sem saudação nem preâmbulo",
};

/** Como o founder lê cada marca, se ela sobrar (ela é interna: não vira aviso, só log). */
export const AVISO_DA_MARCA: Record<MarcaIa, string> = {
  "frase-de-efeito": "frase de efeito no fim",
  "conclusao-moral": "lição de moral no fim",
  "nega-para-afirmar": "frase no formato \"não é isso, é aquilo\"",
  "trio-ritmado": "trio de palavras só pelo ritmo",
  "pergunta-de-ponte": "pergunta no fim de várias lâminas",
  "ponte-de-revelacao": "pergunta que o texto responde sozinho",
  staccato: "frases picadas para dar drama",
  "sinceridade-anunciada": "sinceridade anunciada",
  "chamada-dupla": "mais de uma chamada",
  "fecho-morto": "fecho que ninguém responde",
  travessao: "travessão",
  "emoji-enfeite": "emoji de enfeite",
  "caractere-invisivel": "caractere invisível",
  "hashtag-no-print": "hashtag no print",
  "ritmo-de-ia": "texto com ritmo de máquina (ponto final em toda frase)",
  "frase-longa": "frase longa demais",
  jargao: "palavra difícil sem explicação",
  "gancho-fraco": "gancho que não para quem rola o feed",
};

/** Tira os caracteres invisíveis (sempre: ninguém os digita). */
export const semInvisiveis = (t: string) => t.replace(new RegExp(INVISIVEIS.source, "g"), "");
