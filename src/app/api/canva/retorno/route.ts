import { appOrigin } from "@/lib/assinatura/config";
import { canvaLigado, retornoCanva } from "@/lib/canva";

export const runtime = "nodejs";
// Troca o código, importa o post e espera o design antes de redirecionar.
export const maxDuration = 60;

/** Redirect URL do OAuth do Canva: termina a conexão e manda a pessoa direto para o design (ou para o app com ?canva=). */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  let destino: string;
  if (!canvaLigado()) {
    try { destino = `${appOrigin()}/?canva=desligado`; } catch { return new Response("Canva desligado.", { status: 404 }); }
  } else {
    destino = await retornoCanva({ code: q.get("code"), state: q.get("state"), error: q.get("error") });
  }
  return new Response(null, { status: 302, headers: { location: destino, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
