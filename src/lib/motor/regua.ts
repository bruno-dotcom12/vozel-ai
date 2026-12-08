// Rodada 13 (revisão de código): réguas que o pedido, o portão, a arte e a tela usam, num módulo puro só (sem Node,
// sem IA), para nenhuma cópia divergir da outra. Antes, o texto pequeno da capa era 10 no portão e no prompt e 12 na
// arte, e a lista dos gatilhos de salvar que pedem item tinha três cópias.
import type { GatilhoSalvar } from "@/lib/radar/analise-contrato";

/** Palavras do texto pequeno da capa (o rodapé): acima disso ninguém lê; a história vai no texto grande. */
export const PALAVRAS_RODAPE_CAPA = 10;

/** Gatilhos de salvar que pedem um item (lista, passos, referência, modelo): no lote, no máximo 1 post termina em lista. */
export const SALVAR_COM_ITEM: readonly GatilhoSalvar[] = ["checklist", "passo_a_passo", "referencia", "modelo_para_copiar"];

/** O gatilho de salvar pede um item. */
export const salvarPedeItem = (g: string | null | undefined): boolean => (SALVAR_COM_ITEM as readonly string[]).includes(g ?? "nenhum");

// ---------- Rodada 14: o orçamento de palavras do viral (auditoria, achado 5) ----------
//
// Com o DNA do viral, o orçamento de cada lâmina do DNA manda (título e corpo) e o gancho segue o tamanho do gancho do
// viral com folga de ~20%; os números fixos (gancho até 12, título do miolo até 8, texto até 30, tweet até 20) viram a
// reserva só SEM o DNA. O pedido (motor/paralelo.ts) e o portão (qualidade/portao.ts) leem os mesmos tetos daqui: o
// prompt nunca pede uma coisa que o portão reprova.

/** Teto do gancho sem DNA (régua do Bruno: gancho curto). */
export const MAX_PALAVRAS_GANCHO_RESERVA = 12;
/**
 * Rodada 15, volta 2 (amostra: o teto pelo viral transformava o gancho do estrategista em telegrama): o gancho que o
 * estrategista escolheu (e que passou no placar) tem a reserva geral, não o tamanho do viral. Rodada 15B (Lente, as
 * regras do prompt do Bruno também no vídeo): a primeira fala vai até 12 palavras em até 2 batidas, como a capa (era 18
 * em até 3 frases).
 */
export const MAX_PALAVRAS_GANCHO_ROTEIRO_ESTRATEGIA = 12;
export const MAX_FRASES_GANCHO_ROTEIRO_ESTRATEGIA = 2;
/**
 * Rodada 15B (decisão do Bruno, opção B): o gancho de post do estrategista (capa de carrossel e imagem) vai até 12
 * palavras em até 2 batidas; no print e no fio, o primeiro tweet vai até 20 (MAX_PALAVRAS_TWEET_RESERVA). O roteiro
 * (a primeira fala) segue o mesmo teto da capa desde a 15B (Lente).
 */
export const MAX_PALAVRAS_GANCHO_ESTRATEGIA = 12;
export const MAX_FRASES_GANCHO_ESTRATEGIA = 2;
/** Batidas do primeiro tweet do print e do fio. */
export const MAX_FRASES_PRIMEIRO_TWEET = 3;
/** Teto do tweet do print sem DNA. */
export const MAX_PALAVRAS_TWEET_RESERVA = 20;
/**
 * Rodada 19, Onda 5 (NOTAS_R19=1): o teto de palavras de cada tweet do fio (carrossel de prints). A arte mede o fio inteiro e a letra de todos os tweets
 * depende do maior; a Vitral mede com este número. Sem a chave o tweet segue indo até 25 (MAX_PALAVRAS_LAMINA do portão).
 */
export const MAX_PALAVRAS_TWEET_DO_FIO = 24;

/**
 * Rodada 16 (decisão do Bruno, 06/10): a lâmina da causa (papel "causa", uma por post) vai até cerca de 20 palavras
 * (MAX_PALAVRAS_CAUSA, no fim do arquivo; era 25 até o texto claro); as outras seguem MAX_PALAVRAS_POR_LAMINA. Acima
 * do teto, o portão pede para cortar ou dividir. A frase do porquê
 * mira 9 a 12 palavras (mediana 9 nos aprovados, pelo Ocre). O divisor (Vitral) e o portão leem daqui.
 */
export const FRASE_DO_PORQUE = { min: 9, max: 12 } as const;

/**
 * Rodada 16 (conserto cirúrgico, item 6): as palavras da lâmina da causa são as que aparecem nela, título e texto, a
 * mesma conta no portão, no divisor e na prova (antes o divisor contava só o texto: a causa de 26 passava inteira).
 */
export const palavrasDaLamina = (s: { titulo?: string; texto?: string }) =>
  `${s.titulo ?? ""} ${s.texto ?? ""}`.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Folga sobre o tamanho do gancho (e do tweet) do viral. */
export const FOLGA_DO_VIRAL = 1.2;
/** Menor teto de gancho que faz sentido (frase inteira). */
const MIN_GANCHO = 4;
/** Maior teto de gancho que o portão aceita, mesmo com o viral longo (um print de 47 palavras com cena e "continua"). */
const MAX_GANCHO_COM_DNA = 60;

/** O que a régua lê do viral de origem (o candidato no pedido; o viral_origem no portão). */
export interface ViralParaRegua {
  dna?: { laminas: { composicao: string; texto: { palavras_titulo: number; palavras_corpo: number } }[] } | null;
  /** Palavras da capa na receita da análise (a reserva quando o DNA não contou o título da capa). */
  capa?: { palavras?: number } | null;
  texto_gancho?: string | null;
}

const contar = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/**
 * Palavras do gancho do viral pelo DNA: o título da capa (no print, o tweet inteiro: título e corpo); sem título lido,
 * as palavras da capa na receita ou do texto do gancho. 0 sem DNA ou sem nada lido.
 */
export function palavrasDoGanchoDoViral(v: ViralParaRegua): number {
  const l1 = v.dna?.laminas[0];
  if (!l1) return 0;
  const print = /^print/.test(l1.composicao);
  const doDna = print ? l1.texto.palavras_titulo + l1.texto.palavras_corpo : l1.texto.palavras_titulo;
  return doDna || v.capa?.palavras || contar(v.texto_gancho ?? "");
}

/** Teto do gancho: com DNA, o tamanho do gancho do viral com ~20% de folga; sem DNA, null (vale a reserva). */
export function tetoDoGanchoPeloDna(v: ViralParaRegua | null | undefined): number | null {
  if (!v?.dna) return null;
  const n = palavrasDoGanchoDoViral(v);
  return n ? Math.min(MAX_GANCHO_COM_DNA, Math.max(MIN_GANCHO, Math.ceil(n * FOLGA_DO_VIRAL))) : null;
}

/** Frases que cabem num gancho de `teto` palavras: 2 na régua curta; um gancho longo do viral pode ter mais. */
export const frasesDoTeto = (teto: number) => Math.max(2, Math.ceil(teto / 8));

/** Teto do tweet do print: com DNA, o tamanho do print do viral (em geral curto) com folga; sem DNA, 20. */
export function tetoDoTweet(v: ViralParaRegua | null | undefined): number {
  return tetoDoGanchoPeloDna(v) ?? MAX_PALAVRAS_TWEET_RESERVA;
}
/**
 * Rodada 16, texto claro (decisão do Bruno, 06/10: "mais curto"): a lâmina da causa vai até cerca de 20 palavras, título
 * e texto juntos (era 25). O alerta e o teto são o mesmo número. O roteiro tem a régua dele (roteiro-regras.ts), que
 * esta etapa não mexe.
 */
export const MAX_PALAVRAS_CAUSA = 20;
export const ALERTA_PALAVRAS_CAUSA = MAX_PALAVRAS_CAUSA;

/**
 * Rodada 16, texto claro (decisão do Bruno, 06/10): frase completa sempre, até 15 palavras por lâmina, título e texto
 * juntos (antes, 8 de título e 12 de corpo contados à parte, o que convidava dois fragmentos), e mais lâminas quando
 * precisar. O escritor, o estrategista, as reescritas, o portão, o divisor, o ciclo e a cirurgia leem daqui; a rubrica
 * do avaliador (Prisma) usa os mesmos números.
 */
export const MAX_PALAVRAS_POR_LAMINA = 15;
/** O post inteiro, somando as lâminas da história (sem a chamada), mira de 70 a 120 palavras: um fio só. */
export const PALAVRAS_DO_POST = { min: 70, max: 120 } as const;

/** A régua da lâmina, em palavras, para os prompts (escritor, reescrita do portão, ciclo e cirurgia). */
export const REGRA_DA_LAMINA = `cada lâmina, título e texto somados, até ${MAX_PALAVRAS_POR_LAMINA} palavras, em frase completa, com quem faz e o que faz: o título é uma frase que se entende sozinha e o texto acrescenta outra, ou o título começa a frase e o texto a termina, em minúscula (a arte desenha a frase inteira numa letra só); nunca a frase cortada sem sentido (título que termina em conjunção, preposição ou artigo com o texto começando outra frase, ou texto que é só um pedaço sem verbo); nada de frase sem verbo, de nomes soltos separados por vírgula no lugar da frase nem de frase cortada no meio; o que não couber vira outra lâmina com a frase inteira, nunca frase espremida`;
/** O orçamento do post, para os prompts. */
export const REGRA_DO_POST = `a história inteira, somando as lâminas (sem a chamada), mira de ${PALAVRAS_DO_POST.min} a ${PALAVRAS_DO_POST.max} palavras e conta um fio só; o que não cabe é ideia demais, e a ideia sai, nunca a frase`;

/**
 * Decisão do Bruno (06/10, depois da prova da cirurgia: a causa saía com 22 a 29 palavras): a regra da lâmina da causa,
 * a mesma no escritor, na reescrita do ciclo e na cirurgia.
 */
export const REGRA_DA_CAUSA = `a lâmina da causa (título e texto somados) vai até cerca de ${MAX_PALAVRAS_CAUSA} palavras: título curto, de até 5 palavras, porque ele conta; o porquê numa frase de ${FRASE_DO_PORQUE.min} a ${FRASE_DO_PORQUE.max} palavras, dito como quem viu a cena (o que a pessoa ou o bicho fazia, quando, onde), nunca como regra geral sobre todos; no máximo mais uma imagem concreta; a solução e o resultado ficam na lâmina seguinte ou na legenda; conte as palavras antes de devolver`;

// ---------- Rodada 16, consertos da amostra v2 (docs/rodada-16/pedido-consertos-v2.md, seção Forja) ----------
//
// As notas do Bruno da v2 (data/referencias-bruno/avaliacoes-amostra-r16-v2.json) viram princípio geral, o mesmo no
// estrategista, no escritor, na reescrita do portão, no ciclo e na cirurgia (nunca a frase do caso nem um nicho).

/** O título que se entende sozinho (decisão do Bruno, opção A): o portão "titulo-cortado" confere. */
export const REGRA_DO_TITULO = `de preferência o título é uma frase inteira que se entende sozinha, com quem faz e o que faz, e o texto embaixo é outra frase; quando o título começa a frase e o texto termina, o texto segue em minúscula (a arte desenha a frase inteira numa letra só); nunca a frase cortada sem sentido: título que termina em "e", "que", preposição ou artigo com o texto começando outra frase`;

/** A fluidez entre as lâminas ("as frases não estão se coligando", "fluidez entre as lâminas"). */
export const REGRA_DA_FLUIDEZ = `cada lâmina continua a anterior, como numa conversa: retome quem age (pelo papel, pelo nome que já foi apresentado ou por "ele", "ela") e, quando a história anda, ligue com conectivo de gente ("aí", "só que", "foi quando", "mas", "então", "no dia seguinte"); uma ação por frase, cadência simples, palavras do dia a dia; quem lê uma lâmina logo depois da anterior sabe por que ela vem ali, sem salto de assunto, de pessoa ou de tempo`;

/** A narração pelo papel (decisão do Bruno, 06/10). */
export const REGRA_DO_PAPEL = `narração pelo papel: todo personagem entra pelo papel e pela ação, na terceira pessoa, inclusive quem conta ("a recepcionista remarcou o horário", "o mecânico trocou a peça", "a confeiteira separou a encomenda"); nenhuma frase das lâminas nem da legenda abre com "eu" nem com verbo na primeira pessoa ("pedi", "expliquei", "passei"); a primeira pessoa fica só na fala entre aspas e na chamada (o fim da última lâmina e o último parágrafo da legenda); nome próprio só junto do papel, na primeira vez que aparece ("a Ana, a gerente da loja"); o termo que o papel usa (o documento, o procedimento) é explicado na lâmina logo depois, dizendo o que é e para que serve`;

/** O gancho que diz a situação (fintech da v2: "quem envia? é só apagar?"). */
export const REGRA_DO_GANCHO_DIRETO = `o gancho diz a situação: quem nunca ouviu falar da marca entende de primeira o que aconteceu, com quem (pelo papel, nunca só um nome) e o que está em jogo; o mistério fica no desfecho ou no porquê, nunca em quem é quem ou no que aconteceu; o gancho é a mesma cena que a história conta, com a mesma pessoa no mesmo lugar dela (quem fez não vira quem sofreu, e o "ele" do gancho não deixa dúvida de quem é)`;

/** A voz humana na lâmina de ação ("Eu parei com ela por 40 minutos e ensinei só..." soou robótico). */
export const REGRA_DA_ACAO = `a lâmina em que alguém age conta como gente conta para um amigo: o que a pessoa fez, por que fez e o que sentiu ou viu acontecer; nunca relatório, o que foi feito em ordem como numa ficha, sem o porquê e o sentimento`;

/** Uma história de cada vez (a moagem da erva vai para outro post). */
export const REGRA_UMA_HISTORIA = `uma história de cada vez: o post conta um caso e uma causa; a segunda causa, o segundo assunto ou o segundo caso que as fontes oferecem não entra no post (nem na legenda) e fica guardado como outra história, candidata a outro post da pauta`;

/** Os princípios da v2 juntos, para os prompts de reescrita (portão, ciclo, cirurgia). */
export const PRINCIPIOS_DA_V2 = [REGRA_DO_TITULO, REGRA_DA_FLUIDEZ, REGRA_DO_PAPEL, REGRA_DO_GANCHO_DIRETO, REGRA_DA_ACAO, REGRA_UMA_HISTORIA];
