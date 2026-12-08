import { contrastRatio } from "@/lib/color";

export type EstiloDoGrifo = "marcador" | "sublinhado" | "palavra_cor" | "caixa_invertida";
/** Contraste mínimo do texto grifado com o fundo que ele realmente tem (decisão do Bruno, 11/10: grifo legível, sempre). */
export const CONTRASTE_DO_GRIFO = 4.5;

/** #rgb, #rrggbb, rgb() e rgba() (o alfa é ignorado: o texto 92% branco lê como branco) viram #rrggbb; o resto, undefined. */
export function paraHex(c: string | undefined | null): string | undefined {
  const t = (c ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  const m = t.match(/^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/);
  if (!m) return undefined;
  return `#${[m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
}

/** A primeira cor que lê sobre o fundo com o contraste pedido; nenhuma lê, a que mais lê. */
function corQueLe(fundo: string, candidatas: (string | undefined)[]): string {
  const c = candidatas.filter((x): x is string => /^#[0-9a-f]{6}$/i.test(x ?? ""));
  return c.find((x) => contrastRatio(x, fundo) >= CONTRASTE_DO_GRIFO) ?? c.reduce((m, x) => (contrastRatio(x, fundo) > contrastRatio(m, fundo) ? x : m), c[0] ?? "#111111");
}

/**
 * O estilo de grifo que lê de verdade (R21). `fundoReal` é o fundo que fica atrás da palavra: o papel ou a cor da lâmina, ou, sobre
 * foto, a luz medida da foto sob o véu (null = sobre foto sem medição, em que a palavra só em cor nunca vale). Regras:
 * - palavra em cor: só se a cor lê (4,5) no fundo real; senão vira marcador;
 * - marcador (cor da marca atrás da palavra): só se a letra lê (4,5) sobre a cor da marca e a marca se distingue do fundo (1,5);
 *   senão vira caixa invertida;
 * - caixa invertida: a letra da caixa é a cor que lê sobre a cor do texto (4,5), nunca a da marca por obrigação;
 * - sublinhado: só se a linha se vê (3) no fundo real; senão marcador.
 * Independe de marca, nicho ou conteúdo.
 */
export function grifoLegivel(entrada: { estilo?: EstiloDoGrifo; corTexto: string; corMarcada?: string; marca: string; fundoReal: string | null; fundoGrifo?: string }): { tipo: EstiloDoGrifo; corNaCaixa: string } {
  const o = {
    ...entrada,
    corTexto: paraHex(entrada.corTexto) ?? "#ffffff", corMarcada: paraHex(entrada.corMarcada), marca: paraHex(entrada.marca) ?? "#000000",
    fundoReal: entrada.fundoReal === null ? null : paraHex(entrada.fundoReal) ?? null, fundoGrifo: paraHex(entrada.fundoGrifo),
  };
  const corNaCaixa = corQueLe(o.corTexto, [o.fundoGrifo, o.marca, "#111111", "#ffffff"]);
  const estilo = o.estilo ?? (o.corMarcada ? "palavra_cor" : "marcador");
  // O marcador também precisa aparecer: a cor da marca igual ao fundo some e o grifo deixa de existir.
  const marcadorLe = contrastRatio(o.corTexto, o.marca) >= CONTRASTE_DO_GRIFO && (!o.fundoReal || contrastRatio(o.marca, o.fundoReal) >= 1.5);
  const semMarcador = (): EstiloDoGrifo => (marcadorLe ? "marcador" : "caixa_invertida");
  if (estilo === "caixa_invertida") return { tipo: "caixa_invertida", corNaCaixa };
  if (estilo === "palavra_cor") {
    const le = !!o.corMarcada && !!o.fundoReal && contrastRatio(o.corMarcada, o.fundoReal) >= CONTRASTE_DO_GRIFO && contrastRatio(o.corMarcada, o.corTexto) >= 1.8;
    return { tipo: le ? "palavra_cor" : semMarcador(), corNaCaixa };
  }
  if (estilo === "sublinhado") {
    const linha = o.corMarcada ?? o.marca;
    return { tipo: o.fundoReal && contrastRatio(linha, o.fundoReal) < 3 ? semMarcador() : "sublinhado", corNaCaixa };
  }
  return { tipo: semMarcador(), corNaCaixa };
}
