// Rodada 18 (Lente), Frente D, etapa 4: os mockups dos três estilos de B-roll. Antes de gastar o render inteiro, o founder vê, para cada estilo, três quadros 9:16 do PRÓPRIO vídeo dele
// (o rosto com a legenda, a imagem no meio da fala e a imagem um instante depois) e escolhe. Os quadros saem do vídeo (script ou servidor de vídeo); aqui só o que é regra: a ordem fixa
// dos estilos, a frase de cada um (calculada dos números do estilo, nunca escrita à mão), os instantes dos quadros e o manifesto que a tela lê (formato combinado com a Vitral).
import { ESTILOS_BROLL, IDS_ESTILO_BROLL, type EstiloBroll } from "./plano";

/** A ordem em que a tela mostra os estilos. */
export const ORDEM_DOS_ESTILOS = ["muitas", "poucas", "video-no-video"] as const satisfies readonly EstiloBroll[];

/** Largura e altura dos quadros do mockup (9:16, a metade do vídeo de 1080x1920). */
export const TAMANHO_DO_QUADRO = { largura: 540, altura: 960 } as const;

/** "Uma imagem a cada 6 a 9 segundos, na tela toda.": dos números por minuto do estilo e da cobertura dele. */
export function fraseDoEstilo(id: EstiloBroll): string {
  const e = ESTILOS_BROLL[id];
  const de = Math.round(60 / e.porMinuto.max);
  const ate = Math.round(60 / e.porMinuto.min);
  const onde = e.cobertura === "meia_tela" ? "na metade de cima, e você continua aparecendo embaixo" : "na tela toda";
  return `Uma imagem a cada ${de} a ${ate} segundos, ${onde}.`;
}

/**
 * Os instantes (ms, no relógio do vídeo final) dos três quadros: o rosto um segundo antes da primeira imagem (nunca antes de meio segundo) e o meio de duas imagens seguidas. Com uma
 * imagem só (vídeo curto no estilo de poucas imagens), o começo e o fim dela (30% e 85%). Sem imagem no plano, não há mockup (null).
 */
export function instantesDosQuadros(insercoes: readonly { ini_ms: number; fim_ms: number }[]): { rosto_ms: number; broll_ms: [number, number] } | null {
  const ordem = [...insercoes].sort((a, b) => a.ini_ms - b.ini_ms);
  const primeira = ordem[0];
  if (!primeira) return null;
  const meio = (x: { ini_ms: number; fim_ms: number }) => Math.round((x.ini_ms + x.fim_ms) / 2);
  const rosto_ms = Math.max(500, primeira.ini_ms - 1000);
  const segunda = ordem[1];
  const broll_ms: [number, number] = segunda
    ? [meio(primeira), meio(segunda)]
    : [Math.round(primeira.ini_ms + 0.3 * (primeira.fim_ms - primeira.ini_ms)), Math.round(primeira.ini_ms + 0.85 * (primeira.fim_ms - primeira.ini_ms))];
  return { rosto_ms, broll_ms };
}

/** O texto para leitor de tela de cada um dos três quadros do estilo. */
export function altDosQuadros(id: EstiloBroll): [string, string, string] {
  const meia = ESTILOS_BROLL[id].cobertura === "meia_tela";
  return [
    "Você falando para a câmera, com a legenda escrita na tela.",
    meia
      ? "Uma imagem ocupa a metade de cima da tela e você continua aparecendo embaixo, com a legenda."
      : "Uma imagem ocupa a tela toda enquanto você fala, com a legenda por cima.",
    "Um instante depois, a imagem segue na tela com um leve movimento e a legenda acompanha a sua fala.",
  ];
}

export interface ManifestoDoEstilo {
  id: EstiloBroll;
  rotulo: string;
  frase: string;
  imagens_por_minuto: { min: number; max: number };
  cobertura: "tela_cheia" | "meia_tela";
  quadros: { arquivo: string; alt: string }[];
}

const ARQUIVO_SIMPLES = /^[a-z0-9][a-z0-9._-]{0,60}$/i;

/** O que a tela de escolha lê de cada estilo. Os arquivos ficam na mesma pasta do manifesto: nome simples, sem caminho. */
export function manifestoDoEstilo(id: EstiloBroll, arquivos: readonly [string, string, string]): ManifestoDoEstilo {
  if (!IDS_ESTILO_BROLL.includes(id)) throw new Error("manifestoDoEstilo: estilo desconhecido.");
  for (const a of arquivos) if (!ARQUIVO_SIMPLES.test(a) || a.includes("..")) throw new Error("manifestoDoEstilo: nome de arquivo inválido.");
  const e = ESTILOS_BROLL[id];
  const alts = altDosQuadros(id);
  return {
    id,
    rotulo: e.rotulo,
    frase: fraseDoEstilo(id),
    imagens_por_minuto: { min: e.porMinuto.min, max: e.porMinuto.max },
    cobertura: e.cobertura as "tela_cheia" | "meia_tela",
    quadros: arquivos.map((arquivo, i) => ({ arquivo, alt: alts[i] })),
  };
}
