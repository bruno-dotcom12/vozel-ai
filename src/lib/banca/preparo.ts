// Só no servidor: junta a configuração do jurado com a demo montada e entrega pronto para o navegador.
import { fraseDoTom } from "@/lib/client/onboarding";
import { montarCalendario } from "@/lib/engine/calendario";
import { DEMOS_BANCA } from "./demos-gerados";
import { JURADOS, juradoPorSlug, respostasDoJurado, type Jurado, type PreparoBanca } from "./jurados";

/** Jurados com demo montada (data/demo/<slug>.json). Os outros não têm rota. */
export const juradosProntos = (): Jurado[] => JURADOS.filter((j) => DEMOS_BANCA[j.slug]);

/** O que a página inicial do jurado precisa: nada de análise, só o site e o nome. */
export function vitrineDoJurado(slug: string) {
  const j = juradoPorSlug(slug);
  if (!j || !DEMOS_BANCA[j.slug]) return null;
  return { slug: j.slug, nome: j.nome, dominio: j.dominio, instagram: j.instagram };
}

/** Onboarding respondido e análise pronta, com o calendário a partir de hoje (como o modo demo do motor faz). */
export function preparoDoJurado(slug: string | null | undefined): PreparoBanca | null {
  const j = juradoPorSlug(slug);
  const demo = j ? DEMOS_BANCA[j.slug] : null;
  if (!j || !demo) return null;
  return {
    slug: j.slug,
    nome: j.nome,
    dominio: j.dominio,
    instagram: j.instagram,
    perfil: j.perfil ?? "empresa",
    grifos: j.grifos,
    founder: j.founder,
    brand: demo.brand,
    ...respostasDoJurado(j, fraseDoTom(j.formulario.tom)),
    analise: { ...demo, id: `demo-${demo.id}`, origem: "demo", calendario: montarCalendario(demo.posts, demo.estrategia) },
  };
}
