// R21, estabilidade do juiz de fidelidade (registrada na revisão 9, Sax p1): a mesma frase de legenda, com o mesmo texto e as mesmas
// fontes, foi aprovada na revisão 8, bloqueada em duas avaliações da revisão 9 e aprovada na final; cada bloqueio custou um reparo.
// Três freios, sem afrouxar o portão (o juiz continua sendo a rede de segurança):
//  1. memória por frase: a frase que uma avaliação aprovou, com o mesmo hash de fontes, não reabre só porque OUTRA lâmina mudou;
//  2. confirmação focada: antes de bloquear, uma 2ª pergunta curta sobre cada frase apontada ("as fontes sustentam? com o trecho");
//     só cai o achado que a confirmação sustenta E cujo trecho de fonte o código confere nas fontes;
//  3. temperatura 0 no juiz, nos modelos que aceitam (o Sonnet 5.5 e o Haiku 5.5 recusam temperatura: lá o padrão do provedor vale).
// Ligado só com DECISOES_BRUNO_R20=1 e DECISOES_BRUNO_R21=1.
import { z } from "zod";
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";
import { medirCusto } from "@/lib/llm/medidor";
import type { PostGerado } from "@/lib/types";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { corrido, fontesNumeradas, textosDoPost } from "./fidelidade";
import { portaoDoAchado, type AchadoDeFidelidade, type ResultadoDoJuiz } from "./fidelidade-juiz";

const frases = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

/** Todas as frases do post (lâminas, gancho e todas as legendas), no texto corrido de comparar. */
export function frasesDoPost(p: PostGerado): string[] {
  const vistas = new Set<string>();
  for (const t of textosDoPost(p)) for (const f of frases(t.texto)) { const c = corrido(f); if (c.length >= 12) vistas.add(c); }
  return [...vistas];
}

/** As frases aprovadas guardadas no carimbo, só se o hash das fontes é o mesmo (fonte nova invalida a memória). */
export function memoriaDaFidelidade(p: PostGerado, fontesHash: string): string[] {
  const c = p.fidelidade_publicacao;
  return decisoesBrunoR21Ligada() && c && c.estado === "aprovado" && c.fontes_hash === fontesHash ? c.frases_aprovadas ?? [] : [];
}

const jaAprovado = (trecho: string, memoria: readonly string[]) => { const c = corrido(trecho); return !!c && memoria.some((f) => f.includes(c) || c.includes(f)); };

const comAchados = (r: ResultadoDoJuiz, achados: AchadoDeFidelidade[]): ResultadoDoJuiz => ({ ...r, achados, portao: achados.map(portaoDoAchado) });

/** Tira os achados sobre frase que uma avaliação anterior já aprovou (mesmas fontes). */
export function semAchadosJaAprovados(r: ResultadoDoJuiz, memoria: readonly string[]): { r: ResultadoDoJuiz; dispensados: AchadoDeFidelidade[] } {
  if (!memoria.length || !r.achados.length) return { r, dispensados: [] };
  const dispensados = r.achados.filter((a) => jaAprovado(a.trecho, memoria));
  return dispensados.length ? { r: comAchados(r, r.achados.filter((a) => !dispensados.includes(a))), dispensados } : { r, dispensados: [] };
}

const confirmacaoSchema = z.object({ frases: z.array(z.object({ i: z.number().int(), sustentada: z.boolean(), trecho_da_fonte: z.string().default("") })).default([]) });

export const SISTEMA_CONFIRMACAO_R21 = `Você confere frases de um post de empresa contra as FONTES dela (o que a empresa contou ao sistema). Recebe FRASES numeradas que um revisor apontou como não sustentadas. Para cada uma responda se as FONTES a sustentam: sustentada=true só quando as FONTES dizem isso (mesmo com outras palavras, desde que o fato e os números sejam os mesmos) e, nesse caso, copie em trecho_da_fonte o trecho das FONTES que a sustenta, exatamente como está. Se não há trecho que sustente, sustentada=false e trecho_da_fonte vazio. Não aceite suposição, generalização nem detalhe que as FONTES não trazem. Responda só JSON: {"frases":[{"i":0,"sustentada":false,"trecho_da_fonte":""}]}`;

/**
 * A 2ª pergunta, focada só nas frases apontadas. Dispensa o achado que a confirmação sustenta com um trecho que o código encontra nas
 * fontes. Fora do ar ou fora do formato: nenhum achado cai (o bloqueio segue como o juiz decidiu).
 */
export async function confirmarAchados(llm: LLM, r: ResultadoDoJuiz, fontes: readonly (string | null | undefined)[]): Promise<{ r: ResultadoDoJuiz; dispensados: AchadoDeFidelidade[]; dolares: number }> {
  if (!decisoesBrunoR21Ligada() || !r.achados.length) return { r, dispensados: [], dolares: 0 };
  try {
    const pedido = `FRASES:\n${r.achados.map((a, i) => `${i}. «${a.trecho}»`).join("\n")}\n\nFONTES:\n${fontesNumeradas(fontes).join("\n").slice(0, 24_000)}`;
    const m = await medirCusto(() => llm.gerar(SISTEMA_CONFIRMACAO_R21, pedido));
    const lido = confirmacaoSchema.safeParse(extrairJson(m.valor));
    if (!lido.success) return { r, dispensados: [], dolares: m.dolares };
    const nasFontes = corrido(fontes.filter(Boolean).join(" "));
    const sustentadas = new Set(lido.data.frases.filter((f) => f.sustentada && f.trecho_da_fonte.trim() && nasFontes.includes(corrido(f.trecho_da_fonte))).map((f) => f.i));
    const dispensados = r.achados.filter((_, i) => sustentadas.has(i));
    return { r: dispensados.length ? comAchados(r, r.achados.filter((_, i) => !sustentadas.has(i))) : r, dispensados, dolares: m.dolares };
  } catch (e) {
    console.warn(`[fidelidade] a confirmação não rodou; o bloqueio segue: ${e instanceof Error ? e.message.slice(0, 60) : "erro"}`);
    return { r, dispensados: [], dolares: 0 };
  }
}

/** Memória, depois confirmação, sobre o veredito do juiz. Sem achado, nada a fazer (e nenhuma chamada extra). */
export async function estabilizarVeredito(llm: LLM | null, r: ResultadoDoJuiz, post: PostGerado, fontes: readonly (string | null | undefined)[], fontesHash: string): Promise<ResultadoDoJuiz> {
  if (!decisoesBrunoR21Ligada() || !r.achados.length) return r;
  const m1 = semAchadosJaAprovados(r, memoriaDaFidelidade(post, fontesHash));
  if (m1.dispensados.length) console.info(`[fidelidade] ${m1.dispensados.length} achado(s) sobre frase já aprovada com as mesmas fontes: dispensado(s)`);
  if (!m1.r.achados.length || !llm) return m1.r;
  const m2 = await confirmarAchados(llm, m1.r, fontes);
  if (m2.dispensados.length) console.info(`[fidelidade] ${m2.dispensados.length} achado(s) que a confirmação focada sustenta com trecho das fontes: dispensado(s)`);
  return { ...m2.r, dolares: r.dolares + m2.dolares };
}
