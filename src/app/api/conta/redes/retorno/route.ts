import { appOrigin } from "@/lib/assinatura/config";
import { requireConta } from "@/lib/auth/scope";
import { ErroPublicacao, papelSchema, redeSchema, retornoDaConexao } from "@/lib/publicacao";
import { voltaComResultado, VOLTA_PADRAO, voltaInterna } from "@/lib/publicacao/volta";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/** Redireciona para a página do app de onde o founder saiu (só caminho interno), com o resultado da conexão. */
function voltar(volta: string, resultado: Record<string, string>): Response {
  let destino: string;
  try { destino = `${appOrigin()}${voltaComResultado(volta, resultado)}`; } catch { return new Response("Indisponível.", { status: 503 }); }
  return new Response(null, { status: 302, headers: { location: destino, "cache-control": "no-store" } });
}

/**
 * Volta do OAuth da Zernio (?rede=&papel=&volta=&connected=&profileId=&accountId=&username=). Confere na Zernio que a conta é
 * do perfil deste workspace e da rede pedida, guarda só os ids e volta para `volta` (conferida de novo: só /app...) com
 * redes=ok ou redes=erro&motivo=.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const volta = voltaInterna(q.get("volta")) ?? VOLTA_PADRAO;
  const rede = redeSchema.safeParse(q.get("rede"));
  if (!rede.success) return voltar(volta, { redes: "erro", motivo: "Rede desconhecida." });
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/redes/retorno" });
    const papel = papelSchema.safeParse(q.get("papel"));
    await retornoDaConexao(scope, { rede: rede.data, perfilId: q.get("profileId"), contaId: q.get("accountId"), papel: papel.success ? papel.data : undefined });
    return voltar(volta, { redes: "ok", rede: rede.data });
  } catch (error) {
    const motivo = error instanceof ErroPublicacao ? error.message : "Não deu para concluir a conexão. Tente de novo.";
    return voltar(volta, { redes: "erro", rede: rede.data, motivo });
  }
}
