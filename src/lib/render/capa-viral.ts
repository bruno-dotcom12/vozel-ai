// Rodada 13 ("cada post nasce de um viral real"): a capa segue o desenho da capa do viral de origem
// (post.viral_origem.capa, src/lib/radar/analise-contrato.ts). Aqui mora a escolha do molde e as guardas de texto da
// capa; o desenho (templates.tsx) e a cena do editor (do-modelo.ts) leem o mesmo plano (plano-capa.ts).
// Puro (sem Node): roda no servidor, no navegador e no portão.
import { bestTextOn, colorDistance, contrastRatio, ensureContrast, luminance, mix } from "@/lib/color";
import type { CapaReceita } from "@/lib/radar/analise-contrato";
import type { TemplateId } from "@/lib/types";
import type { Tema } from "./tema";
import { PALAVRAS_RODAPE_CAPA } from "@/lib/motor/regua";

/** Moldes de capa que a arte sabe desenhar. Colagem e objeto do viral caem no mais próximo deles. */
export type MoldeCapa = "foto-cheia" | "foto-metade" | "so-tipografia" | "numero-gigante" | "print" | "pessoa-falando";
/** Como a palavra que o post marca aparece (o "destaque" da receita). */
export type EstiloDestaque = CapaReceita["destaque"];
export type FundoCapa = "escuro" | "claro" | "cor-viva";

export interface DesenhoCapa {
  molde: MoldeCapa;
  posicao: CapaReceita["posicao_texto"];
  tamanho: CapaReceita["tamanho_texto"];
  caixaAlta: boolean;
  destaque: EstiloDestaque;
  /** Fundo dos moldes sem foto, nas cores da marca. Nos moldes com foto, o véu é escuro. */
  fundo: FundoCapa;
}

/** Templates com capa que segue o viral. Lista, checklist e antes e depois têm desenho próprio. */
export const TEMPLATES_COM_CAPA_VIRAL: readonly TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "bastidor", "print-x"];

export interface CondicoesCapa {
  template: TemplateId;
  /** Há foto para a capa (do founder, da biblioteca ou da IA). */
  foto: boolean;
  /** A foto é real e tem rosto lido pela análise (pessoa falando precisa dele). */
  rosto: boolean;
  /** O título da capa tem um número que pode virar o centro (número gigante). */
  numero: boolean;
}

/**
 * O molde da capa pelo desenho do viral. Sem viral (peça antiga) ou template sem capa: null, e a arte fica como
 * sempre foi. Sem foto, cada molde de foto cai na variante sem foto mais próxima (tipografia nas cores da marca).
 */
export function desenhoDaCapa(capa: CapaReceita | null | undefined, o: CondicoesCapa): DesenhoCapa | null {
  if (!capa || !TEMPLATES_COM_CAPA_VIRAL.includes(o.template)) return null;
  const semFoto: MoldeCapa = "so-tipografia";
  let molde: MoldeCapa;
  if (o.template === "print-x" || capa.layout === "print") molde = "print";
  else
    switch (capa.layout) {
      case "foto-cheia":
      case "objeto":
        molde = o.foto ? "foto-cheia" : semFoto;
        break;
      case "foto-metade":
      case "colagem":
        molde = o.foto ? "foto-metade" : semFoto;
        break;
      case "pessoa-falando":
        molde = o.foto ? (o.rosto ? "pessoa-falando" : "foto-cheia") : semFoto;
        break;
      case "numero-gigante":
        molde = o.numero ? "numero-gigante" : semFoto;
        break;
      default:
        molde = semFoto;
    }
  // O dado de impacto é o número: em tipografia, ele é o número gigante.
  if (o.template === "dado-impacto" && molde === "so-tipografia") molde = "numero-gigante";
  return {
    molde,
    posicao: capa.posicao_texto,
    tamanho: capa.tamanho_texto,
    caixaAlta: capa.caixa_alta,
    destaque: capa.destaque,
    fundo: capa.fundo === "foto" ? "cor-viva" : capa.fundo,
  };
}

// ---------------------------------------------------------------- cores do destaque

/**
 * Cores do destaque num estilo, sobre um fundo com uma tinta (cor do texto). `cor` é a do texto marcado ("cor"), da
 * faixa ("marca-texto", "caixa") ou do traço ("sublinhado"); `naCor` é a do texto por cima da faixa. Cada par passa
 * pela checagem de contraste, como o tema faz; as candidatas são as cores da marca. "nenhum": null.
 */
export function coresDoDestaque(estilo: EstiloDestaque, fundo: string, tinta: string, tema: Tema): { cor: string; naCor: string } | null {
  if (estilo === "nenhum") return null;
  const candidatas = [...new Set([tema.secundaria, tema.primaria, tema.destaqueNaPrimaria, tema.destaqueNoEscuro, tema.primariaNoPapel, tema.marcaNaPrimaria, tema.marcaTexto])];
  switch (estilo) {
    case "cor": {
      const c = candidatas.find((x) => contrastRatio(x, fundo) >= 3 && colorDistance(x, tinta) > 60) ?? ensureContrast(tema.primaria, fundo, 3);
      return { cor: c, naCor: c };
    }
    case "sublinhado": {
      const c = candidatas.find((x) => contrastRatio(x, fundo) >= 3 && colorDistance(x, tinta) > 40) ?? ensureContrast(tema.primaria, fundo, 3);
      return { cor: c, naCor: tinta };
    }
    case "marca-texto": {
      // Primeiro uma faixa que salta do fundo (no escuro, o amarelo da marca com o texto escuro por cima, como o
      // marca-texto de verdade); depois uma que só segura a tinta.
      const viva = candidatas.find((x) => colorDistance(x, fundo) > 110 && Math.max(contrastRatio(tinta, x), contrastRatio("#121212", x)) >= 4.5);
      if (viva) return { cor: viva, naCor: contrastRatio(tinta, viva) >= 4.5 ? tinta : "#121212" };
      let c = candidatas.find((x) => contrastRatio(tinta, x) >= 4.5 && colorDistance(x, fundo) > 45);
      if (!c) {
        // Faixa gerada: a primária clareada (texto escuro) ou escurecida (texto claro) até o texto ler por cima.
        const alvo = luminance(tinta) > 0.4 ? "#000000" : "#ffffff";
        c = mix(tema.primaria, alvo, 0.3);
        for (let k = 0; k < 10 && contrastRatio(tinta, c) < 4.5; k++) c = mix(c, alvo, 0.25);
      }
      return { cor: c, naCor: tinta };
    }
    case "caixa": {
      const textoNa = (x: string) => bestTextOn(x, ["#ffffff", "#121212"]);
      const c = candidatas.find((x) => colorDistance(x, fundo) > 90 && contrastRatio(textoNa(x), x) >= 4.5);
      // Sem cor da marca que salte do fundo, a caixa sai na cor do texto, com o texto na cor do fundo.
      return c ? { cor: c, naCor: textoNa(c) } : { cor: tinta, naCor: fundo };
    }
  }
}

// ---------------------------------------------------------------- guardas de texto

const espacos = (s: string) => s.replace(/\s+/g, " ").trim();
const contar = (s: string) => espacos(s).split(" ").filter(Boolean).length;

/** Até quantas palavras o texto pequeno da capa pode ter: a história vai no texto grande, não no rodapé. */
export const PALAVRAS_SUB_CAPA = PALAVRAS_RODAPE_CAPA;
/** Do texto longo, a primeira frase só fica se for um respiro curto (senão é a história, e ela vai no título). */
const PALAVRAS_PRIMEIRA_FRASE = 8;

/**
 * Texto pequeno da capa (o rodapé): curto fica; longo fica só com a primeira frase, se ela for curta; senão some.
 * Nota do Bruno (r10): a história do caso no rodapé pequeno "quase ninguém lê".
 */
export function subDaCapa(texto: string): string {
  // R15B (revisão da Prisma, item 1): a "frase por linha" do pontuador chega sem ponto no meio; a quebra de linha conta
  // como fim de frase e fica no texto curto (a arte desenha uma frase por linha).
  const linhas = (texto ?? "").split(/\r?\n+/).map(espacos).filter(Boolean);
  const t = linhas.join(" ");
  if (contar(t) <= PALAVRAS_SUB_CAPA) return linhas.join("\n");
  const primeira = linhas.length > 1 ? linhas[0] : (t.split(/(?<=[.!?])\s+/)[0] ?? "");
  return primeira !== t && contar(primeira) <= PALAVRAS_PRIMEIRA_FRASE ? primeira : "";
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}$]/gu, "");
const SOLTA = /^(em|de|da|do|das|dos|no|na|nos|nas|para|pra|por|com|a|o|e|ou|que|foi|era|eram|é|ser|fica|ficou)$/i;

/**
 * Título (ou legenda) de uma lâmina que repete o número em destaque: "... em [N] [unidade]" sobre
 * "[N] [unidade]" não desenha os dois. Tira o número do texto; se o que sobra não se sustenta (menos de 2 palavras ou
 * termina numa preposição solta), o texto some. Sem o número no texto, fica como está.
 */
export function semRepetirDestaque(texto: string, destaque: string): string {
  const t = espacos(texto ?? "");
  const palavras = t.split(" ").filter(Boolean);
  const alvo = espacos(destaque ?? "").split(" ").map(normal).filter(Boolean);
  if (!alvo.length || !palavras.length) return t;
  const norm = palavras.map(normal);
  for (let i = 0; i + alvo.length <= norm.length; i++) {
    if (!alvo.every((a, k) => norm[i + k] === a)) continue;
    const resto = [...palavras.slice(0, i), ...palavras.slice(i + alvo.length)].join(" ").replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "").trim();
    const fim = resto.split(" ").pop() ?? "";
    if (contar(resto) < 2 || SOLTA.test(fim.replace(/[.!?]+$/, ""))) return "";
    return resto;
  }
  return t;
}
