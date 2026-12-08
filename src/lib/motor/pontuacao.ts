// Rodada 15B (C): pontuação determinística no fim da cadeia, depois do editor final e das guardas, antes da arte.
// Decisão do Bruno (05/10, "frase por linha"): dentro da lâmina, cada frase numa linha própria, sem ponto; só a última
// leva ponto. Título de uma frase não leva ponto. Gancho em duas batidas: quebra de linha no lugar do ponto. Sem
// exclamação, salvo fala literal entre aspas; nunca travessão. A legenda segue fala corrida (não é picotada): só perde
// exclamação e travessão. Cuidados: abreviação ("Dra."), número decimal, "R$ 1.500,00", reticências, aspas, pergunta,
// endereço de site e lista numerada.
import type { PostGerado, VisualSlide } from "@/lib/types";

/**
 * Abreviações que vêm antes de outra palavra e nunca fecham a frase ("a Dra. Ana", "Av. Brasil"), comparadas com o acento
 * ("pé" não é "pe"). Sigla que vem no fim ("Ltda.", "Cia.") fica de fora: com maiúscula depois, a frase acaba nela.
 * Revisão da Prisma: o avaliador importa esta lista (uma só para os dois).
 */
export const ABREVIACOES: ReadonlySet<string> = new Set([
  "sr", "sra", "srta", "dr", "dra", "prof", "profa", "eng", "av", "n", "pág", "pag", "pg", "p", "ex", "obs", "vs",
  "tel", "cel", "apto", "ap", "aprox", "dept", "adv", "arq", "sto", "sta",
]);

const ABRE_ASPAS = new Set(["“", "‘", "«"]);
const FECHA_ASPAS = new Set(["”", "’", "»"]);

/** Para cada posição, se ela está dentro de uma fala entre aspas (retas ou curvas). */
function dentroDeAspas(texto: string): boolean[] {
  const dentro: boolean[] = [];
  let retas = false;
  let curvas = 0;
  let anterior = "";
  for (const ch of texto) {
    // Aspa reta logo depois de número é polegada (TV de 32"), não fala.
    const polegada = ch === '"' && /\d/.test(anterior);
    anterior = ch;
    if (polegada) {
      dentro.push(retas || curvas > 0);
      continue;
    }
    if (ch === '"') retas = !retas;
    else if (ABRE_ASPAS.has(ch)) curvas++;
    else if (FECHA_ASPAS.has(ch) && curvas > 0) curvas--;
    // O fechamento ainda conta como dentro (o caractere em si); o que vem depois, fora.
    dentro.push(retas || curvas > 0 || FECHA_ASPAS.has(ch) || ch === '"');
    // Um caractere pode ocupar duas unidades (emoji): mantém o índice alinhado ao da string.
    if (ch.length === 2) dentro.push(dentro[dentro.length - 1]);
  }
  return dentro;
}

/** Nunca travessão: entre palavras vira vírgula, entre anos vira "a", no começo ou no fim da linha some. */
export function semTravessao(t: string): string {
  if (!t) return t;
  return t
    .replace(/(\d)\s*[—–]\s*(\d)/g, "$1 a $2")
    .replace(/^[ \t]*[—–][ \t]*/gm, "")
    .replace(/[ \t]*[—–][ \t]*$/gm, "")
    .replace(/[ \t]*[—–][ \t]*/g, ", ")
    // Hífen solto usado como travessão ("isso - aquilo").
    .replace(/(\p{L}) - (\p{L})/gu, "$1, $2")
    .replace(/,\s*([,.;:!?])/g, "$1");
}

/** Sem exclamação fora de fala literal entre aspas: "!" vira ponto, "?!" e "!?" viram "?". */
export function semExclamacao(t: string): string {
  if (!t || !t.includes("!")) return t;
  const dentro = dentroDeAspas(t);
  let out = "";
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "!" || dentro[i]) {
      out += t[i];
      continue;
    }
    // Uma série de "!" (e "?" no meio) fora das aspas vira um sinal só.
    let j = i;
    let pergunta = out.endsWith("?");
    while (j < t.length && (t[j] === "!" || t[j] === "?") && !dentro[j]) {
      if (t[j] === "?") pergunta = true;
      j++;
    }
    if (pergunta) out = out.replace(/\?+$/, "") + "?";
    else out += ".";
    i = j - 1;
  }
  return out;
}


/** Fim de frase: sinal (ou série) e aspas que fecham, espaço, e a próxima começa em maiúscula, número, aspas ou emoji. */
const RE_FIM = /([.!?…]+)(["”’»)]*)(\s+)(?=["“‘«(]?[\p{Lu}\d]|\p{Extended_Pictographic})/gu;

/** As frases de uma linha, sem quebrar em abreviação, inicial, número de lista ou fala entre aspas. */
export function frasesDaLinha(linha: string): string[] {
  const dentro = dentroDeAspas(linha);
  const frases: string[] = [];
  let inicio = 0;
  for (const m of linha.matchAll(RE_FIM)) {
    const pos = m.index ?? 0;
    const fimSinal = pos + m[1].length + m[2].length;
    // Ainda dentro da fala (o sinal e o espaço estão entre aspas que não fecharam).
    if (dentro[fimSinal]) continue;
    const antes = linha.slice(inicio, pos);
    const palavra = antes.match(/(\p{L}+)$/u)?.[1] ?? "";
    if (m[1] === ".") {
      if (ABREVIACOES.has(palavra.toLowerCase())) continue;
      // Inicial ("J. K. Rowling").
      if (palavra.length === 1 && /\p{Lu}/u.test(palavra)) continue;
      // Número de lista no começo da linha ("1. Confira").
      if (/^\s*\d{1,2}$/.test(antes)) continue;
    }
    frases.push(linha.slice(inicio, fimSinal).trim());
    inicio = fimSinal + m[3].length;
  }
  frases.push(linha.slice(inicio).trim());
  return frases.filter(Boolean);
}

/** Tira o ponto final (um só, não reticências); o de dentro de uma fala entre aspas fica (é da fala). */
const semPontoFinal = (f: string) => f.replace(/(?<![.…])\.(\)?)$/u, "$1");

/** A frase termina em @perfil, #tag ou endereço: ponto ali parece parte do endereço. */
const terminaEmEndereco = (f: string) => /(^|\s)([@#]\S+|\S*:\/\/\S+|www\.\S+|[\p{L}\d-]+\.[a-z]{2,}(\.[a-z]{2})?(\/\S*)?)$/iu.test(f);

/** Item de lista: marcador, número de lista ou emoji no começo da linha. */
const ehItemDeLista = (l: string) => /^\s*(?:[-•·*✓✔☑▪▫◦→]|\d{1,2}[.)]\s|\p{Extended_Pictographic})/u.test(l);

const linhasDe = (t: string) => t.split(/\n+/).map((l) => l.trim()).filter(Boolean);

/** Lâmina: cada frase numa linha, sem ponto; só a última leva ponto (lista não ganha ponto no fim). */
export function pontuarLamina(texto: string): string {
  if (!texto?.trim()) return "";
  const linhas = linhasDe(semExclamacao(semTravessao(texto)));
  const frases: string[] = [];
  for (const l of linhas) {
    const fs = frasesDaLinha(l);
    // O marcador de lista fica com a primeira frase da linha.
    frases.push(...fs);
  }
  const ultima = frases.length - 1;
  return frases
    .map((f, i) => {
      if (i < ultima) return semPontoFinal(f);
      if (ehItemDeLista(f) || /[.?!…:]["”’»)]*$/u.test(f) || terminaEmEndereco(f)) return f;
      return /[\p{L}\p{N}%"”’»)]$/u.test(f) ? `${f}.` : f;
    })
    .join("\n");
}

/** Título: uma frase por linha, nenhuma com ponto (pergunta fica com o "?"). */
export function pontuarTitulo(titulo: string): string {
  if (!titulo?.trim()) return titulo ?? "";
  return linhasDe(semExclamacao(semTravessao(titulo))).flatMap(frasesDaLinha).map(semPontoFinal).join("\n");
}

/** Gancho em duas batidas: cada batida numa linha, sem ponto. */
export const pontuarGancho = pontuarTitulo;

/** Legenda: fala corrida, só sem exclamação e sem travessão. */
export function pontuarLegenda(legenda: string): string {
  if (!legenda) return legenda;
  return semExclamacao(semTravessao(legenda));
}

/** Texto curto de elemento visual (destaque, item, grifo): sem exclamação, travessão nem ponto no fim. */
const pontuarCurto = (t: string) => semPontoFinal(semExclamacao(semTravessao(t)).trim());

function pontuarVisual(v: VisualSlide | undefined): VisualSlide | undefined {
  if (!v) return v;
  switch (v.tipo) {
    case "numero": return { ...v, destaque: pontuarCurto(v.destaque), ...(v.legenda ? { legenda: pontuarCurto(v.legenda) } : {}) };
    case "checklist": return { ...v, itens: v.itens.map(pontuarCurto) };
    case "comparacao": return { ...v, antes: pontuarCurto(v.antes), depois: pontuarCurto(v.depois) };
    case "grifo": return { ...v, trecho: pontuarCurto(v.trecho) };
    case "foto": return v.grifo ? { ...v, grifo: pontuarCurto(v.grifo) } : v;
    default: return v;
  }
}

/**
 * O post com a pontuação da régua: gancho e capa em batidas sem ponto, lâminas frase por linha, legenda corrida sem
 * exclamação nem travessão. A capa só existe no post de mais de uma lâmina (no post de uma imagem, a lâmina é o corpo).
 * Idempotente: passar duas vezes dá o mesmo post.
 */
export function pontuarPost<P extends PostGerado>(p: P): P {
  const capa = p.slides.length > 1;
  return {
    ...p,
    gancho: pontuarGancho(p.gancho),
    slides: p.slides.map((s, i) => {
      const visual = pontuarVisual(s.visual);
      return {
        ...s,
        titulo: pontuarTitulo(s.titulo),
        texto: i === 0 && capa ? pontuarTitulo(s.texto) : pontuarLamina(s.texto),
        ...(visual ? { visual } : {}),
      };
    }),
    legendas: Object.fromEntries(Object.entries(p.legendas).map(([rede, l]) => [rede, pontuarLegenda(l)])) as P["legendas"],
    ...(p.chamada_final ? { chamada_final: pontuarLegenda(p.chamada_final) } : {}),
    ...(p.destaque ? { destaque: pontuarCurto(p.destaque) } : {}),
  };
}
