// A prova de cada mockup (só no servidor): um post real DO MESMO NICHO com o mesmo padrão. Do radar, o modelo de maior
// múltiplo (com a miniatura assinada); sem radar, o item da base curada do nicho com o mesmo formato e tipo de gancho.
// Nunca um exemplo de outro nicho: o catálogo completa a variedade com padrões de fora, mas a prova diz "no seu
// nicho", e o founder percebe na hora. Sem exemplo do nicho, o mockup sai sem prova. Sem link, também.
import { assinarMiniaturas, buscarVirais, paraParecido } from "@/lib/radar/consultas";
import type { ViralParecido, ViralRadar } from "@/lib/radar/contrato";
import type { Nicho, PadraoViral, ViralItem } from "@/lib/types";
import type { VideoDosMockups } from "./contrato";
import { todosOsVirais } from "@/lib/virais";

/** O que a prova precisa de cada padrão do catálogo vivo (ReferenciaNicho; `vivos` vazio sem radar). */
export interface ReferenciaParaProva {
  padrao: PadraoViral;
  exemplos: ViralItem[];
  vivos?: ViralRadar[];
}

const maiorNumero = (i: ViralItem) =>
  Math.max(0, ...[i.metricas.curtidas, i.metricas.comentarios, i.metricas.compartilhamentos, i.metricas.visualizacoes].map((n) => n ?? 0));

/** O viral do radar que prova o padrão no nicho: do nicho, modelo, com link, maior múltiplo. */
export function vivoDaProva(vivos: ViralRadar[] | undefined, nicho: Nicho): ViralRadar | null {
  return [...(vivos ?? [])]
    .filter((v) => v.nicho === nicho && v.serve_de_modelo && v.link)
    .sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0))[0] ?? null;
}

/** Os itens da base curada que provam o padrão no nicho: do nicho, mesmo formato e gancho, com link; verificado e com número primeiro. */
export function curadoDaProva(itens: ViralItem[], padrao: Pick<PadraoViral, "formato" | "tipo_gancho">, nicho: Nicho): ViralItem[] {
  return itens
    .filter((i) => i.nicho === nicho && i.formato === padrao.formato && i.tipo_gancho === padrao.tipo_gancho && i.link_fonte)
    .sort((a, b) => Number(b.status === "verificado") - Number(a.status === "verificado") || maiorNumero(b) - maiorNumero(a));
}

/** A marca analisada: a prova nunca é um post dela mesma (reauditoria N4: a CEO da Vittude como prova da Vittude). */
export interface MarcaDaProva {
  nomes: string[];
  handles: string[];
}

/** Minúsculas, sem acento, só letras e números separados por um espaço. */
const palavras = (s: string) => ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
const junto = (s: string) => s.replace(/^@/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * O post é da própria marca: o @ bate com um @ dela (ou com o nome dela escrito junto), ou o nome dela aparece como
 * palavra inteira no autor ("Tatiana Pimenta (CEO da Vittude)"). "Cora" não casa com "coração".
 */
export function daPropriaMarca(perfil: { usuario?: string | null; nome?: string | null }, marca: MarcaDaProva | undefined): boolean {
  if (!marca) return false;
  const usuario = junto(perfil.usuario ?? "");
  const nomes = marca.nomes.map((n) => palavras(n)).filter((n) => n.trim().length >= 3);
  if (usuario && [...marca.handles.map(junto), ...nomes.map(junto)].some((h) => h.length >= 3 && h === usuario)) return true;
  const texto = palavras(`${perfil.usuario ?? ""} ${perfil.nome ?? ""}`);
  return nomes.some((n) => texto.includes(n));
}

const doAutor = (i: ViralItem) => ({ usuario: i.link_fonte?.match(/instagram\.com\/([^/?#]+)\//)?.[1] ?? null, nome: i.autor_ou_marca });

/**
 * { padrao_id: prova } para os padrões que têm um post real do nicho com link. Radar primeiro: os modelos do nicho
 * com o mesmo padrão (os vivos do catálogo e os do radar do nicho, 90 dias); senão a base curada do nicho. Nunca um
 * post da própria marca. `curadoria` e `radar` trocam as leituras (testes). Nunca lança: sem prova, o mockup sai sem.
 */
export async function provasDosMockups(
  refs: ReferenciaParaProva[],
  nicho: Nicho,
  op: { curadoria?: ViralItem[]; radar?: ViralRadar[]; marca?: MarcaDaProva } = {},
): Promise<Record<string, ViralParecido>> {
  let base: ViralItem[] = op.curadoria ?? [];
  if (!op.curadoria) {
    try {
      base = await todosOsVirais();
    } catch {
      base = [];
    }
  }
  let radar: ViralRadar[] = op.radar ?? [];
  if (!op.radar) {
    try {
      radar = (await buscarVirais({ nicho, fontes: ["meta-business-discovery", "simulada"], periodo_dias: 90, limite: 100 })).virais;
    } catch {
      radar = [];
    }
  }
  const semAMarca = <T,>(xs: T[], perfil: (x: T) => { usuario?: string | null; nome?: string | null }) => xs.filter((x) => !daPropriaMarca(perfil(x), op.marca));
  const vivos = refs.map((r) =>
    vivoDaProva(semAMarca([...(r.vivos ?? []), ...radar.filter((v) => v.padrao_id === r.padrao.id)], (v) => v.perfil), nicho),
  );
  let miniaturas: Record<string, string> = {};
  try {
    miniaturas = await assinarMiniaturas(vivos.filter((v): v is ViralRadar => !!v));
  } catch {
    miniaturas = {};
  }
  const out: Record<string, ViralParecido> = {};
  const usados = new Set<string>();
  refs.forEach((r, i) => {
    const candidatos: (ViralRadar | ViralItem)[] = [...(vivos[i] ? [vivos[i]!] : []), ...semAMarca(curadoDaProva(base, r.padrao, nicho), doAutor)];
    for (const c of candidatos) {
      let p: ViralParecido | null = null;
      try {
        p = paraParecido(c, miniaturas);
      } catch {
        p = null;
      }
      // O mesmo post não prova dois padrões.
      if (!p || usados.has(p.link)) continue;
      usados.add(p.link);
      out[r.padrao.id] = p;
      break;
    }
  });
  return out;
}

/**
 * O vídeo curto dos mockups (R10): o padrão de vídeo mais forte do nicho no radar (modelos dos últimos 90 dias), com a
 * prova do maior múltiplo que não é da própria marca. Sem vídeo no radar, null (o mockup sai com a abertura mais comum).
 * `vivos` e `miniaturas` trocam as leituras (testes). Nunca lança.
 */
export async function videoDosMockups(
  nicho: Nicho,
  op: { vivos?: ViralRadar[]; marca?: MarcaDaProva; miniaturas?: (v: ViralRadar[]) => Promise<Record<string, string>> } = {},
): Promise<VideoDosMockups | null> {
  try {
    const { padroesDeVideo, padroesDeVideoDoNicho } = await import("@/lib/radar/catalogo-vivo");
    const padroes = op.vivos ? padroesDeVideo(op.vivos) : await padroesDeVideoDoNicho(nicho);
    const melhor = padroes[0];
    if (!melhor) return null;
    const vivo = melhor.vivos.find((v) => v.nicho === nicho && v.link && !daPropriaMarca(v.perfil, op.marca)) ?? null;
    let prova: ViralParecido | null = null;
    if (vivo) {
      let miniaturas: Record<string, string> = {};
      try {
        miniaturas = await (op.miniaturas ?? assinarMiniaturas)([vivo]);
      } catch {
        miniaturas = {};
      }
      try {
        prova = paraParecido(vivo, miniaturas);
      } catch {
        prova = null;
      }
    }
    return { padrao_id: melhor.id, tipo_gancho: melhor.tipo_gancho, prova };
  } catch {
    return null;
  }
}
