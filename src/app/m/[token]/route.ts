import { abrirMaterial } from "@/lib/material";

/** Contexto da rota com o parâmetro dinâmico (Next 16: params é uma Promise). */
type Contexto = { params: Promise<{ token: string }> };

export const runtime = "nodejs";

// Rodada 11: o link do material que vai na DM. O token (HMAC, sem banco) aponta o PDF no R2; a cada clique, um link
// assinado curto. O link do R2 vence em até 7 dias; este não vence enquanto o arquivo existir.

const SAIU = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Material</title></head><body style="font-family:system-ui,sans-serif;background:#f7f6f2;color:#16130f;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px"><p style="max-width:28rem;text-align:center;line-height:1.5">Este material não está mais disponível. Fale com quem te mandou o link.</p></body></html>`;

export async function GET(_req: Request, ctx: Contexto) {
  const { token } = await ctx.params;
  const destino = token && token.length <= 600 ? abrirMaterial(token) : null;
  if (!destino) return new Response(SAIU, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  return new Response(null, { status: 302, headers: { location: destino, "cache-control": "no-store" } });
}
