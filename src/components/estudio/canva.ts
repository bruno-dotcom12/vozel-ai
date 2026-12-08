import type { Rede } from "@/lib/types";

/**
 * Página do Canva para criar um design do tamanho certo. É o caminho sem a integração (CANVA_ENABLED desligado):
 * a arte é baixada e o founder arrasta o arquivo para lá. Com a integração, o cartão usa `abrirNoCanva`
 * (src/lib/client/canva.ts), que abre o design pronto para editar.
 */
export function urlCanva(rede: Rede): string {
  return rede === "linkedin" ? "https://www.canva.com/create/linkedin-posts/" : "https://www.canva.com/create/instagram-posts/";
}
