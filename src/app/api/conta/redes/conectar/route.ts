import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { appOrigin } from "@/lib/assinatura/config";
import { conectarRede, papelSchema, redeSchema } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { VOLTA_PADRAO, voltaInterna } from "@/lib/publicacao/volta";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

// volta: a página do app de onde o founder saiu (pathname + search), para voltar a ela depois do OAuth.
// papel (Rodada 8): "empresa" ou "pessoal" (o perfil do founder); sem ele, o de sempre da rede.
const corpoSchema = z.object({ rede: redeSchema, papel: papelSchema.optional(), volta: z.string().max(1000).optional() }).strict();

/**
 * Começa a conexão da rede pelo OAuth da Zernio: { rede, papel?, volta? } -> { url }. A Zernio volta para
 * /api/conta/redes/retorno, que redireciona para `volta` (só caminho interno do app; senão /app?aba=memoria).
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/redes/conectar" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 200));
    if (!parsed.success) return privateJson({ codigo: "rede_invalida", erro: "Escolha LinkedIn ou Instagram." }, 400);
    const q = new URLSearchParams({ rede: parsed.data.rede, volta: voltaInterna(parsed.data.volta) ?? VOLTA_PADRAO, ...(parsed.data.papel ? { papel: parsed.data.papel } : {}) });
    return privateJson({ url: await conectarRede(scope, parsed.data.rede, `${appOrigin()}/api/conta/redes/retorno?${q}`) });
  } catch (error) { return erroDePublicacao(error); }
}
