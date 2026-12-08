// Rodada 14 (conserto da auditoria da imagem): o que o servidor sabe por conta própria, sem confiar no navegador.
// - O DNA e a mídia do viral vêm do radar (carregarDnas: banco e, de reserva, o arquivo do repo) pelo id do viral; o DNA
//   que veio no pedido não decide nada sobre referência.
// - De quem é o post (trilho), o tipo de pauta e o viral de origem vêm do post salvo na conta, não do pedido.
// Nunca lança: sem resposta, o chamador segue pelo caminho mais conservador (sem referência; trilho do founder).
import type { Scope } from "@/lib/assinatura/contrato";
import type { DnaDoViral } from "@/lib/radar/dna-banco";

/** O DNA e a mídia do viral pelo id, do radar. null sem registro (ou com falha). */
export async function dnaDoServidor(id: string): Promise<DnaDoViral | null> {
  if (!/^[\w-]{1,80}$/.test(id)) return null;
  try {
    const { carregarDnas } = await import("@/lib/radar/dna-banco");
    let cliente: Parameters<typeof carregarDnas>[1] = null;
    if (process.env.NODE_ENV !== "test" && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        cliente = (await import("@/lib/radar/analise-banco")).clienteRadar();
      } catch {
        cliente = null;
      }
    }
    return (await carregarDnas([id], cliente)).get(id) ?? null;
  } catch {
    return null;
  }
}

/** O que a imagem precisa do post salvo. */
export interface PostSalvo {
  trilho?: "founder" | "empresa";
  tipo_pauta?: string;
  formato_motor?: string;
  template?: string;
  viral?: { id: string; nicho: string };
}

/**
 * O post salvo na conta (id "<analise>-p<n>"), só se a pauta é deste workspace (lotes_gerados, pelo RLS da sessão).
 * null: id fora do formato, pauta de outra conta, sem análise salva ou banco fora.
 */
export async function postSalvoDaConta(scope: Scope, postId: string): Promise<PostSalvo | null> {
  const analiseId = postId.match(/^(.{1,80})-p\d+$/)?.[1];
  if (!analiseId) return null;
  try {
    const [{ clientFor }, { store }] = await Promise.all([import("@/lib/workspace/repository"), import("@/lib/store")]);
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id").eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).maybeSingle();
    if (error || !data) return null;
    const analise = await store.buscarAnalise(analiseId);
    const post = analise?.id === analiseId ? analise.posts.find((p) => p.id === postId) : undefined;
    if (!post) return null;
    const v = post.viral_origem;
    return {
      ...(post.trilho ? { trilho: post.trilho } : {}),
      ...(post.tipo_pauta ? { tipo_pauta: post.tipo_pauta } : {}),
      ...(post.formato_motor ? { formato_motor: post.formato_motor } : {}),
      template: post.template,
      ...(v?.id && v.nicho ? { viral: { id: v.id, nicho: v.nicho } } : {}),
    };
  } catch {
    return null;
  }
}
