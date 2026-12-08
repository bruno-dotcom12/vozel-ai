import { erro } from "@/lib/http";
import { ipDoPedido, reservarMiniatura } from "@/lib/radar/limite";
import { urlsDasMiniaturas } from "@/lib/radar/miniaturas";

// Rodada 13: a miniatura do post real de que o post nasceu ("Por que este post"). O post guarda só o caminho no bucket
// privado do radar; a tela pede aqui e a rota responde com o link assinado (curto), nunca uma URL pública.
// GET /api/virais/miniatura?caminho=<nicho>/<id>.webp → 307 para o link assinado.

const CAMINHO = /^[a-z-]+\/[A-Za-z0-9_-]{1,120}\.webp$/;

export async function GET(req: Request) {
  const caminho = new URL(req.url).searchParams.get("caminho") ?? "";
  if (!CAMINHO.test(caminho)) return erro("Caminho inválido.", 400);
  // Cota própria (revisão da R13): esgotar "Ver virais parecidos" não apaga as miniaturas dos cartões.
  if (!reservarMiniatura(ipDoPedido(req))) return erro("Muitas consultas em pouco tempo. Espere alguns minutos e tente de novo.", 429);
  const url = (await urlsDasMiniaturas([caminho]))[caminho];
  if (!url) return erro("Miniatura não encontrada.", 404);
  // O link assinado vale um dia; o navegador guarda o redirecionamento por uma hora.
  return new Response(null, { status: 307, headers: { location: url, "cache-control": "private, max-age=3600" } });
}
