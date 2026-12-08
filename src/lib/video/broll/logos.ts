// Rodada 22, banca 8/9 (decisão do Bruno, 12/10): ele não manda logos; o motor busca SOZINHO e rápido quando a fala cita uma marca. Cadeia: cache em catalogo/logos/<slug>.(svg|png) →
// Simple Icons (CC0, sem chave) → Wikidata/Commons (propriedade P154, "logo image") → favicon do domínio (Google s2) → a visão confere ("é a logo certa? legível?") → senão o NOME escrito em destaque.
// Só entra o que passa na visão; nunca link (data URI), nunca raspagem de página. Tudo com dependências injetadas (rede, visão, arquivos): testável sem rede nem gasto.
import { extrairJson } from "@/lib/engine/schema";
import type { AnexoLLM } from "@/lib/llm/anexos";
import type { LLM } from "@/lib/llm";
import { MAX_LOGO_BYTES } from "./entidades";
import type { PedidoDeElemento } from "./planejador-elementos";

export type FonteDeLogo = "cache" | "simple-icons" | "wikidata" | "favicon";
export interface LogoAchado { dataUri: string; fonte: FonteDeLogo; origem: string; mime: string }
export interface RespostaDeLogo { status: number; contentType: string; bytes: Buffer }

export interface DependenciasDeLogo {
  /** GET com tempo limite curto (a busca tem de ser rápida). */
  buscar: (url: string) => Promise<RespostaDeLogo>;
  /** Lê o cache (arquivo em catalogo/logos); null se não há. */
  lerCache: (slug: string) => { bytes: Buffer; mime: string } | null;
  gravarCache: (slug: string, bytes: Buffer, mime: string) => void;
  /** A visão confere a imagem (null = sem visão: nada além do cache é aceito). */
  visao: LLM | null;
  /** Converte um PNG/ICO/SVG em PNG pequeno para a visão (quem chama usa sharp); null = não deu. */
  paraPng?: (bytes: Buffer, mime: string) => Promise<Buffer | null>;
  /** Domínios candidatos para o favicon (o nome já normalizado); padrão: slug.com e slug.com.br. */
  dominios?: (slug: string) => string[];
}

export const slugDaMarca = (nome: string): string => nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

const mimeDe = (r: RespostaDeLogo): string | null => {
  const t = r.contentType.split(";")[0].trim().toLowerCase();
  if (t === "image/svg+xml" || t === "image/png" || t === "image/jpeg") return t;
  if (t === "image/x-icon" || t === "image/vnd.microsoft.icon") return "image/x-icon";
  return null;
};
const dataUri = (bytes: Buffer, mime: string) => `data:${mime};base64,${bytes.toString("base64")}`;
const svgSeguro = (b: Buffer) => { const s = b.toString("utf8"); return /<svg[\s>]/i.test(s) && !/<script|onload=|onerror=|<foreignObject|javascript:/i.test(s); };

/** Simple Icons: o ícone da marca em SVG monocromático; pintado de escuro (#15151c) para ler sobre o fundo claro do elemento. */
export async function doSimpleIcons(slug: string, d: Pick<DependenciasDeLogo, "buscar">): Promise<LogoAchado | null> {
  if (!slug) return null;
  const url = `https://cdn.jsdelivr.net/npm/simple-icons@13.15.0/icons/${slug}.svg`;
  const r = await d.buscar(url).catch(() => null);
  if (!r || r.status !== 200 || !svgSeguro(r.bytes)) return null;
  const svg = r.bytes.toString("utf8").replace("<svg ", '<svg fill="#15151c" ');
  const bytes = Buffer.from(svg, "utf8");
  return bytes.length <= MAX_LOGO_BYTES ? { dataUri: dataUri(bytes, "image/svg+xml"), fonte: "simple-icons", origem: url, mime: "image/svg+xml" } : null;
}

/** Wikidata: entidade mais provável pelo nome e o arquivo da propriedade P154 (logo) no Commons, em PNG de 400 px. */
export async function doWikidata(nome: string, d: Pick<DependenciasDeLogo, "buscar">): Promise<LogoAchado | null> {
  const q = encodeURIComponent(nome);
  const b = await d.buscar(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${q}&language=pt&uselang=pt&limit=3&format=json&origin=*`).catch(() => null);
  if (!b || b.status !== 200) return null;
  let ids: string[] = [];
  try { ids = ((JSON.parse(b.bytes.toString("utf8")) as { search?: { id?: string }[] }).search ?? []).map((x) => x.id ?? "").filter((x) => /^Q\d+$/.test(x)); } catch { return null; }
  for (const id of ids) {
    const c = await d.buscar(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${id}&property=P154&format=json&origin=*`).catch(() => null);
    if (!c || c.status !== 200) continue;
    let arquivo = "";
    try { arquivo = (((JSON.parse(c.bytes.toString("utf8")) as { claims?: { P154?: { mainsnak?: { datavalue?: { value?: string } } }[] } }).claims?.P154 ?? [])[0]?.mainsnak?.datavalue?.value) ?? ""; } catch { continue; }
    if (!arquivo || /[\\/<>"]/.test(arquivo)) continue;
    const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(arquivo)}?width=400`;
    const r = await d.buscar(url).catch(() => null);
    const mime = r ? mimeDe(r) : null;
    if (r && r.status === 200 && mime && mime !== "image/x-icon" && r.bytes.length <= MAX_LOGO_BYTES * 3) return { dataUri: dataUri(r.bytes, mime), fonte: "wikidata", origem: `wikidata:${id} ${arquivo}`, mime };
  }
  return null;
}

/** Favicon do domínio (Google s2, 128 px): o último recurso (pequeno, mas é a marca). */
export async function doFavicon(slug: string, d: Pick<DependenciasDeLogo, "buscar" | "dominios">): Promise<LogoAchado | null> {
  for (const dom of d.dominios?.(slug) ?? [`${slug}.com`, `${slug}.com.br`]) {
    const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128`;
    const r = await d.buscar(url).catch(() => null);
    const mime = r ? mimeDe(r) : null;
    if (r && r.status === 200 && mime && mime !== "image/x-icon" && r.bytes.length > 400 && r.bytes.length <= MAX_LOGO_BYTES) return { dataUri: dataUri(r.bytes, mime), fonte: "favicon", origem: dom, mime };
  }
  return null;
}

/** A visão confere: é a logo da marca (não outra coisa), legível e limpa? Sem visão, recusa (só o cache vale). */
export async function logoConfere(nome: string, achado: LogoAchado, d: Pick<DependenciasDeLogo, "visao" | "paraPng">): Promise<{ ok: boolean; motivo: string }> {
  if (!d.visao?.gerarComAnexos) return { ok: false, motivo: "sem_visao" };
  const base64 = achado.dataUri.split(",")[1] ?? "";
  let bytes: Buffer = Buffer.from(base64, "base64");
  let mime = achado.mime;
  if (mime !== "image/png" && mime !== "image/jpeg") {
    const png = d.paraPng ? await d.paraPng(bytes, mime).catch(() => null) : null;
    if (!png) return { ok: false, motivo: "sem_conversao" };
    bytes = png; mime = "image/png";
  }
  const anexo: AnexoLLM = { mime: mime as AnexoLLM["mime"], dadosBase64: bytes.toString("base64") };
  try {
    const r = extrairJson(await d.visao.gerarComAnexos("Você confere logos para um editor de vídeo. Responde só com JSON.", `Esta imagem é a LOGO (ou o símbolo oficial) da marca/empresa "${nome}"? Responda só com JSON: {"o_que_ve":"em uma frase","e_a_logo":true|false,"legivel":true|false}. "e_a_logo": true só se for a marca "${nome}" mesmo (não outra empresa, não uma foto, não um ícone genérico de globo/pasta/interrogação). "legivel": nítida, sem ruído nem fundo poluído, legível pequena sobre fundo claro.`, [anexo], { temperatura: 0 })) as { e_a_logo?: unknown; legivel?: unknown; o_que_ve?: unknown };
    const ok = r?.e_a_logo === true && r?.legivel === true;
    return { ok, motivo: ok ? "ok" : `visão: ${String(r?.o_que_ve ?? "recusou").slice(0, 100)}` };
  } catch {
    return { ok: false, motivo: "visao_falhou" };
  }
}

export interface ResultadoDoLogo { logo: LogoAchado | null; tentativas: { fonte: FonteDeLogo; motivo: string }[]; ms: number }

/** A cadeia inteira para UMA marca: cache → Simple Icons → Wikidata → favicon, cada achado conferido pela visão; o primeiro que passa vai para o cache. null = só o nome escrito. */
export async function resolverLogo(nome: string, d: DependenciasDeLogo, agora: () => number = Date.now): Promise<ResultadoDoLogo> {
  const t0 = agora();
  const tentativas: ResultadoDoLogo["tentativas"] = [];
  const slug = slugDaMarca(nome);
  if (!slug) return { logo: null, tentativas, ms: 0 };
  const c = d.lerCache(slug);
  if (c) return { logo: { dataUri: dataUri(c.bytes, c.mime), fonte: "cache", origem: `catalogo/logos/${slug}`, mime: c.mime }, tentativas, ms: agora() - t0 };
  const etapas: [FonteDeLogo, () => Promise<LogoAchado | null>][] = [
    ["simple-icons", () => doSimpleIcons(slug, d)],
    ["wikidata", () => doWikidata(nome, d)],
    ["favicon", () => doFavicon(slug, d)],
  ];
  for (const [fonte, buscar] of etapas) {
    const a = await buscar().catch(() => null);
    if (!a) { tentativas.push({ fonte, motivo: "nao_achou" }); continue; }
    const v = await logoConfere(nome, a, d);
    tentativas.push({ fonte, motivo: v.motivo });
    if (!v.ok) continue;
    d.gravarCache(slug, Buffer.from(a.dataUri.split(",")[1], "base64"), a.mime);
    return { logo: a, tentativas, ms: agora() - t0 };
  }
  return { logo: null, tentativas, ms: agora() - t0 };
}

const PREPOSICAO_INICIAL = /^(no|na|nos|nas|em|do|da|dos|das|de|pelo|pela|com|pra|para|a|o|ao|aos)\s+/i;
/** "GNT · GLOBOPLAY", "GNT + Globoplay", "NO GLOBOPLAY E GNT": as marcas separadas (auditoria da banca 13: uma marca por logo). Um nome só devolve [nome]. */
export function separarMarcas(texto: string): string[] {
  const partes = texto.split(/\s*[·+&|/]\s*|\s+e\s+/i).map((x) => x.trim().replace(PREPOSICAO_INICIAL, "").trim()).filter((x) => x.length >= 2);
  return partes.length >= 2 && partes.length <= 3 ? partes : [texto];
}

/** Põe o logo (quando a cadeia acha e a visão confere) nos pedidos de entidade; as marcas repetidas são resolvidas uma vez. Com mais de uma marca no mesmo cartão, cada uma é resolvida
 * separada: o logo da primeira que tem fica no cartão e as outras viram "+ NOME" escrito (o wordmark da fonte e da cor da marca); sem nenhum logo, o nome escrito como antes. */
export async function resolverLogos(pedidos: readonly PedidoDeElemento[], d: DependenciasDeLogo): Promise<{ pedidos: PedidoDeElemento[]; relatorio: { nome: string; fonte: FonteDeLogo | null; tentativas: ResultadoDoLogo["tentativas"]; ms: number }[] }> {
  const por = new Map<string, ResultadoDoLogo>();
  const relatorio: { nome: string; fonte: FonteDeLogo | null; tentativas: ResultadoDoLogo["tentativas"]; ms: number }[] = [];
  const resolve = async (nome: string) => {
    const k = slugDaMarca(nome);
    if (!por.has(k)) {
      const r = await resolverLogo(nome, d);
      por.set(k, r);
      relatorio.push({ nome, fonte: r.logo?.fonte ?? null, tentativas: r.tentativas, ms: r.ms });
    }
    return por.get(k)!.logo;
  };
  const out: PedidoDeElemento[] = [];
  for (const p of pedidos) {
    if (p.modelo !== "entidade" || !p.texto) { out.push(p); continue; }
    const marcas = separarMarcas(p.texto);
    if (marcas.length === 1) { const logo = await resolve(p.texto); out.push(logo ? { ...p, logo: logo.dataUri } : p); continue; }
    const achados = await Promise.all(marcas.map((m) => resolve(m)));
    const k = achados.findIndex((x) => !!x);
    if (k < 0) { out.push(p); continue; }
    const outras = marcas.filter((_, i) => i !== k).map((m) => m.toLocaleUpperCase("pt-BR")).join(" + ");
    const texto = (k === 0 ? `+ ${outras}` : `${outras} +`).slice(0, 30);
    out.push({ ...p, texto, logo: achados[k]!.dataUri });
  }
  return { pedidos: out, relatorio };
}
