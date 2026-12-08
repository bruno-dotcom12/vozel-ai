// Reconhece o perfil do Instagram no que a pessoa digitou. Puro (sem Node), para rodar no navegador e no servidor.

/** Caminhos do instagram.com que não são perfil. */
const NAO_PERFIL = new Set(["p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct"]);

/**
 * Usuário do Instagram quando o que a pessoa digitou é o link de um perfil ou um @.
 * "https://www.instagram.com/backstage.ed/", "instagram.com/backstage.ed" e "@backstage.ed" dão "backstage.ed".
 * Endereço de site comum ("suaempresa.com.br") dá null.
 */
export function usuarioDoInstagram(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  const link = t.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i);
  if (link) return NAO_PERFIL.has(link[1].toLowerCase()) ? null : link[1].toLowerCase();
  const arroba = t.match(/^@([A-Za-z0-9._]{1,30})$/);
  return arroba ? arroba[1].toLowerCase() : null;
}

export const urlDoPerfil = (usuario: string) => `https://www.instagram.com/${usuario}/`;
