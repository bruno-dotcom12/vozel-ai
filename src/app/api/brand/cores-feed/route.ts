import { z } from "zod";
import { coresDoFeed } from "@/lib/brand/cores-feed";
import { lerPerfilInstagram, usuarioDoInstagram } from "@/lib/brand/instagram";
import { erro, json, lerJson, options } from "@/lib/http";
import { marcarCusto } from "@/lib/llm/medidor";
import { ipDoPedido, reservarCoresFeed } from "@/lib/radar/limite";

export const maxDuration = 20;
export const OPTIONS = options;

const Entrada = z.object({ instagram: z.string().min(1).max(200) });

/**
 * Rodada 13: cores da marca tiradas do feed público do Instagram (sharp, sem IA), para quem não tem site e não mandou
 * print. POST { instagram: "@perfil" } → { cores: ["#..."] } (vazia quando o feed não tem cor viva ou não abre).
 */
export async function POST(req: Request) {
  marcarCusto({ rota: "brand/cores-feed" });
  // Sem conta (o onboarding usa antes do cadastro): limite por IP, como as outras rotas públicas (revisão da R13).
  if (!reservarCoresFeed(ipDoPedido(req))) return erro("Muitos pedidos seguidos. Espere alguns minutos e tente de novo.", 429);
  const body = Entrada.safeParse(await lerJson(req));
  const usuario = body.success ? usuarioDoInstagram(body.data.instagram) : null;
  if (!usuario) return erro("Envie { instagram } com o @ do perfil.", 400);
  try {
    const perfil = await lerPerfilInstagram(usuario, 7000);
    const cores = await coresDoFeed(perfil.posts.map((p) => p.imagem));
    return json({ cores: cores ?? [] });
  } catch {
    return json({ cores: [] });
  }
}
