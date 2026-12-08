// Kit de marca do vídeo (Ocre, estudo-identidade-de-marca-no-video.md, seção 3): as letras que o servidor de vídeo TEM (assets/fonts) e o equivalente de quem não tem.
// Não é tabela de nicho: é só "qual família embutida entrega o que o site pediu". Família da marca embutida vale ela mesma; senão vale a mais parecida da MESMA classe
// (sans, serifa, display pesada, manuscrita, mono) e do mesmo tom. Puro (sem Node, sem rede).
import { normalizarFonte } from "@/lib/brand/fonts";

export type ClasseDaLetra = "sans" | "serifa" | "display" | "manuscrita" | "mono";

/** As famílias de assets/fonts com os pesos que existem lá (o libass só acha o que está na pasta). */
export const FONTES_DO_SERVIDOR: Record<string, { classe: ClasseDaLetra; pesos: readonly number[] }> = {
  Inter: { classe: "sans", pesos: [400, 500, 600, 700, 800] },
  Montserrat: { classe: "sans", pesos: [400, 500, 600, 700, 800, 900] },
  Poppins: { classe: "sans", pesos: [400, 600, 700] },
  Sora: { classe: "sans", pesos: [600, 700, 800] },
  "DM Sans": { classe: "sans", pesos: [400, 500] },
  Manrope: { classe: "sans", pesos: [400, 600, 700] },
  "Plus Jakarta Sans": { classe: "sans", pesos: [400, 800] },
  Raleway: { classe: "sans", pesos: [400, 500, 600] },
  Barlow: { classe: "sans", pesos: [600, 700] },
  "Instrument Sans": { classe: "sans", pesos: [400, 500, 600] },
  "Schibsted Grotesk": { classe: "sans", pesos: [700, 800] },
  "Space Grotesk": { classe: "sans", pesos: [400, 700] },
  "Bricolage Grotesque": { classe: "sans", pesos: [800] },
  "Barlow Condensed": { classe: "display", pesos: [600, 700, 800] },
  Oswald: { classe: "display", pesos: [400, 500, 700] },
  "Archivo Black": { classe: "display", pesos: [400] },
  Anton: { classe: "display", pesos: [400] },
  "Bebas Neue": { classe: "display", pesos: [400] },
  Unbounded: { classe: "display", pesos: [600] },
  Syne: { classe: "display", pesos: [400, 500] },
  Fraunces: { classe: "serifa", pesos: [800] },
  "DM Serif Display": { classe: "serifa", pesos: [400] },
  "Playfair Display": { classe: "serifa", pesos: [700] },
  "Source Serif 4": { classe: "serifa", pesos: [400, 600, 700] },
  Newsreader: { classe: "serifa", pesos: [500] },
  "Instrument Serif": { classe: "serifa", pesos: [400] },
  Caveat: { classe: "manuscrita", pesos: [500, 700] },
  "Caveat Brush": { classe: "manuscrita", pesos: [400] },
  "Courier Prime": { classe: "mono", pesos: [400, 700] },
  "Space Mono": { classe: "mono", pesos: [400, 700] },
};

/** A letra de reserva por classe, boa em tela pequena. Inter 800 é o padrão de quando não há dado nenhum. */
export const PADRAO_SEM_DADO = { familia: "Inter", peso: 800 } as const;
const RESERVA_POR_CLASSE: Record<ClasseDaLetra, string> = { sans: "Inter", serifa: "Fraunces", display: "Montserrat", manuscrita: "Inter", mono: "Inter" };

/** A classe de uma família qualquer (do servidor ou não): pelo nome, sem lista de marcas. */
export function classeDaLetra(nome: string): ClasseDaLetra {
  const n = nome.trim();
  const embutida = embutidaPor(n);
  if (embutida) return FONTES_DO_SERVIDOR[embutida].classe;
  if (/mono|courier|code|consol/i.test(n)) return "mono";
  if (/script|hand|brush|signature|cursive|caveat|pacifico/i.test(n)) return "manuscrita";
  if (/serif|georgia|times|garamond|baskerville|didot|bodoni|playfair|merriweather|lora|cambria|palatino|minion|caslon|crimson/i.test(n) && !/sans/i.test(n)) return "serifa";
  if (/condensed|black|impact|bebas|anton|display/i.test(n)) return "display";
  return "sans";
}

function embutidaPor(nome: string): string | null {
  const n = nome.trim().toLowerCase();
  for (const f of Object.keys(FONTES_DO_SERVIDOR)) if (f.toLowerCase() === n) return f;
  const suportada = normalizarFonte(nome);
  if (suportada && FONTES_DO_SERVIDOR[suportada]) return suportada;
  return null;
}

export const pesoMaisProximo = (familia: string, desejado: number): number => {
  const pesos = FONTES_DO_SERVIDOR[familia]?.pesos ?? [desejado];
  return pesos.reduce((a, b) => (Math.abs(b - desejado) < Math.abs(a - desejado) ? b : a));
};

export interface LetraEscolhida {
  familia: string;
  peso: number;
  /** A família que a marca pediu, quando é outra (o aviso "usei X no lugar de Y"). */
  original: string | null;
  /** true quando a família entregue NÃO é a da marca. */
  aproximada: boolean;
}

/**
 * A letra do vídeo para um papel. `classesAceitas` é o que o papel suporta (a legenda de 2 a 3 palavras pede sans; o gancho aceita serifa e display).
 * Família da marca embutida e de classe aceita: ela mesma. Embutida mas de classe que o papel não suporta, ou fora do servidor: a de reserva da classe aceita
 * mais próxima, avisando. `pesoDesejado` encaixa no peso mais perto que o arquivo tem.
 */
export function escolherLetra(nomeDaMarca: string | null | undefined, classesAceitas: readonly ClasseDaLetra[], pesoDesejado: number): LetraEscolhida {
  const nome = nomeDaMarca?.trim() || null;
  if (nome) {
    const embutida = embutidaPor(nome);
    const classe = embutida ? FONTES_DO_SERVIDOR[embutida].classe : classeDaLetra(nome);
    if (embutida && classesAceitas.includes(classe)) return { familia: embutida, peso: pesoMaisProximo(embutida, pesoDesejado), original: null, aproximada: false };
    const reserva = classesAceitas.includes(classe) ? RESERVA_POR_CLASSE[classe] : RESERVA_POR_CLASSE[classesAceitas[0]];
    return { familia: reserva, peso: pesoMaisProximo(reserva, pesoDesejado), original: nome, aproximada: true };
  }
  const reserva = RESERVA_POR_CLASSE[classesAceitas[0]];
  return { familia: reserva, peso: pesoMaisProximo(reserva, pesoDesejado), original: null, aproximada: false };
}
