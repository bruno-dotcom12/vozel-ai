// Pontuação de volta quando o whisper devolve a fala quase sem ponto (medido em 01/10/2026 nas transcrições de
// .teste-video: 1 de 30 veio com 109 palavras e nenhum ponto; o normal é uma frase a cada 8 a 21 palavras). Sem ponto,
// os cortes por frase ("deixa com N segundos", take ruim) não acham onde cortar e a legenda sai sem pontuação.
// O Haiku só põe pontuação e maiúscula; se qualquer palavra mudar, sair ou entrar, a resposta é descartada e a
// transcrição fica como veio.
import type { LLM } from "@/lib/llm";
import { comTarefa, medirCusto } from "@/lib/llm/medidor";
import type { Palavra, Transcricao } from "./contrato";

export const TAREFA_PONTUAR = "video_pontuacao";
/** Abaixo disso a fala é curta demais para precisar (um "oi, tudo bem" de 5 palavras). */
const MIN_PALAVRAS = 30;
/** Uma frase a cada 40 palavras ou menos que isso: falta pontuação (o pior caso bom medido foi 1 a cada 40). */
const PALAVRAS_POR_PONTO = 40;

const fimDeFrase = (s: string) => /[.!?…]["”')]*$/.test(s.trim());
const chave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function precisaPontuar(palavras: Pick<Palavra, "texto">[]): boolean {
  if (palavras.length < MIN_PALAVRAS) return false;
  const pontos = palavras.filter((p) => fimDeFrase(p.texto)).length;
  return pontos * PALAVRAS_POR_PONTO < palavras.length;
}

const SISTEMA = `Você recebe a transcrição de uma fala, sem pontuação. Devolva o MESMO texto, com as MESMAS palavras na MESMA ordem, só pondo pontuação (. , ? ! …) e maiúscula no começo das frases e nos nomes próprios.
Não troque, não corrija, não acrescente e não tire nenhuma palavra, nem as muletas ("tipo", "né", "é"), nem os palavrões. Não junte nem separe palavras.
Responda só com o texto pontuado, sem aspas e sem explicação.`;

/** Formas pontuadas do modelo, se as palavras forem exatamente as mesmas da transcrição; senão null. */
export function formasPontuadas(palavras: Pick<Palavra, "texto">[], resposta: string): string[] | null {
  const pedacos = resposta.trim().split(/\s+/).filter((p) => chave(p));
  if (pedacos.length !== palavras.filter((p) => chave(p.texto)).length) return null;
  const out: string[] = [];
  let j = 0;
  for (const p of palavras) {
    if (!chave(p.texto)) { out.push(p.texto); continue; }
    if (chave(pedacos[j]) !== chave(p.texto)) return null;
    out.push(pedacos[j++]);
  }
  return out;
}

/**
 * Põe a pontuação de volta quando falta (precisaPontuar). Qualquer falha (sem LLM, erro, palavra mudada) devolve a
 * transcrição como veio, com custo 0 ou o que já foi gasto.
 */
export async function pontuarSeFaltar(t: Transcricao, llm: LLM | null): Promise<{ transcricao: Transcricao; dolares: number; pontuou: boolean }> {
  if (!llm || !precisaPontuar(t.palavras)) return { transcricao: t, dolares: 0, pontuou: false };
  let dolares = 0;
  try {
    const r = await comTarefa(TAREFA_PONTUAR, () => medirCusto(() => llm.gerar(SISTEMA, t.palavras.map((p) => p.texto).join(" "))));
    dolares = r.dolares;
    const formas = formasPontuadas(t.palavras, r.valor);
    if (!formas) return { transcricao: t, dolares, pontuou: false };
    const palavras = t.palavras.map((p, i) => ({ ...p, texto: formas[i] }));
    return { transcricao: { ...t, palavras, texto: formas.join(" ") }, dolares, pontuou: true };
  } catch {
    return { transcricao: t, dolares, pontuou: false };
  }
}
