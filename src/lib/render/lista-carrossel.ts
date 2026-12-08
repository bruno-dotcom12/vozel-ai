import type { PostGerado, TemplateId } from "@/lib/types";
import { decisoesArteLigadas } from "./decisoes-arte";

/** Unidades já escritas em slides: não inventa passos nem divide listas de uma lâmina. */
export function templateDaSequencia(template: TemplateId, post: Pick<PostGerado, "slides"> & { template?: string }): TemplateId {
  if (post.template && template !== post.template) return template;
  if (!decisoesArteLigadas() || !["lista", "checklist"].includes(template) || post.slides.length < 3) return template;
  if (template === "lista") {
    const conteudos = new Set(post.slides.slice(1).map(s => `${s.titulo} ${s.texto}`.replace(/\s+/g, " ").trim()).filter(t => t.length >= 12));
    if (conteudos.size >= 2) return "capa-gancho";
  }
  const etapas = post.slides.slice(1).filter(s =>
    (s.visual?.tipo === "passo" && Number.isInteger(s.visual.numero) && s.visual.numero > 0)
    || /^\s*(?:passo|etapa)\s+\d+\s*[:.\-–—]\s*\S/iu.test(s.titulo));
  return etapas.length >= 2 ? "capa-gancho" : template;
}
