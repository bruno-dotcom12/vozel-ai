// Cortes da edição automática (Rodada 7): tudo sai da transcrição com tempo por palavra (nunca do vídeo bruto),
// conferido pelos silêncios do ffmpeg. O que sai:
// - hesitação ("éé", "hã", "hum"; "é" solto só quando esticado ou isolado por pausa);
// - repetição (palavra dita duas vezes seguidas; recomeço de 2 a 4 palavras: "a gente vai, a gente vai fazer");
// - o take ruim quando o founder regravou a frase (fica a última tentativa);
// - o começo antes do gancho ("oi, pessoal", "fala, galera"; ou tudo antes do gancho do roteiro);
// - silêncio longo (acima de 550 ms vira respiro curto; regra da skill corte-viral).
// O que fica: pausa curta entre frases (até 550 ms), respiro antes e depois de cada fala. Nunca inventa palavra
// nem troca a ordem: só tira pedaços (as regras 1 e 2 da corte-viral).
import type { Palavra, Trecho } from "./contrato";

/** Silêncio entre palavras que fica como está (respiração natural). Acima disso, corta deixando os respiros. */
export const PAUSA_MANTIDA_MS = 550;
/** Respiro antes da primeira palavra de um trecho e depois da última. */
export const RESPIRO_ANTES_MS = 120;
export const RESPIRO_DEPOIS_MS = 180;
/** Depois da última palavra do vídeo, para não cortar a frase no ar. */
export const RESPIRO_FINAL_MS = 450;
/** Silêncio do ffmpeg dentro de um trecho mantido que ainda assim sai (transcrição esticou a palavra). */
export const SILENCIO_INTERNO_MS = 800;
/** Palavra mais curta que isto tem o tempo errado na transcrição (duração zero): não se corta em volta dela. */
export const TEMPO_INCERTO_MS = 100;
/** Trecho menor que isso vira parte do vizinho ou sai (pedacinho solto dá solavanco). */
export const MENOR_TRECHO_MS = 250;
/** O take ruim só é procurado até este intervalo antes da regravação. */
export const JANELA_RETAKE_MS = 25_000;

export type MotivoCorte = "hesitacao" | "repeticao" | "retake" | "antes_do_gancho";

export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

// Nunca "um" (artigo), "ha" (verbo) nem "e"/"a" sozinhos: esses passam por ehHesitacao com o contexto.
const HESITACAO_SEMPRE = /^(e{2,}h*|eh{2,}|a{2,}h*|ah{2,}|ahn|han|hm+|hu+m+|u+h+m*|um{2,}|mm+)$/;
const HESITACAO_CURTA = /^(e|a|eh|ah)$/;
const HESITACAO_EN = /^(u+m+|u+h+m*|er+m*|e+r{2,}|hm+|mm+|a+h{2,})$/;

/** A fala é em inglês? (transcricao.idioma em código curto; sem idioma, português, como os vídeos de antes.) */
export const ehIngles = (idioma?: string | null) => /^en\b/i.test((idioma ?? "").trim());

/**
 * "é"/"e"/"a" é hesitação só quando vem com reticências, sozinho como frase ("É.") ou isolado por pausa de 350 ms
 * dos dois lados. A duração da palavra não serve: o whisper estica palavra curta sobre a pausa (um "a" de 460 ms
 * que era artigo).
 */
export function ehHesitacao(palavras: Palavra[], i: number, idioma?: string | null): boolean {
  const p = palavras[i];
  // Inglês: "um", "uh", "er", "hmm" (lá "um" não é artigo).
  if (ehIngles(idioma)) return HESITACAO_EN.test(normalizar(p.texto));
  // "hã" vira "ha" ao tirar o acento, igual ao verbo "há": testa antes, com o til.
  if (/^h?ã+h?n?$/.test(p.texto.toLowerCase().replace(/[^\p{L}]/gu, ""))) return true;
  const n = normalizar(p.texto);
  if (!n) return false;
  if (HESITACAO_SEMPRE.test(n)) return true;
  if (!HESITACAO_CURTA.test(n)) return false;
  if (/\.\.\.|…/.test(p.texto)) return true;
  const antes = i === 0 ? Infinity : p.ini_ms - palavras[i - 1].fim_ms;
  const depois = i === palavras.length - 1 ? Infinity : palavras[i + 1].ini_ms - p.fim_ms;
  const fimDaAnterior = i === 0 || /[.!?…]$/.test(palavras[i - 1].texto.trim());
  if (/[.!?]$/.test(p.texto.trim()) && fimDaAnterior) return true;
  return antes >= 350 && depois >= 350;
}

const temPontuacaoFinal = (s: string) => /[,.;:!?…]$/.test(s.trim());

/**
 * Índices a tirar por repetição: a primeira de duas palavras iguais seguidas (sem vírgula entre elas, que é ênfase:
 * "muito, muito") e a primeira metade de um recomeço de 2 a 4 palavras.
 */
export function acharRepeticoes(palavras: Palavra[], fora: Set<number> = new Set()): Set<number> {
  const idx = palavras.map((_, i) => i).filter((i) => !fora.has(i));
  const n = idx.map((i) => normalizar(palavras[i].texto));
  const tirar = new Set<number>();
  for (let k = 0; k < idx.length; k++) {
    if (tirar.has(idx[k])) continue;
    let achou = false;
    for (let tam = 4; tam >= 2 && !achou; tam--) {
      if (k + 2 * tam > idx.length) continue;
      const a = n.slice(k, k + tam);
      const b = n.slice(k + tam, k + 2 * tam);
      if (a.some((x) => !x) || a.join(" ") !== b.join(" ")) continue;
      // Recomeço é rápido: a segunda tentativa começa até 1,5 s depois do fim da primeira.
      if (palavras[idx[k + tam]].ini_ms - palavras[idx[k + tam - 1]].fim_ms > 1500) continue;
      // Frase fechada e dita de novo é ênfase ("toda semana. Toda semana!"), não recomeço.
      if (/[.!?…]$/.test(palavras[idx[k + tam - 1]].texto.trim())) continue;
      for (let j = k; j < k + tam; j++) tirar.add(idx[j]);
      achou = true;
    }
    if (achou || k + 1 >= idx.length) continue;
    const [p, q] = [palavras[idx[k]], palavras[idx[k + 1]]];
    if (n[k] && n[k] === n[k + 1] && !temPontuacaoFinal(p.texto) && q.ini_ms - p.fim_ms <= 600) tirar.add(idx[k]);
  }
  return tirar;
}

export interface Frase {
  /** Índices em palavras (inclusive). */
  ini: number;
  fim: number;
}

/** Frases pela pontuação final (. ! ? …) ou por pausa acima de 700 ms. */
export function frases(palavras: Palavra[]): Frase[] {
  const out: Frase[] = [];
  let ini = 0;
  for (let i = 0; i < palavras.length; i++) {
    const ultima = i === palavras.length - 1;
    const pausa = ultima ? 0 : palavras[i + 1].ini_ms - palavras[i].fim_ms;
    if (ultima || /[.!?…]$/.test(palavras[i].texto.trim()) || pausa > 700) {
      out.push({ ini, fim: i });
      ini = i + 1;
    }
  }
  return out;
}

/** Semelhança de duas listas de palavras normalizadas: palavras em comum, na ordem, sobre o tamanho da maior. */
export function semelhancaPalavras(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const m = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) m[i][j] = a[i - 1] === b[j - 1] ? m[i - 1][j - 1] + 1 : Math.max(m[i - 1][j], m[i][j - 1]);
  return m[a.length][b.length] / Math.max(a.length, b.length);
}

/**
 * Takes ruins: uma frase (ou pedaço dela) que o founder repetiu logo depois, para gravar de novo. Fica a última
 * tentativa; sai da primeira até o começo da regravação (inclusive "desculpa, de novo" no meio). Critério: a frase
 * seguinte (até 3 frases e JANELA_RETAKE_MS depois) começa com as mesmas 3 palavras, ou a tentativa inteira se
 * parece 60% ou mais com o começo da regravação, E a primeira tem sinal de abandono (ver abaixo).
 */
const MARCA_DE_RETAKE = /\b(desculpa|desculpe|pera|perai|de novo|recomecar|recomeco|errei|corta|sorry|start over|one more time|scratch that|let me try again)\b/;

export function acharRetakes(palavras: Palavra[]): Set<number> {
  const fs = frases(palavras);
  const norm = (f: Frase) => palavras.slice(f.ini, f.fim + 1).map((p) => normalizar(p.texto)).filter(Boolean);
  const tirar = new Set<number>();
  for (let a = 0; a < fs.length; a++) {
    const na = norm(fs[a]);
    if (na.length < 3) continue;
    for (let b = a + 1; b <= Math.min(fs.length - 1, a + 3); b++) {
      if (palavras[fs[b].ini].ini_ms - palavras[fs[a].ini].ini_ms > JANELA_RETAKE_MS) break;
      const nb = norm(fs[b]);
      if (nb.length < 3) continue;
      const mesmoComeco = na.slice(0, 3).join(" ") === nb.slice(0, 3).join(" ");
      const parecida = semelhancaPalavras(na, nb.slice(0, na.length + 2)) >= 0.6;
      if (!(mesmoComeco || parecida)) continue;
      // Repetir o começo de propósito (anáfora: "Você não precisa de X. Você não precisa de Y.") é fala fluida.
      // Take ruim tem sinal de abandono: frase sem ponto final (parou no meio), pausa longa antes de recomeçar ou
      // "desculpa", "pera", "de novo" no fim da primeira ou entre as duas.
      const entre = palavras.slice(Math.max(fs[a].ini, fs[a].fim - 2), fs[b].ini).map((p) => normalizar(p.texto)).join(" ");
      const abandonou =
        !/[.!?…]$/.test(palavras[fs[a].fim].texto.trim()) ||
        palavras[fs[b].ini].ini_ms - palavras[fs[b].ini - 1].fim_ms >= 1500 ||
        MARCA_DE_RETAKE.test(entre);
      if (abandonou) {
        for (let i = fs[a].ini; i < fs[b].ini; i++) tirar.add(i);
        break;
      }
    }
  }
  return tirar;
}

/**
 * A cena regravada inteira: um bloco de 2 ou mais frases (8 palavras ou mais) que o founder disse de novo logo em
 * seguida. Fica a última vez; sai o bloco de antes (até uma frase a mais nele, como "desculpa, vou de novo"). Cada
 * frase do bloco precisa se parecer 80% com a da regravação (ênfase curta e anáfora não chegam a isso).
 */
export function acharTakesRepetidos(palavras: Palavra[]): Set<number> {
  const fs = frases(palavras);
  const norm = (f: Frase) => palavras.slice(f.ini, f.fim + 1).map((p) => normalizar(p.texto)).filter(Boolean);
  const ns = fs.map(norm);
  const tirar = new Set<number>();
  let a = 0;
  while (a < fs.length) {
    let pulou = false;
    for (let b = a + 2; b < fs.length && !pulou; b++) {
      let k = 0;
      while (a + k < b && b + k < fs.length && semelhancaPalavras(ns[a + k], ns[b + k]) >= 0.8) k++;
      const palavrasDoBloco = ns.slice(a, a + k).reduce((s, x) => s + x.length, 0);
      if (k >= 2 && palavrasDoBloco >= 8 && k >= b - a - 1) {
        for (let i = fs[a].ini; i < fs[b].ini; i++) tirar.add(i);
        a = b;
        pulou = true;
      }
    }
    if (!pulou) a++;
  }
  // Recomeço abandonado no fim: depois do último take, o começo dele dito de novo até acabar a fala (o founder
  // começou outra vez e parou). Sai, para o vídeo não terminar no meio da frase.
  const ultimo = fs.findIndex((f) => !tirar.has(f.ini));
  if (ultimo >= 0) {
    for (let c = ultimo + 2; c < fs.length; c++) {
      let k = 0;
      while (c + k < fs.length && ultimo + k < c && semelhancaPalavras(ns[ultimo + k], ns[c + k]) >= 0.8) k++;
      // A última frase pode ter parado no meio ("Chegou o"): conta se for o começo da frase do take.
      const ultimaFrase = ns[c + k];
      if (c + k === fs.length - 1 && ultimaFrase?.length && ultimaFrase.every((w, j) => ns[ultimo + k]?.[j] === w)) k++;
      const palavrasDoResto = ns.slice(c).reduce((s, x) => s + x.length, 0);
      if (k >= 1 && c + k === fs.length && palavrasDoResto >= 3) {
        for (let i = fs[c].ini; i <= fs[fs.length - 1].fim; i++) tirar.add(i);
        break;
      }
    }
  }
  return tirar;
}

const SAUDACAO = /^(oi|ola|eai|ei|fala|salve|bomdia|boatarde|boanoite|tudobem|tudobom|opa|hey|hello|hi|heythere|whatsup|yo|goodmorning|goodafternoon|goodevening)$/;
const VOCATIVO = /^(pessoal|galera|gente|turma|genteboa|amigos|amigas|todos|todo|mundo|tudo|bem|bom|com|voces|vcs|meu|minha|povo|seguidores?|dia|tarde|noite|guys|everyone|everybody|folks|friends|there|all|yall|welcome|back|to|my|channel)$/;

/**
 * Índice da primeira palavra que fica. Com o gancho do roteiro: onde ele foi dito (a mais parecida; na regravação,
 * a última) na primeira metade do vídeo ou nos primeiros 20 s, se casar 50% ou mais. Sem roteiro (ou sem achar): pula a saudação do começo ("oi,
 * pessoal, tudo bem?") quando ela é só saudação, até duas frases.
 */
export function inicioNoGancho(palavras: Palavra[], gancho?: string | null): number {
  // SAUDACAO e VOCATIVO têm as saudações em português e em inglês.
  if (!palavras.length) return 0;
  const alvo = (gancho ?? "").split(/\s+/).map(normalizar).filter(Boolean);
  if (alvo.length >= 3) {
    const n = palavras.map((p) => normalizar(p.texto));
    const total = palavras[palavras.length - 1].fim_ms;
    const limite = Math.max(total / 2, Math.min(total, 20_000));
    let melhor = -1;
    let nota = 0;
    for (let i = 0; i < palavras.length && palavras[i].ini_ms <= limite; i++) {
      if (n[i] !== alvo[0] && n[i + 1] !== alvo[1]) continue;
      const s = semelhancaPalavras(alvo, n.slice(i, i + alvo.length).filter(Boolean));
      // A mais parecida; empate (a mesma frase regravada) fica com a última.
      if (s >= 0.5 && s >= nota - 0.05) {
        melhor = i;
        nota = Math.max(nota, s);
      }
    }
    if (melhor >= 0) return melhor;
  }
  const fs = frases(palavras);
  let inicio = 0;
  for (let k = 0; k < Math.min(2, fs.length - 1); k++) {
    const nf = palavras.slice(fs[k].ini, fs[k].fim + 1).map((p) => normalizar(p.texto)).filter(Boolean);
    // Junta pares ("bom dia", "e aí", "tudo bem") antes de testar.
    const tokens: string[] = [];
    for (let i = 0; i < nf.length; i++) {
      const par = nf[i] + (nf[i + 1] ?? "");
      if (SAUDACAO.test(par)) {
        tokens.push(par);
        i++;
      } else tokens.push(nf[i]);
    }
    const saudacao = tokens.length > 0 && tokens.length <= 8 && SAUDACAO.test(tokens[0]) && tokens.every((t) => SAUDACAO.test(t) || VOCATIVO.test(t));
    if (!saudacao) break;
    inicio = fs[k].fim + 1;
  }
  return inicio;
}

export interface Silencio {
  ini_ms: number;
  fim_ms: number;
}

/**
 * Trechos que ficam, no tempo do original, a partir das palavras mantidas: cada palavra com respiro, juntando as
 * que estão a até PAUSA_MANTIDA_MS; silêncio do ffmpeg acima de SILENCIO_INTERNO_MS dentro de um trecho também sai.
 */
export function trechosDasPalavras(mantidas: Palavra[], duracaoMs: number, silencios: Silencio[] = []): Trecho[] {
  if (!mantidas.length) return duracaoMs > 0 ? [{ ini_ms: 0, fim_ms: duracaoMs }] : [];
  const clamp = (t: number) => Math.min(Math.max(0, Math.round(t)), duracaoMs);
  // Palavra de tempo incerto (o whisper dá duração zero a 10 a 15% das palavras) SOZINHA entre duas pausas longas não
  // vira trecho próprio, curto demais e descartado ("incrivelmente." na banca de vídeos 2): fica emendada às vizinhas.
  // Colada numa fala, segue a regra de sempre.
  const incerta = (j: number) => mantidas[j].fim_ms - mantidas[j].ini_ms < TEMPO_INCERTO_MS;
  const isolada = (j: number) =>
    j > 0 && j < mantidas.length - 1 && incerta(j)
    && mantidas[j].ini_ms - mantidas[j - 1].fim_ms > PAUSA_MANTIDA_MS && mantidas[j + 1].ini_ms - mantidas[j].fim_ms > PAUSA_MANTIDA_MS;
  const brutos: Trecho[] = [];
  for (let i = 0; i < mantidas.length; i++) {
    const p = mantidas[i];
    const ultimo = i === mantidas.length - 1;
    const ini = clamp(p.ini_ms - RESPIRO_ANTES_MS);
    const fim = clamp(p.fim_ms + (ultimo ? RESPIRO_FINAL_MS : RESPIRO_DEPOIS_MS));
    const atual = brutos[brutos.length - 1];
    if (atual && (p.ini_ms - mantidas[i - 1].fim_ms <= PAUSA_MANTIDA_MS || isolada(i) || isolada(i - 1))) atual.fim_ms = Math.max(atual.fim_ms, fim);
    else if (atual && ini <= atual.fim_ms) atual.fim_ms = Math.max(atual.fim_ms, fim);
    else brutos.push({ ini_ms: ini, fim_ms: fim });
  }
  // Silêncio longo que a transcrição engoliu (palavra esticada sobre a pausa): sai, deixando os respiros.
  let trechos = brutos;
  // Silêncio com palavra dentro (fala baixa que o ffmpeg achou quieta; o whisper às vezes dá duração zero, como
  // "incrivelmente." na banca de vídeos 2) fica: sai só silêncio sem fala.
  // Palavra esticada que COMEÇA antes do silêncio não conta (o silêncio é a sobra dela), nem a colada numa ponta (o
  // whisper erra o tempo ali); a que está no meio, a mais de 300 ms das duas pontas, conta.
  const temFala = (s: Silencio) => mantidas.some((p) => p.ini_ms >= s.ini_ms + 300 && Math.max(p.fim_ms, p.ini_ms) <= s.fim_ms - 300);
  for (const s of silencios.filter((x) => x.fim_ms - x.ini_ms >= SILENCIO_INTERNO_MS && !temFala(x))) {
    const cortarIni = s.ini_ms + RESPIRO_DEPOIS_MS;
    const cortarFim = s.fim_ms - RESPIRO_ANTES_MS;
    trechos = trechos.flatMap((t) => {
      if (cortarFim <= t.ini_ms || cortarIni >= t.fim_ms) return [t];
      const out: Trecho[] = [];
      if (cortarIni > t.ini_ms) out.push({ ini_ms: t.ini_ms, fim_ms: cortarIni });
      if (cortarFim < t.fim_ms) out.push({ ini_ms: cortarFim, fim_ms: t.fim_ms });
      return out;
    });
  }
  return trechos.filter((t) => t.fim_ms - t.ini_ms >= MENOR_TRECHO_MS);
}

/** Até quanto um corte anda para achar o ponto quieto (só para fora da fala: mais respiro, nunca menos palavra; a transcrição erra o fim da palavra em até ~0,3 s). */
export const JANELA_AJUSTE_MS = 250;
/** Só vale mover se o ponto novo for pelo menos isto mais quieto que o original. */
export const GANHO_MIN_DB = 3;

/**
 * Encosta cada corte no ponto mais quieto até JANELA_AJUSTE_MS para fora do trecho: o começo recua, o fim avança
 * (sem invadir o trecho vizinho). A transcrição erra o fim das palavras em até ~0,3 s e o corte caía na cauda da
 * palavra (vídeo real de 30/09: saída em -16,7 dB com o silêncio de verdade 0,4 s depois, a -33 dB).
 */
export function ajustarCortesAoSilencio(trechos: Trecho[], energia: { passo_ms: number; db: number[] } | null | undefined, duracaoMs: number): Trecho[] {
  if (!energia?.db.length || !trechos.length) return trechos;
  const { passo_ms, db } = energia;
  const nivel = (t: number) => db[Math.min(db.length - 1, Math.max(0, Math.floor(t / passo_ms)))];
  const melhor = (de: number, ate: number, original: number) => {
    let alvo = original;
    let min = nivel(original);
    const passo = de <= ate ? passo_ms : -passo_ms;
    for (let t = de; passo > 0 ? t <= ate : t >= ate; t += passo) {
      if (nivel(t) < min - 0.01) {
        min = nivel(t);
        alvo = t;
      }
    }
    return nivel(original) - min >= GANHO_MIN_DB ? Math.round(alvo) : original;
  };
  // Em sequência: o começo de cada trecho não recua além do fim JÁ AJUSTADO do anterior (nada se sobrepõe).
  const out: Trecho[] = [];
  trechos.forEach((t, i) => {
    const antes = out[i - 1]?.fim_ms ?? 0;
    const depois = i < trechos.length - 1 ? trechos[i + 1].ini_ms : duracaoMs;
    const ini = t.ini_ms <= 0 ? 0 : melhor(t.ini_ms, Math.max(antes, t.ini_ms - JANELA_AJUSTE_MS), t.ini_ms);
    const fim = t.fim_ms >= duracaoMs ? duracaoMs : melhor(t.fim_ms, Math.min(depois, t.fim_ms + JANELA_AJUSTE_MS), t.fim_ms);
    out.push({ ini_ms: Math.max(ini, antes), fim_ms: fim });
  });
  return out;
}

/** Corte de pausa mais curto que isto não vale o salto na imagem (banca de 30/09: 0,24 s entre "manual de" e "persuasão"). */
export const MENOR_CORTE_DE_PAUSA_MS = 300;

/**
 * Junta trechos separados por um corte curto que só tirou pausa: o salto na imagem não compensa o que se ganha. Corte
 * que tirou fala (recomeço, hesitação, take) fica, por menor que seja.
 */
export function juntarCortesCurtos(trechos: Trecho[], tirouFala: (ini: number, fim: number) => boolean): Trecho[] {
  const out: Trecho[] = [];
  for (const t of trechos) {
    const ant = out[out.length - 1];
    if (ant && t.ini_ms - ant.fim_ms < MENOR_CORTE_DE_PAUSA_MS && !tirouFala(ant.fim_ms, t.ini_ms)) ant.fim_ms = t.fim_ms;
    else out.push({ ...t });
  }
  return out;
}

export interface ResultadoCortes {
  trechos: Trecho[];
  /** Índices das palavras que saíram, com o motivo (a tela pode mostrar "tiramos 6 éés e 1 take repetido"). */
  removidas: Map<number, MotivoCorte>;
  /** Índice da primeira palavra que fica. */
  inicio: number;
}

export function cortarAutomatico(
  palavras: Palavra[],
  op: { duracaoMs: number; gancho?: string | null; silencios?: Silencio[]; energia?: { passo_ms: number; db: number[] } | null; idioma?: string | null },
): ResultadoCortes {
  const removidas = new Map<number, MotivoCorte>();
  const inicio = inicioNoGancho(palavras, op.gancho);
  for (let i = 0; i < inicio; i++) removidas.set(i, "antes_do_gancho");
  const depois = palavras.map((p, i) => ({ p, i })).filter(({ i }) => i >= inicio);
  // Retake antes de hesitação e repetição: a frase repetida é comparada inteira.
  const sub = depois.map(({ p }) => p);
  for (const k of acharTakesRepetidos(sub)) removidas.set(depois[k].i, "retake");
  for (const k of acharRetakes(sub)) removidas.set(depois[k].i, "retake");
  for (const { i } of depois) if (!removidas.has(i) && ehHesitacao(palavras, i, op.idioma)) removidas.set(i, "hesitacao");
  for (const i of acharRepeticoes(palavras, new Set(removidas.keys()))) removidas.set(i, "repeticao");
  const mantidas = palavras.filter((_, i) => !removidas.has(i));
  const ajustados = ajustarCortesAoSilencio(trechosDasPalavras(mantidas, op.duracaoMs, op.silencios), op.energia, op.duracaoMs);
  const tirouFala = (ini: number, fim: number) => palavras.some((p, i) => removidas.has(i) && (p.ini_ms + p.fim_ms) / 2 >= ini && (p.ini_ms + p.fim_ms) / 2 < fim);
  const trechos = juntarCortesCurtos(ajustados, tirouFala);
  return { trechos, removidas, inicio };
}
