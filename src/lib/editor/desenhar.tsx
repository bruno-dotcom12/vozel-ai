// Desenha uma lâmina da cena em PNG no servidor (Satori), com o mesmo <LaminaCena> do editor. Carrega só as fontes
// que a cena usa (as da marca e as do editor que aparecem nas caixas) e troca toda imagem por data URI antes de
// desenhar: `midia:` pelo resolvedor recebido (só para o dono), o resto pelo comoDataUri (public/ ou https seguro).
import { ImageResponse } from "next/og";
import { fontesDaCena, type FonteDaCena } from "@/lib/render/fonts";
import { comoDataUri } from "@/lib/render/imagens";
import { PARES_DE_FONTE, parDaFamilia } from "@/lib/render/planta";
import { TAMANHOS } from "@/lib/render/tema";
import { FONTES_EDITOR, type Cena } from "./cena";
import { NOME_DE_FAMILIA } from "./do-modelo";
import { alturaDaLamina, LaminaCena, type MarcaCena } from "./LaminaCena";


/**
 * O que está errado nas fontes da cena, ou null. Caixa de texto só usa "titulo", "corpo" (as da marca, em
 * cena.fontes), uma de FONTES_EDITOR ou a própria família da marca pelo nome; as da marca precisam ter nome de
 * família de verdade. Sem isso, a cena mandaria qualquer nome ao Google Fonts.
 */
export function problemaNasFontes(cena: Cena): string | null {
  const { titulo, corpo } = cena.fontes;
  if (!NOME_DE_FAMILIA.test(titulo) || !NOME_DE_FAMILIA.test(corpo)) return "Fonte da marca inválida.";
  const permitidas = new Set<string>(["titulo", "corpo", titulo, corpo, ...FONTES_EDITOR]);
  for (const l of cena.laminas) for (const c of l.camadas) if (c.tipo === "texto" && !permitidas.has(c.fonte)) return `Fonte fora da lista: ${c.fonte.slice(0, 40)}.`;
  return null;
}

/** Imagens de fora (https) que a lâmina usa: as do próprio site (public/) e da biblioteca não contam. */
export function imagensExternas(cena: Cena, lamina: number): string[] {
  return imagensUsadas(cena, lamina).filter((s) => s.startsWith("https://"));
}

/**
 * Famílias e pesos que a lâmina usa. Os blocos pedem o corpo em 400 e 700 e o título em 800. Fonte fora da lista
 * (cena antiga ou mexida à mão) desenha na fonte do corpo em vez de ir buscar outra.
 */
export function fontesUsadas(cena: Cena, lamina: number): FonteDaCena[] {
  const permitidas = new Set<string>([cena.fontes.titulo, cena.fontes.corpo, ...FONTES_EDITOR]);
  const nome = (f: string) => {
    const familia = f === "titulo" ? cena.fontes.titulo : f === "corpo" ? cena.fontes.corpo : f;
    return permitidas.has(familia) ? familia : cena.fontes.corpo;
  };
  const mapa = new Map<string, { pesos: Set<number>; italico: boolean }>();
  const somar = (familia: string, peso: number, italico = false) => {
    const atual = mapa.get(familia) ?? { pesos: new Set<number>(), italico: false };
    atual.pesos.add(peso);
    atual.italico ||= italico;
    mapa.set(familia, atual);
  };
  const lam = cena.laminas[Math.max(0, Math.min(cena.laminas.length - 1, lamina))];
  for (const c of lam.camadas) {
    if (c.tipo === "texto") somar(nome(c.fonte), c.peso, c.italico);
    // Rodada 14: o grifo "negrito" pede o peso forte da mesma família.
    if (c.tipo === "texto" && c.destaque?.estilo === "negrito") somar(nome(c.fonte), 800, c.italico);
    if (c.tipo === "bloco") {
      somar(cena.fontes.corpo, 400);
      somar(cena.fontes.corpo, 700);
      somar(cena.fontes.titulo, 800);
    }
  }
  if (!mapa.size) somar(cena.fontes.corpo, 400);
  // A fonte de título da marca fora dos pares: se não carregar, entra o título do par do mesmo tipo (R15, a mesma regra
  // da arte, fontesDaPlanta), nunca a Inter.
  const reserva = reservaDoTitulo(cena.fontes.titulo);
  return [...mapa.entries()].map(([familia, v]) => ({ familia, pesos: [...v.pesos], italico: v.italico, ...(familia === cena.fontes.titulo && reserva ? { reserva } : {}) }));
}

/** O título do par do mesmo tipo de letra de uma fonte que não é de um par (null se ela já é de um par ou genérica). */
export function reservaDoTitulo(familia: string): string | null {
  const par = parDaFamilia(familia);
  if (!par) return null;
  const doPar = PARES_DE_FONTE[par].titulo.familia;
  return doPar.toLowerCase() === familia.toLowerCase() ? null : doPar;
}

/** Todo src de imagem da lâmina (camadas e fundo). */
export function imagensUsadas(cena: Cena, lamina: number): string[] {
  const lam = cena.laminas[Math.max(0, Math.min(cena.laminas.length - 1, lamina))];
  const srcs = lam.camadas.flatMap((c) => (c.tipo === "imagem" ? [c.src] : []));
  if (lam.fundo.tipo === "imagem") srcs.push(lam.fundo.src);
  return [...new Set(srcs)];
}

export interface OpcoesDesenho {
  /** Largura do PNG (a altura sai do tamanho da cena). Padrão: a largura real do tamanho (1080, 1200 ou 1600). */
  largura?: number;
  /** Resolve `midia:<id>` em data URI. Sem ele (sem conta), mídia da biblioteca não desenha. */
  midia?: (id: string) => Promise<string | null>;
}

/** PNG de uma lâmina. Imagem que não carrega fica de fora (o LaminaCena desenha um espaço cinza). */
export async function pngDaLamina(cena: Cena, lamina: number, marca: MarcaCena, op: OpcoesDesenho = {}): Promise<ArrayBuffer> {
  const larguraReal = TAMANHOS[cena.tamanho].w;
  const largura = Math.round(Math.max(120, Math.min(larguraReal, op.largura ?? larguraReal)));
  const srcs = [...imagensUsadas(cena, lamina), ...(marca.logo ? [marca.logo] : [])];
  const resolvidas = new Map<string, string | null>();
  await Promise.all(
    srcs.map(async (src) => {
      const id = src.startsWith("midia:") ? src.slice(6) : null;
      resolvidas.set(src, id ? ((await op.midia?.(id).catch(() => null)) ?? null) : await comoDataUri(src));
    }),
  );
  const fontes = await fontesDaCena(fontesUsadas(cena, lamina));
  const logo = marca.logo ? (resolvidas.get(marca.logo) ?? null) : null;
  return new ImageResponse(
    <LaminaCena cena={cena} lamina={lamina} largura={largura} marca={{ ...marca, logo }} resolverMidia={(s) => (s === logo ? s : (resolvidas.get(s) ?? null))} />,
    { width: largura, height: alturaDaLamina(cena, largura), fonts: fontes },
  ).arrayBuffer();
}
