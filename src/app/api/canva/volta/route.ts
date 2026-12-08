import { appOrigin } from "@/lib/assinatura/config";

export const runtime = "nodejs";

/**
 * Return URL do Canva ("Return navigation"): quem termina de editar volta para o app. O correlation_jwt não é usado
 * para nada, então não precisa ser validado.
 */
export async function GET() {
  try {
    return new Response(null, { status: 302, headers: { location: `${appOrigin()}/?canva=voltou`, "cache-control": "no-store" } });
  } catch {
    return new Response("Não configurado.", { status: 404 });
  }
}
