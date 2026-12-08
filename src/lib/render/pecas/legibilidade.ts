// Rodada 15, volta final (Bruno: "faça uma auditoria em todos os negócios que você cria para ver se dá para ler, se
// está legível, se está grande; as pessoas não querem dar zoom"): a auditoria de legibilidade de TODA lâmina antes de
// sair. O que dá para corrigir no desenho é corrigido aqui (contraste baixo vira a cor que lê; o bloco de texto colado numa
// ponta de uma lâmina meio vazia vai para o centro); o que não dá vira achado, que o portão (mede) e a amostra mostram.
// Puro (sem Node, sem React).
import { bestTextOn, contrastRatio, shade } from "@/lib/color";
import { CORPO, RAZAO_TITULO_CORPO } from "./composicoes";
import type { Diagrama, Elemento, Ret, TextoDesenho } from "./diagrama";
import { fracaoVazia } from "./vazio";

/** Contraste mínimo: 4,5 no texto comum; 3 na letra grande (48 px ou mais em 1080), como a WCAG. */
export const CONTRASTE_MIN = { comum: 4.5, grande: 3 } as const;
/** Acima disto de área vazia, a lâmina de texto é "metade vazia" (o print, que é o app sobre o fundo, fica de fora). */
export const VAZIO_LEGIVEL_MAX = 0.42;

export type AchadoLegibilidade =
  | { tipo: "corpo-pequeno"; fs: number; minimo: number }
  | { tipo: "razao"; titulo: number; corpo: number; maximo: number }
  | { tipo: "contraste"; cor: string; fundo: string; razao: number; minimo: number }
  | { tipo: "vazio"; fracao: number; maximo: number };

const LEGIVEIS = new Set(["titulo", "texto", "item"]);
/** O número gigante ("14%", "R$ 2.200", "8 dias") é cartaz: fica fora da razão título/corpo. */
const NUMERO = /^[^\p{L}]*(?:R\$|US\$)?[^\p{L}]*\d[\d.,]*\s*(%|°|x|mil|milh(?:ão|ões)|k|h|horas?|min|minutos?|dias?|semanas?|m[eê]s|meses|anos?|vezes)?[^\p{L}]*$/iu;
/** Marcador (o número na bolinha da lista) e rótulo em caixa alta ("ANTES", "DEPOIS"): sinal, não texto de leitura. */
const ehMarcador = (t: TextoDesenho) => {
  const s = t.paragrafos.join(" ").trim();
  return s.length <= 3 || (!!t.caixaAlta && s.split(/\s+/).length <= 2);
};
const ehNumero = (t: TextoDesenho) => NUMERO.test(t.paragrafos.join(" ").replace(/\u00a0/g, " ").trim());
const textos = (d: Diagrama) => d.elementos.filter((e): e is TextoDesenho => e.tipo === "texto" && e.paragrafos.some((p) => p.trim()));
const contem = (r: Ret, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/**
 * O fundo atrás de um texto: a última caixa de cor lisa desenhada antes dele que cobre o meio do texto; uma imagem por
 * cima dela (foto) deixa o fundo desconhecido (o véu e a sombra cuidam). Sem nada, o fundo da lâmina.
 */
function atras(d: Diagrama, k: number): { cor: string; j: number } | null {
  const t = d.elementos[k] as TextoDesenho;
  const cx = t.x + t.w / 2;
  const cy = t.y + Math.min(t.h, t.fs * t.lh) / 2;
  for (let j = k - 1; j >= 0; j--) {
    const e = d.elementos[j];
    if (!contem(e as Ret, cx, cy)) continue;
    if (e.tipo === "imagem") return null;
    if (e.tipo === "caixa") {
      if (e.degrade) return null;
      if (e.cor && /^#[0-9a-f]{6}$/i.test(e.cor)) return { cor: e.cor, j };
      if (e.cor) return null;
    }
  }
  return /^#[0-9a-f]{6}$/i.test(d.fundo) ? { cor: d.fundo, j: -1 } : null;
}
const fundoAtras = (d: Diagrama, k: number) => atras(d, k)?.cor ?? null;

/** Letra grande (48 px ou mais em 1080) e o marcador (número na bolinha, rótulo) leem com contraste 3. */
const minimoDo = (t: TextoDesenho, u: number) => (t.fs >= 48 * u || ehMarcador(t) ? CONTRASTE_MIN.grande : CONTRASTE_MIN.comum);

/**
 * Corrige o que dá no desenho: (1) texto com contraste abaixo do mínimo sobre um fundo liso troca para a cor que mais
 * lê (branco ou a tinta); (2) lâmina só de texto (sem imagem) com mais de VAZIO_LEGIVEL_MAX vazia e o bloco de texto
 * colado no alto ou na base vai para o centro óptico da área útil.
 */
export function corrigirLegibilidade(d: Diagrama, u: number): Diagrama {
  let els: Elemento[] = [...d.elementos];
  els.forEach((e, k) => {
    if (e.tipo !== "texto" || !e.paragrafos.some((p) => p.trim()) || e.sombra) return;
    const fundo = atras({ ...d, elementos: els }, k);
    if (!fundo || !/^#[0-9a-f]{6}$/i.test(e.cor)) return;
    const minimo = minimoDo(e, u);
    if (contrastRatio(e.cor, fundo.cor) >= minimo) return;
    const cor = bestTextOn(fundo.cor, ["#ffffff", "#16130f"]);
    els[k] = { ...e, cor };
    // Cor de tom médio (nem o branco nem a tinta chegam ao mínimo): a caixa de trás escurece (texto branco) ou clareia
    // (texto escuro) um pouco, até ler. O fundo da lâmina fica como a marca pediu.
    const caixa = fundo.j >= 0 ? els[fundo.j] : null;
    if (contrastRatio(cor, fundo.cor) >= minimo || caixa?.tipo !== "caixa") return;
    for (let passo = 0.02; passo <= 0.16; passo += 0.02) {
      const nova = shade(fundo.cor, cor === "#ffffff" ? -passo : passo);
      if (contrastRatio(cor, nova) < minimo) continue;
      els = els.map((x) => (x.tipo === "caixa" && x.cor === fundo.cor ? { ...x, cor: nova } : x));
      break;
    }
  });
  const semImagem = !els.some((e) => e.tipo === "imagem");
  if (!d.vazioIntencional && semImagem && d.util && fracaoVazia({ ...d, elementos: els }) > VAZIO_LEGIVEL_MAX) {
    const legiveis = els.filter((e): e is TextoDesenho => e.tipo === "texto" && LEGIVEIS.has(e.campo));
    if (legiveis.length) {
      const topo = Math.min(...legiveis.map((t) => t.y));
      const base = Math.max(...legiveis.map((t) => t.y + t.h));
      // O centro óptico fica um pouco acima do meio (45%).
      const alvo = d.util.y + (d.util.h - (base - topo)) * 0.45;
      const dy = alvo - topo;
      if (Math.abs(dy) > 24 * u) {
        const dentro = (e: Elemento) => e.y >= topo - 40 * u && e.y + e.h <= base + 40 * u && e.w < d.w * 0.98;
        els = els.map((e) => {
          if (e.tipo === "texto" && !LEGIVEIS.has(e.campo)) return e;
          if (e.tipo !== "texto" && !dentro(e)) return e;
          if (e.tipo === "texto") return { ...e, y: e.y + dy, caixa: { ...e.caixa, y: e.caixa.y + dy } };
          return { ...e, y: e.y + dy };
        });
      }
    }
  }
  return { ...d, elementos: els };
}

/**
 * Os achados de legibilidade de uma lâmina já desenhada: corpo abaixo do mínimo, título acima de RAZAO_TITULO_CORPO
 * vezes o corpo, contraste abaixo do mínimo e área vazia acima de VAZIO_LEGIVEL_MAX. `u`: a escala (lado menor / 1080).
 */
export function auditarLegibilidade(d: Diagrama, u: number): AchadoLegibilidade[] {
  const out: AchadoLegibilidade[] = [];
  const ts = textos(d);
  const corpo = ts.find((t) => t.campo === "texto");
  const titulo = ts.find((t) => t.campo === "titulo" && !ehNumero(t));
  // O print (texto de app) tem a letra dele; o corpo do print também conta no mínimo.
  for (const t of ts.filter((x) => (x.campo === "texto" || x.campo === "item") && !ehMarcador(x))) {
    if (t.fs + 0.5 < CORPO.min * u * 0.98) out.push({ tipo: "corpo-pequeno", fs: Math.round(t.fs / u), minimo: CORPO.min });
  }
  if (titulo && corpo && !d.vazioIntencional && titulo.fs > corpo.fs * RAZAO_TITULO_CORPO + 1) {
    out.push({ tipo: "razao", titulo: Math.round(titulo.fs / u), corpo: Math.round(corpo.fs / u), maximo: RAZAO_TITULO_CORPO });
  }
  d.elementos.forEach((e, k) => {
    if (e.tipo !== "texto" || !LEGIVEIS.has(e.campo) || !e.paragrafos.some((p) => p.trim()) || e.sombra) return;
    const fundo = fundoAtras(d, k);
    if (!fundo || !/^#[0-9a-f]{6}$/i.test(e.cor)) return;
    const razao = contrastRatio(e.cor, fundo);
    const minimo = minimoDo(e, u);
    if (razao < minimo) out.push({ tipo: "contraste", cor: e.cor, fundo, razao: Math.round(razao * 100) / 100, minimo });
  });
  if (!d.vazioIntencional && !d.elementos.some((e) => e.tipo === "imagem")) {
    const v = fracaoVazia(d);
    if (v > VAZIO_LEGIVEL_MAX) out.push({ tipo: "vazio", fracao: Math.round(v * 100) / 100, maximo: VAZIO_LEGIVEL_MAX });
  }
  return out;
}

/** O achado em uma frase para o founder ou para a folha. */
export function frasesDaAuditoria(a: AchadoLegibilidade): string {
  switch (a.tipo) {
    case "corpo-pequeno":
      return `letra do texto em ${a.fs} px, abaixo de ${a.minimo}`;
    case "razao":
      return `título ${a.titulo} px com o texto em ${a.corpo} px (mais de ${a.maximo} vezes)`;
    case "contraste":
      return `contraste ${a.razao} entre o texto (${a.cor}) e o fundo (${a.fundo}), abaixo de ${a.minimo}`;
    case "vazio":
      return `${Math.round(a.fracao * 100)}% da lâmina vazia`;
  }
}
