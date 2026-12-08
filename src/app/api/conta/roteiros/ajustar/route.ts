import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarRegras, MIN_EVIDENCIAS_MOTOR, roteiroDaTelaSchema } from "@/lib/aprendizado";
import { ajustarRoteiro, LIMITE_INSTRUCAO } from "@/lib/aprendizado/ajuste";
import { provedorConfigurado } from "@/lib/llm";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { reserveProviderFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";
import { comCreditos, voltouPergunta } from "@/lib/creditos";

export const runtime = "nodejs";
// Uma chamada ao Claude com o roteiro (e outra curta se sobrar tique de IA).
export const maxDuration = 90;

const corpoSchema = z.object({
  analise_id: z.string().trim().min(1).max(80),
  roteiro_id: z.string().trim().min(1).max(80),
  roteiro: roteiroDaTelaSchema,
  instrucao: z.string().trim().min(1).max(LIMITE_INSTRUCAO),
}).strict()
  .refine((b) => !b.roteiro.id || b.roteiro.id === b.roteiro_id, { message: "roteiro_id diferente do roteiro", path: ["roteiro_id"] })
  .refine((b) => b.roteiro.cenas.length >= 1 && b.roteiro.gancho.trim().length > 0, { message: "Roteiro sem gancho ou cenas.", path: ["roteiro"] });

/**
 * Ajusta o roteiro de vídeo pelo pedido do founder (texto ou fala transcrita). Resposta { status: "ok", roteiro,
 * mudancas } ou, se o pedido for ambíguo, { status: "pergunta", pergunta }. A tela guarda o roteiro novo e manda a
 * decisão "editado" com tipo "roteiro" para /api/conta/decisoes.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/roteiros/ajustar" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 60_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_adjust", erro: "Pedido de ajuste inválido." }, 400);
    const llm = provedorConfigurado("posts");
    if (!llm) return privateJson({ codigo: "ajuste_indisponivel", erro: "Ajustar por pedido não está disponível agora." }, 503);
    await reserveProviderFrequency(scope);
    const { roteiro: r, instrucao, roteiro_id } = parsed.data;
    const roteiro = { ...r, id: roteiro_id } as unknown as RoteiroVideo;
    // Roteiro é gravado pelo founder: valem as regras fortes do perfil founder.
    const regras = await listarRegras(scope)
      .then((rs) => rs.filter((x) => x.ativa && x.evidencias >= MIN_EVIDENCIAS_MOTOR && x.perfil === "founder").map((x) => x.regra))
      .catch(() => []);
    // Créditos do piloto (Rodada 11): o ajuste debita antes e estorna se falhar ou voltar com pergunta.
    return privateJson(await comCreditos(scope, "ajuste_post", () => ajustarRoteiro(roteiro, instrucao, { llm, regras }), { estornarSe: voltouPergunta }));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("ajuste sem resposta válida")) {
      console.error("[ajuste] roteiro: resposta inválida duas vezes");
      return privateJson({ codigo: "ajuste_falhou", erro: "Não consegui ajustar agora. Tente de novo ou escreva o pedido de outro jeito." }, 502);
    }
    return privateError(error);
  }
}
