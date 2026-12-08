// Rodada 14: o que a conta diz sobre gente nas imagens (a escolha "quem aparece" e as fotos reais do founder). Só no
// servidor, com a sessão da conta. Falha (banco fora, sem contexto) vira o automático sem fotos: a lâmina que pedia o
// founder sai sem rosto, nunca com um rosto inventado no lugar dele.
import type { Scope } from "@/lib/assinatura/contrato";
import { midiaParaCapaAutomatica, pessoasDaMidia, type Midia, type MidiaGuardada } from "@/lib/midias/contrato";
import { conferirRostoDoPost, type PostParaRosto } from "@/lib/rosto/no-post";
import { ehQuemAparece, type GenteDaConta } from "./dna";

/** Até quantas fotos do founder entram no plano de um post (o plano usa uma por lâmina, sem repetir). */
export const MAX_FOTOS_FOUNDER = 6;

type MidiaFoto = Pick<Midia, "id" | "origem" | "status" | "analise" | "marcacao" | "usada_em">;

/**
 * As fotos do founder que o motor pode pôr sozinho numa lâmina: dele (marcação "Sou eu" ou criada a partir delas), com
 * o rosto visível, usáveis e sem marca de outra empresa; a pessoal (lazer, viagem) fica de fora. Ordem: a real antes da
 * criada com IA, depois a de mais qualidade e menos usada. R17: a criada com IA só com o consentimento ativo
 * (`consentimentoIA`; com DECISOES_BRUNO_R20, ausência de confirmação não autoriza).
 */
export function fotosDoFounder(midias: MidiaFoto[], op: { consentimentoIA?: boolean } = {}): NonNullable<GenteDaConta["fotosFounder"]> {
  return midias
    .filter((m) => m.origem !== "gerada_ia" || (process.env.DECISOES_BRUNO_R20 === "1" ? op.consentimentoIA === true : op.consentimentoIA !== false))
    .filter((m) => pessoasDaMidia(m as Pick<MidiaGuardada, "analise" | "marcacao" | "origem">) === "founder")
    .filter((m) => midiaParaCapaAutomatica(m as Pick<MidiaGuardada, "status" | "analise" | "marcacao">) && !!m.analise?.rosto && m.analise.cena !== "pessoal")
    .sort((a, b) => Number(a.origem === "gerada_ia") - Number(b.origem === "gerada_ia") || (b.analise!.qualidade - a.analise!.qualidade) || a.usada_em - b.usada_em)
    .slice(0, MAX_FOTOS_FOUNDER)
    .map((m) => ({ src: `midia:${m.id}`, ...(m.origem === "gerada_ia" ? { gerada_ia: true } : {}) }));
}

/** O post, como a rota o conhece, para conferir o rosto que o engine gravou nele. */
export type PostParaConferirRosto = PostParaRosto & { rosto_midia_id?: string | null; rosto_fecho_midia_id?: string; pedido_rosto?: string };

/** O post traz algo da regra do rosto (o engine gravou, ou a pessoa tirou)? Sem isso, a regra nova não liga neste post. */
export const postTemRosto = (p: PostParaConferirRosto): boolean => p.rosto_midia_id !== undefined || !!p.rosto_fecho_midia_id || !!p.pedido_rosto;

/**
 * A escolha e as fotos da conta. R17: com o `post`, confere o rosto que o engine gravou nele (a foto é da conta, o
 * consentimento está ativo, as travas passam) e devolve em `rostoDoPost`; a foto de IA só entra com o consentimento.
 */
export async function genteDaConta(scope: Scope, op: { post?: PostParaConferirRosto; quadro?: { w: number; h: number } } = {}): Promise<GenteDaConta> {
  const [{ carregarContexto }, { listarMidias }] = await Promise.all([import("@/lib/workspace/contexto"), import("@/lib/midias")]);
  const [ctx, midias, consentimentoIA] = await Promise.all([
    carregarContexto(scope).catch(() => null),
    listarMidias(scope, { usaveis: true, limite: 60 }).catch(() => [] as Midia[]),
    import("@/lib/rosto").then((r) => r.consentimentoDoRosto(scope)).catch(() => false),
  ]);
  const q = ctx?.dados?.quem_aparece;
  const preferencia = ehQuemAparece(q) ? q : "automatico";
  const rostoDoPost = op.post && postTemRosto(op.post) ? conferirRostoDoPost(op.post, { pref: preferencia, midias, consentimentoIA, quadro: op.quadro }) : undefined;
  return { preferencia, fotosFounder: fotosDoFounder(midias, { consentimentoIA }), ...(rostoDoPost ? { rostoDoPost } : {}) };
}
