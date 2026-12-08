// Material por DM (Rodada 11, Onda C): quem comenta a palavra do post recebe, por DM, um texto aprovado uma vez pelo
// founder e o PDF do carrossel. Aqui as partes puras que a tela e o servidor usam: se o post tem item salvável, a
// palavra sugerida, o texto padrão da DM e o link do contato com a origem do post. Sem IA.
import { textoDaArte } from "@/lib/render/caixas";
import { planoDoCarrossel } from "@/lib/render/visual";
import type { PostGerado } from "@/lib/types";

export type TipoContato = "whatsapp" | "agenda" | "site";
export interface ContatoMaterial {
  tipo: TipoContato;
  valor: string;
}

/** O que o carrossel entrega de salvável, pelo plano dos moldes da R10. */
function entrega(post: Pick<PostGerado, "template" | "slides">): "checklist" | "perguntas" | "passos" | "lista" | null {
  if (post.template === "checklist") return "checklist";
  if (post.template === "lista") return "lista";
  if (post.template !== "capa-gancho" || post.slides.length < 3) return null;
  const plano = planoDoCarrossel(post);
  if (plano.some((v) => v.tipo === "checklist")) return "checklist";
  const passos = plano.filter((v) => v.tipo === "passo");
  if (!passos.length) return null;
  return passos.every((v) => v.tipo === "passo" && v.icone === "pergunta") ? "perguntas" : "passos";
}

/** O post tem passos, perguntas, lista ou checklist que valem guardar: só ele recebe o bloco do material. */
export const temItemSalvavel = (post: Pick<PostGerado, "template" | "slides">) => entrega(post) !== null;

/** A palavra que a pessoa comenta para receber o material. */
export function palavraSugerida(post: Pick<PostGerado, "template" | "slides">): string {
  return { checklist: "CHECKLIST", perguntas: "PERGUNTAS", passos: "PASSOS", lista: "LISTA" }[entrega(post) ?? "lista"];
}

const tituloDoPost = (post: Pick<PostGerado, "gancho" | "slides">) => textoDaArte(post.slides[0]?.titulo || post.gancho).replace(/[.!]+$/, "");

/** O texto padrão da DM: curto, simpático e sem promessa. O founder edita e aprova uma vez. */
export function textoDmPadrao(post: Pick<PostGerado, "gancho" | "slides">): string {
  return `Oi! Que bom que você comentou. Aqui está o material do post "${tituloDoPost(post)}". Se quiser ajuda para colocar em prática, é só me responder por aqui.`;
}

/**
 * O link do contato com a origem do post: site e agenda ganham ?origem=post-<id>; o WhatsApp vira wa.me com a mensagem
 * pronta que diz de qual post a pessoa veio. Contato inválido lança erro (a tela não deixa aprovar).
 */
export function linkDoContato(c: ContatoMaterial, post: Pick<PostGerado, "id" | "gancho" | "slides">): string {
  if (c.tipo === "whatsapp") {
    let d = c.valor.replace(/\D/g, "");
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    if (d.length < 12 || d.length > 13) throw new Error("WhatsApp inválido");
    return `https://wa.me/${d}?text=${encodeURIComponent(`Oi! Vim pelo post: ${tituloDoPost(post)}`)}`;
  }
  const bruto = c.valor.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(bruto) ? bruto : `https://${bruto}`);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Link inválido");
  url.searchParams.set("origem", `post-${post.id}`);
  return url.toString();
}
