// Guardas do rascunho de resposta, sem rede e sem banco: nada de prometer preço, prazo ou resultado (nem viral), as
// regras de saúde e da OAB que já valem nos posts, os tiques de IA, o tamanho de uma resposta humana e o texto repetido.
// A frase que promete sai do rascunho; se não sobrar nada, não há rascunho e o founder escreve. E o modo de cada
// mensagem: crítica nunca vai no automático, o LinkedIn não tem automático (não há API de resposta), e o automático
// só existe depois da banca cega. A guarda de envio (limite por hora, espera variável, desfazer) é da Forja, em
// src/lib/caixa; respostaRepetida fica aqui para as duas pontas usarem a mesma comparação.
import { PROMESSAS_IMOVEIS, PROMESSAS_JURIDICAS, PROMESSAS_SAUDE, PROMESSAS_SEGUROS, tiquesDosTextos } from "@/lib/aprendizado/tiques";
import {
  AUTOMATICO_LIBERADO,
  CONFIANCA_MINIMA,
  MODOS_DEPOIS_DA_BANCA,
  MODOS_PADRAO,
  type ClasseMensagem,
  type ModoResposta,
  type ModosDaConta,
  type RedeCaixa,
  type TipoMensagem,
} from "./contrato";

export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Comentário cabe em duas ou três frases; DM pode ter um pouco mais. */
export const MAX_RASCUNHO: Record<TipoMensagem, number> = { comentario: 280, dm: 600 };
export const MAX_EMOJIS_RESPOSTA = 1;

/** Promessas que a resposta nunca faz, no texto já sem acento. O rótulo vai para o aviso. */
export const PROMESSAS_RESPOSTA: [RegExp, "preço" | "prazo" | "resultado"][] = [
  // Preço: valor, "custa", desconto e gratuidade.
  [/\br\$ ?\d|\b\d+([.,]\d+)? ?(reais|mil reais|conto)\b/, "preço"],
  [/\b(custa|custam|custaria|cobro|cobramos|investimento (e|de|fica)|valor (e|fica|sai)|preco (e|fica|sai|de)|sai por|fica por|por apenas|so \d)\b/, "preço"],
  [/\b(desconto|promocao|cupom|gratis|gratuit[oa]s?|de graca|sem custo|sem pagar)\b/, "preço"],
  [/\bparcel(a|as|o|amos|ado|amento)\b|\b\d+ ?x (de|sem juros)\b/, "preço"],
  // Prazo: quando fica pronto, quando responde, quando chega.
  [/\b(em|dentro de|ate|daqui a) (\d+|um|uma|dois|duas|tres|quatro|cinco|sete|dez|quinze|trinta|poucos|poucas|alguns|algumas) (minutos?|horas?|dias?( uteis)?|semanas?|mes|meses)\b/, "prazo"],
  [/\b(entrego|entregamos|entrega|fica pronto|fica pronta|chega|respondo|retorno|te mando|mando) (amanha|hoje|ate|na segunda|na sexta|essa semana|esta semana|ainda hoje)\b/, "prazo"],
  [/\b(ate|antes de|antes do) (amanha|sexta|segunda|o fim do mes|o fim da semana|o natal)\b/, "prazo"],
  // Resultado: garantia, certeza, número de ganho e viral.
  [/\bgarant(o|imos|ido|ida|idos|idas|ia|e)\b/, "resultado"],
  [/\b(100|cem) ?(%|por cento)(?![\p{L}\p{N}])/u, "resultado"],
  [/\b(com certeza|certeza que|pode ter certeza|sem duvida) (vai|voce vai|vai dar|funciona|resolve|da certo)\b/, "resultado"],
  [/\b(vai|vao|voce vai|voces vao|ira) (resolver|funcionar|ter resultado|ver resultado|dobrar|triplicar|vender mais|faturar|lucrar|emagrecer|melhorar|sumir|passar)\b/, "resultado"],
  [/\bresultados? (certos?|garantid[oa]s?|imediat[oa]s?|rapid[oa]s?)\b|\bsem risco\b|\bfunciona sempre\b|\bnunca falha\b/, "resultado"],
  [/\bviraliz\w*|\bviral\b|\bmilh(ao|oes) de (views|visualizacoes|seguidores)\b/, "resultado"],
];

/**
 * Em saúde, a resposta também não conta melhora de cliente nem diz quanto tempo o corpo leva (banca de 01/10: "Já tive
 * clientes que melhoraram da menopausa", "Três semanas é um tempo bom para o corpo começar a responder").
 */
export const PROMESSAS_SAUDE_RESPOSTA: RegExp[] = [
  /\b(clientes?|pacientes?|alunas?|alunos|mulheres|elas|eles|muita gente|muitas) (que )?[^.!?]{0,50}\b(melhor(ou|aram)|resolv(eu|eram)|sar(ou|aram)|ficaram (bem|melhores)|voltaram a dormir|pararam de sentir)\b/,
  /\btempo (bom|certo|suficiente|normal) (para|pra) o corpo\b|\bo corpo (ja )?(comeca|vai|costuma) (a )?responder\b|\bo resultado (vem|aparece|chega)\b/,
];

/** Abertura e fecho de atendimento automático: a pessoa percebe na hora que não foi o founder. */
export const TIQUES_RESPOSTA: [RegExp, string][] = [
  [/\b(muito )?obrigad[oa] (pelo|por) (seu|teu|o) (comentario|contato|feedback|mensagem)\b/, "agradecimento de atendimento"],
  [/\b(agradecemos|agradeco) (o|pelo|pela|seu|sua)\b/, "agradecimento de atendimento"],
  [/\bficamos (muito )?(felizes|contentes)\b|\bfico (muito )?feliz (em|que) (saber|voce)\b/, "frase pronta"],
  [/\b(estou|estamos|fico|ficamos) a (sua )?disposicao\b|\bqualquer duvida,? (estou|estamos|e so|me chama)\b/, "fecho de atendimento"],
  [/\bespero ter ajudado\b|\bespero que (isso )?(ajude|tenha ajudado)\b/, "fecho de atendimento"],
  [/\b(otima|excelente|boa) pergunta\b/, "frase pronta"],
  [/\bcomo (uma )?(ia|inteligencia artificial|assistente)\b|\bsou (um|uma) (ia|assistente|robo)\b/, "fala de robô"],
  // Banca de 01/10: "nada na minha memória fala de palestra", "a memória que tenho aqui", "não tenho base aqui".
  [/\b(minha|na|a) memoria\b|\bmemoria que tenho\b|\b(nao tenho|sem) base (aqui|para|pra)\b|\bno (meu )?sistema\b|\bmeus dados\b/, "fala de sistema"],
];

/** Palavra com gênero sobre quem escreve: sem saber o gênero do founder, a resposta não usa ("Obrigado", "Fiquei curioso"). */
const GENERO_DE_SI = /\bobrigad[oa]s?\b|\b(fiquei|fico|estou|to|ando) (muito |tao |super )?(curios|animad|emocionad|preocupad|honrad|grat|orgulhos|tocad|surpres)[oa]s?\b/;

const URL = /https?:\/\/\S+|www\.\S+\.\S+/gi;
const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu;
const EMOJI = /\p{Extended_Pictographic}/gu;
const TRAVESSAO = /\s*[—–]\s*/g;

const frasesDe = (t: string) => t.split(/(?<=[.!?])\s+/).map((f) => f.trim()).filter(Boolean);

export interface OpcoesGuarda {
  tipo: TipoMensagem;
  rede: RedeCaixa;
  saude?: boolean;
  juridico?: boolean;
  /** palavras_proibidas do estilo do founder: o rascunho não usa. */
  proibidas?: string[];
  /** Gênero do founder, quando a conta sabe: libera "obrigada", "fiquei curiosa". Sem ele, palavra com gênero é tique. */
  genero?: "feminino" | "masculino" | null;
  /** O texto é da própria founder (responderComFounder): palavra com gênero sobre si não é tique. */
  daFounder?: boolean;
  /** Seguros (Susep) e imóveis: as promessas desses nichos também saem. */
  seguros?: boolean;
  imobiliario?: boolean;
  /** A conta usa emoji (pela memória ou pelos posts). false: nenhum emoji na resposta. Ausente: no máximo um. */
  emoji?: boolean;
  /** Últimas respostas da conta: abrir igual a uma delas é tique (banca de elogios: 10 de 12 abriam com "que bom"). */
  recentes?: string[];
  /** Nome de quem escreveu: não conta na abertura ("Cláudia, que bom" abre com "que bom"). */
  autor?: string;
  /** Elogio: no máximo 2 frases e sem pergunta no fim (última volta da banca, 01/10). */
  elogio?: boolean;
}

/** Elogio curto por regra. */
export const MAX_FRASES_ELOGIO = 2;
/** Trecho que não pode repetir das últimas respostas da conta. */
export const PALAVRAS_TRECHO = 5;

/**
 * Um trecho de 5 palavras seguidas (sem caixa, acento e pontuação) que já está numa das últimas respostas: a repetição
 * que migrou da abertura para o meio ("falar do assunto sem drama já ajuda a abrir a conversa" em 3 respostas).
 */
export function trechoRepetido(texto: string, recentes: string[], tamanho = PALAVRAS_TRECHO): string | null {
  const palavras = normalizarResposta(texto).split(" ").filter(Boolean);
  if (palavras.length < tamanho) return null;
  const antigos = recentes.slice(0, 20).map((r) => ` ${normalizarResposta(r)} `);
  for (let i = 0; i + tamanho <= palavras.length; i++) {
    const trecho = palavras.slice(i, i + tamanho).join(" ");
    if (antigos.some((a) => a.includes(` ${trecho} `))) return trecho;
  }
  return null;
}

/** Quantas respostas recentes a abertura não pode repetir. */
export const ABERTURAS_RECENTES = 6;

/**
 * As duas primeiras palavras da resposta, sem o nome da pessoa, sem "oi"/"olá" e sem pontuação: "Cláudia, que bom ler
 * isso" e "Oi, Cláudia! Que bom" abrem com "que bom".
 */
export function aberturaDaResposta(texto: string, autor = ""): string {
  const nomes = new Set(semAcento(autor).split(/\s+/).filter((n) => n.length >= 2));
  const palavras = semAcento(texto).replace(/[\p{P}\p{S}]/gu, " ").split(/\s+/).filter(Boolean);
  const resto = palavras.filter((p, i) => !(i < 3 && (nomes.has(p) || p === "oi" || p === "ola")));
  return resto.slice(0, 2).join(" ");
}

/** A abertura repete a de uma das últimas respostas (o nome de cada pessoa não conta). Devolve a abertura ou null. */
export function aberturaRepetida(texto: string, recentes: string[], autor = ""): string | null {
  const abre = aberturaDaResposta(texto, autor);
  if (abre.split(" ").length < 2) return null;
  // Nas recentes, o nome da outra pessoa é desconhecido: tira a primeira palavra quando vem antes de vírgula ou "!".
  const daRecente = (r: string) => aberturaDaResposta(r.replace(/^\s*(oi|olá|ola)?[,!]?\s*\p{Lu}[\p{L}]+\s*[,!]\s*/iu, ""));
  return recentes.slice(0, ABERTURAS_RECENTES).some((r) => daRecente(r) === abre) ? abre : null;
}

export interface RascunhoGuardado {
  /** null: não sobrou resposta segura; o founder escreve. */
  texto: string | null;
  avisos: string[];
  /** A guarda mexeu no texto (frase tirada, travessão trocado, link tirado): vale conferir antes de aprovar. */
  mexeu: boolean;
  /** Sobrou tique de IA que a guarda não sabe consertar sozinha: só vai com aprovação. */
  tiques: string[];
}

/** O rótulo da promessa de uma frase, ou null. */
export function promessaDaFrase(frase: string, op: Pick<OpcoesGuarda, "saude" | "juridico" | "seguros" | "imobiliario"> = {}): string | null {
  const s = semAcento(frase);
  for (const [re, rotulo] of PROMESSAS_RESPOSTA) if (re.test(s)) return rotulo;
  const temFonte = /https?:\/\//.test(frase);
  if (op.saude) for (const [re, rotulo] of PROMESSAS_SAUDE) if (re.test(s) && !(rotulo === "evidência sem fonte" && temFonte)) return `saúde (${rotulo})`;
  if (op.saude && PROMESSAS_SAUDE_RESPOSTA.some((re) => re.test(s))) return "saúde (melhora ou prazo)";
  if (op.juridico) for (const [re, rotulo] of PROMESSAS_JURIDICAS) if (re.test(s)) return `OAB (${rotulo})`;
  if (op.seguros) for (const [re, rotulo] of PROMESSAS_SEGUROS) if (re.test(s)) return `Susep (${rotulo})`;
  if (op.imobiliario) for (const [re, rotulo] of PROMESSAS_IMOVEIS) if (re.test(s)) return `imóveis (${rotulo})`;
  return null;
}

const AVISO_PROMESSA: Record<string, string> = {
  preço: "Tirei uma frase que falava de preço ou de condição. Preço você combina na conversa, do seu jeito.",
  prazo: "Tirei uma frase que prometia prazo. Se quiser dar um prazo, escreva você.",
  resultado: "Tirei uma frase que prometia resultado. A resposta conta o que você faz, sem prometer.",
};

function avisoDaPromessa(rotulo: string): string {
  if (rotulo.startsWith("saúde")) return "Tirei uma frase que prometia resultado de saúde. Em saúde, fale de cuidado e da experiência, sem prometer.";
  if (rotulo.startsWith("OAB")) return "Tirei uma frase que prometia resultado de causa ou usava preço como atrativo, o que a OAB não permite.";
  if (rotulo.startsWith("Susep")) return "Tirei uma frase que prometia cobertura ou indenização garantida, o que as regras da Susep não permitem.";
  if (rotulo.startsWith("imóveis")) return "Tirei uma frase que prometia valorização ou rentabilidade do imóvel.";
  return AVISO_PROMESSA[rotulo] ?? AVISO_PROMESSA.resultado;
}

/** Corta no fim da última frase que cabe (sem deixar frase pela metade). */
function caber(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  let out = "";
  for (const f of frasesDe(texto)) {
    const prox = out ? `${out} ${f}` : f;
    if (prox.length > max) break;
    out = prox;
  }
  return out;
}

/**
 * Passa o rascunho pelas guardas. Ordem: limpeza mecânica (travessão, link, hashtag, emoji), frases que prometem
 * (saem), palavras proibidas do founder (a frase sai), tamanho, e por fim os tiques que só o founder resolve.
 */
export function guardarRascunho(bruto: string, op: OpcoesGuarda): RascunhoGuardado {
  const avisos = new Set<string>();
  let mexeu = false;
  let texto = (bruto ?? "").replace(/\r/g, "").trim();
  // Aspas em volta da resposta inteira (o modelo às vezes devolve citado).
  texto = texto.replace(/^["“]([\s\S]*)["”]$/, "$1").trim();

  // "Enfim," abrindo frase: a muleta do founder virou fecho de quase toda resposta na banca de 01/10 (28 de 30).
  const semMuleta = texto
    .replace(/(^|[.!?]\s+)(enfim|então|entao|bom|olha),\s+(\p{L})/giu, (_m, antes: string, _p: string, letra: string) => `${antes}${letra.toUpperCase()}`)
    // No meio da frase também ("contar, enfim, é isso"): banca de elogios de 01/10.
    .replace(/,\s*(enfim|então|entao),\s*/giu, ", ");
  // Só a palavra sai: não conta como mexida (não manda para aprovação por isso).
  texto = semMuleta;
  const semTravessao = texto.replace(TRAVESSAO, ", ").replace(/,\s*,/g, ",");
  if (semTravessao !== texto) { texto = semTravessao; mexeu = true; }
  if (URL.test(texto)) {
    texto = texto.replace(URL, "").replace(/\s{2,}/g, " ").trim();
    mexeu = true;
    avisos.add("Tirei um link da resposta. Se quiser mandar link, mande por DM.");
  }
  const semHashtag = texto.replace(HASHTAG, "$1").replace(/\s{2,}/g, " ").trim();
  if (semHashtag !== texto) { texto = semHashtag; mexeu = true; }
  let emojis = 0;
  const teto = op.emoji === false ? 0 : MAX_EMOJIS_RESPOSTA;
  const comEmoji = texto.replace(EMOJI, (e) => (++emojis > teto ? "" : e)).replace(/️(?!\S)/g, "").replace(/\s{2,}/g, " ").trim();
  if (comEmoji !== texto) { texto = comEmoji; mexeu = true; }

  const proibidas = (op.proibidas ?? []).map((p) => semAcento(p).trim()).filter((p) => p.length >= 3);
  const ficam: string[] = [];
  for (const frase of frasesDe(texto)) {
    const promessa = promessaDaFrase(frase, op);
    if (promessa) { avisos.add(avisoDaPromessa(promessa)); mexeu = true; continue; }
    const s = semAcento(frase);
    const proibida = proibidas.find((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(s));
    if (proibida) { avisos.add(`Tirei uma frase com "${proibida}", que você não usa.`); mexeu = true; continue; }
    ficam.push(frase);
  }
  texto = ficam.join(" ");

  const cabe = caber(texto, MAX_RASCUNHO[op.tipo]);
  if (cabe !== texto) { texto = cabe; mexeu = true; }
  if (op.elogio) {
    // Elogio curto: até 2 frases, sem a pergunta pronta do fim (só sai se sobrar frase).
    let fs = frasesDe(texto);
    while (fs.length > 1 && /\?\s*$/.test(fs[fs.length - 1])) fs = fs.slice(0, -1);
    if (fs.length > MAX_FRASES_ELOGIO) fs = fs.slice(0, MAX_FRASES_ELOGIO);
    const curto = fs.join(" ");
    if (curto !== texto) texto = curto;
  }

  const tiques: string[] = [];
  const s = semAcento(texto);
  for (const [re, rotulo] of TIQUES_RESPOSTA) if (re.test(s)) tiques.push(rotulo);
  if (!op.genero && !op.daFounder && GENERO_DE_SI.test(s)) tiques.push("palavra com gênero sobre você");
  const repetida = op.recentes?.length ? aberturaRepetida(texto, op.recentes, op.autor) : null;
  if (repetida) tiques.push(`abertura repetida ("${repetida}")`);
  const trecho = op.recentes?.length ? trechoRepetido(texto, op.recentes) : null;
  if (trecho) tiques.push(`trecho repetido ("${trecho}")`);
  for (const t of tiquesDosTextos([{ onde: "resposta", texto }])) if (!/emoji/.test(t.aviso)) tiques.push(t.aviso);
  if (tiques.length) avisos.add(`A resposta ainda soa pronta (${[...new Set(tiques)].slice(0, 2).join("; ")}). Ajuste antes de aprovar.`);

  const final = texto.replace(/\s{2,}/g, " ").trim();
  if (!final || final.replace(/[\p{P}\p{S}\s]/gu, "").length < 2) {
    avisos.add("Não sobrou uma resposta segura. Escreva a sua.");
    return { texto: null, avisos: [...avisos], mexeu: true, tiques: [...new Set(tiques)] };
  }
  return { texto: final, avisos: [...avisos], mexeu, tiques: [...new Set(tiques)] };
}

/** Texto para comparar respostas: sem caixa, acento, pontuação, emoji e espaço sobrando. */
export function normalizarResposta(t: string): string {
  return semAcento(t).replace(/[\p{P}\p{S}]/gu, " ").replace(/\s+/g, " ").trim();
}

/** Resposta igual ou quase igual (80% das palavras em comum) a uma das recentes da conta: não repete. */
export function respostaRepetida(texto: string, recentes: string[]): string | null {
  const a = normalizarResposta(texto);
  if (!a) return null;
  const pa = new Set(a.split(" "));
  for (const r of recentes) {
    const b = normalizarResposta(r);
    if (!b) continue;
    if (a === b) return r;
    const pb = new Set(b.split(" "));
    const comuns = [...pa].filter((p) => pb.has(p)).length;
    if (Math.min(pa.size, pb.size) >= 4 && comuns / Math.max(pa.size, pb.size) >= 0.8) return r;
  }
  return null;
}

export interface EntradaModo {
  classe: ClasseMensagem;
  rede: RedeCaixa;
  confianca: number;
  memoria_responde: boolean;
  /** O rascunho precisou de guarda ou tem tique: vai para aprovação. */
  rascunho_mexido: boolean;
  tem_rascunho: boolean;
  modos?: ModosDaConta;
  /** Só para teste: a constante AUTOMATICO_LIBERADO decide em produção. */
  liberado?: boolean;
}

/**
 * O modo final de uma mensagem. O founder escolhe por rede e por classe, mas algumas regras valem por cima: spam
 * nunca recebe resposta; crítica e possível cliente nunca vão sozinhos; o LinkedIn não tem automático; pergunta só vai
 * sozinha quando a memória responde; confiança baixa, rascunho mexido pela guarda ou sem rascunho, aprovar.
 */
export function modoDaMensagem(e: EntradaModo): ModoResposta {
  if (e.classe === "spam") return "nunca";
  const liberado = e.liberado ?? AUTOMATICO_LIBERADO;
  const base = liberado ? MODOS_DEPOIS_DA_BANCA : MODOS_PADRAO;
  const escolhido = e.modos?.[e.rede]?.[e.classe] ?? base[e.classe];
  if (escolhido === "nunca") return "nunca";
  if (escolhido !== "automatico") return "aprovar";
  if (!liberado) return "aprovar";
  if (e.classe === "critica" || e.classe === "possivel_cliente" || e.classe === "outro") return "aprovar";
  if (e.rede === "linkedin") return "aprovar";
  if (e.classe === "pergunta" && !e.memoria_responde) return "aprovar";
  if (e.confianca < CONFIANCA_MINIMA || e.rascunho_mexido || !e.tem_rascunho) return "aprovar";
  return "automatico";
}
