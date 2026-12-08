// Rodada 18 (Prisma, Fase 2, parte 1): a calibração do avaliador. A medição da Fase 1 mostrou que o portão texto_confuso (K1 ou K2
// dizendo não, com a frase citada) e as perguntas K1, K2, K4, K5 e H11 dizem "não" em quase toda peça, inclusive nas que o Bruno
// aprova; o portão voz_ia abre em 12 de 15. Aqui ficam as regras do portão como funções puras (para medir cada uma no gabarito sem
// chamar o modelo de novo) e a redação das perguntas por princípio ("só é não o que impede de entender"), que o script
// scripts/r18-calibrar-avaliador.ts mede no gabarito do Bruno antes de qualquer coisa entrar no ar.
import { citacoesNoPost, type Resposta } from "./perguntas";

/** As respostas de um post para as perguntas medidas: a resposta e o motivo de cada uma (pergunta sem resposta não está no mapa). */
export interface RespostasDoPost {
  r: Record<string, Resposta | undefined>;
  motivo: Record<string, string | undefined>;
}

/**
 * A calibração do portão texto_confuso (a regra "quatro_de_cinco") está ligada? Chave AVALIADOR_CALIBRADO=1. Desligada, o avaliador é o
 * de sempre; ligada, só a regra que lê as respostas muda (a chamada ao modelo é a mesma, byte a byte). Só vai ao ar depois da banca cega.
 */
export const avaliadorCalibrado = (): boolean => process.env.AVALIADOR_CALIBRADO === "1";

/** As perguntas que a calibração mede (as da Fase 1: o que decide os dois portões e o que a cirurgia usa como gatilho). */
export const PERGUNTAS_MEDIDAS = ["K1", "K2", "K4", "K5", "H11", "V1", "V3", "V5"] as const;
export type PerguntaMedida = (typeof PERGUNTAS_MEDIDAS)[number];
/** Nestas o "sim" é o defeito (cara de IA). */
export const RUIM_SE_SIM_MEDIDAS: ReadonlySet<string> = new Set(["V1", "V5"]);

/** Minúsculas, sem acento e só letras e números: duas citações são a mesma frase quando só mudam as aspas ou a pontuação. */
const corrido = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** As frases citadas nos motivos que existem no texto do post (3 palavras ou mais), cada frase uma vez só. */
export function citacoesDistintas(motivos: readonly (string | undefined)[], texto: string): string[] {
  const vistas = new Map<string, string>();
  for (const m of motivos) for (const c of citacoesNoPost(m ?? "", texto)) if (!vistas.has(corrido(c))) vistas.set(corrido(c), c);
  return [...vistas.values()];
}

const nao = (x: RespostasDoPost, id: string) => x.r[id] === "nao";
const citadas = (x: RespostasDoPost, id: string, texto: string) => citacoesNoPost(x.motivo[id] ?? "", texto).length > 0;

// ---------- texto_confuso ----------

/**
 * As regras do portão texto_confuso medidas no gabarito. Todas só leem as respostas e o texto.
 * - producao: a de hoje (perguntas.ts, notasDasRespostas): K1 ou K2 diz não e cita uma frase que está no post.
 * - duas_citacoes: o limiar de citação sobe: K1 e K2 juntas precisam citar duas frases diferentes do post.
 * - k1_e_k2: o leitor se perde e o post ainda segue mais de um fio: as duas dizem não, cada uma com a sua frase.
 * - dois_de_cinco a cinco_de_cinco: o limiar de sinais. O texto confuso deixa de ser "uma pergunta disse não" e vira "quantos dos cinco
 *   sinais (K1, K2, K4, K5, H11) dizem não, cada um com uma frase citada": o portão só abre a partir de 2, 3, 4 ou 5.
 */
export const REGRAS_TEXTO_CONFUSO = ["producao", "duas_citacoes", "k1_e_k2", "dois_de_cinco", "tres_de_cinco", "quatro_de_cinco", "cinco_de_cinco"] as const;
export type RegraTextoConfuso = (typeof REGRAS_TEXTO_CONFUSO)[number];

/** Quantos dos cinco sinais de texto confuso dizem não, cada um com uma frase citada que está no post. */
export function sinaisDeTextoConfuso(x: RespostasDoPost, texto: string): number {
  return ["K1", "K2", "K4", "K5", "H11"].filter((id) => nao(x, id) && citadas(x, id, texto)).length;
}
const LIMIAR_DE_SINAIS = { dois_de_cinco: 2, tres_de_cinco: 3, quatro_de_cinco: 4, cinco_de_cinco: 5 } as const;

export function abreTextoConfuso(regra: RegraTextoConfuso, x: RespostasDoPost, texto: string): boolean {
  switch (regra) {
    case "producao":
      return ["K1", "K2"].some((id) => nao(x, id) && citadas(x, id, texto));
    case "duas_citacoes":
      return citacoesDistintas(["K1", "K2"].filter((id) => nao(x, id)).map((id) => x.motivo[id]), texto).length >= 2;
    case "k1_e_k2":
      return ["K1", "K2"].every((id) => nao(x, id) && citadas(x, id, texto));
    case "dois_de_cinco":
    case "tres_de_cinco":
    case "quatro_de_cinco":
    case "cinco_de_cinco":
      return sinaisDeTextoConfuso(x, texto) >= LIMIAR_DE_SINAIS[regra];
  }
}

// ---------- voz_ia ----------

/**
 * As regras do portão voz_ia. A de hoje exige V1 e V5 dizendo sim e uma frase citada que está no post.
 * - duas_citacoes: V1 e V5 precisam, juntas, citar duas frases diferentes (uma marca só é tique, duas é voz de IA).
 */
export const REGRAS_VOZ_IA = ["producao", "duas_citacoes"] as const;
export type RegraVozIa = (typeof REGRAS_VOZ_IA)[number];

export function abreVozIa(regra: RegraVozIa, x: RespostasDoPost, texto: string): boolean {
  if (x.r.V1 !== "sim" || x.r.V5 !== "sim") return false;
  const motivos = [...new Set([x.motivo.V1?.trim() ?? "", x.motivo.V5?.trim() ?? ""].filter(Boolean))];
  const citacoes = citacoesDistintas(motivos, texto);
  return regra === "producao" ? citacoesNoPost(motivos.join(" "), texto).length > 0 : citacoes.length >= 2;
}

// ---------- A redação das perguntas ----------

/**
 * As cinco perguntas de clareza com a redação por princípio: "só é não o que impede de entender". A de hoje conta como não
 * qualquer deslize da lista (a pessoa apresentada uma lâmina depois, o termo explicado na frase de baixo), e por isso diz não
 * em quase todo post. Aqui o não fica para a dúvida que o resto do post não resolve; o que só poderia estar melhor é sim. Nada
 * aqui é de um caso, de um nicho ou de uma frase das notas do Bruno.
 */
export const TEXTO_CALIBRADO: Readonly<Record<string, string>> = {
  K1: 'Quem nunca ouviu falar da marca, lendo só as lâminas (ou as falas), consegue entender o que aconteceu, com quem e por quê? Só responda nao quando fica uma dúvida que o resto do post não resolve: a pessoa age sem ser apresentada em lâmina nenhuma, quem conta ("eu") nunca diz quem é, o número nunca diz o que mede, a palavra do ramo nunca é explicada, a metáfora toma o lugar do fato ou a frase só se entende com a legenda. O que o post mesmo resolve logo depois (a pessoa apresentada na lâmina seguinte, o termo explicado na frase de baixo) e o que só poderia estar melhor mas se entende é sim.',
  K2: "O post segue um fio só (uma história ou situação, uma causa e a mesma voz)? Só responda nao quando o leitor não consegue dizer de que história o post trata: duas causas que disputam o fio sem dizer qual foi, um segundo caso ou personagem inteiro, ou quem conta que troca no meio sem aviso. Um detalhe a mais, um conselho que a história preparou ou uma segunda frase sobre a mesma causa contam como sim.",
  K4: 'Lida em voz alta, dá para seguir de uma lâmina (ou fala) à outra? Só responda nao quando o leitor perde o fio: a lâmina muda de assunto ou de pessoa sem ponte, volta no tempo, pula um passo sem o qual não se entende o que veio depois, ou só repete a anterior. Ligação que poderia ser mais suave (faltou um "aí", o sujeito não foi repetido) mas que se acompanha é sim. (não sei, se a peça tem uma lâmina só)',
  K5: 'Dá para saber quem fez o quê? Só responda nao quando o leitor fica sem saber quem age (quem pediu, quem mandou, quem decidiu) ou confunde duas pessoas: o "eu" que nunca é situado, o nome próprio que age sem que se diga quem é, "ele" ou "ela" sem referente. Quem é dito logo depois, ou mostrado pela cena, é sim.',
  H11: "A história conta até o fim? Só responda nao quando falta o que o leitor precisa para entender por que aconteceu ou o que fazer: a causa não aparece, são duas causas misturadas sem dizer qual foi, a virada não aparece ou a dúvida que o post abriu fica sem resposta. Causa dita em poucas palavras, mesmo que pudesse ser mais viva, é sim.",
};

/** A frase da rubrica que manda responder não na dúvida, e a que a substitui nas cinco perguntas de clareza. */
export const DUVIDA_DE_HOJE = 'Na dúvida entre sim e não, pense no que o Bruno diria rolando o feed: ele é duro, e "mais ou menos" é "nao".';
export const DUVIDA_CALIBRADA = `${DUVIDA_DE_HOJE} Exceção: nas perguntas K1, K2, K4, K5 e H11, na dúvida a resposta é "sim": só o que impede de entender é "nao" (a pergunta diz o que conta).`;

export const VARIANTES = ["hoje", "impede"] as const;
export type Variante = (typeof VARIANTES)[number];

// ---------- A clareza em três níveis (experimento de 07/10, pedido do Bruno) ----------

/**
 * Os cinco sinais de clareza respondidos em três níveis em vez de sim ou não: "ok" (o defeito não aparece), "melhora" (aparece, mas o leitor
 * entende do mesmo jeito: poderia estar melhor) e "impede" (o leitor fica sem entender e nada no resto do post resolve). A de sim ou não
 * junta os dois últimos em "não" e por isso diz não em quase todo post; o corte "só impede" (variante 'impede' da calibração) mata a
 * sensibilidade. Os três níveis deixam o limiar para depois: o gabarito escolhe.
 */
export const SINAIS_DE_CLAREZA = ["K1", "K2", "K4", "K5", "H11"] as const;
export type SinalDeClareza = (typeof SINAIS_DE_CLAREZA)[number];
export type NivelDeClareza = "ok" | "melhora" | "impede" | "nao_sei";
export type NiveisDoPost = Record<SinalDeClareza, NivelDeClareza | undefined>;

const PESO_DO_NIVEL: Record<NivelDeClareza, number> = { ok: 0, melhora: 1, impede: 2, nao_sei: 0 };

/** A pontuação de clareza de um post: de 0 (tudo ok) a 10 (os cinco sinais impedem de entender). */
export function pontosDeClareza(n: NiveisDoPost): number {
  return SINAIS_DE_CLAREZA.reduce((s, id) => s + PESO_DO_NIVEL[n[id] ?? "ok"], 0);
}

/**
 * As regras do portão texto_confuso sobre os níveis (todas fixadas antes de olhar o treino):
 * - impede_1, impede_2, impede_3: quantos sinais dizem "impede" (1, 2 ou 3 ou mais);
 * - pontos_3 a pontos_8: a pontuação (ok 0, melhora 1, impede 2) chega a 3, 4, 5, 6, 7 ou 8.
 */
export const REGRAS_POR_NIVEIS = ["impede_1", "impede_2", "impede_3", "pontos_3", "pontos_4", "pontos_5", "pontos_6", "pontos_7", "pontos_8"] as const;
export type RegraPorNiveis = (typeof REGRAS_POR_NIVEIS)[number];

export function abrePorNiveis(regra: RegraPorNiveis, n: NiveisDoPost): boolean {
  const impedem = SINAIS_DE_CLAREZA.filter((id) => n[id] === "impede").length;
  switch (regra) {
    case "impede_1":
      return impedem >= 1;
    case "impede_2":
      return impedem >= 2;
    case "impede_3":
      return impedem >= 3;
    default:
      return pontosDeClareza(n) >= Number(regra.slice("pontos_".length));
  }
}

/** Uma regra do portão medida no treino: o acerto balanceado e a fração dos aprovados que ela segura (0 a 1). */
export interface RegraMedida {
  regra: string;
  acerto: number;
  seguraAprovados: number;
}

/**
 * A regra de escolha do pré-registro (a mesma de 07/10): a de maior acerto balanceado no treino; se outras ficam a até 0,05 dela,
 * vence a que segura menos aprovados; empate: a de maior acerto; empate: a que vem antes na lista. Só o treino entra aqui.
 */
export function escolherRegra(medidas: readonly RegraMedida[], folga = 0.05): string | null {
  const validas = medidas.filter((m) => Number.isFinite(m.acerto));
  if (!validas.length) return null;
  const topo = Math.max(...validas.map((m) => m.acerto));
  const proximas = validas.filter((m) => m.acerto >= topo - folga - 1e-9);
  const ordem = [...proximas].sort((a, b) => a.seguraAprovados - b.seguraAprovados || b.acerto - a.acerto || medidas.indexOf(a) - medidas.indexOf(b));
  return ordem[0].regra;
}
