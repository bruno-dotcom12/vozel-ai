// Rodada 19, Onda 5 (Forja): os textos das mudanças que o Bruno aprovou depois das notas (T1 a T3 e T5). Cada variante parte do texto de hoje e
// troca só o trecho que muda, com falha alta se o trecho não existir mais (ninguém muda o texto-base e deixa a variante muda). O interruptor
// é o NOTAS_R19=1 da Prisma (notas-r19.ts): sem ele, as funções devolvem o texto de antes, byte a byte. Tudo é princípio geral, nunca a frase
// de um caso, de um nicho ou de um exemplo das notas (memória motor-automatico-nao-sob-medida).
import { REGRA_DO_GANCHO_DIRETO, REGRA_DO_PAPEL, PRINCIPIOS_DA_V2 } from "./regua";
import { notasR19Ligada } from "./notas-r19";

/** Troca um trecho que tem de existir no texto-base (todas as ocorrências); sem ele, falha em vez de seguir sem a mudança. */
export function trocar(base: string, de: string, para: string): string {
  if (!de || !base.includes(de)) throw new Error(`NOTAS_R19: o trecho a trocar não está mais no texto-base: «${de.slice(0, 70)}».`);
  return base.split(de).join(para);
}

// ---------- A regra do papel (T1, T3 e T5) ----------

/**
 * Rodada 19, Onda 5B (a volta curta na voz, decisão do Bruno): o post do founder é contado por ele, em primeira pessoa; as outras pessoas entram uma
 * vez e ficam com o mesmo nome; fala entre aspas só a escrita igual nas fontes; sentimento ou pensamento de terceiro só se a memória ou as fontes
 * trazem. A C1 pôs tudo em terceira pessoa por papel e o juiz achou o texto distante e montado (viral 0 a 7, humano 2 a 4).
 */
const VOZ_DE_ANTES =
  'narração pelo papel: todo personagem entra pelo papel e pela ação, na terceira pessoa, inclusive quem conta ("a recepcionista remarcou o horário", "o mecânico trocou a peça", "a confeiteira separou a encomenda"); nenhuma frase das lâminas nem da legenda abre com "eu" nem com verbo na primeira pessoa ("pedi", "expliquei", "passei"); a primeira pessoa fica só na fala entre aspas e na chamada (o fim da última lâmina e o último parágrafo da legenda); nome próprio só junto do papel, na primeira vez que aparece ("a Ana, a gerente da loja")';
const VOZ_NOVA =
  'quem conta e quem é quem: o post do founder é contado por ele, em primeira pessoa, com a voz dele ("pedi", "expliquei", "passei"), e os fatos só das fontes; o founder não entra na lista de personagens: ele é o "eu"; as outras pessoas entram uma vez, pelo nome ou pelo papel como a fonte traz ("a Ana, a gerente da loja"), e a mesma pessoa fica com o mesmo nome do começo ao fim, nunca dois nomes para a mesma pessoa; a fala entre aspas só quando está escrita igual nas fontes (as falas reais incluídas), no resto quem narra conta sem aspas; o que outra pessoa pensou ou sentiu só entra se a memória ou as fontes trazem, e então é contado por quem narra, sem aspas, senão sai (o founder pode dizer o que ele mesmo sentiu, se a memória traz); o post da marca é contado pela marca, em "a gente"';

export const REGRA_DO_PAPEL_R19 = trocar(
  trocar(REGRA_DO_PAPEL, VOZ_DE_ANTES, VOZ_NOVA),
  "o termo que o papel usa (o documento, o procedimento) é explicado na lâmina logo depois, dizendo o que é e para que serve",
  "o termo que o papel usa (o documento, o procedimento) é trocado pela palavra comum e, se não houver, explicado em frase própria na lâmina 2, nunca na capa, dizendo o que é e para que serve; no cartão único, que é a capa inteira, nenhum termo do ramo entra no cartão",
);

// ---------- O gancho que se entende sozinho (T2) ----------

export const REGRA_DO_GANCHO_DIRETO_R19 = `${REGRA_DO_GANCHO_DIRETO}; o gancho usa as palavras que o leitor da marca usa, sem termo do ramo e sem cena pela metade, e só afirma o que as fontes contam (nenhum desfecho, tempo, número ou detalhe que elas não tragam); o que ele promete, o post entrega`;

export const regraDoPapel = (liga: boolean = notasR19Ligada()): string => (liga ? REGRA_DO_PAPEL_R19 : REGRA_DO_PAPEL);
export const regraDoGanchoDireto = (liga: boolean = notasR19Ligada()): string => (liga ? REGRA_DO_GANCHO_DIRETO_R19 : REGRA_DO_GANCHO_DIRETO);

/** Os princípios da v2 para os prompts de reescrita (tiques, ciclo, cirurgia): com a chave, o papel e o gancho são os novos. */
export const principiosDaV2 = (liga: boolean = notasR19Ligada()): readonly string[] =>
  liga ? PRINCIPIOS_DA_V2.map((r) => (r === REGRA_DO_PAPEL ? REGRA_DO_PAPEL_R19 : r === REGRA_DO_GANCHO_DIRETO ? REGRA_DO_GANCHO_DIRETO_R19 : r)) : PRINCIPIOS_DA_V2;

/** Um prompt de reescrita que carrega os princípios da v2 (o texto vem com a primeira letra em maiúscula): com a chave, o papel e o gancho são os novos. */
export function aplicarNotasAosPrincipios(base: string): string {
  const maiuscula = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
  return trocar(trocar(base, maiuscula(REGRA_DO_PAPEL), maiuscula(REGRA_DO_PAPEL_R19)), maiuscula(REGRA_DO_GANCHO_DIRETO), maiuscula(REGRA_DO_GANCHO_DIRETO_R19));
}

// ---------- O prompt do estrategista (T1, T2, T3) ----------

/** O sistema do estrategista com as mudanças aprovadas. Recebe o texto de hoje (o estrategista.ts passa o dele). */
export function aplicarNotasAoSistema(base: string): string {
  let s = base;
  // T1 e Onda 5B: a dor é só o que as fontes trazem (o sentimento de terceiro que elas não trazem fica de fora), contada sem aspas.
  s = trocar(
    s,
    'Em "dor": o que a pessoa pensa por dentro naquela hora, como ela diria ("pensa"), e o que ela perde',
    'Em "dor": só o que as fontes trazem: o que a pessoa sentiu ou pensou, se a memória ou as fontes dizem ("pensa", contado por quem narra, em terceira pessoa quando é de outra pessoa e sempre sem aspas, nunca como frase dita ou pensada; só vira fala entre aspas se estiver escrita igual nas fontes; deixe vazio se elas não dizem), e o que ela perde',
  );
  s = trocar(s, "a dor é do leitor ou do personagem, nunca da marca.", "o que o founder sentiu pode entrar se a memória traz; a dor é do leitor ou do personagem, nunca da marca.");
  // Onda 5B: o founder é o "eu" e não entra na lista de personagens; cada pessoa com um nome só.
  s = trocar(s, ', incluindo quem conta.', ', sem quem conta (o founder é o "eu" e não entra na lista), cada pessoa com um nome só do começo ao fim.');
  // T3: as palavras do gancho e da lâmina 1 entram na lista, a palavra comum vem antes da definição e a explicação não fica na capa.
  s = trocar(
    s,
    "(o nome do documento, do procedimento, do indicador), cada uma com a explicação em palavras de quem lê; o termo que sustenta o post ganha lâmina para dizer o que é e o que acontece se ninguém olhar.",
    "(o nome do documento, do procedimento, do indicador), incluindo toda palavra do gancho e da lâmina 1, cada uma com a explicação em palavras de quem lê; antes de definir, procure a palavra comum que diz o mesmo e use-a no lugar; o termo que não tem palavra comum e sustenta o post ganha uma frase própria na lâmina 2 (nunca na capa) para dizer o que é e o que acontece se ninguém olhar; no cartão único o cartão é a capa: nenhum termo do ramo nele, nem explicado, só palavras comuns (a explicação na legenda vale só para o termo que fica na legenda).",
  );
  // T2: o gancho bom usa as palavras do leitor, tem a cena inteira, só afirma o que as fontes contam e o post entrega o que ele promete.
  s = trocar(
    s,
    "   - é dito como gente diz em voz alta, sem jargão, sigla ou nome de sistema, mesmo quando o público é técnico;",
    "   - é dito como gente diz em voz alta, sem jargão, sigla ou nome de sistema, mesmo quando o público é técnico;\n   - usa as palavras do leitor da marca e a cena inteira (quem, o quê e onde), nunca uma cena pela metade;\n   - só afirma o que as fontes contam: nenhum desfecho, tempo, número ou detalhe que elas não tragam; o que ele promete, o post entrega;",
  );
  // T2, T3, T5: as regras do item 15 (gancho direto e papel) são as novas.
  s = trocar(s, REGRA_DO_GANCHO_DIRETO, REGRA_DO_GANCHO_DIRETO_R19);
  s = trocar(s, REGRA_DO_PAPEL, REGRA_DO_PAPEL_R19);
  return s;
}

// ---------- As formas (T5) ----------

const ABERTURA_REPETIDA = "numa série de lâminas curtas que repetem a mesma abertura ('Medo de...', 'Eu morreria por você / Ok, mas...'), uma ideia por lâmina, imagem em todas";
const ABERTURA_NOVA = "numa série de lâminas, uma emoção por lâmina, cada uma em frase completa e ligada à anterior (sem repetir a mesma abertura curta de lâmina em lâmina), imagem em todas";

/** A estrutura da forma: a emoção em série deixa de repetir a mesma abertura curta em cada lâmina; as outras formas ficam como estão. */
export function estruturaDaForma(f: { id: string; estrutura: string }, liga: boolean = notasR19Ligada()): string {
  return liga && f.id === "emocao_em_serie" ? trocar(f.estrutura, ABERTURA_REPETIDA, ABERTURA_NOVA) : f.estrutura;
}

/** O que a arte lê do texto da emoção em série (o contrato com a Vitral não muda: continua "cena" em todas). */
export const ARTE_DA_EMOCAO_REPETIDA = 'a mesma abertura em cada lâmina, uma ideia por lâmina, "cena" em todas';
export const ARTE_DA_EMOCAO_NOVA = 'uma emoção por lâmina, em frase completa e ligada à anterior, "cena" em todas';

// ---------- O pedido ao escritor (T1 e T3) ----------

/** A linha da dor no pedido do post: com a chave, sentimento contado por quem narra, sem aspas e sem mandar "dizer como a pessoa diria". */
export function linhaDaDor(dor: { pensa?: string; perde?: string }, onde: string, liga: boolean = notasR19Ligada()): string | null {
  if (!dor.pensa && !dor.perde) return null;
  if (!liga) return `- a dor por dentro, numa ${onde}, do leitor ou do personagem (nunca da marca), dita como a pessoa diria e com o que ela perde, sem frase de empatia solta: ${[dor.pensa && `o que pensa: "${dor.pensa}"`, dor.perde && `o que perde: ${dor.perde}`].filter(Boolean).join("; ")}`;
  // Onda 5B: só o que as fontes trazem; sentimento ou pensamento que elas não trazem sai (o founder pode dizer o que ele mesmo sentiu, se a memória traz).
  return `- a dor por dentro, numa ${onde}, do leitor ou do personagem (nunca da marca), contada por quem narra, sem aspas, só com o que as fontes trazem (sentimento ou pensamento que elas não trazem sai; o founder pode dizer o que ele mesmo sentiu, se a memória traz) e com o que ela perde, sem frase de empatia solta: ${[dor.pensa && `o que sentiu: ${dor.pensa}`, dor.perde && `o que perde: ${dor.perde}`].filter(Boolean).join("; ")}`;
}

/** A linha dos termos no pedido do post. */
export const rotuloDosTermos = (liga: boolean = notasR19Ligada()): string =>
  liga
    ? "termos que alguém de fora pode não conhecer (troque pela palavra comum; se não houver, explique em frase própria na lâmina 2, nunca na capa; no cartão único o cartão é a capa e não leva termo do ramo, nem explicado; a explicação só vale para o termo que fica na legenda)"
    : "termos que alguém de fora pode não conhecer, explicados na primeira vez que aparecem, com estas palavras ou parecidas";

/** A linha dos personagens no pedido do post: com a chave, quem age além de quem conta (o founder é o "eu"), cada um com um nome só até o fim. */
export function linhaDosPersonagens(personagens: readonly { quem: string; papel: string }[], liga: boolean = notasR19Ligada()): string | null {
  if (!personagens.length) return null;
  const lista = personagens.map((x) => (x.quem === x.papel ? x.papel : `${x.quem} (${x.papel})`)).join("; ");
  return liga
    ? `- quem age na história além de quem conta (o founder é o "eu"): cada pessoa entra uma vez, pelo nome ou pelo papel como a fonte traz, e fica com o mesmo nome até o fim: ${lista}`
    : `- quem age na história, sempre pelo papel (o nome, quando há, vem junto do papel na primeira vez): ${lista}`;
}
