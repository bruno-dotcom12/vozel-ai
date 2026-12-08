// Rodada 12 (Lente): o "o que regravar" do vídeo gravado, pela IA que assiste (o resto é medida, em revisao.ts).
// Nasceu como protótipo (01/10/2026): a revisão do vídeo gravado pelo founder antes de editar. O Gemini assiste ao vídeo (imagem e
// áudio) com o roteiro ao lado e diz, em português simples, se há rosto no primeiro segundo, se o gancho falado é o do
// roteiro, como estão a luz, o áudio e o enquadramento 9:16, e o que regravar. Só o protótipo e o teste
// (docs/pesquisa/teste-revisao-video-gemini.md); a função entra no produto na rodada de vídeo. Fora do provedor do
// motor: chama o Gemini direto (gemini-video.ts), nunca por LLM_PROVIDER.
import { z } from "zod";
import { extrairJson } from "@/lib/engine/schema";
import { apagarVideoGemini, enviarVideoGemini, gerarComVideoGemini, type OpGeminiVideo } from "@/lib/llm/gemini-video";

export interface RoteiroParaRevisao {
  gancho: string;
  cenas?: { fala: string }[];
}

export const LUZ = ["boa", "escura", "estourada", "contraluz", "irregular"] as const;
export const AUDIO = ["bom", "baixo", "ruido", "eco", "estourado", "sem_fala"] as const;

const revisaoSchema = z.object({
  rosto_no_primeiro_segundo: z.boolean(),
  gancho_falado: z.string().max(400).nullable().catch(null),
  gancho_bate: z.boolean(),
  luz: z.enum(LUZ).catch("irregular"),
  audio: z.enum(AUDIO).catch("bom"),
  vertical_9x16: z.boolean(),
  // R12: cada item pode vir como frase ou como {o_que_fazer, segundo, trecho}.
  regravar: z.array(z.union([
    z.string().max(300),
    z.object({ o_que_fazer: z.string().max(300), segundo: z.coerce.number().min(0).max(3600).nullable().optional().catch(null), trecho: z.string().max(200).nullable().optional().catch(null) }),
  ])).max(6).catch([]),
  pronto: z.boolean(),
});

/** Um ponto do "o que regravar": a frase, o segundo do vídeo e a fala naquele ponto (quando a IA disse). */
export interface PontoRegravar {
  texto: string;
  segundo: number | null;
  trecho: string | null;
}

export type RevisaoGravacao = Omit<z.infer<typeof revisaoSchema>, "regravar"> & {
  regravar: string[];
  /** R12: os mesmos itens, com o segundo e a fala quando vierem. */
  pontos?: PontoRegravar[];
};

export const SISTEMA_REVISAO = `Você revisa o vídeo que um founder gravou no celular para virar Reels, antes da edição. Você recebe o vídeo e o roteiro que ele deveria seguir.
Responda só com JSON, sem texto fora dele:
{"rosto_no_primeiro_segundo": bool, "gancho_falado": "o que ele fala nos primeiros 3 segundos, palavra por palavra, ou null se não fala", "gancho_bate": bool, "luz": "boa|escura|estourada|contraluz|irregular", "audio": "bom|baixo|ruido|eco|estourado|sem_fala", "vertical_9x16": bool, "regravar": ["..."], "pronto": bool}
Regras:
- rosto_no_primeiro_segundo: true só se um rosto humano aparece de frente, inteiro e reconhecível, no primeiro segundo.
- gancho_bate: true se o que ele fala no começo diz o mesmo que o gancho do roteiro (palavras parecidas valem; outro assunto ou outra frase de abertura não).
- luz e audio: julgue o que vê e ouve. "ruido" é barulho de fundo que atrapalha entender a fala.
- vertical_9x16: true se o vídeo é em pé, no formato de celular.
- regravar: no máximo 4 itens, cada um {"o_que_fazer": "uma frase curta, em português simples, dizendo o que fazer de diferente (ex.: Comece direto pela frase do gancho, sem cumprimentar.)", "segundo": o segundo do vídeo onde o problema aparece (número) ou null se é do vídeo todo (luz, formato, barulho constante), "trecho": a fala naquele ponto, curta, ou null}. Só aponte o que você de fato vê ou ouve; se nada precisa regravar, deixe vazio. Não invente defeito, não elogie, sem jargão técnico, sem travessão.
- Aponte também, se houver: palavrão, música ou vídeo de outra pessoa, logo ou marca de outra empresa em destaque.
- Se vierem FATOS MEDIDOS pelo sistema no pedido, eles estão certos: não contradiga e não repita o que eles já dizem.
- pronto: true se dá para editar e postar sem regravar.`;

/** O pedido com o roteiro (e, se houver, medidas que o servidor já tem). */
export function pedidoRevisao(r: RoteiroParaRevisao, extras = ""): string {
  const cenas = (r.cenas ?? []).map((c, i) => `${i + 1}. ${c.fala}`).join("\n");
  return `Roteiro\nGancho: ${r.gancho}${cenas ? `\nFalas:\n${cenas}` : ""}${extras ? `\n\n${extras}` : ""}\n\nRevise a gravação.`;
}

/** A resposta do modelo no formato da revisão, ou null se não der para ler. */
export function lerRevisao(texto: string): RevisaoGravacao | null {
  try {
    const r = revisaoSchema.safeParse(extrairJson(texto));
    if (!r.success) return null;
    const limpo = (t: string) => t.replace(/\s*[—–]\s*/g, ", ").trim();
    const pontos: PontoRegravar[] = r.data.regravar
      .map((x) => (typeof x === "string" ? { texto: limpo(x), segundo: null, trecho: null } : { texto: limpo(x.o_que_fazer), segundo: x.segundo ?? null, trecho: x.trecho?.trim() || null }))
      .filter((p) => p.texto);
    return { ...r.data, regravar: pontos.map((p) => p.texto), pontos };
  } catch {
    return null;
  }
}

/** Sobe o vídeo, pede a revisão e apaga o vídeo do Gemini. */
export async function revisarGravacaoGemini(
  video: Buffer | Uint8Array,
  mime: string,
  roteiro: RoteiroParaRevisao,
  op: Pick<OpGeminiVideo, "chave" | "modelo"> & Partial<OpGeminiVideo> & { fatos?: string },
): Promise<{ revisao: RevisaoGravacao | null; bruto: string; dolares: number; ms: number }> {
  const t0 = Date.now();
  const arquivo = await enviarVideoGemini(video, mime, "gravacao", op);
  try {
    // R12: as medidas do código vão como fatos (fatosParaIA), para a IA não contradizer o que não erra.
    const r = await gerarComVideoGemini(arquivo, mime, SISTEMA_REVISAO, pedidoRevisao(roteiro, op.fatos ?? ""), { fps: 1, ...op });
    return { revisao: lerRevisao(r.texto), bruto: r.texto, dolares: r.dolares, ms: Date.now() - t0 };
  } finally {
    await apagarVideoGemini(arquivo.name, op);
  }
}
