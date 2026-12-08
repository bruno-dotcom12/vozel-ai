// Kit de marca do vídeo (estudo-identidade-de-marca-no-video.md, 3.2): tom (registro) e energia da marca, por SINAIS, nunca por nicho. Os sinais, do mais ao menos
// confiável: o texto do tom da ficha, o arquétipo da identidade, a paleta (saturação e luz), a voz do feed do Instagram (emoji, exclamação, caixa alta) e a própria
// fala do vídeo (palavras por minuto e pausas). A fala pesa mais quando os sinais da marca faltam ou não existem, porque é o que de fato vai ao ar. Sem sinal nenhum:
// registro neutro-direto, energia média, confiança baixa. Puro (sem Node, sem rede).
import { hexToRgb, isNeutral, rgbToHsl } from "@/lib/color";
import type { Palavra } from "./contrato";

export const REGISTROS = ["sobrio", "caloroso", "direto", "elegante", "jovem"] as const;
export type Registro = (typeof REGISTROS)[number];
export type Energia = "baixa" | "media" | "alta";
export type Nivel = "alta" | "media" | "baixa";

const semAcento = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Vocabulário de TOM (como uma marca se descreve), não de nicho. Cada registro tem as palavras que o texto da ficha ou o arquétipo costuma usar. */
const VOCABULARIO: Record<Registro, RegExp> = {
  sobrio: /\b(sobri|serio|serieda|formal|institucional|tecnic|confiav|solid|rigor|discret|conservador|corporativ|austero|metodic|criterios|prudent|seguranc|credibilidad|calm[ao]s?\b|sereno|professional|profissional)/,
  elegante: /\b(elegan|premium|sofistic|refinad|editorial|requint|luxo|exclusiv|classic|atemporal|minimalist|curado|autoral|delicad|estetic)/,
  caloroso: /\b(calor|acolhed|proxim|human|amig|carinho|afet|empati|famil|cuidad|gentil|simpati|aconcheg|genuin|pertenc|comunidade|cuidado)/,
  direto: /\b(diret|objetiv|pratic|firme|assertiv|claro|clareza|sem rodeio|pe no chao|resolut|eficien|pragmat|honest|franco|transparent|sem enrolac)/,
  jovem: /\b(jovem|descontra|divertid|irreverent|bem[- ]humor|informal|leve|ousad|moderno|criativ|energet|vibrante|brincalh|espontane|ironic|zoei|inovador|rebelde|ludic)/,
};

export function registrosDoTexto(texto: string | null | undefined): Partial<Record<Registro, number>> {
  if (!texto) return {};
  const t = semAcento(texto);
  const achados: Partial<Record<Registro, number>> = {};
  for (const r of REGISTROS) {
    const n = t.match(new RegExp(VOCABULARIO[r].source, "g"))?.length ?? 0;
    if (n) achados[r] = Math.min(n, 2);
  }
  return achados;
}

export interface MedidaDaFala {
  palavras: number;
  /** Palavras por minuto, do começo ao fim da fala. */
  ppm: number;
  /** Fração do tempo gasta em pausas de meio segundo ou mais. */
  pausas: number;
  /** -1 (fala lenta e cheia de pausa) a +1 (fala rápida, colada). */
  pontos: number;
}

/** Mede o ritmo da fala pela transcrição com tempo por palavra. Fala curta demais não mede (null): 8 palavras e 3 s no mínimo. */
export function medirFala(palavras: readonly Palavra[] | null | undefined): MedidaDaFala | null {
  const ps = (palavras ?? []).filter((p) => p.texto.trim());
  if (ps.length < 8) return null;
  const ini = ps[0].ini_ms, fim = ps[ps.length - 1].fim_ms;
  const total = fim - ini;
  if (total < 3000) return null;
  let pausa = 0;
  for (let i = 1; i < ps.length; i++) {
    const folga = ps[i].ini_ms - ps[i - 1].fim_ms;
    if (folga >= 500) pausa += folga;
  }
  const ppm = Math.round((ps.length / total) * 60_000);
  const pausas = Math.min(1, pausa / total);
  let pontos = ppm < 110 ? -1 : ppm < 135 ? -0.5 : ppm < 165 ? 0 : ppm < 195 ? 0.5 : 1;
  if (pausas > 0.3) pontos -= 0.3;
  return { palavras: ps.length, ppm, pausas: Math.round(pausas * 100) / 100, pontos: Math.max(-1, Math.min(1, pontos)) };
}

export interface SinaisDoFeed { posts: number; emoji: number; exclamacoes: number; caixaAlta: number }

const EMOJI = /\p{Extended_Pictographic}/gu;
/** Densidade por post de emoji, exclamação e palavras em caixa alta nas legendas reais da conta. Menos de 2 legendas: null (pouco para opinar). */
export function sinaisDoFeed(legendas: readonly string[] | null | undefined): SinaisDoFeed | null {
  const ls = (legendas ?? []).map((l) => l.trim()).filter(Boolean);
  if (ls.length < 2) return null;
  let emoji = 0, exclamacoes = 0, caixaAlta = 0;
  for (const l of ls) {
    emoji += l.match(EMOJI)?.length ?? 0;
    exclamacoes += l.match(/!/g)?.length ?? 0;
    caixaAlta += (l.match(/\b[A-ZÀ-Ý]{4,}\b/g) ?? []).length;
  }
  return { posts: ls.length, emoji: emoji / ls.length, exclamacoes: exclamacoes / ls.length, caixaAlta: caixaAlta / ls.length };
}

export interface EntradaDoTom {
  tomDaFicha?: string | null;
  arquetipo?: string | null;
  /** Cores que a marca mostrou de fato (destaque e primária), em hex. Vazio ou só neutras: sem sinal de paleta. */
  cores?: readonly string[];
  feed?: SinaisDoFeed | null;
  fala?: MedidaDaFala | null;
}

export interface TomDaMarca {
  registro: Registro;
  energia: Energia;
  /** Quais sinais falaram (ex.: ficha.tom, identidade.arquetipo, paleta, feed, fala). Vazio: nenhum, valores neutros. */
  de: string[];
  confianca_registro: Nivel;
  confianca_energia: Nivel;
}

/** Quanto cada registro "empurra" a energia (a marca sozinha, sem a fala). */
const ENERGIA_DO_REGISTRO: Record<Registro, number> = { jovem: 0.6, caloroso: 0.3, direto: 0.2, elegante: -0.4, sobrio: -0.5 };

export function tomEEnergia(e: EntradaDoTom): TomDaMarca {
  const pontos: Record<Registro, number> = { sobrio: 0, caloroso: 0, direto: 0, elegante: 0, jovem: 0 };
  const de: string[] = [];
  const soma = (achados: Partial<Record<Registro, number>>, peso: number) => { for (const r of REGISTROS) pontos[r] += (achados[r] ?? 0) * peso; };

  const daFicha = registrosDoTexto(e.tomDaFicha);
  if (Object.keys(daFicha).length) { soma(daFicha, 3); de.push("ficha.tom"); }
  const doArquetipo = registrosDoTexto(e.arquetipo);
  if (Object.keys(doArquetipo).length) { soma(doArquetipo, 2); de.push("identidade.arquetipo"); }

  // Paleta: quem tem cor viva e quente fala mais alto; cor escura e dessaturada fala sério.
  const vivas = (e.cores ?? []).filter((c) => hexToRgb(c) && !isNeutral(c)).map((c) => rgbToHsl(hexToRgb(c)!));
  let energiaDaPaleta = 0;
  if (vivas.length) {
    const sat = vivas.reduce((a, c) => a + c.s, 0) / vivas.length;
    const luz = vivas.reduce((a, c) => a + c.l, 0) / vivas.length;
    const quente = vivas.some((c) => c.h < 50 || c.h > 330);
    if (sat >= 0.6 && luz >= 0.35 && luz <= 0.72) { pontos.jovem += 1; if (quente) pontos.caloroso += 1; energiaDaPaleta = 0.3; de.push("paleta"); }
    else if (sat < 0.35 && luz < 0.4) { pontos.sobrio += 1; pontos.elegante += 0.5; energiaDaPaleta = -0.3; de.push("paleta"); }
    else if (quente && sat >= 0.35) { pontos.caloroso += 0.7; de.push("paleta"); }
  } else if ((e.cores ?? []).some((c) => hexToRgb(c))) {
    pontos.sobrio += 0.5; energiaDaPaleta = -0.15; de.push("paleta");
  }

  let energiaDoFeed = 0;
  if (e.feed) {
    const f = e.feed;
    if (f.emoji >= 1) { pontos.jovem += 1; pontos.caloroso += 0.5; energiaDoFeed += 0.2; }
    if (f.exclamacoes >= 1) { pontos.jovem += 0.5; pontos.caloroso += 0.5; pontos.direto += 0.5; energiaDoFeed += 0.3; }
    if (f.caixaAlta >= 0.5) { pontos.direto += 0.7; energiaDoFeed += 0.2; }
    if (f.emoji < 0.2 && f.exclamacoes < 0.2) { pontos.sobrio += 0.5; pontos.elegante += 0.3; energiaDoFeed -= 0.2; }
    de.push("legendas_do_feed");
  }

  const fala = e.fala ?? null;
  const temSinalDaMarca = de.length > 0;
  if (fala) {
    // A fala desempata o registro só quando a marca não disse nada: fala rápida e colada é direta; lenta e cheia de pausa é sóbria.
    if (!temSinalDaMarca) { if (fala.pontos >= 0.5) pontos.direto += 1; else if (fala.pontos <= -0.5) pontos.sobrio += 0.6; }
    de.push("fala");
  }

  const ordem = [...REGISTROS].sort((a, b) => pontos[b] - pontos[a] || REGISTROS.indexOf(a) - REGISTROS.indexOf(b));
  const melhor = ordem[0];
  const sem = pontos[melhor] <= 0;
  // Sem sinal nenhum (ou empate de ponta a ponta): neutro-direto.
  const registro: Registro = sem ? "direto" : melhor;
  const margem = pontos[melhor] - pontos[ordem[1]];

  const energiaDaMarca = Math.max(-1, Math.min(1, ENERGIA_DO_REGISTRO[registro] * (sem ? 0 : 1) + energiaDaPaleta + energiaDoFeed));
  const fortesDaMarca = Object.keys(daFicha).length > 0 || Object.keys(doArquetipo).length > 0;
  let valor = energiaDaMarca;
  if (fala) {
    const pesoFala = !temSinalDaMarca ? 1 : fortesDaMarca ? 0.5 : 0.8;
    valor = (1 - pesoFala) * energiaDaMarca + pesoFala * fala.pontos;
  }
  const energia: Energia = valor < -0.25 ? "baixa" : valor > 0.25 ? "alta" : "media";

  const fontesDoRegistro = de.filter((d) => d !== "fala").length;
  const confianca_registro: Nivel = sem ? "baixa" : fontesDoRegistro >= 2 && margem >= 2 ? "alta" : fontesDoRegistro >= 1 && margem >= 1 ? "media" : "baixa";
  const concordam = fala && temSinalDaMarca ? Math.sign(Math.round(fala.pontos * 2)) === Math.sign(Math.round(energiaDaMarca * 2)) : false;
  const confianca_energia: Nivel = fala && temSinalDaMarca ? (concordam ? "alta" : "media") : fala ? "media" : temSinalDaMarca ? "media" : "baixa";
  return { registro, energia, de, confianca_registro, confianca_energia };
}
