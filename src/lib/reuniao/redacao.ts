// Redação das 3 frases da reunião de sexta (decisão do Bruno, 01/10): os números e o "o que muda" saem do código
// (montarReuniao), e o Haiku só reescreve em português natural. Uma checagem confere, frase por frase, que todo número
// e todo título entre aspas da frase nova estão na versão do código, e nada a mais; frase que falhar (ou a IA fora do
// ar) fica com a versão sem IA. O custo vai para o livro custos_ia com a tarefa "reuniao".
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";
import type { ReuniaoSexta } from "./sexta";

const FRASES = ["funcionou", "porque", "muda"] as const;
type Frase = (typeof FRASES)[number];

const SISTEMA = `Você revisa três frases de um resumo semanal para o dono de um pequeno negócio, em português do Brasil.
Reescreva cada frase para soar como uma pessoa falando, simples e direta, sem jargão de marketing.
Regras que não podem ser quebradas:
- Mantenha exatamente todos os números, porcentagens e textos entre aspas “assim”, na mesma grafia. Não acrescente número nenhum.
- Não acrescente fato, causa, promessa ou conselho que não esteja na frase. Não diga que algo vai viralizar nem garanta resultado.
- Sem travessão, sem emoji, sem exclamação. No máximo 40 palavras por frase.
- Fale com a pessoa por "você".
Devolva só este JSON: {"funcionou":"","porque":"","muda":""}.`;

/** Números (com decimal e %) e títulos entre aspas curvas de um texto, para comparar duas versões. */
export function fatosDaFrase(t: string): { numeros: string[]; aspas: string[] } {
  const numeros = (t.match(/\d+(?:[.,]\d+)*%?/g) ?? []).map((n) => n.replace(/%$/, "")).sort();
  const aspas = (t.match(/“[^”]+”/g) ?? []).sort();
  return { numeros, aspas };
}

const PROIBIDO = /—|–|!|grát|gratuit|viral|garant|promet|com certeza|sem dúvida/i;

/** A frase nova serve? Mesmos números e mesmos títulos entre aspas, nada proibido e tamanho razoável. */
export function fraseConfere(original: string, nova: unknown): nova is string {
  if (typeof nova !== "string" || !nova.trim()) return false;
  const a = fatosDaFrase(original);
  const b = fatosDaFrase(nova);
  const igual = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i]);
  if (!igual(a.numeros, b.numeros) || !igual(a.aspas, b.aspas)) return false;
  if (PROIBIDO.test(nova) && !PROIBIDO.test(original)) return false;
  const palavras = nova.trim().split(/\s+/).length;
  return palavras <= Math.max(45, original.split(/\s+/).length * 1.6);
}

/**
 * A reunião com as frases reescritas pelo modelo rápido, cada uma só se passar na checagem. `reescritas` diz quantas
 * ficaram com a versão da IA. Nunca lança: sem modelo, prazo estourado ou resposta inválida, volta a versão do código.
 */
export async function redigirReuniao(r: ReuniaoSexta, llm: LLM | null, op: { prazoMs?: number } = {}): Promise<{ reuniao: ReuniaoSexta; reescritas: number }> {
  if (!llm) return { reuniao: r, reescritas: 0 };
  try {
    const pedido = JSON.stringify({ funcionou: r.funcionou, porque: r.porque, muda: r.muda });
    const prazo = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("prazo")), op.prazoMs ?? 20_000));
    const { comTarefa } = await import("@/lib/llm/medidor");
    const txt = await Promise.race([comTarefa("reuniao", () => llm.gerar(SISTEMA, pedido)), prazo]);
    const novo = (extrairJson(txt) ?? {}) as Partial<Record<Frase, unknown>>;
    const saida = { ...r };
    let reescritas = 0;
    for (const f of FRASES) {
      const n = novo[f];
      if (fraseConfere(r[f], n)) {
        saida[f] = n.trim();
        reescritas++;
      }
    }
    return { reuniao: saida, reescritas };
  } catch (e) {
    console.error(`[reuniao] redação sem IA: ${e instanceof Error ? e.message.slice(0, 80) : "erro"}`);
    return { reuniao: r, reescritas: 0 };
  }
}
