import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import * as cheerio from "cheerio";
import type { FotoSiteMarca } from "@/lib/types";
import { isPrivateHost } from "./fetch";

export const MAX_FOTOS_SITE = 12;
export const fotosSiteLigadas = () => process.env.DECISOES_BRUNO_R20 === "1";
const limpar = (s: string | undefined | null, max = 400) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ilustracao = /\b(ilustrativ[oa]|ilustracao|fictici[oa]|simulacao|mockups?|render(?:izacao)?|illustration|placeholder|stock photo|banco de imagens)\b/i;
const descartar = /(?:^|[\s/_.-])(logo|favicon|sprite|icon|icone|avatar|placeholder|tracking|pixel|spinner|loader)(?:$|[\s/_.-])/i;

/** Só URL pública HTTP(S). O download posterior continua sujeito ao fetch seguro e ao DNS. */
export function urlFotoDoSite(raw: string, pagina: string): string | null {
  try {
    if (!raw || raw.length > 2500) return null;
    const u = new URL(raw.trim(), pagina);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || isPrivateHost(u.hostname) || /\.(svg|gif|ico)(?:$|[?#])/i.test(u.pathname)) return null;
    if (decisoesBrunoR21Ligada() && u.hostname === "static.wixstatic.com" && u.pathname.startsWith("/media/")) {
      u.pathname = u.pathname.split("/v1/")[0]; u.search = "";
    }
    if (decisoesBrunoR21Ligada() && /\/wp-content\/uploads\//.test(u.pathname)) u.pathname = u.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp)$)/i, "");
    // Loja Nuvemshop/Tiendanube: a vitrine serve miniaturas (-480-0); o CDN guarda a variante de 1024 px com o mesmo nome.
    if (decisoesBrunoR21Ligada() && /(^|\.)mitiendanube\.com$/.test(u.hostname) && /\/products\//.test(u.pathname)) u.pathname = u.pathname.replace(/-\d{2,4}-0(?=\.(?:jpe?g|png|webp)$)/i, "-1024-1024");
    u.hash = "";
    return u.toString();
  } catch { return null; }
}

function tipoDaFoto(texto: string): FotoSiteMarca["tipo"] {
  const t = semAcento(texto);
  if (/\b(pratos?|cardapio|receitas?|sobremesa|gastronomia|food|dish|cuisine)\b/.test(t)) return "prato";
  if (/\b(produtos?|product|colecao|collection|catalogo|comprar|preco|canetas?|cadernos?|roupas?)\b/.test(t)) return "produto";
  if (/\b(servicos?|services?|tratamentos?|consultas?|atendimento|procedimento|equipe em|equipe trabalhando)\b/.test(t)) return "servico";
  if (/\b(ambiente|espaco|interior|fachada|sala|instalacoes|sal[aã]o)\b/.test(t)) return "ambiente";
  return "outro";
}

function nota(f: FotoSiteMarca): number {
  return (decisoesBrunoR21Ligada() && (f.largura ?? 0) >= 800 ? 50 : 0) + (f.tipo !== "outro" ? 30 : 0) + (f.origem === "json-ld" ? 15 : 0) + (f.alt ? 8 : 0) + (f.legenda ? 8 : 0) + (f.contexto ? 4 : 0) + ((f.largura ?? 0) >= 600 ? 5 : 0);
}

/** Deduplica sem perder rastreabilidade e limita todo o acervo, não só cada página. */
export function reunirFotosDoSite(...listas: (FotoSiteMarca[] | undefined)[]): FotoSiteMarca[] {
  if (!fotosSiteLigadas()) return [];
  const vistos = new Map<string, FotoSiteMarca>();
  for (const f of listas.flatMap((l) => l ?? [])) {
    if (f.natureza !== "nao_rotulada" || !urlFotoDoSite(f.url, f.pagina)) continue;
    const antiga = vistos.get(f.url);
    if (!antiga || nota(f) > nota(antiga)) vistos.set(f.url, f);
  }
  return [...vistos.values()].sort((a, b) => nota(b) - nota(a)).slice(0, MAX_FOTOS_SITE);
}

/**
 * Candidatos do HTML já baixado. Não chama rede/Meta/IA nem certifica que uma imagem é fotografia.
 * O mecanismo posterior precisa verificar arquivo, pertinência e natureza antes de publicar.
 */
export function extrairFotosDoSite(html: string, pagina: string): FotoSiteMarca[] {
  if (!fotosSiteLigadas()) return [];
  const $ = cheerio.load(html);
  const fotos: FotoSiteMarca[] = [];
  const adicionar = (raw: string, dados: Omit<FotoSiteMarca, "url" | "pagina" | "natureza">) => {
    const url = urlFotoDoSite(raw, pagina);
    if (!url || descartar.test(`${new URL(url).pathname} ${dados.alt} ${dados.evidencia}`) || ilustracao.test(semAcento(`${dados.alt} ${dados.legenda} ${dados.contexto} ${dados.evidencia}`))) return;
    if (!decisoesBrunoR21Ligada() && ((dados.largura !== undefined && dados.largura < 240) || (dados.altura !== undefined && dados.altura < 180))) return;
    fotos.push({ url, pagina, ...dados, natureza: "nao_rotulada" });
  };
  // JSON-LD Product/MenuItem: não usa image de Organization, que geralmente é o logo.
  let nodes = 0;
  const visitar = (value: unknown, profundidade = 0) => {
    if (profundidade > 8 || ++nodes > 500 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.slice(0, 80).forEach((v) => visitar(v, profundidade + 1)); return; }
    const n = value as Record<string, unknown>;
    const tipos = Array.isArray(n["@type"]) ? n["@type"].join(" ") : String(n["@type"] ?? "");
    if (/\b(Product|MenuItem|Service)\b/.test(tipos)) {
      const nome = limpar(typeof n.name === "string" ? n.name : "", 180);
      const descricao = limpar(typeof n.description === "string" ? n.description.replace(/<[^>]*>/g, " ") : "");
      const imagens = Array.isArray(n.image) ? n.image.slice(0, 8) : [n.image];
      for (const i of imagens) {
        const obj = i && typeof i === "object" ? i as Record<string, unknown> : null;
        const raw = typeof i === "string" ? i : typeof obj?.contentUrl === "string" ? obj.contentUrl : typeof obj?.url === "string" ? obj.url : "";
        adicionar(raw, { alt: nome, legenda: limpar(typeof obj?.caption === "string" ? obj.caption : ""), contexto: descricao, tipo: /MenuItem/.test(tipos) ? "prato" : /Product/.test(tipos) ? "produto" : "servico", origem: "json-ld", evidencia: `JSON-LD ${tipos}: ${nome}` });
      }
    }
    Object.values(n).slice(0, 80).forEach((v) => visitar(v, profundidade + 1));
  };
  $('script[type="application/ld+json"]').slice(0, 20).each((_, el) => {
    try { const t = $(el).text(); if (t.length <= 250_000) visitar(JSON.parse(t)); } catch { /* JSON-LD inválido não interrompe a leitura. */ }
  });
  $("img, [style*='background']").slice(0, 200).each((_, el) => {
    const e = $(el);
    if (e.closest("nav, footer, [hidden], [aria-hidden='true'], [class*='cookie'], [class*='consent']").length) return;
    const tag = (el as { tagName?: string }).tagName;
    const alt = limpar(e.attr("alt") ?? e.attr("aria-label") ?? e.attr("title"), 180);
    const figura = e.closest("figure");
    const bloco = figura.length ? figura : e.closest("article, [itemtype*='Product'], [class*='product'], [class*='card']");
    const escopo = bloco.length ? bloco : e.parent();
    const legenda = limpar(figura.find("figcaption").first().text(), 240);
    const contexto = limpar(escopo.clone().find("script, style, nav, footer").remove().end().text());
    const evidencia = limpar(`${tag === "img" ? "img" : "background inline"} ${e.attr("class") ?? ""} ${e.attr("id") ?? ""}`, 180);
    if (ilustracao.test(semAcento(`${alt} ${legenda} ${contexto} ${evidencia}`))) return;
    let raw = "";
    if (tag === "img") {
      // Lazy URL vem antes do placeholder em src; maior srcset dá arquivo útil para 1080px.
      const srcset = e.attr("data-srcset") ?? e.attr("srcset") ?? e.parent("picture").find("source[srcset]").first().attr("srcset");
      const entradas = (srcset ?? "").split(decisoesBrunoR21Ligada() ? /\s+[0-9.]+[wx]\s*,\s*/ : ",").map((s) => s.trim().split(/\s+/)).filter(([u]) => !!u);
      const seguras = decisoesBrunoR21Ligada() ? [...(srcset ?? "").matchAll(/(\S+)\s+([0-9.]+)[wx](?:\s*,\s*|$)/g)].map(m => [m[1], m[2]]) : entradas;
      const maior = seguras.sort((a, b) => (parseFloat(b[1] ?? "0") || 0) - (parseFloat(a[1] ?? "0") || 0))[0]?.[0];
      raw = (decisoesBrunoR21Ligada() ? maior : undefined) ?? e.attr("data-src") ?? e.attr("data-lazy-src") ?? maior ?? e.attr("src") ?? "";
    } else {
      raw = (e.attr("style") ?? "").match(/background(?:-image)?\s*:[^;]*url\(\s*['"]?([^'")]+)['"]?\s*\)/i)?.[1] ?? "";
    }
    const numero = (v: string | undefined) => v && /^\d+$/.test(v) ? Number(v) : undefined;
    adicionar(raw, { alt, legenda, contexto, tipo: tipoDaFoto(`${alt} ${legenda} ${contexto} ${evidencia}`), origem: tag === "img" ? "img" : "background", evidencia, largura: numero(e.attr("width")), altura: numero(e.attr("height")) });
  });
  return reunirFotosDoSite(fotos);
}
