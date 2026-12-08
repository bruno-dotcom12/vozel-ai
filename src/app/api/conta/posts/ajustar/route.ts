import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarRegras, MIN_EVIDENCIAS_MOTOR, postDaTelaSchema } from "@/lib/aprendizado";
import { ajustarPost, LIMITE_INSTRUCAO } from "@/lib/aprendizado/ajuste";
import { provedorConfigurado } from "@/lib/llm";
import { reserveProviderFrequency } from "@/lib/workspace/frequency";
import type { PostGerado } from "@/lib/types";
import { marcarCusto } from "@/lib/llm/medidor";
import { comCreditos, voltouPergunta } from "@/lib/creditos";

export const runtime = "nodejs";
// Uma chamada ao Claude com o post (e, se sobrar tique, uma curta ao Haiku).
export const maxDuration = 90;

const corpoSchema = z.object({
  analise_id: z.string().trim().min(1).max(80),
  post_id: z.string().trim().min(1).max(80),
  post: postDaTelaSchema,
  instrucao: z.string().trim().min(1).max(LIMITE_INSTRUCAO),
}).strict().refine((b) => !b.post.id || b.post.id === b.post_id, { message: "post_id diferente do post", path: ["post_id"] });

const LEGENDAS_VAZIAS = { instagram: "", linkedin: "", x: "", facebook: "" };

/**
 * Ajusta o post pelo pedido do founder (texto ou fala transcrita). Resposta { status: "ok", post, mudancas,
 * refazer_capa } ou, se o pedido for ambíguo, { status: "pergunta", pergunta }. A tela guarda o post novo e manda
 * a decisão "editado" para /api/conta/decisoes.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/posts/ajustar" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 100_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_adjust", erro: "Pedido de ajuste inválido." }, 400);
    const llm = provedorConfigurado("posts");
    if (!llm) return privateJson({ codigo: "ajuste_indisponivel", erro: "Ajustar por pedido não está disponível agora." }, 503);
    await reserveProviderFrequency(scope);
    const { post: p, instrucao, post_id } = parsed.data;
    const post = {
      ...p,
      id: post_id,
      legendas: { ...LEGENDAS_VAZIAS, ...p.legendas },
      hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
    } as unknown as PostGerado;
    // Regras fortes do perfil do post entram no pedido; sem elas (ou fora do ar), o ajuste segue.
    const perfil = p.trilho ?? "founder";
    const regras = await listarRegras(scope)
      .then((rs) => rs.filter((r) => r.ativa && r.evidencias >= MIN_EVIDENCIAS_MOTOR && r.perfil === perfil).map((r) => r.regra))
      .catch(() => []);
    // Créditos do piloto (Rodada 11): o ajuste debita antes e estorna se falhar ou voltar com pergunta.
    return privateJson(await comCreditos(scope, "ajuste_post", () => ajustarPost(post, instrucao, { llm, rapido: provedorConfigurado("rapido", "tiques"), regras }), { estornarSe: voltouPergunta }));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("ajuste sem resposta válida")) {
      console.error("[ajuste] resposta inválida duas vezes");
      return privateJson({ codigo: "ajuste_falhou", erro: "Não consegui ajustar agora. Tente de novo ou escreva o pedido de outro jeito." }, 502);
    }
    return privateError(error);
  }
}
