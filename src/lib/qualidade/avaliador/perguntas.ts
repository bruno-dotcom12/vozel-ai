// Rodada 15C (Fase 2): as regras "modelo" da constituição v1 (data/referencias-bruno/03-constituicao-do-gosto-v1.md),
// só as que julgam o post (as do radar, R1 a R6, ficam de fora), em perguntas de sim, não ou não sei, agrupadas pelos
// critérios da régua. As regras de código ficam no objetivo (objetivo.ts) e no portão (medidas.ts). A nota de um
// critério é a média das respostas dele (sim 1, não 0, não sei meio); a pergunta "ruim_se_sim" conta ao contrário.
// Rodada 16 (Fase 1): as perguntas da constituição v2 (03-constituicao-do-gosto-v2.md, notas de 06/10): H11 (história
// até o fim), H12 (o humor ri do cliente, com portão por citação) e U7 (a chamada convida para o que a marca vende).
// Rodada 16 (amostra v2, notas do Bruno de 06/10): K4 (cada lâmina continua a anterior, sem salto) e K5 (quem age está
// dito pelo papel antes de agir, sem "eu" na frente). Âncora: data/qualidade/r16/amostra/leitura-fluidez-papel.json.
import type { FormaAprovada } from "@/lib/render/formas";
import { PESOS, type Criterio, type Portao } from "./tipos";
import { notasR19Ligada } from "@/lib/motor/notas-r19";

export type Resposta = "sim" | "nao" | "nao_sei";

export interface Pergunta {
  id: string;
  /** A regra da constituição v1 de onde ela vem. */
  regra: string;
  criterio: Criterio;
  texto: string;
  /** A resposta "sim" é a ruim (cara de IA, humor contra o cliente). */
  ruim_se_sim?: true;
}

export const PERGUNTAS: readonly Pergunta[] = [
  // Gancho (25)
  { id: "G2", regra: "G2", criterio: "gancho", texto: "A primeira tela cria tensão ou provoca, em vez de ser título, slogan, clichê ou abstração?" },
  { id: "G5", regra: "G5", criterio: "gancho", texto: "A primeira tela segura a curiosidade e só se resolve deslizando (não entrega a causa nem o final)?" },
  { id: "G6", regra: "G6", criterio: "gancho", texto: "Quem não conhece a marca entende de primeira e sente na pele a dor, o medo ou o desejo?" },
  { id: "G4", regra: "G4", criterio: "gancho", texto: "A frase mais forte abre como gancho ou fecha uma história como lição (não fica solta, enterrada no meio nem só na legenda)?" },
  // Mandaria para alguém (20)
  { id: "C1", regra: "U2", criterio: "compartilhavel", texto: "Dá para pensar numa pessoa específica para quem o leitor mandaria este post (o amigo que vive isso, o sócio, o casal)?" },
  { id: "C2", regra: "G6 e cena do grupo", criterio: "compartilhavel", texto: "Um grupo específico do público da marca (o cargo, a fase, a situação) se reconhece numa cena que todos ali já viveram?" },
  { id: "C3", regra: "H9", criterio: "compartilhavel", texto: "Tem emoção ou humor forte o bastante para alguém querer mostrar a outra pessoa?" },
  // Rodada 16 (texto claro; guia-escrita-humana.md, P5): a dor dita por dentro, que o Bruno chamou de "validação de dor".
  { id: "K3", regra: "P5 (texto claro)", criterio: "compartilhavel", texto: "O post diz a dor por dentro: o que a pessoa sente ou pensa naquela hora, com as palavras dela, e o que ela perde, e quem conta mostra que conhece essa dor (já viu, já viveu)? Conta como não: só nomear o problema, dizer o sentimento como rótulo ou pôr uma frase de empatia solta." },
  // Salvaria (15)
  { id: "U1", regra: "U1", criterio: "utilidade", texto: "O post entrega algo concreto para guardar e usar depois (lista, passos, a conta, a frase pronta)?" },
  { id: "U6", regra: "U5 e U6", criterio: "utilidade", texto: "Se ensina em passos, cada passo entrega algo que a pessoa copia e usa hoje (a frase, o número, o lugar, o nome), com a imagem daquilo, e não um conselho abstrato? (não sei, se o post não ensina em passos)" },
  { id: "H5", regra: "H5", criterio: "utilidade", texto: "É conteúdo para quem segue, e não anúncio ou folheto do produto?" },
  // História (15)
  { id: "H1", regra: "H1", criterio: "historia", texto: "Há um caso concreto (uma pessoa, uma cena, um número) em vez de argumento abstrato?" },
  { id: "H2", regra: "H2", criterio: "historia", texto: "Há conflito e virada (algo dá errado e muda)?" },
  { id: "H4", regra: "H4", criterio: "historia", texto: "Cada lâmina puxa a seguinte e a história fecha, sem frase solta ou sem sentido?" },
  { id: "H11", regra: "H11", criterio: "historia", texto: "A história conta até o fim, nas lâminas e não só na legenda: explica por que aconteceu (a causa) de um jeito que o leitor entende o mecanismo, com uma causa clara e não duas misturadas sem dizer qual foi, mostra a virada e o que o leitor faz, sem deixar sem resposta a dúvida que ela mesma abriu? E a lâmina que explica a causa, lida em voz alta, soa como gente falando, curta, e não como explicação de manual, longa e chata de ler (conta como não)?" },
  { id: "H10", regra: "H10", criterio: "historia", texto: "A história é contada em poucas frases, uma ideia por lâmina, sem parágrafo?" },
  // Rodada 16 (texto claro; guia-escrita-humana.md, P1 e P4): o Bruno reprovou 5 de 8 textos por "confuso" (06/10).
  { id: "K1", regra: "P4 (texto claro)", criterio: "historia", texto: "Quem nunca ouviu falar da marca, lendo só as lâminas (ou as falas), entende de primeira o que aconteceu, com quem e por quê? Conta como não: a pessoa aparece como \"ele\" ou \"ela\" antes de ser apresentada, quem conta (\"eu\") nunca diz quem é, número sem dizer o que mede, palavra do ramo sem explicação na primeira vez em que aparece, metáfora no lugar do fato ou frase que só se entende com a legenda." },
  { id: "K2", regra: "P1 (texto claro)", criterio: "historia", texto: "O post segue um fio só: uma história ou situação, uma causa e a mesma voz do começo ao fim? Conta como não: duas causas para o mesmo problema, um segundo caso ou personagem, um conselho que a história não preparou, quem conta trocando no meio ou o mesmo resultado com dois números." },
  // Rodada 16 (amostra v2): «as frases não estão se coligando», «falta fluidez entre as lâminas» e «não ficou claro
  // quem pediu» (notas do Bruno, 06/10). Decisão dele: narração pelo papel, sem "eu" na frente; nome só junto do papel.
  { id: "K4", regra: "fluidez (amostra v2)", criterio: "historia", texto: "Lida em voz alta, cada lâmina (ou fala) continua a anterior, sem salto? O sujeito é retomado ou fica claro, a ligação é a de quem conta a um amigo (\"aí\", \"só que\", \"foi quando\", \"mas\") ou está na ordem dos fatos, e cada lâmina traz uma ação nova. Conta como não: a lâmina muda de assunto ou de pessoa sem ponte, volta no tempo, repete com outras palavras o que a anterior já disse, conta a causa e depois a descoberta dela, ou deixa sem dizer o que aconteceu entre duas lâminas (o leitor pula de um fato a outro sem saber como chegou ali). (não sei, se a peça tem uma lâmina só)" },
  { id: "K5", regra: "narração pelo papel (amostra v2)", criterio: "historia", texto: "Toda pessoa que age no texto (quem conta, o cliente, alguém da história) aparece pelo papel antes ou junto da primeira ação, de modo que o leitor sabe quem fez o quê? O papel é o que a pessoa é na história (quem vende, quem atende, quem compra, quem cuida, de quem é aquilo de que se fala), dito com palavras ou mostrado pela cena. Conta como não: a frase de ação abre com \"eu\" (dito ou só no verbo) sem que o texto tenha dito quem conta; um nome próprio age antes de dizer quem é (o nome vem junto do papel); \"ele\", \"ela\" ou \"o dono\" sem saber de quem; o leitor fica sem saber quem pediu, quem mandou ou quem decidiu; o termo do ramo que a pessoa usa só é explicado longe dela." },
  { id: "H7", regra: "H7", criterio: "historia", texto: "O assunto fala com o cliente da marca e leva naturalmente ao que ela vende?" },
  { id: "H8", regra: "H8", criterio: "historia", texto: "Está livre de risco ético (caso de paciente identificável, promessa de resultado, fato errado)?" },
  { id: "H12", regra: "H12", criterio: "historia", texto: "Lido pelo cliente que a marca quer atrair, a piada lhe atribui um defeito de caráter (fingido, ignorante, preguiçoso, ridículo), mesmo em tom de carinho ou de 'todo mundo já passou por isso', em vez de rir da situação, do sistema ou de um terceiro? Conta como sim a piada em que o próprio leitor ('você') engana, se faz de esperto ou faz papel de bobo. Conta como não mostrar com carinho uma dificuldade que o grupo vive (a vergonha, o medo, adiar, não saber por onde começar): é a cena do grupo, com o post do lado do leitor. Sem humor no post, a resposta é não. Se sim, cite no motivo, entre aspas, a frase do post que ri do cliente.", ruim_se_sim: true },
  { id: "F5", regra: "F5", criterio: "historia", texto: "O formato cabe no conteúdo (história pede carrossel; frase de impacto pede imagem única)?" },
  // Imagem e design (15)
  { id: "I1", regra: "I1", criterio: "imagem", texto: "As imagens mostram a cena, a pessoa ou o objeto do texto da lâmina em que estão, e não o assunto genérico?" },
  { id: "I2", regra: "I2", criterio: "imagem", texto: "As imagens parecem reais, sem cara de IA nem de banco de imagem?" },
  { id: "I5", regra: "I5", criterio: "imagem", texto: "A capa tem foto atrás do gancho e a maioria das lâminas tem imagem (só texto apenas onde faz sentido)?" },
  { id: "D3", regra: "D3", criterio: "imagem", texto: "Há grifo ou destaque na palavra ou no número que mais importa?" },
  { id: "D8", regra: "D7 e D8", criterio: "imagem", texto: "A letra é grande, a fonte tem personalidade (nunca simples demais) e se lê fácil, a mesma família do começo ao fim e uma frase nunca em duas fontes, com contraste bom e sem transparência que apague texto ou foto?" },
  { id: "D9", regra: "D9", criterio: "imagem", texto: "A composição tem cara de perfil grande (foto atrás do texto com frase de impacto, ou imagens com uma frase só), e não de modelo genérico?" },
  // Voz (5)
  { id: "V1", regra: "V1", criterio: "voz", texto: "O texto tem cara de IA (frases montadas, ritmo de redação, palavras que ninguém fala, tique de escrita)? Se sim, cite no motivo, entre aspas, a frase do post que tem a marca.", ruim_se_sim: true },
  { id: "V2", regra: "V2", criterio: "voz", texto: "As palavras são as que um brasileiro comum fala, sem jargão do setor nem de consultor?" },
  { id: "V3", regra: "V3", criterio: "voz", texto: "Há fala de gente (diálogo, citação, exagero, ironia) ou alguém que estava lá, dito pelo papel, contando algo que só quem viu saberia?" },
  { id: "V5", regra: "V1 (as marcas de IA)", criterio: "voz", texto: "O texto se anuncia ('a história de...', 'eu mostro...') ou fala do próprio post ('no último slide', 'neste post'), usa rótulos de aula ('DICA 1', 'EVITE', 'O que acontece:') ou títulos que são o nome da parte da história ('Por que...', 'O que eu faço...', 'O que muda...'), troca a frase por pedaços sem verbo que o leitor tem de completar sozinho, ou explica tudo como relatório, sem deixar nada para o leitor completar? Se sim, cite no motivo, entre aspas, a frase do post que tem a marca.", ruim_se_sim: true },
  // Chamada (5)
  { id: "U4", regra: "U3 e U4", criterio: "chamada", texto: "O post termina com um convite humano que nasce da história (mandar para alguém, salvar, chamar no direct com um motivo), e não com pedido genérico ou solto?" },
  { id: "U7", regra: "U7", criterio: "chamada", texto: "A última lâmina convida para o que a marca vende (o produto, o serviço, a oferta), ligado à cena do post, e não só pergunta, pede comentário ou manda genericamente para o direct? Em nicho com conselho de classe que veda a captação (advocacia, saúde com conselho), conta como sim o convite para mandar o post a alguém nomeado, salvar para usar na situação ou entender como funciona; contratar ou agendar conta como não." },
];

// ---------- Perguntas pela forma do post (formas-aprovadas.json) ----------

/** Formas em série: cada lâmina é uma situação, um sentimento, um item ou um passo do mesmo fio, sem virada de história. */
export const FORMAS_EM_SERIE: readonly FormaAprovada[] = ["cena_do_grupo_meme", "emocao_em_serie", "lista_de_identificacao", "passo_a_passo_com_imagem"];
/** Formas em que a graça ou o impacto vêm de uma vez, na primeira tela: não se cobra curiosidade que só se resolve deslizando. */
export const FORMAS_DE_IMPACTO_NA_HORA: readonly FormaAprovada[] = ["cena_do_grupo_meme", "frase_sobre_foto"];
/**
 * Rodada 16 (prova de texto, decisão do Maestro): formas em que, numa imagem única, a peça é a própria cena (como os
 * memes aprovados pelo Bruno). Não há lâmina para a causa nem para o que fazer, então H11 não se responde; a chamada e o
 * humor seguem valendo.
 */
export const FORMAS_QUE_SAO_A_CENA: readonly FormaAprovada[] = ["cena_do_grupo_meme"];
/** Como a peça é desenhada: `imagemUnica` quando ela tem uma lâmina só. */
export interface OpcoesDaForma {
  imagemUnica?: boolean;
}

/** As perguntas que a forma (e o desenho da peça) não responde. */
export function perguntasForaDaForma(forma: FormaAprovada | null | undefined, op: OpcoesDaForma = {}): string[] {
  // Rodada 16 (amostra v2): numa lâmina só não há anterior para continuar; a K4 não se responde, com ou sem forma.
  const umaLamina = op.imagemUnica ? ["K4"] : [];
  if (!forma) return umaLamina;
  return [
    ...(FORMAS_DE_IMPACTO_NA_HORA.includes(forma) ? ["G4", "G5"] : []),
    ...(op.imagemUnica && FORMAS_QUE_SAO_A_CENA.includes(forma) ? ["H11", "K3"] : []),
    ...umaLamina,
  ];
}
/** Formas em que a abertura se repete de propósito em todas as lâminas. */
export const FORMAS_DE_ABERTURA_REPETIDA: readonly FormaAprovada[] = ["emocao_em_serie"];

/** As perguntas de história que, numa forma em série, perguntam pelo fio da série em vez da narrativa. */
const NA_SERIE: Record<string, string> = {
  H1: "A série mostra situações concretas que o grupo reconhece (a fala, a cena, o objeto, o passo), e não argumento abstrato?",
  H2: "Cada lâmina traz uma situação, um sentimento, um item ou um passo novo do mesmo fio, sem repetir a anterior?",
  H4: "A série segue um fio só do começo ao fim, e a última lâmina amarra (a lição, a graça final ou a chamada)?",
  H11: "Se a série abre uma dúvida (por que acontece, o que fazer), ela a responde até a última lâmina, sem deixar o leitor sem o porquê? (não sei, se a série não abre dúvida nenhuma)",
  K2: "Todas as lâminas mostram o mesmo grupo na mesma situação, com a mesma voz, e o testemunho (quando houver) é dessa situação, sem uma segunda causa nem um conselho que a série não preparou?",
  K4: "Cada lâmina segue o fio da série a partir da anterior (a mesma situação um passo adiante, um sentimento novo dela ou o item seguinte), sem pular para outro assunto, sem repetir o que a anterior já disse e sem que o leitor precise adivinhar a ligação? A abertura que se repete de propósito não conta como repetição. (não sei, se a peça tem uma lâmina só)",
};
const ABERTURA_REPETIDA = " Aqui a abertura que se repete de propósito em todas as lâminas é a forma do post, não tique: não conte como IA.";

/** As perguntas para a forma do post; sem forma, as de sempre. */
export function perguntasDaForma(forma: FormaAprovada | null | undefined, op: OpcoesDaForma = {}): readonly Pergunta[] {
  if (!forma) {
    const fora = new Set(perguntasForaDaForma(forma, op));
    return fora.size ? PERGUNTAS.filter((p) => !fora.has(p.id)) : PERGUNTAS;
  }
  const serie = FORMAS_EM_SERIE.includes(forma);
  const fora = new Set(perguntasForaDaForma(forma, op));
  // Rodada 19, Onda 5 (NOTAS_R19=1, T5): a emoção em série não repete mais a mesma abertura curta de propósito; a V1 volta a contá-la.
  const repetida = FORMAS_DE_ABERTURA_REPETIDA.includes(forma) && !notasR19Ligada();
  return PERGUNTAS.filter((p) => !fora.has(p.id)).map((p) => {
    if (serie && NA_SERIE[p.id]) return { ...p, regra: `${p.regra} (forma em série)`, texto: NA_SERIE[p.id] };
    if (repetida && p.id === "V1") return { ...p, texto: p.texto + ABERTURA_REPETIDA };
    return p;
  });
}

export interface RespostaModelo {
  id: string;
  r: Resposta;
  /** Uma frase: o que fez a resposta ser a ruim (vazio quando é a boa). */
  motivo: string;
}

const valor = (p: Pergunta, r: Resposta): number => (r === "nao_sei" ? 0.5 : (r === "sim") === !p.ruim_se_sim ? 1 : 0);
const ruim = (p: Pergunta, r: Resposta) => (p.ruim_se_sim ? r === "sim" : r === "nao");

/**
 * As notas de 0 a 10 por critério a partir das respostas (média; pergunta sem resposta conta como "não sei") e o
 * portão "voz_ia" quando o modelo vê cara de IA. O motivo de cada critério junta os das respostas ruins (até dois).
 */
/** O defeito que a K4 e a K5 apontam, dito antes do motivo no pedido da cirurgia para a lâmina citada. */
export const DEFEITO_CONFUSO: Readonly<Record<string, string>> = {
  K4: "A lâmina não continua a anterior (retome o sujeito, ligue com a fala de quem conta, uma ação por frase): ",
  K5: "Alguém age sem o papel dito (diga quem é pelo papel antes ou junto da ação, sem abrir a frase com \"eu\"): ",
};

/** Minúsculas, sem acento e só letras e números, para achar a citação no texto. */
const corrido = (t: string) => (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * As frases que o motivo cita (entre aspas de qualquer tipo, ou a lista entre parênteses, separada por vírgula), com 3
 * palavras ou mais e que existem no texto da peça. Sem o texto (peça só de imagem), vale a citação de 3 palavras ou mais.
 */
export function citacoesNoPost(motivo: string, texto?: string): string[] {
  const m = motivo ?? "";
  const entreAspas = [...m.matchAll(/[«"“'‘]([^«»"“”'‘’]{3,}?)[»"”'’]/g)].map((x) => x[1]);
  const entreParenteses = [...m.matchAll(/\(([^)]{3,})\)/g)].flatMap((x) => x[1].split(/[,;]/));
  const alvo = texto === undefined ? null : corrido(texto);
  return [...new Set([...entreAspas, ...entreParenteses].map((c) => c.trim()))].filter((c) => {
    const n = corrido(c);
    return n.split(" ").length >= 3 && (alvo === null || alvo.includes(n));
  });
}

/**
 * As notas de 0 a 10 por critério a partir das respostas e o portão "voz_ia". Rodada 15C (06/10, falso positivo na
 * amostra r15c): o portão só abre quando as duas perguntas de IA dizem sim (V1, cara de IA; V5, as marcas dela) e o
 * motivo cita a frase do post que tem a marca, conferida no texto da peça. Motivo genérico ou paráfrase não abrem: a
 * voz perde ponto, mas a peça não fica presa.
 */
export function notasDasRespostas(
  respostas: RespostaModelo[],
  forma?: FormaAprovada | null,
  textoDaPeca?: string,
  op: OpcoesDaForma = {},
  /** Rodada 17: as perguntas das regras ligadas (RM-...). Só tiram ponto; nenhuma abre portão (o portão olha só V1, V5, H12, K1 e K2, por id). */
  regrasDoMotor: readonly Pergunta[] = [],
  /**
   * Rodada 18 (calibração, docs/rodada-18/calibracao-avaliador.md): a regra do portão texto_confuso. "producao" é a de sempre (K1 ou K2
   * dizendo não, com a frase citada). "quatro_de_cinco" pede quatro dos cinco sinais de clareza (K1, K2, K4, K5, H11) dizendo não, cada
   * um com a frase citada: no gabarito do Bruno a de sempre abre em 91% dos aprovados e em 80% dos jogados fora; esta, em 18% e 41%.
   * A chamada ao modelo não muda: só a regra que lê as respostas.
   */
  regraTextoConfuso: "producao" | "quatro_de_cinco" = "producao",
): { notas: Record<Criterio, { nota: number; motivo: string }>; portao: Portao[] } {
  const por = new Map(respostas.map((r) => [r.id, r]));
  const notas = {} as Record<Criterio, { nota: number; motivo: string }>;
  const perguntas = perguntasDaForma(forma, op);
  for (const c of Object.keys(PESOS) as Criterio[]) {
    const ps = perguntas.filter((p) => p.criterio === c);
    const vs = ps.map((p) => valor(p, por.get(p.id)?.r ?? "nao_sei"));
    const motivos = ps.filter((p) => ruim(p, por.get(p.id)?.r ?? "nao_sei")).map((p) => por.get(p.id)?.motivo.trim()).filter((m): m is string => !!m);
    const media = (xs: number[]) => Math.round((xs.reduce((s, v) => s + v, 0) / xs.length) * 100) / 10;
    // Regras do motor: entram na média só com resposta (sim ou não; "não sei" e sem resposta ficam de fora) e a nota do
    // critério é a menor entre a de sempre e a com elas: a resposta boa nunca sobe a nota, a ruim a derruba.
    const rm = regrasDoMotor.filter((p) => p.criterio === c).map((p) => ({ p, r: por.get(p.id) })).filter((x) => x.r?.r === "sim" || x.r?.r === "nao");
    const nota = rm.length ? Math.min(media(vs), media([...vs, ...rm.map((x) => valor(x.p, x.r!.r))])) : media(vs);
    // O motivo da regra nova vem primeiro: é o que o motor acabou de aprender e a reescrita precisa ler.
    const motivosRM = rm.filter((x) => ruim(x.p, x.r!.r)).map((x) => x.r!.motivo.trim()).filter(Boolean);
    notas[c] = { nota, motivo: [...motivosRM, ...motivos].slice(0, 2).join(" ") };
  }
  const ia = ["V1", "V5"].map((id) => por.get(id));
  const juntas = ia.every((r) => r?.r === "sim");
  const motivo = [...new Set(ia.map((r) => r?.motivo.trim() ?? "").filter(Boolean))].join(" ");
  const portao: Portao[] = juntas && citacoesNoPost(motivo, textoDaPeca).length ? [{ regra: "voz_ia", motivo }] : [];
  // Rodada 16: o humor que ri do cliente da marca abre o portão do mesmo jeito, só com a frase do post citada.
  const humor = por.get("H12");
  if (humor?.r === "sim" && citacoesNoPost(humor.motivo, textoDaPeca).length) portao.push({ regra: "humor_contra_cliente", motivo: humor.motivo.trim() });
  // Rodada 16 (texto claro): K1 (não se entende) ou K2 (mais de um fio) com a frase do post citada abre o portão do
  // texto confuso; sem citação, a história só perde ponto. K4 (a lâmina salta da anterior) e K5 (alguém age sem o papel
  // dito) não abrem o portão (decisão do Bruno, 06/10, depois do juiz: o modelo travou a alimentação, o post que ele
  // escolheu como referência): só tiram ponto e orientam a cirurgia (motor/cirurgia.ts, pelas respostas). O bloqueio da
  // narração pelo papel fica com os portões em código (eu-na-frente, personagem-sem-papel, titulo-cortado).
  const sinaisDeClareza = (ids: string[]) => ids.map((id) => por.get(id)).filter((r): r is RespostaModelo => r?.r === "nao" && citacoesNoPost(r.motivo, textoDaPeca).length > 0);
  const confuso = regraTextoConfuso === "quatro_de_cinco" ? sinaisDeClareza(["K1", "K2", "K4", "K5", "H11"]) : sinaisDeClareza(["K1", "K2"]);
  if (confuso.length >= (regraTextoConfuso === "quatro_de_cinco" ? 4 : 1)) portao.push({ regra: "texto_confuso", motivo: confuso.map((r) => r.motivo.trim()).join(" ") });
  return { notas, portao };
}
