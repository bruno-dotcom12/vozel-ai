// Rodada 15C. Fase 3 (Maestro, depois da amostra): a cena saía sem rosto quando a conta não pedia gente. Antes do deploy
// (decisão do Bruno, 06/10, docs/rodada-15c/pedido-pessoas.md) a regra mudou: a cena pode ter gente com rosto natural,
// sempre anônima. A guarda em código (comGenteAnonima) tira da cena só quem existe de verdade: o founder (dele, só a
// foto real, que a arte do Vitral põe) e o cliente com nome na memória (rosto inventado em quem existe, nunca); esses
// viram "someone", sem rosto. Com "só objetos" na conta, ninguém de rosto. Texto legível sai sempre (a regra do escritor
// e, na regravação da amostra, o modelo rápido só nas cenas).
//
// Fronteira com o Vitral (combinada em 06/10): a Forja escreve a cena (escritor, REGRAS_DA_CENA, esta guarda); o Vitral
// decide a imagem (src/lib/imagem: plano, prompt, conferência e a foto real do founder).
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { temGenteDeFrente } from "@/lib/imagem/dna";
import { corpoEmClose, objetosComTexto } from "@/lib/imagem/direcao";
import { problemasDeCena } from "@/lib/imagem/cena";
import type { QuemAparece } from "./contrato";
import { NOMES_AMBIGUOS, NOMES_COMUNS } from "@/lib/qualidade/nomes";

/** Expressão de rosto e olhar (o que obriga o gerador a desenhar o rosto). */
const EXPRESSAO =
  /,?\s*\b(?:with (?:a|an) [\w-]+ (?:face|look|expression|smile)|(?:looking|staring|glancing) (?:at the camera|into the camera|uneasy|unsure|worried|confused|tired|hesitant|anxious|annoyed|frustrated|nervous|sad|happy|relieved|surprised)|(?:eyes|face) [\w ]+?(?=[,.])|eyes squinting|squinting|frowning|grimacing|smiling|laughing|crying|worried|hesitant|unsure(?: how to [\w ]+)?|confused|tired-looking)\b/gi;
/** O enquadramento que tira o rosto e passa na checagem da arte (temGenteDeFrente aceita "head out of frame"). */
const SEM_ROSTO = "Camera: from behind and slightly above, cropped below the shoulders, head out of frame.";

/** Gente na cena (sem contar "no one" nem a mão de alguém: "a woman's hands"). */
const PESSOA = /\b(?:man|men|woman|women|couple|person|people|someone|somebody|agent|customer|client|family|girl|boy|guy|lady|owner|teacher|student|patient|mother|father|friends?|team|colleagues?|coworkers?|employees?|worker|mechanic|analyst|adult|professional|kid|child|children|son|daughter|baby|parents?|tutor|trainer|coach|nurse|doctor|seller|cashier)\b/i;
/** O enquadramento que já tira o rosto. */
const JA_SEM_ROSTO = /head out of (?:the )?frame|below the shoulders|from behind|seen from behind|back to the camera|only (?:the |her |his |their )?hands/i;
/**
 * A cena mostra o rosto de alguém. Mais estrita que a da arte (temGenteDeFrente), que conta "a woman... hands on her
 * hips" como só as mãos.
 */
export function temRosto(cena: string): boolean {
  const t = cena.replace(/\b(?:no|without)\s+(?:one|people|person|persons|humans?)\b|\bnobody\b/gi, " ").replace(/\b(?:a|an|the)?\s*[\w-]+'s\s+(?:hands?|fingers?|arms?|forearms?)\b/gi, " hands ");
  return (PESSOA.test(t) && !JA_SEM_ROSTO.test(t)) || temGenteDeFrente(t) || corpoEmClose(t).length > 0;
}

/** A cena com gente de frente vira gente de costas, sem expressão; a cena sem gente de frente volta igual. */
export function cenaSemRosto(cena: string): string {
  const t = cena.replace(/\s+/g, " ").trim();
  if (!temRosto(t)) return t;
  const semExpressao = t.replace(EXPRESSAO, "").replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/,\s*\./g, ".");
  const semCamera = semExpressao.replace(/\s*Camera:[^.]*\.?/i, "").replace(/\b(?:faces?|portraits?|selfie)\b/gi, "").replace(/\s{2,}/g, " ").trim();
  return `${semCamera.replace(/\.?$/, ".")} ${SEM_ROSTO}`;
}

/**
 * O que traz texto legível para a foto, além da lista da arte (que deixa passar "um extrato no celular"): tela, papel,
 * mensagem. O celular como câmera ("phone photo") não conta.
 */
const LEGIVEL = /\b(?:phones?|smartphones?|cellphones?|screens?|monitors?|laptops?|tablets?|computers?|statements?|reports?|spreadsheets?|printouts?|printed|papers?|documents?|receipts?|invoices?|listings?|chats?|messages?|texts?|notes?|notebooks?|letters?|forms?|charts?|graphs?|feeds?|bills?|boletos?|contracts?|signs?|labels?|menus?|whiteboards?|calendars?|numbers?|digits?|figures|writing|written|handwriting|words?|brochures?|flyers?|folders?|pamphlets?|posters?|magazines?|newspapers?|price tags?|tags?|stickers?|calculators?|keypads?|ledgers?)\b/i;
export const textoLegivel = (cena: string) => LEGIVEL.test(cena.replace(/\bphone[- ](?:photos?|shots?|camera|pictures?)\b/gi, " "));

/** O founder ou o dono da conta na cena (dele, só a foto real). */
const FOUNDER_EN = /\b(?:the )?(?:founder|co-?founder|ceo|the author|the narrator|the account owner)\b/gi;

/** A cena passa: sem objeto com texto, banco de imagem, leitura nem o founder; sem rosto só quando pedido ("só objetos"). */
export const cenaServe = (cena: string, o: { semRosto?: boolean } = {}) =>
  (!o.semRosto || !temRosto(cena)) && !objetosComTexto(cena).length && !problemasDeCena(cena).length && !textoLegivel(cena) && !new RegExp(FOUNDER_EN.source, "i").test(cena);

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Os nomes de pessoa da memória (clientes reais e gente que existe): nome comum com maiúscula, sem os ambíguos. */
export function nomesDaMemoria(textos: readonly string[]): string[] {
  const out = new Set<string>();
  for (const t of textos) for (const m of t.matchAll(/(?<![\p{L}])(\p{Lu}\p{Ll}{2,})(?![\p{L}])/gu)) {
    const k = semAcento(m[1]).toLowerCase();
    if (NOMES_COMUNS.has(k) && !NOMES_AMBIGUOS.has(k)) out.add(m[1]);
  }
  return [...out];
}

/** O nome com ou sem acento, com tratamento antes ("Seu Nelson", "Dona Vânia"); o sobrenome é outro nome da lista. */
const ACENTOS: Record<string, string> = { a: "[aáàâã]", e: "[eéê]", i: "[ií]", o: "[oóôõ]", u: "[uúü]", c: "[cç]" };
function padraoDoNome(nome: string): RegExp {
  const corpo = [...semAcento(nome).toLowerCase()].map((c) => ACENTOS[c] ?? c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
  return new RegExp(`(?:(?:seu|dona|mr\\.?|mrs\\.?|ms\\.?|dr\\.?|dra\\.?)\\s+)?(?<![\\p{L}])${corpo}(?![\\p{L}])('s)?`, "giu");
}

/**
 * A guarda da cena (antes do deploy): gente anônima com rosto fica; o founder (pelo nome ou por "founder") e o cliente
 * com nome na memória viram "someone" e saem sem rosto; com "só objetos", nenhuma cena com rosto. Puro; devolve o mesmo
 * post quando nada muda.
 */
export function comGenteAnonima<P extends PostGerado>(p: P, o: { quem?: QuemAparece | string | null; founder?: readonly (string | null | undefined)[]; memoria?: readonly string[] }): P {
  const doFounder = (o.founder ?? []).flatMap((n) => (n ?? "").split(/\s+/)).filter((w) => /^\p{Lu}\p{Ll}{2,}$/u.test(w));
  const padroes = [...new Set([...doFounder, ...nomesDaMemoria(o.memoria ?? [])])].map(padraoDoNome);
  let mudou = false;
  const slides = p.slides.map((s) => {
    if (typeof s.cena !== "string" || !s.cena.trim()) return s;
    let c = s.cena.replace(new RegExp(FOUNDER_EN.source, "gi"), "someone");
    for (const re of padroes) c = c.replace(re, (_m, posse?: string) => `someone${posse ?? ""}`);
    c = c.replace(/\bsomeone(?:\s+someone)+/gi, "someone");
    if (c !== s.cena || o.quem === "objetos") c = cenaSemRosto(c);
    if (c === s.cena) return s;
    mudou = true;
    return { ...s, cena: c };
  });
  return mudou ? { ...p, slides } : p;
}

const SISTEMA_CENAS = `You rewrite the photo scene (in English) of each slide of a Brazilian social media post, for an image generator.
Each scene shows the slide's PHRASE (given in Portuguese): the concrete place in Brazil, the action the phrase tells, the real light of the place and the angle of someone shooting with a phone.
Hard rules:
- People: anonymous people with a natural face, as in a phone photo (from the side, moving, from behind, partial, or facing the camera when the scene calls for it), never posing, never studio. Never the founder or a named client: for them, only hands, the place or the object. When the slide says "no faces", people only as hands and arms or seen from behind, head out of frame.
- Nothing that carries text. Never use these words: phone, smartphone, cellphone, screen, monitor, laptop, computer, tablet, keyboard, card, paper, papers, printed, page, spreadsheet, statement, report, document, receipt, invoice, bill, message, chat, text, note, notebook, letter, form, chart, graph, feed, sign, label, menu, book, calendar, clock, money, cash, logo, numbers, writing, words, brochure, flyer, folder, poster, magazine, tag, sticker, calculator, keypad, ledger. Show the gesture, an object without text, or the place instead (a hand resting on a counter, keys, a coffee cup, a car lift, a leash, a closed door).
- No stock-photo clichés (handshake, desk with notebook and coffee, light bulb, target), no studio, no illustration.
- Format: "Candid phone photo: <who or what>, <doing>, <where>. Light: <light>. Camera: <angle>."
Return only JSON: {"cenas": [{"i": 0, "cena": ""}]}, with the same "i" of each slide asked.`;

/** Por que a cena não serve (para a volta seguinte do modelo). */
function motivoDaCena(c: string, semRosto = false): string {
  const m: string[] = [];
  if (semRosto && temRosto(c)) m.push("shows a face or a person from the front");
  if (new RegExp(FOUNDER_EN.source, "i").test(c)) m.push("shows the founder");
  const obj = [...new Set([...objetosComTexto(c), ...(c.replace(/\bphone[- ](?:photos?|shots?|camera|pictures?)\b/gi, " ").match(new RegExp(LEGIVEL.source, "gi")) ?? []).map((x) => x.toLowerCase())])];
  if (obj.length) m.push(`uses forbidden words: ${obj.join(", ")}`);
  if (problemasDeCena(c).length) m.push(problemasDeCena(c).join(", "));
  return m.join("; ");
}

/** Voltas do modelo nas cenas que não passam. */
const VOLTAS_DAS_CENAS = 2;

/**
 * Regrava as cenas que não passam: o founder e o cliente real saem em código (comGenteAnonima); as que ainda não servem
 * (objeto com texto) vão ao modelo numa chamada só por post, com a frase da lâmina. A cena do modelo só entra se passar
 * nas checagens; senão fica a do código. Devolve o post e quantas cenas mudaram.
 */
export async function regravarCenas<P extends PostGerado>(
  p: P,
  quem: QuemAparece | string | null | undefined,
  llm: LLM | null,
  gente: { founder?: readonly (string | null | undefined)[]; memoria?: readonly string[] } = {},
): Promise<{ post: P; codigo: number; modelo: number }> {
  const semRosto = quem === "objetos";
  const base = comGenteAnonima(p, { quem, ...gente });
  const codigo = base.slides.filter((s, i) => s.cena !== p.slides[i]?.cena).length;
  const pendentes = base.slides.map((s, i) => ({ s, i })).filter(({ s }) => typeof s.cena === "string" && s.cena.trim() && !cenaServe(s.cena, { semRosto }));
  if (!llm || !pendentes.length) return { post: base, codigo, modelo: 0 };
  // Até duas voltas: a segunda só com as cenas que ainda falharam, com o motivo de cada uma.
  const novas = new Map<number, string>();
  let faltam = pendentes.map(({ s, i }) => ({ i, frase: [s.titulo, s.texto].filter(Boolean).join(" / "), cena_atual: s.cena!, por_que: motivoDaCena(s.cena!, semRosto), ...(semRosto ? { no_faces: true } : {}) }));
  for (let volta = 0; volta < VOLTAS_DAS_CENAS && faltam.length; volta++) {
    try {
      const bruto = await llm.gerar(SISTEMA_CENAS, `Slides:\n${JSON.stringify(faltam)}`);
      const json = JSON.parse(bruto.slice(bruto.indexOf("{"), bruto.lastIndexOf("}") + 1)) as { cenas?: { i: number; cena: string }[] };
      const voltou = new Map((json.cenas ?? []).filter((c) => typeof c.cena === "string").map((c) => [c.i, c.cena.replace(/\s+/g, " ").trim()]));
      for (const [i, c] of voltou) if (cenaServe(c, { semRosto })) novas.set(i, c);
      faltam = faltam.filter((f) => !novas.has(f.i)).map((f) => (voltou.has(f.i) ? { ...f, cena_atual: voltou.get(f.i)!, por_que: motivoDaCena(voltou.get(f.i)!, semRosto) } : f));
    } catch {
      break;
    }
  }
  const slides = base.slides.map((s, i) => (novas.has(i) ? { ...s, cena: novas.get(i)! } : s));
  return { post: { ...base, slides }, codigo, modelo: novas.size };
}
