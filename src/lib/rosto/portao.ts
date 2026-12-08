// Rodada 18 (Lente): portão de idade e parecença das fotos novas do founder criadas por IA. Vale para qualquer gerador.
// A banca cega das fotos ultrarrealistas (07/10) mostrou que o defeito que sobra não é o realismo, é o rosto: foto que envelhece a pessoa, que
// não parece com ela ou que inventa o que ela não usa (óculos). Toda foto nova é lida por visão contra as referências antes de ir à tela:
// a que falha é refeita uma vez; na segunda falha, não vai (e o crédito volta). Na dúvida (sem leitura), a foto vai: o portão é uma rede,
// não um ponto único de falha, e o founder ainda aprova ou recusa cada foto. Pedido: docs/rodada-18/pedido-fotos-ultra-lente.md.
import { z } from "zod";
import type { AnexoLLM } from "@/lib/llm/anexos";
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";

/** Parecença mínima (de 1 a 5) para a foto ir ao founder. A R10 mediu 3,3 a 3,7 de média nas fotos que ele aprovava. */
export const PARECENCA_MINIMA = 3;

export const IDADES_PORTAO = ["igual", "um_pouco_mais_velha", "claramente_mais_velha", "mais_nova"] as const;

const leituraSchema = z.object({
  mesma_pessoa: z.number().int().min(1).max(5),
  idade: z.enum(IDADES_PORTAO),
  motivo: z.string().trim().max(300).optional(),
});
export type LeituraPortao = z.infer<typeof leituraSchema>;

export type VeredictoPortao = { ok: true } | { ok: false; motivo: "idade" | "parecenca" };

/**
 * A foto vai ao founder? Falha quando envelhece a pessoa de forma clara ou quando não parece com ela. "Um pouco mais velha" passa: a tela
 * já avisa que a foto pode parecer mais velha (decisão do Bruno, 07/10), e recusar toda foto levemente mais velha refaria quase todas.
 */
export function decidirPortao(l: Pick<LeituraPortao, "mesma_pessoa" | "idade">): VeredictoPortao {
  if (l.idade === "claramente_mais_velha") return { ok: false, motivo: "idade" };
  if (l.mesma_pessoa < PARECENCA_MINIMA) return { ok: false, motivo: "parecenca" };
  return { ok: true };
}

/** A resposta do modelo de visão, ou null quando não serve (nunca um veredito inventado). */
export function lerRespostaPortao(texto: string): LeituraPortao | null {
  let bruto: unknown;
  try {
    bruto = extrairJson(texto);
  } catch {
    return null;
  }
  const r = leituraSchema.safeParse(bruto);
  return r.success ? r.data : null;
}

export const SISTEMA_PORTAO = `Você confere uma foto nova criada por IA de uma pessoa contra fotos REAIS dela. Responde só com JSON, sem nada fora dele.

A primeira imagem é a FOTO NOVA. As seguintes são as FOTOS DE REFERÊNCIA reais da pessoa. Compare só o ROSTO da pessoa principal: formato do rosto, olhos, sobrancelhas, nariz, boca, queixo, linha do cabelo e idade aparente. Roupa, cabelo solto ou preso, cenário, luz, expressão e ângulo NÃO contam como semelhança ou diferença.

- "mesma_pessoa": de 1 a 5. 5: sem dúvida a mesma pessoa; 4: muito parecida; 3: parece ser a mesma, com diferenças; 2: parece outra pessoa; 1: claramente outra.
- "idade": a idade aparente da foto nova contra as referências: "igual", "um_pouco_mais_velha" (até uns 3 anos), "claramente_mais_velha" (uns 5 anos ou mais, rosto mais marcado ou mais largo) ou "mais_nova".
- "motivo": uma frase curta, só se a nota for 3 ou menos ou a idade não for "igual". Cite o que viu (por exemplo, óculos que ela não usa nas referências, rosto mais largo, traços de outra pessoa).

Formato: {"mesma_pessoa":4,"idade":"igual","motivo":""}`;

export interface ResultadoPortao {
  veredito: VeredictoPortao;
  /** O modelo respondeu algo que serviu. Sem leitura, o veredito é "ok" (na dúvida a foto vai). */
  lido: boolean;
  leitura?: LeituraPortao;
  /** Quanto a leitura custou, em dólares, quando o chamador mede. */
  dolares?: number;
}

/** Lê a foto nova contra as referências (até 3). Qualquer falha de leitura deixa a foto passar. */
export async function conferirComVisao(nova: Buffer, referencias: Buffer[], llm: LLM | null): Promise<ResultadoPortao> {
  const passa: ResultadoPortao = { veredito: { ok: true }, lido: false };
  if (!llm?.gerarComAnexos || !referencias.length) return passa;
  const anexos: AnexoLLM[] = [nova, ...referencias.slice(0, 3)].map((b) => ({ mime: "image/jpeg", dadosBase64: b.toString("base64") }));
  const prompt = `A primeira imagem é a FOTO NOVA. As ${Math.min(referencias.length, 3)} seguintes são as FOTOS DE REFERÊNCIA reais da pessoa.`;
  try {
    const leitura = lerRespostaPortao(await llm.gerarComAnexos(SISTEMA_PORTAO, prompt, anexos));
    if (!leitura) return passa;
    return { veredito: decidirPortao(leitura), lido: true, leitura };
  } catch {
    return passa;
  }
}
