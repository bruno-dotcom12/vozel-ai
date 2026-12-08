// Rodada 19, Onda 5, J1 (decisão do Bruno, 07/10): as 16 notas dele (R18 e R19) como conjunto FRESCO do gabarito e teste de aceite de
// mudança no avaliador. O gabarito antigo (data/referencias-bruno/gabarito-notas.json, 310 notas até a R16, partição treino e teste) é
// majoritariamente do motor velho (a R8b); estas 16 são do motor de hoje, nunca entraram em treino de nada e por isso servem para dizer se uma
// mudança no avaliador ou nos portões melhora de verdade. O arquivo é à parte (data/referencias-bruno/gabarito-fresco-r19.json) porque os testes
// e os consumidores do antigo só esperam "treino" e "teste". Só servidor e scripts usam.
import type { Balde } from "@/lib/regras-motor/contrato";

export interface NotaFresca {
  id: string;
  post_id: string;
  rodada: "R18" | "R19";
  nicho: string;
  formato: string;
  balde: Balde;
  frase: string;
  laminas: { n: number; frase: string }[];
  /** O rótulo de erro da análise da Prisma (Onda 4): o primeiro problema que o Bruno aponta, todos os que cita e a etapa provável. */
  erro: { primeiro: string | null; categorias: string[]; etapa: string | null; evidencia: string };
  /** O que o avaliador de hoje deu ao post (guardado na geração); null quando o post nunca passou por ele (roteiro da R18). */
  avaliador: { nota: number; criterios: Record<string, number>; portoes: string[] } | null;
  /** O post como o Bruno leu; null para a NOZ (conta real, fora do git). */
  post: { tipo: string; texto: string; palavras: number } | null;
  parte: "aceite";
}

const BALDES: readonly string[] = ["postaria", "editaria", "jogaria"];

/** As notas do arquivo (o objeto inteiro ou só a lista). Tolerante: nota sem id, com balde fora dos três ou sem rodada é pulada; nunca lança. */
export function lerGabaritoFresco(bruto: unknown): NotaFresca[] {
  const lista = Array.isArray(bruto) ? bruto : (bruto as { notas?: unknown } | null)?.notas;
  if (!Array.isArray(lista)) return [];
  return (lista as Record<string, unknown>[]).flatMap((n) => {
    if (!n || typeof n !== "object" || typeof n.id !== "string" || !BALDES.includes(String(n.balde)) || (n.rodada !== "R18" && n.rodada !== "R19")) return [];
    return [n as unknown as NotaFresca];
  });
}

/** O texto do post como o gabarito antigo o guarda: lâminas numeradas (título e texto) e a legenda, sem gancho à parte. */
export function textoDoPostParaGabarito(p: { formato: string; laminas: { titulo?: string; texto?: string }[]; legenda?: string }): string {
  const rotulo = p.formato === "roteiro" ? "Cena" : "Lâmina";
  const corpo = p.laminas.map((l, i) => `${rotulo} ${i + 1}\n${[l.titulo, l.texto].filter((x) => x && x.trim()).join("\n")}`);
  return [...corpo, ...(p.legenda?.trim() ? [`Legenda\n${p.legenda.trim()}`] : [])].join("\n\n");
}

// ---------- A concordância do avaliador com o balde do Bruno ----------

const VALOR_DO_BALDE: Record<Balde, number> = { postaria: 3, editaria: 2, jogaria: 1 };

export interface PostComBalde {
  balde: Balde;
  nota: number;
  criterios: Record<string, number>;
}
export interface Concordancia {
  concorda: number;
  discorda: number;
  empata: number;
}

/** Nos pares de baldes diferentes, quantas vezes o critério (e a nota total) põe o balde melhor acima do pior, abaixo, ou empata. */
export function concordanciaPorCriterio(posts: readonly PostComBalde[]): Record<string, Concordancia> {
  const nomes = ["nota", ...new Set(posts.flatMap((p) => Object.keys(p.criterios)))];
  const saida: Record<string, Concordancia> = Object.fromEntries(nomes.map((n) => [n, { concorda: 0, discorda: 0, empata: 0 }]));
  for (let i = 0; i < posts.length; i++)
    for (let j = i + 1; j < posts.length; j++) {
      const [a, b] = [posts[i], posts[j]];
      if (a.balde === b.balde) continue;
      const [melhor, pior] = VALOR_DO_BALDE[a.balde] > VALOR_DO_BALDE[b.balde] ? [a, b] : [b, a];
      for (const n of nomes) {
        const [x, y] = n === "nota" ? [melhor.nota, pior.nota] : [melhor.criterios[n] ?? 0, pior.criterios[n] ?? 0];
        saida[n][x > y ? "concorda" : x < y ? "discorda" : "empata"]++;
      }
    }
  return saida;
}

// ---------- O teste de aceite ----------

const taxa = (c: Concordancia) => (c.concorda + c.discorda ? c.concorda / (c.concorda + c.discorda) : 0);
export const QUEDA_MAXIMA_NO_ANTIGO = 0.05;

export interface MedidaDeAceite {
  /** A concordância da nota (ou do critério que a mudança mexe) com o balde do Bruno nas 16 notas frescas. */
  fresco: Concordancia;
  /** O acerto balanceado no gabarito antigo (pegou os jogados fora e deixou passar os aprovados), 0 a 1. */
  antigo: number;
}

/**
 * A regra de aceite, pré-registrada: uma mudança no avaliador ou nos portões só vai ao ar se (1) a taxa de acerto no conjunto fresco sobe
 * (concorda sobre concorda mais discorda; empate fica fora) e (2) o acerto balanceado no gabarito antigo não cai mais que 0,05. Vale para
 * a nota e para cada pergunta ou portão: quem muda mede os dois antes e depois.
 */
export function aceiteDaMudanca(antes: MedidaDeAceite, depois: MedidaDeAceite): { aceita: boolean; motivo: string } {
  const [a, d] = [taxa(antes.fresco), taxa(depois.fresco)];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  if (d <= a) return { aceita: false, motivo: `o fresco não melhorou (${pct(a)} para ${pct(d)})` };
  if (depois.antigo < antes.antigo - QUEDA_MAXIMA_NO_ANTIGO) return { aceita: false, motivo: `o antigo caiu de ${antes.antigo.toFixed(2)} para ${depois.antigo.toFixed(2)} (mais que ${QUEDA_MAXIMA_NO_ANTIGO.toFixed(2)})` };
  return { aceita: true, motivo: `o fresco subiu de ${pct(a)} para ${pct(d)} e o antigo ficou em ${depois.antigo.toFixed(2)} (era ${antes.antigo.toFixed(2)})` };
}
