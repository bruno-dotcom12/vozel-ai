// Rodada 15 (Forja, item 7 do pedido): a medida da costura de uma peça, para ver se as checagens depois da escrita
// (tiques, português, portão) picotam o texto. Conta, no que a arte mostra (gancho e lâminas): palavras por frase e
// frases que começam ou se ligam por um conectivo de fala (então, mas, só que, porque, e aí, foi aí que...). Puro.
import type { PostGerado } from "@/lib/types";

const CONECTIVO = /(?:^|[^\p{L}])(entao|mas|so que|porque|por isso|e ai|foi ai que|foi quando|ate que|depois|quando|enquanto|so|tambem|ainda|agora|hoje|antes|e)(?=[^\p{L}]|$)/u;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((f) => f.trim()).filter((f) => /\p{L}/u.test(f));
const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export interface MedidaCostura {
  frases: number;
  palavras_por_frase: number;
  /** Parte das frases (0 a 1) com um conectivo de fala. */
  ligadas: number;
}

export function medirCostura(p: Pick<PostGerado, "gancho" | "slides">): MedidaCostura {
  const fs = [p.gancho ?? "", ...(p.slides ?? []).flatMap((s) => [s.titulo ?? "", s.texto ?? ""])].flatMap(frasesDe);
  if (!fs.length) return { frases: 0, palavras_por_frase: 0, ligadas: 0 };
  const total = fs.reduce((n, f) => n + palavras(f), 0);
  const ligadas = fs.filter((f) => CONECTIVO.test(semAcento(f))).length;
  return { frases: fs.length, palavras_por_frase: Math.round((total / fs.length) * 10) / 10, ligadas: Math.round((ligadas / fs.length) * 100) / 100 };
}

/** A linha do log: antes e depois das checagens. */
export const linhaDaCostura = (id: string, a: MedidaCostura, d: MedidaCostura) =>
  `[analyze] costura: ${id} frases ${a.frases}->${d.frases}, palavras por frase ${a.palavras_por_frase}->${d.palavras_por_frase}, ligadas ${a.ligadas}->${d.ligadas}`;

const LISTA_NO_GANCHO = /(?:^|[^\p{L}])(?:\d+|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(?:passos|coisas|dicas|erros|perguntas|sinais|motivos|formas|jeitos|itens|regras|documentos)(?=[^\p{L}]|$)/u;
const TITULO_DE_ITEM = /^\s*(?:\d{1,2}\s*[.)º°:-]|(?:passo|erro|dica|item|sinal|pergunta|regra|motivo)\s+\d{1,2}\b)/iu;

/**
 * Últimos consertos da R15 (o Bruno reprova passo a passo estático): a peça é uma lista parada? O gancho anuncia N
 * itens ("4 passos", "5 coisas"), o desenho é de lista, ou metade ou mais das lâminas do meio são item numerado, passo
 * ou checklist. Serve à escolha da amostra (história e caso ganham de lista no mesmo formato).
 */
export function ehListaParada(p: Pick<PostGerado, "gancho" | "slides" | "template">): boolean {
  if (p.template === "lista" || p.template === "checklist") return true;
  if (LISTA_NO_GANCHO.test(semAcento(p.gancho ?? ""))) return true;
  const meio = (p.slides ?? []).slice(1, -1);
  if (meio.length < 2) return false;
  const itens = meio.filter((s) => TITULO_DE_ITEM.test(s.titulo ?? "") || s.visual?.tipo === "passo" || s.visual?.tipo === "checklist").length;
  return itens / meio.length >= 0.5;
}
