import type { PostGerado } from "@/lib/types";
import type { PlanoImagens, ItemPlano, PostDoPlano } from "./dna";
import { postDeProva, tamanhoCheio } from "./dna";
import { mapaDeLaminas } from "@/lib/render/planta";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
/** Capa e fotos selecionadas existem no plano mesmo com DNA originalmente tipográfico. */
export function planoComFotosR21(post: PostDoPlano & Pick<PostGerado, "fotos_laminas"> & { fio?: unknown; fotos_site_origens?: PostGerado["fotos_site_origens"] }, plano: PlanoImagens | null): PlanoImagens | null {
 if (!decisoesBrunoR21Ligada() || !plano || post.fio) return plano;
 const mapa = mapaDeLaminas(post.slides.length, plano.dna.laminas);
 const itens: ItemPlano[] = plano.itens.map(it => it.fonte === "gerar" ? { ...it, gente: "sem-rosto", referencia: false, cena: undefined, lamina: { ...it.lamina, imagem: { ...it.lamina.imagem, descricao: "", tipo: "objeto", quem: "ninguem", enquadramento: "plano-aberto" } }, tamanho: { ...tamanhoCheio(plano.dna.quadro), pelaArte: true } } : it);
 for (let i = 0; i < post.slides.length; i++) {
  const src = post.fotos_laminas?.[String(i)];
  const atual = itens.find(it => it.i === i);
  if (atual?.fonte === "founder" || (atual?.fonte === "real" && !post.fotos_site_origens?.[String(i)])) continue;
  // Decisão do Bruno (11/10): lâmina sem foto do site não fica só em texto: ganha ilustração de objetos e ambiente (sem rosto).
  const temConteudo = !!(post.slides[i]?.titulo?.trim() || post.slides[i]?.texto?.trim());
  if (!src && (post.trilho === "founder" || postDeProva(post) || (i !== 0 && !(post.slides.length > 1 && temConteudo)))) continue;
  const l = mapa[i]; if (!l) continue;
  const lamina = { ...l, composicao: "texto-sobre-foto" as const, imagem: { ...l.imagem, tipo: "objeto" as const, quem: "ninguem" as const, ocupa: "cheia" as const } };
  const item: ItemPlano = src ? { i, lamina, fonte: "real", src, motivo: "Foto selecionada e disponível, fundo inteiro" } : { i, lamina, fonte: "gerar", gente: "sem-rosto", referencia: false, tamanho: { ...tamanhoCheio(plano.dna.quadro), pelaArte: true }, motivo: i === 0 ? "Capa com ilustração de objetos/ambiente, sem rosto e sem representar produto real" : "Lâmina sem foto do site: ilustração de objetos/ambiente, sem rosto e sem representar produto real" };
  const indice = itens.findIndex(it => it.i === i); if (indice >= 0) itens[indice] = item; else itens.push(item);
 }
 return { ...plano, itens: itens.sort((a,b) => a.i - b.i) };
}
