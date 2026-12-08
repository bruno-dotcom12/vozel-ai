// Leitura pública de um perfil do Instagram, sem login e sem IA, para quem não tem site.
// Duas páginas públicas: o embed do perfil (nome, seguidores, foto e os posts recentes com legenda, curtidas e
// comentários, no JSON "contextJSON") e a página do perfil pedida como robô de pré-visualização de link, que traz a
// bio na meta description. O Instagram muda essas páginas sem aviso: qualquer falha vira FetchError e quem chama decide.
import { fetchLimited, FetchError, type Buscar } from "./fetch";
import type { PerfilInstagram, PostInstagram } from "@/lib/types";
import { urlDoPerfil } from "./instagram-url";

export { urlDoPerfil, usuarioDoInstagram } from "./instagram-url";

const UA_EMBED =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const UA_PREVIA = "facebookexternalhit/1.1";

function desescapar(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Bio na meta description da página de prévia: `... on Instagram: "a bio"`. Sem bio, string vazia. */
export function bioDaPrevia(html: string): string {
  const meta = html.match(/<meta[^>]*content="([^"]*)"[^>]*name="description"/i) ?? html.match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/i);
  if (!meta) return "";
  const m = desescapar(meta[1]).match(/(?:on|no|en) Instagram:\s*"([\s\S]*)"\s*$/);
  return m ? m[1].trim() : "";
}

interface NoEmbed {
  __typename?: string;
  shortcode?: string;
  is_video?: boolean;
  display_url?: string;
  taken_at_timestamp?: number;
  edge_media_to_caption?: { edges?: { node?: { text?: string } }[] };
  edge_liked_by?: { count?: number };
  edge_media_preview_like?: { count?: number };
  edge_media_to_comment?: { count?: number };
  like_and_view_counts_disabled?: boolean;
}

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Perfil e posts recentes do JSON do embed. Sem o JSON (página mudou ou bloqueou), null. */
export function perfilDoEmbed(html: string, usuario: string): Omit<PerfilInstagram, "bio"> | null {
  const m = html.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/);
  if (!m) return null;
  let bruto: Record<string, unknown>;
  try {
    bruto = JSON.parse(JSON.parse(`"${m[1]}"`));
  } catch {
    return null;
  }
  const ctx = (bruto.context && typeof bruto.context === "object" ? bruto.context : bruto) as Record<string, unknown>;
  const midias = Array.isArray(ctx.graphql_media) ? (ctx.graphql_media as { shortcode_media?: NoEmbed }[]) : [];
  const posts: PostInstagram[] = midias
    .map((g) => g.shortcode_media)
    .filter((n): n is NoEmbed => !!n?.shortcode)
    .map((n) => {
      const oculto = n.like_and_view_counts_disabled === true;
      const ts = numero(n.taken_at_timestamp);
      return {
        url: `https://www.instagram.com/p/${n.shortcode}/`,
        legenda: (n.edge_media_to_caption?.edges?.[0]?.node?.text ?? "").trim(),
        curtidas: oculto ? null : numero(n.edge_liked_by?.count ?? n.edge_media_preview_like?.count),
        comentarios: numero(n.edge_media_to_comment?.count),
        data: ts ? new Date(ts * 1000).toISOString().slice(0, 10) : null,
        formato: n.is_video ? "video" : n.__typename === "GraphSidecar" ? "carrossel" : "imagem",
        imagem: n.display_url ?? null,
      };
    });
  return {
    usuario: String(ctx.username ?? usuario).toLowerCase(),
    nome: String(ctx.full_name ?? "").trim() || usuario,
    seguidores: numero(ctx.followers_count),
    total_posts: numero(ctx.posts_count),
    foto: typeof ctx.profile_pic_url === "string" ? ctx.profile_pic_url : null,
    posts,
  };
}

/** Lê o perfil público. Falha (perfil privado, inexistente ou Instagram bloqueando) vira FetchError. */
export async function lerPerfilInstagram(usuario: string, timeoutMs = 8000, buscar: Buscar = fetchLimited): Promise<PerfilInstagram> {
  const [embed, previa] = await Promise.allSettled([
    buscar(`${urlDoPerfil(usuario)}embed/`, { timeoutMs, maxBytes: 2_000_000, userAgent: UA_EMBED }),
    buscar(urlDoPerfil(usuario), { timeoutMs, maxBytes: 2_000_000, userAgent: UA_PREVIA }),
  ]);
  const perfil = embed.status === "fulfilled" ? perfilDoEmbed(embed.value.body.toString("utf8"), usuario) : null;
  if (!perfil) throw new FetchError("Não consegui ler esse perfil do Instagram", "bloqueado");
  const bio = previa.status === "fulfilled" ? bioDaPrevia(previa.value.body.toString("utf8")) : "";
  return { ...perfil, bio };
}

/** Legenda sem o bloco final de hashtags e cortada, para o CONTEXTO da IA. */
export function legendaLimpa(legenda: string, max = 700): string {
  const t = legenda.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, "").trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, "") + "..." : t;
}
