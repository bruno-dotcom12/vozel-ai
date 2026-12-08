// Todo texto que o founder e o público leem num post e num roteiro, num lugar só: as guardas (saúde, tom) passam por
// aqui e nenhum campo novo fica de fora (a 3ª banca achou "Cura rápida existe, sim" no título de um roteiro).
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "./contrato";

/** Onde o texto está: o nome do campo, para o aviso e para as regras de título. */
export type CampoVisivel =
  | "gancho" | "titulo_lamina" | "texto_lamina" | "legenda" | "chamada_final" | "por_que_este" | "destaque"
  | "roteiro_titulo" | "roteiro_gancho" | "roteiro_fala" | "roteiro_tela" | "roteiro_chamada" | "roteiro_legenda" | "roteiro_dica";

type Troca = (texto: string, campo: CampoVisivel) => string;

/** Aplica a troca em todo texto visível do post (gancho, lâminas, legendas, chamada, "Por que este post", destaque). */
export function trocarNoPost<P extends PostGerado>(p: P, f: Troca): P {
  const t = (s: string | undefined, c: CampoVisivel) => (typeof s === "string" && s ? f(s, c) : s);
  return {
    ...p,
    gancho: t(p.gancho, "gancho") ?? p.gancho,
    slides: p.slides.map((s) => ({ ...s, titulo: t(s.titulo, "titulo_lamina") ?? s.titulo, texto: t(s.texto, "texto_lamina") ?? s.texto })),
    legendas: Object.fromEntries(Object.entries(p.legendas).map(([rede, l]) => [rede, t(l, "legenda") ?? l])) as P["legendas"],
    ...(p.chamada_final ? { chamada_final: t(p.chamada_final, "chamada_final") } : {}),
    ...(p.destaque ? { destaque: t(p.destaque, "destaque") } : {}),
    ...(p.por_que_este ? { por_que_este: { ...p.por_que_este, frase: t(p.por_que_este.frase, "por_que_este") ?? p.por_que_este.frase } } : {}),
  };
}

/** Aplica a troca em todo texto visível do roteiro (título, gancho, falas, telas, chamada, legenda, dica). */
export function trocarNoRoteiro(r: RoteiroVideo, f: Troca): RoteiroVideo {
  const t = (s: string | undefined, c: CampoVisivel) => (typeof s === "string" && s ? f(s, c) : s);
  return {
    ...r,
    titulo: t(r.titulo, "roteiro_titulo") ?? r.titulo,
    gancho: t(r.gancho, "roteiro_gancho") ?? r.gancho,
    ...(r.gancho_tela ? { gancho_tela: t(r.gancho_tela, "roteiro_gancho") ?? r.gancho_tela } : {}),
    // O como gravar é instrução para o founder, como a dica: passa pelas guardas com o mesmo campo.
    cenas: r.cenas.map((c) => ({
      ...c,
      fala: t(c.fala, "roteiro_fala") ?? c.fala,
      ...(c.tela ? { tela: t(c.tela, "roteiro_tela") } : {}),
      ...(c.como_gravar ? { como_gravar: t(c.como_gravar, "roteiro_dica") } : {}),
    })),
    chamada_final: t(r.chamada_final, "roteiro_chamada") ?? r.chamada_final,
    legenda: t(r.legenda, "roteiro_legenda") ?? r.legenda,
    ...(r.dica_gravacao ? { dica_gravacao: t(r.dica_gravacao, "roteiro_dica") } : {}),
  };
}

/** Todos os textos visíveis do post, com o campo. */
export function textosVisiveisDoPost(p: PostGerado): { campo: CampoVisivel; texto: string }[] {
  const out: { campo: CampoVisivel; texto: string }[] = [];
  trocarNoPost(p, (texto, campo) => (out.push({ campo, texto }), texto));
  return out;
}

/** "atenta.." vira "atenta."; reticências ("..." e "…") ficam como estão. Vale no motor e na leitura da pauta. */
export const semPontoDuplo = (t: string) => t.replace(/(?<![.…])\.\.(?!\.)/g, ".");
