// Ritmo da fala (Rodada 14B, eixo "ritmo" dos estilos de edição): quanto de pausa fica entre as falas. Depois dos
// cortes automáticos (cortes.ts: hesitação, recomeço, silêncio longo), aperta ou solta as pausas que sobraram, com o
// respiro antes da virada e do número maior (dissect: pausa >= 0,6 s antes do que importa).
// Onde o corte cai (auditoria da R14B): o tempo das palavras do Whisper erra dezenas a centenas de ms, então o corte
// não vai mais para uma fração fixa da pausa. Ele fica a pelo menos FOLGA_FALA_MS das duas palavras e, com o volume do
// áudio (energia, a mesma que cortes.ts usa), encosta no ponto mais quieto da pausa; se nenhum ponto da pausa é
// silêncio de verdade (fala que o Whisper não marcou, respiração forte) ou a pausa não comporta as folgas, não corta.
// Puro e determinístico: a mesma fala, o mesmo áudio e o mesmo nível dão os mesmos trechos. Nunca tira palavra nem
// traz de volta palavra cortada: só mexe em silêncio.
import type { NivelRitmo, Palavra, Trecho } from "./contrato";
import type { Silencio } from "./cortes";

export interface ParametrosRitmo {
  /** Pausa que fica entre duas falas (o que passar disso sai do meio do silêncio). */
  pausa_max_ms: number;
  /** Pausa que fica antes de virada ("mas", "só que", "o problema") e de número. */
  respiro_virada_ms: number;
  /** Fim de frase (ponto) deixa um pouco mais que a pausa comum. */
  fim_de_frase_ms: number;
}

/**
 * Os três níveis (Rodada 15: o que FICA de pausa é o de um jump cut de Reels; o corte em si só cai em silêncio medido).
 * Normal = jump cut nas pausas entre frases, deixando ~0,2 s; rápido = jump cut colado (~0,12 s); calmo = pausas que
 * respiram, mas nunca menos cortes que a edição automática deixou (respiro devolvido não desfaz corte).
 */
export const RITMOS: Record<NivelRitmo, ParametrosRitmo> = {
  calmo: { pausa_max_ms: 420, respiro_virada_ms: 700, fim_de_frase_ms: 520 },
  normal: { pausa_max_ms: 200, respiro_virada_ms: 520, fim_de_frase_ms: 260 },
  rapido: { pausa_max_ms: 120, respiro_virada_ms: 420, fim_de_frase_ms: 160 },
};

/** Corte menor que isto não vale um pulo de imagem quando o enquadre NÃO muda no corte (jump cut de 100 ms parece defeito). */
export const MENOR_CORTE_DE_PAUSA_MS = 180;
/**
 * Com o enquadre alternando no corte (movimento.ts: cada jump cut troca entre o plano aberto e o fechado, o truque das
 * duas câmeras), o pulo vira corte de plano de propósito e um corte menor já vale.
 */
export const MENOR_CORTE_COM_ENQUADRE_MS = 100;
/** Do silêncio que fica, a parte depois da palavra anterior (o resto fica antes da próxima), quando não há áudio medido. */
const FRACAO_DEPOIS = 0.6;
/** Sem áudio medido: o corte fica a pelo menos isto do fim da palavra de antes e do começo da de depois (erro do Whisper). */
export const FOLGA_FALA_MS = 120;
/**
 * Com o áudio medido, a régua é o silêncio de verdade: o pedaço tirado tem MARGEM_SILENCIO_MS de silêncio medido dos dois
 * lados (o fim da palavra e o ataque da próxima ficam inteiros) e ainda FOLGA_COM_AUDIO_MS do tempo do Whisper.
 */
export const FOLGA_COM_AUDIO_MS = 60;
export const MARGEM_SILENCIO_MS = 40;
/** Corte curto (menos que isto tirado) só na fronteira de frase: pontuação ou pausa natural (corte-viral 6.4: 250-550 ms só com razão editorial). */
export const CORTE_CURTO_MS = 300;
export const PAUSA_DE_FRASE_MS = 250;
/** Dois cortes nunca a menos que isto de vídeo final (cortes a cada meio segundo sem mudança de assunto não seguram). */
export const ENTRE_CORTES_MS = 1000;
/**
 * O ponto do corte é silêncio quando fica pelo menos CORTE_ABAIXO_DA_FALA_DB abaixo da mediana da fala; em gravação com
 * ruído de fundo alto (o silêncio nunca chega lá), basta ficar no ruído de fundo (PISO_FOLGA_DB acima do 10º percentil
 * do áudio), desde que ainda CORTE_MINIMO_DB abaixo da fala.
 */
export const CORTE_ABAIXO_DA_FALA_DB = 15;
export const CORTE_MINIMO_DB = 10;
export const PISO_FOLGA_DB = 4;
// Nada dentro do pedaço tirado (com as margens) passa do mesmo limite (senão pode ser fala que o Whisper não marcou).

/** O áudio medido (opcional): volume em janelas (medirEnergia) e silêncios do ffmpeg. */
export interface AudioDoRitmo {
  energia?: { passo_ms: number; db: number[] } | null;
  silencios?: Silencio[] | null;
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}%$]+/gu, "");

/** Palavras que abrem uma virada (pt e en). "só" só conta com "que" depois. */
const VIRADA_1 = new Set(["mas", "porem", "contudo", "entretanto", "todavia", "but", "however", "yet", "actually", "although"]);
const VIRADA_2 = new Set([
  "soque", "naverdade", "oproblema", "averdade", "osegredo", "oresultado", "oerro", "aideia", "aquestao", "sabeoque", "atequeum",
  "thetruth", "theproblem", "thesecret", "thething", "theresult", "heresthe", "andthen", "untilone",
]);
/** Números por extenso que pesam (fica de fora "um", "uma", "one": artigo e pronome demais). */
const NUMEROS = new Set([
  "dois", "duas", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "quinze", "vinte", "trinta", "quarenta", "cinquenta",
  "cem", "cento", "mil", "milhao", "milhoes", "bilhao", "metade", "dobro", "triplo", "porcento",
  "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "twenty", "fifty", "hundred", "thousand", "million", "billion", "half", "double", "percent",
]);

/** A palavra `i` abre uma virada? (uma palavra ou duas juntas). */
export function ehVirada(palavras: Pick<Palavra, "texto">[], i: number): boolean {
  const a = normal(palavras[i]?.texto ?? "");
  if (!a) return false;
  if (VIRADA_1.has(a)) return true;
  const b = normal(palavras[i + 1]?.texto ?? "");
  const c = normal(palavras[i + 2]?.texto ?? "");
  return VIRADA_2.has(a + b) || VIRADA_2.has(a + b + c);
}

/** A palavra é número (dígito, R$, % ou número por extenso que pesa)? */
export function ehNumero(texto: string): boolean {
  if (/\d/.test(texto)) return true;
  return NUMEROS.has(normal(texto));
}

/** Palavra forte: abre virada ou é número. É onde vai o punch-in e o respiro antes. */
export function ehForte(palavras: Pick<Palavra, "texto">[], i: number): boolean {
  return ehVirada(palavras, i) || ehNumero(palavras[i]?.texto ?? "");
}

const fimDeFrase = (t: string) => /[.!?…]["”']?$/.test(t.trim());

/** Quanto de [ini, fim) os trechos cobrem. */
function coberto(trechos: Trecho[], ini: number, fim: number): number {
  return trechos.reduce((s, t) => s + Math.max(0, Math.min(fim, t.fim_ms) - Math.max(ini, t.ini_ms)), 0);
}

function unir(trechos: Trecho[]): Trecho[] {
  const ord = trechos.filter((t) => t.fim_ms > t.ini_ms).map((t) => ({ ...t })).sort((a, b) => a.ini_ms - b.ini_ms);
  const out: Trecho[] = [];
  for (const t of ord) {
    const u = out[out.length - 1];
    if (u && t.ini_ms <= u.fim_ms) u.fim_ms = Math.max(u.fim_ms, t.fim_ms);
    else out.push(t);
  }
  return out;
}

function tirar(trechos: Trecho[], ini: number, fim: number): Trecho[] {
  return trechos.flatMap((t) => {
    if (fim <= t.ini_ms || ini >= t.fim_ms) return [t];
    return [{ ini_ms: t.ini_ms, fim_ms: ini }, { ini_ms: fim, fim_ms: t.fim_ms }].filter((x) => x.fim_ms > x.ini_ms);
  });
}

/** Trecho menor que isto, sem palavra dentro, entre dois cortes, é lasca de silêncio (um quadro que pisca e um estalo). */
export const MENOR_LASCA_MS = 250;

/**
 * Tira as lascas: trecho do meio (nem o primeiro nem o último) mais curto que MENOR_LASCA_MS e sem o meio de nenhuma
 * palavra. Some junto com os dois cortes em volta, que viram um só.
 */
function semLascas(trechos: Trecho[], palavras: Palavra[]): Trecho[] {
  return trechos.filter((t, i) => {
    if (i === 0 || i === trechos.length - 1 || t.fim_ms - t.ini_ms >= MENOR_LASCA_MS) return true;
    return palavras.some((p) => {
      const m = (p.ini_ms + Math.max(p.fim_ms, p.ini_ms)) / 2;
      return m >= t.ini_ms && m < t.fim_ms;
    });
  });
}

/** A palavra fica no vídeo (o meio dela cai num trecho)? */
const fica = (p: Palavra, trechos: Trecho[]) => {
  const m = (p.ini_ms + Math.max(p.fim_ms, p.ini_ms)) / 2;
  return trechos.some((t) => m >= t.ini_ms && m < t.fim_ms);
};

export interface ResultadoRitmo {
  trechos: Trecho[];
  /** Pausas apertadas (cada uma vira um jump cut novo ou um corte maior) e soltas (respiro devolvido). */
  apertadas: number;
  soltas: number;
  /** Pausas que pediam corte e ficaram como estavam (não comportam as folgas ou não têm ponto quieto). */
  recusadas: number;
  /** Quanto o vídeo final mudou (negativo = ficou mais curto). */
  delta_ms: number;
  /** Cada pedaço tirado pelo ritmo (tempo do original), para medir onde o corte caiu. */
  cortes: Trecho[];
}

/** Mediana do volume dentro das palavras (a régua do que é fala neste áudio). null sem energia. */
export function medianaDaFala(energia: AudioDoRitmo["energia"], palavras: Pick<Palavra, "ini_ms" | "fim_ms">[]): number | null {
  if (!energia?.db.length) return null;
  const { passo_ms, db } = energia;
  const v: number[] = [];
  for (const p of palavras) {
    for (let k = Math.floor(p.ini_ms / passo_ms); k * passo_ms < p.fim_ms && k < db.length; k++) if (k >= 0 && db[k] > -100) v.push(db[k]);
  }
  if (!v.length) return null;
  v.sort((x, y) => x - y);
  return v[Math.floor(v.length / 2)];
}

/** A régua do áudio: a mediana da fala e o volume até onde um ponto conta como silêncio. null sem energia. */
export function reguaDoAudio(energia: AudioDoRitmo["energia"], palavras: Pick<Palavra, "ini_ms" | "fim_ms">[]): { fala_db: number; silencio_db: number } | null {
  const fala = medianaDaFala(energia, palavras);
  if (fala === null || !energia) return null;
  const ord = [...energia.db].sort((x, y) => x - y);
  const piso = ord[Math.floor(ord.length / 10)];
  return { fala_db: fala, silencio_db: Math.min(fala - CORTE_MINIMO_DB, Math.max(fala - CORTE_ABAIXO_DA_FALA_DB, piso + PISO_FOLGA_DB)) };
}

/** Volume no ponto `t` de um corte: o maior das duas janelas que encostam nele (o que sai antes e o que entra depois). */
export function volumeNoCorte(energia: { passo_ms: number; db: number[] }, t: number): number {
  const { passo_ms, db } = energia;
  const k = Math.floor(t / passo_ms);
  const em = (i: number) => db[Math.min(db.length - 1, Math.max(0, i))];
  return Math.max(em(k - 1), em(k));
}

/** O maior volume dentro de [ini, fim). */
function picoEntre(energia: { passo_ms: number; db: number[] }, ini: number, fim: number): number {
  const { passo_ms, db } = energia;
  let m = -120;
  for (let k = Math.floor(ini / passo_ms); k * passo_ms < fim && k < db.length; k++) if (k >= 0) m = Math.max(m, db[k]);
  return m;
}

/**
 * Onde tirar até `remover` ms da pausa [a, b] (fim de uma palavra, começo da seguinte), dentro de um trecho só (nada
 * já cortado no meio). Com energia: o pedaço e MARGEM_SILENCIO_MS de cada lado abaixo do limite de silêncio, a
 * FOLGA_COM_AUDIO_MS ou mais do tempo do Whisper, as pontas no ponto mais quieto; se o pedaço inteiro não cabe no
 * silêncio, tira menos (até `menor`). Sem energia, com silêncios do ffmpeg: o pedaço dentro de um silêncio, a
 * FOLGA_FALA_MS das palavras; sem nada: a fração de sempre, puxada para dentro das folgas. null quando não comporta.
 */
function ondeCortar(a: number, b: number, remover: number, fica: number, cobertos: Trecho[], audio: AudioDoRitmo, regua: ReturnType<typeof reguaDoAudio>, menor: number): Trecho | null {
  const e = audio.energia?.db.length ? audio.energia : null;
  const folga = e && regua ? FOLGA_COM_AUDIO_MS : FOLGA_FALA_MS;
  const lo = a + folga;
  if (b - folga - lo < Math.min(remover, menor)) return null;
  const inteiro = (ini: number, tam: number) => cobertos.some((t) => ini >= t.ini_ms && ini + tam <= t.fim_ms);
  const preferido = (tam: number) => Math.min(b - folga - tam, Math.max(lo, Math.round(a + fica * FRACAO_DEPOIS)));
  if (e && regua) {
    const passo = Math.max(5, Math.min(e.passo_ms, 20));
    // Do pedaço inteiro para baixo: o maior que cabe no silêncio medido, com a margem dos dois lados.
    for (let tam = remover; tam >= menor; tam -= passo) {
      const hi = b - folga - tam;
      const cands: { ini: number; nota: number }[] = [];
      for (let ini = lo; ini <= hi; ini += passo) {
        if (!inteiro(ini, tam)) continue;
        if (picoEntre(e, ini - MARGEM_SILENCIO_MS, ini + tam + MARGEM_SILENCIO_MS) > regua.silencio_db) continue;
        cands.push({ ini, nota: Math.max(volumeNoCorte(e, ini), volumeNoCorte(e, ini + tam)) });
      }
      if (!cands.length) continue;
      // O mais quieto; empate (1 dB) fica com o mais perto da posição de sempre.
      const min = Math.min(...cands.map((c) => c.nota));
      const pref = preferido(tam);
      const melhor = cands.filter((c) => c.nota <= min + 1).reduce((m, c) => (Math.abs(c.ini - pref) < Math.abs(m.ini - pref) ? c : m));
      return { ini_ms: Math.round(melhor.ini), fim_ms: Math.round(melhor.ini) + tam };
    }
    return null;
  }
  const hi = b - folga - remover;
  if (hi < lo) return null;
  const pref = preferido(remover);
  if (audio.silencios) {
    const sil = audio.silencios.filter((s) => s.fim_ms - s.ini_ms >= remover);
    // O pedaço inteiro num silêncio do ffmpeg, o mais perto da posição de sempre.
    const cands = sil
      .map((s) => Math.min(hi, Math.max(lo, Math.min(s.fim_ms - remover, Math.max(s.ini_ms, pref)))))
      .filter((ini) => inteiro(ini, remover) && sil.some((s) => ini >= s.ini_ms && ini + remover <= s.fim_ms));
    if (!cands.length) return null;
    const ini = cands.reduce((m, x) => (Math.abs(x - pref) < Math.abs(m - pref) ? x : m));
    return { ini_ms: ini, fim_ms: ini + remover };
  }
  return inteiro(pref, remover) ? { ini_ms: pref, fim_ms: pref + remover } : null;
}

/** Fronteira de frase: a palavra de antes fecha com pontuação ou a pausa já é de frase. */
const fronteiraDeFrase = (texto: string, pausa: number) => /[.!?…,;:]["”']?$/.test(texto.trim()) || pausa >= PAUSA_DE_FRASE_MS;

export interface OpcoesRitmo {
  /**
   * O movimento alterna o enquadre em cada corte (estilo com punch-in): o corte mínimo cai para
   * MENOR_CORTE_COM_ENQUADRE_MS. Sem isso (movimento "nenhum"), vale MENOR_CORTE_DE_PAUSA_MS.
   */
  enquadreNoCorte?: boolean;
}

/**
 * Aplica o ritmo às pausas entre palavras que ficam no vídeo. Para cada par de palavras seguidas que ficam (sem
 * palavra cortada entre elas, senão o corte já existe e é de outra regra): a pausa que fica é a do nível (maior antes
 * de virada/número e no fim de frase), nunca menos que as duas folgas. Pausa maior que isso + o corte mínimo sai no
 * ponto mais quieto (ondeCortar); corte curto só na fronteira de frase, e nunca a menos de ENTRE_CORTES_MS de outro
 * corte. Pausa menor que o alvo, com silêncio cortado no original, ganha respiro de volta (no calmo e antes da
 * virada) sem perder o corte. Trechos fora das falas (imagem antes da 1ª palavra, piso de duração) ficam como estão.
 * `audio`: energia e silêncios do vídeo (a edição automática tem; o ajuste por voz, não: aí vale só a folga).
 */
export function aplicarRitmo(trechos: Trecho[], palavras: Palavra[], nivel: NivelRitmo, audio: AudioDoRitmo = {}, op: OpcoesRitmo = {}): ResultadoRitmo {
  const p = RITMOS[nivel];
  const antes = coberto(trechos, 0, Number.MAX_SAFE_INTEGER);
  const regua = reguaDoAudio(audio.energia, palavras);
  const folga = audio.energia?.db.length && regua ? FOLGA_COM_AUDIO_MS : FOLGA_FALA_MS;
  const menor = op.enquadreNoCorte ? MENOR_CORTE_COM_ENQUADRE_MS : MENOR_CORTE_DE_PAUSA_MS;
  let out = unir(trechos);
  let apertadas = 0;
  let soltas = 0;
  let recusadas = 0;
  const cortes: Trecho[] = [];
  // Distância em vídeo final do ponto `x` (tempo do original) até o corte mais perto (emendas entre trechos).
  const longeDeCorte = (x: number) => out.slice(0, -1).every((t) => coberto(out, Math.min(t.fim_ms, x), Math.max(t.fim_ms, x)) >= ENTRE_CORTES_MS);
  const idx = palavras.map((_, i) => i).filter((i) => fica(palavras[i], out));
  for (let k = 0; k + 1 < idx.length; k++) {
    const i = idx[k];
    const j = idx[k + 1];
    // Palavra cortada no meio (hesitação, recomeço): o silêncio em volta é de outra regra.
    if (j !== i + 1) continue;
    const a = palavras[i].fim_ms;
    const b = palavras[j].ini_ms;
    if (b - a <= 0) continue;
    const alvo = Math.max(2 * folga, ehForte(palavras, j) ? p.respiro_virada_ms : fimDeFrase(palavras[i].texto) ? p.fim_de_frase_ms : p.pausa_max_ms);
    const ficou = coberto(out, a, b);
    if (ficou > alvo + menor) {
      const corte = ondeCortar(a, b, ficou - alvo, alvo, out, audio, regua, menor);
      const tirado = corte ? corte.fim_ms - corte.ini_ms : 0;
      const jaCortada = ficou < b - a;
      // Pausa que já tem corte (apertar não cria pulo novo) ou pausa morta longa: sai sempre. Corte curto (pulo novo
      // por pouco tempo): só na fronteira de frase e longe dos outros cortes.
      const vale = corte && (jaCortada || tirado >= CORTE_CURTO_MS || (fronteiraDeFrase(palavras[i].texto, b - a) && longeDeCorte(corte.ini_ms)));
      if (corte && vale) {
        out = semLascas(tirar(out, corte.ini_ms, corte.fim_ms), palavras);
        cortes.push(corte);
        apertadas++;
      } else recusadas++;
    } else if (ficou < alvo - 60 && b - a > ficou + 60) {
      // Devolve respiro: até o alvo, sem passar do silêncio do original, mantendo o corte (um corte a menos é um pulo
      // de imagem a menos: o calmo respira, mas não corta menos). Sem ponto quieto para o pulo, fica como estava.
      const quer = Math.min(alvo, b - a);
      const sobra = b - a - quer;
      if (sobra < menor) continue;
      const inteira = unir([...out, { ini_ms: a, fim_ms: b }]);
      const corte = ondeCortar(a, b, sobra, quer, inteira, audio, regua, menor);
      // ondeCortar pode tirar menos que a sobra (o silêncio não comporta tudo): aí o "respiro" voltaria com segundos de
      // pausa e respiração. Só devolve quando o corte novo tira a sobra inteira (folga de um passo de energia).
      if (corte && corte.fim_ms - corte.ini_ms >= sobra - 20) {
        out = semLascas(tirar(inteira, corte.ini_ms, corte.fim_ms), palavras);
        cortes.push(corte);
        soltas++;
      }
    }
  }
  const depois = coberto(out, 0, Number.MAX_SAFE_INTEGER);
  return { trechos: out, apertadas, soltas, recusadas, delta_ms: depois - antes, cortes };
}

/**
 * Sem a troca de enquadre no corte (o render sai sem zoom: VPS sem "zooms", ou o founder tirou o movimento), o corte de
 * pausa abaixo de MENOR_CORTE_DE_PAUSA_MS vira um pulo pequeno que parece defeito: é o ritmo refeito com
 * enquadreNoCorte false. Junta os trechos separados por um corte assim que só tirou silêncio (nenhuma palavra no meio);
 * corte que tirou fala (hesitação, recomeço) e corte maior ficam.
 */
export function semCortesDeEnquadre(trechos: Trecho[], palavras: Pick<Palavra, "ini_ms" | "fim_ms">[]): Trecho[] {
  const ord = [...trechos].sort((a, b) => a.ini_ms - b.ini_ms);
  const out: Trecho[] = [];
  for (const t of ord) {
    const u = out[out.length - 1];
    const vao = u ? t.ini_ms - u.fim_ms : Infinity;
    const temFala = u ? palavras.some((p) => (p.ini_ms + Math.max(p.fim_ms, p.ini_ms)) / 2 >= u.fim_ms && (p.ini_ms + Math.max(p.fim_ms, p.ini_ms)) / 2 < t.ini_ms) : true;
    if (u && vao > 0 && vao < MENOR_CORTE_DE_PAUSA_MS && !temFala) u.fim_ms = t.fim_ms;
    else out.push({ ...t });
  }
  return out;
}
