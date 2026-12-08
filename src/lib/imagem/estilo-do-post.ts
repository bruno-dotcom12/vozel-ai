// Rodada 15B, G (pedido da Prisma): `post.estilo_visual` gravado em todo post na saída da pauta, antes das imagens, para
// o avaliador ler. Puro, sem rede: o estilo que o post vai ter pelo que já se sabe dele (foto real escolhida, plano das
// imagens pelo DNA, capa automática da IA).
import type { PostGerado } from "@/lib/types";
import { maxInternas, planejarImagens, planoSemDna, type PostDoPlano } from "./dna";
import type { EstiloVisual } from "./estilo";
import { origemDaContinuacao } from "@/lib/render/planta";

/** Os templates que ganham a capa da IA sozinhos (o mesmo de client/capas.ts, CAPA_AUTOMATICA). */
const CAPA_DA_IA = ["capa-gancho", "citacao", "dado-impacto", "lista", "checklist", "print-x"];

/** O estilo do post: foto real do negócio, foto realista da IA ou só tipografia (quando nenhuma imagem cabe nele). */
export function estiloVisualDoPost(post: PostGerado): EstiloVisual {
  if (post.midia_id) return "foto_real";
  const plano = planejarImagens(post as unknown as PostDoPlano, {}, maxInternas()) ?? planoSemDna(post as unknown as PostDoPlano & { template: string }, {}, maxInternas());
  if (plano && plano.estilo !== "tipografia") return plano.estilo;
  return CAPA_DA_IA.includes(post.template) ? "foto_ia_realista" : "tipografia";
}

/**
 * Cada post do lote com o `estilo_visual` (o que já tem fica). R15C (decisão do Bruno, 05/10): imagem sempre, pelo menos
 * na capa; devolve em `tipografiaDemais` os posts que sairiam sem imagem nenhuma, para o log e para quem escolhe o
 * formato trocar. `recentes` fica pela assinatura antiga.
 */
export function comEstiloVisual<P extends PostGerado>(posts: P[], _recentes: readonly EstiloVisual[] = []): { posts: P[]; tipografiaDemais: string[] } {
  void _recentes;
  const tipografiaDemais: string[] = [];
  const saida = posts.map((p) => {
    const estilo = p.estilo_visual ?? estiloVisualDoPost(p);
    if (estilo === "tipografia") tipografiaDemais.push(p.id);
    return { ...p, estilo_visual: estilo };
  });
  return { posts: saida, tipografiaDemais };
}

/**
 * R15C (auditoria da Fase 2, item 6, para o avaliador da Prisma): as lâminas que vão ter imagem, pelo mesmo plano que a
 * arte usa (DNA ou carrossel sem DNA): gerada, foto real do negócio ou do founder, e a capa dos templates de capa
 * automática. Inclui as continuações do divisor e as lâminas do meio que a imagem cobre pela frase (sem `cena`).
 */
export function laminasComImagem(post: PostGerado): Set<number> {
  const plano = planejarImagens(post as unknown as PostDoPlano, {}, maxInternas()) ?? planoSemDna(post as unknown as PostDoPlano & { template: string }, {}, maxInternas());
  const out = new Set<number>(plano ? plano.itens.filter((x) => x.fonte !== "sem-foto").map((x) => x.i) : []);
  if (!plano && (post.midia_id || CAPA_DA_IA.includes(post.template))) out.add(0);
  post.slides.forEach((s, i) => {
    if ((s as { visual?: { tipo?: string } }).visual?.tipo === "foto") out.add(i);
  });
  // A continuação do divisor mostra a imagem da origem.
  post.slides.forEach((s, i) => {
    if (s.continua && out.has(origemDaContinuacao(post.slides, i))) out.add(i);
  });
  return out;
}
