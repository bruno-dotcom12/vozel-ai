// O que liga o motor à conta: memória do founder, aprendizado (regras, exemplos, controle, lotes), fotos da
// biblioteca e rosto, e a origem de cada post. Usado por quem gera com conta: a rota de gerar e a pauta de domingo.
import type { Scope } from "@/lib/assinatura/contrato";
import type { Preferencias } from "@/lib/motor/contrato";
import { aprendizadoDoMotor } from "@/lib/aprendizado";
import { memoriaDoMotor } from "@/lib/memoria";
import { origensDosPosts, type PostParaOrigem } from "@/lib/origens";
import { midiasERostoDoMotor } from "@/lib/rosto";
import { armazemDaConta } from "@/lib/motor/pesquisa-lote-banco";

export function ligacoesDaConta(scope: Scope) {
  return {
    memoria: memoriaDoMotor(scope),
    aprendizado: aprendizadoDoMotor(scope),
    midias: midiasERostoDoMotor(scope),
    origens: (posts: PostParaOrigem[]) => origensDosPosts(scope, posts),
    // Rodada 19: o cache da pesquisa a cada lote desta conta (só é lido com PESQUISA_LOTE=1).
    pesquisa: armazemDaConta(scope),
  };
}

/**
 * Rodada 20: sessão aberta em outro site que não a marca da conta. A pauta é paga em créditos e entra na conta (grupo
 * normal, sem regras nem exemplos) para reabrir e personalizar; nada da marca da conta vai para o motor.
 */
export function registroNaConta(scope: Scope) {
  return (analiseId: string) => aprendizadoDoMotor(scope).registrarLote(analiseId, { controle: false, regras: 0, exemplos: 0 });
}

const semWww = (d: string | null | undefined) => (d ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];

/**
 * A marca que a conta declarou (o domínio do contexto confirmado salvo na conta; na falta dele, o do contexto que veio
 * no pedido). null quando a conta ainda não declarou marca nenhuma.
 */
export function marcaDeclarada(salvas: Preferencias | null | undefined, doPedido: Preferencias | null | undefined): string | null {
  return semWww(salvas?.contexto_empresa?.empresa) || semWww(doPedido?.contexto_empresa?.empresa) || null;
}

/**
 * A memória, o estilo, as regras aprendidas e as fotos da conta só entram quando o site analisado é a marca declarada
 * da conta. Outro site (ou conta sem marca declarada) roda como visitante: nenhum fato do founder vaza de uma marca
 * para outra.
 */
export function ehAMarcaDaConta(dominioAnalisado: string, declarada: string | null): boolean {
  return !!declarada && semWww(dominioAnalisado) === declarada;
}

/**
 * Preferências de visitante: só o jeito de postar (perfil, objetivos, tom, formatos, frequência, proibições e as
 * escolhas dos mockups). Sai tudo o que é fato ou dado de uma marca: contexto confirmado, "o que só você sabe", fala do
 * founder, brand book, pesquisa de mercado, notícias, concorrentes, link de destino, perfis e público.
 */
export function preferenciasDeVisitante(p: Preferencias): Preferencias {
  return {
    perfil_alvo: p.perfil_alvo,
    founder: {},
    objetivos: p.objetivos,
    ...(p.tom_de_voz ? { tom_de_voz: p.tom_de_voz } : {}),
    formatos_permitidos: p.formatos_permitidos,
    ...(p.frequencia_escolhida ? { frequencia_escolhida: p.frequencia_escolhida } : {}),
    // Rodada 8: a duração dos vídeos que o founder escolheu vale também na análise de outro site.
    ...(p.duracao_video ? { duracao_video: p.duracao_video } : {}),
    proibicoes: p.proibicoes,
    inspiracoes: [],
    concorrentes: [],
    noticias: [],
    ...(p.mockups ? { mockups: p.mockups } : {}),
  };
}
