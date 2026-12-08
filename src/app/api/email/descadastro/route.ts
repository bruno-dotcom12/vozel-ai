import { appOrigin } from "@/lib/assinatura/config";
import { privateError, privateJson } from "@/lib/auth/http";
import { descadastrarEmailSemanal } from "@/lib/semanal";

export const runtime = "nodejs";

/**
 * Descadastro em um clique do e-mail de domingo e dos avisos da Rodada 8 (token "a1."). POST com { t } em JSON (a página /descadastro) ou com ?t= na URL e o
 * corpo List-Unsubscribe=One-Click (o botão do Gmail e de outros, RFC 8058) -> { ok: true, email mascarado }.
 * Sem sessão: o token assinado do e-mail é a autorização. Token que não confere: 404 link_invalido.
 */
export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    let t = url.searchParams.get("t");
    const tipo = request.headers.get("content-type") ?? "";
    const texto = (await request.text().catch(() => "")).slice(0, 2_000);
    if (!t && tipo.includes("application/json")) {
      try { t = String((JSON.parse(texto) as { t?: unknown }).t ?? ""); } catch { t = null; }
    }
    // Rodada 8: os avisos (reunião de sexta, primeira hora, LinkedIn) têm token próprio, com o tipo dentro.
    if (t?.startsWith("a1.")) return privateJson(await (await import("@/lib/alertas/comum")).descadastrarAviso(t));
    return privateJson(await descadastrarEmailSemanal(t));
  } catch (error) { return privateError(error); }
}

/** Quem abre o link do cabeçalho no navegador vai para a página de confirmação. */
export async function GET(request: Request) {
  const t = new URL(request.url).searchParams.get("t") ?? "";
  let destino: string;
  try { destino = `${appOrigin()}/descadastro?t=${encodeURIComponent(t)}`; } catch { return new Response("Indisponível.", { status: 503 }); }
  return new Response(null, { status: 302, headers: { location: destino, "cache-control": "no-store" } });
}
