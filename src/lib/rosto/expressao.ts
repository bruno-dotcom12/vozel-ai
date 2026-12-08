// Expressão e ângulo nas fotos novas do founder (Rodada 10, banca 3 do Prisma, docs/pesquisa/r10-rosto-provedores.md):
// o gpt-image-2 envelhecia a pessoa 8 a 10 anos nas fotos sérias e de perfil porque as referências eram todas de sorriso
// aberto. Ele nunca tinha visto o rosto neutro nem de lado e inventava. Daí:
//  - estilo que pede rosto neutro sem nenhuma foto "Sou eu" sem sorrir (ou de perfil sem nenhuma de lado) leva um aviso de idade
//    (era trava até a R18; o Bruno liberou com aviso, e o founder aprova ou recusa cada foto);
//  - só com fotos sorrindo, a tela avisa e diz em uma linha o que mandar para as sérias e de perfil saírem mais parecidas;
//  - as referências de cada foto são as de expressão e ângulo mais parecidos com o estilo.
// Expressão e ângulo vêm da análise de visão que toda mídia já tem (midias/analise.ts). Foto sem a leitura (análise
// antiga) não conta: na dúvida, o estilo sério fica bloqueado. Puro: a tela e o servidor usam as mesmas regras.
import type { AnguloRosto, ExpressaoRosto, MidiaGuardada } from "@/lib/midias/contrato";
import { ESTILOS_ROSTO, estiloPorId, type EstiloRosto } from "./estilos";

export interface CoberturaReferencias {
  sorriso: number;
  neutra: number;
  perfil: number;
}

type ComAnalise = Pick<MidiaGuardada, "id" | "marcacao" | "analise">;

/** Quantas fotos de referência são de sorriso, neutras e de perfil. */
export function coberturaDasReferencias(refs: ComAnalise[]): CoberturaReferencias {
  return {
    sorriso: refs.filter((m) => m.analise?.expressao === "sorriso").length,
    neutra: refs.filter((m) => m.analise?.expressao === "neutra").length,
    perfil: refs.filter((m) => m.analise?.angulo === "perfil").length,
  };
}

/**
 * O estilo pede o que as referências de hoje não têm? Estilo sério (expressão neutra) sem nenhuma foto "Sou eu" séria, ou de perfil sem
 * nenhuma de lado. Rodada 10: era trava, porque sem elas o gerador envelhecia a pessoa. Rodada 18 (decisão do Bruno, 07/10): vira
 * aviso. A IA gera assim mesmo, a tela diz que a foto pode parecer ter mais idade e o founder aprova ou recusa cada uma.
 */
export function estiloPedeAviso(e: Pick<EstiloRosto, "expressao_alvo" | "angulo_alvo">, c: CoberturaReferencias): boolean {
  return (e.expressao_alvo === "neutra" && c.neutra < 1) || (e.angulo_alvo === "perfil" && c.perfil < 1);
}

export function estilosComAviso(c: CoberturaReferencias): EstiloRosto[] {
  return ESTILOS_ROSTO.filter((e) => estiloPedeAviso(e, c));
}

/** O aviso de idade na foto criada que espera a aprovação (a tela o mostra junto aos botões Aprovar e Recusar). */
export const AVISO_IDADE_FOTO = "Pode parecer que você tem mais idade. Confira antes de aprovar.";

/**
 * O aviso do estilo, para a tela mostrar quando o founder o escolhe: diz o que falta (foto séria, de perfil ou as duas). Null quando o
 * estilo não pede aviso.
 */
export function avisoDeIdadeDoEstilo(e: Pick<EstiloRosto, "expressao_alvo" | "angulo_alvo">, c: CoberturaReferencias): string | null {
  const semNeutra = e.expressao_alvo === "neutra" && c.neutra < 1;
  const semPerfil = e.angulo_alvo === "perfil" && c.perfil < 1;
  if (!semNeutra && !semPerfil) return null;
  const falta = semNeutra && semPerfil ? "séria ou de perfil" : semNeutra ? "séria" : "de perfil";
  return `Pode parecer que você tem mais idade, porque você ainda não mandou uma foto sua ${falta}. Você aprova ou recusa cada foto.`;
}

/** Uma linha do que mandar para as fotos sérias e de perfil saírem mais parecidas com a pessoa, ou null quando não falta nada. */
export function faltaParaMelhorar(c: CoberturaReferencias): string | null {
  const semNeutra = c.neutra < 1;
  const semPerfil = c.perfil < 1;
  if (semNeutra && semPerfil) return "Para fotos sérias e de perfil mais parecidas com você, mande 1 foto sua sem sorrir e 1 de lado.";
  if (semNeutra) return "Para fotos sérias mais parecidas com você, mande 1 foto sua sem sorrir.";
  if (semPerfil) return "Para fotos de perfil mais parecidas com você, mande 1 foto sua de lado.";
  return null;
}

const ORDEM_ANGULO: Record<AnguloRosto, number> = { frente: 0, tres_quartos: 1, perfil: 2 };

function pontosExpressao(alvo: EstiloRosto["expressao_alvo"], ref: ExpressaoRosto | undefined): number {
  if (alvo === "qualquer" || !ref) return 0;
  if (ref === alvo) return 2;
  return ref === "outra" ? 1 : 0;
}

function pontosAngulo(alvo: AnguloRosto, ref: AnguloRosto | undefined): number {
  if (!ref) return 0;
  return 2 - Math.abs(ORDEM_ANGULO[alvo] - ORDEM_ANGULO[ref]);
}

/**
 * As referências de uma foto do estilo, das mais parecidas para as menos: expressão e ângulo do estilo, depois "Sou eu"
 * marcada pela pessoa, depois a qualidade. Estilo desconhecido: a ordem de entrada.
 */
export function referenciasDoEstilo(refs: ComAnalise[], estilo: string, max: number): string[] {
  const e = estiloPorId(estilo);
  if (!e) return refs.slice(0, max).map((m) => m.id);
  const pontos = (m: ComAnalise) => pontosExpressao(e.expressao_alvo, m.analise?.expressao) + pontosAngulo(e.angulo_alvo, m.analise?.angulo);
  return refs
    .map((m, i) => ({ m, i }))
    .sort(
      (a, b) =>
        pontos(b.m) - pontos(a.m) ||
        Number(b.m.marcacao === "founder") - Number(a.m.marcacao === "founder") ||
        (b.m.analise?.qualidade ?? 0) - (a.m.analise?.qualidade ?? 0) ||
        a.i - b.i,
    )
    .slice(0, max)
    .map(({ m }) => m.id);
}
