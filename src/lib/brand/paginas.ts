// Páginas internas e versão em português (Rodada 10, Forja C1). A home sozinha diz pouco do porte e do jeito da marca
// (apple.com vinha em inglês, só a vitrine): lemos a versão pt-BR quando o site tem e mais 2 a 3 páginas do mesmo site
// (sobre, serviços, produtos), escolhidas pelos links da home, com o mesmo fetch seguro e prazo curto.
import * as cheerio from "cheerio";
import { fotosSiteLigadas } from "./fotos-site";
import { fetchLimited } from "./fetch";
import { extractFromHtml, type HtmlExtract } from "./html";
import { semAcento } from "./nome";
import type { PaginaInterna } from "@/lib/types";

export const MAX_PAGINAS = 3;
export const MAX_TEXTO_PAGINA = 2500;
export const PRAZO_PAGINA_MS = 5000;

/** O endereço da versão em português do Brasil, quando a página não está em português e declara uma. */
export function versaoEmPortugues(ex: Pick<HtmlExtract, "idioma" | "alternates">, atual: string): string | null {
  if (/^pt\b/i.test(ex.idioma ?? "")) return null;
  const alvo = ex.alternates.find((a) => /^pt-br$/i.test(a.lang)) ?? ex.alternates.find((a) => /^pt$/i.test(a.lang));
  if (!alvo) return null;
  const limpa = (u: string) => u.replace(/\/+$/, "").toLowerCase();
  return limpa(alvo.href) === limpa(atual) ? null : alvo.href;
}

// Por ordem de interesse: quem é a marca, o que ela faz, o que ela vende.
const CATEGORIAS: RegExp[] = [
  /\b(sobre|quem somos|quem-somos|about|nossa historia|nossa-historia|institucional|a empresa|a-empresa|historia|manifesto)\b/,
  /\b(servicos?|services?|solucoes|solutions|o que fazemos|o-que-fazemos|especialidades|tratamentos|como funciona|como-funciona|atuacao|areas de atuacao)\b/,
  /\b(produtos?|products?|loja|store|shop|catalogo|colecao|cardapio|menu|planos)\b/,
];
const FORA = /\b(blog|dicas|artigos?|conteudos?|materiais|ebooks?|podcast|noticias?|news|newsroom|imprensa|press|login|entrar|cadastr|minha conta|account|conta|carrinho|cart|bag|sacola|checkout|politica|privacidade|privacy|termos|terms|cookies?|legal|trabalhe|carreiras?|careers|jobs|vagas|contato|contact|fale conosco|suporte|support|ajuda|help|faq|wp-|feed|sitemap|search|busca)\b/;
const ARQUIVO = /\.(pdf|jpe?g|png|gif|svg|webp|zip|mp4|mp3|docx?|xlsx?)$/i;

const caminho = (u: URL) => u.pathname.replace(/\/+$/, "") || "/";

/**
 * Até 3 páginas internas pelos links da home: uma de cada categoria (sobre, serviços, produtos), depois as primeiras
 * páginas de primeiro nível do menu. Fica de fora: outro site, a própria home, login, carrinho, política, blog, arquivo.
 * Quando a home está num prefixo de idioma (/br/), só valem links dentro dele.
 */
export function escolherPaginas(links: { href: string; texto: string }[], base: string, max = MAX_PAGINAS): string[] {
  let b: URL;
  try {
    b = new URL(base);
  } catch {
    return [];
  }
  const host = b.hostname.replace(/^www\./, "");
  const prefixo = caminho(b) === "/" ? "/" : `${caminho(b)}/`;
  const candidatos = links.flatMap((l) => {
    try {
      const u = new URL(l.href);
      const c = caminho(u);
      if (u.hostname.replace(/^www\./, "") !== host || c === caminho(b) || !`${c}/`.startsWith(prefixo) || ARQUIVO.test(c)) return [];
      const resto = c.slice(prefixo.length - 1).split("/").filter(Boolean);
      if (!resto.length || resto.length > 3) return [];
      // Título de artigo no endereço ("marketing-digital-para-fisioterapia-guia-completo"): é post de blog, não a marca.
      if (resto.some((parte) => parte.split("-").length >= 5)) return [];
      const chave = semAcento(`${decodeURIComponent(c)} ${l.texto}`).toLowerCase().replace(/[-_/]+/g, " ");
      if (FORA.test(chave)) return [];
      return [{ url: `${u.origin}${u.pathname}`, chave, nivel: resto.length }];
    } catch {
      return [];
    }
  });
  const escolhidas: string[] = [];
  const pegar = (url: string) => {
    if (escolhidas.length < max && !escolhidas.includes(url)) escolhidas.push(url);
  };
  for (const cat of CATEGORIAS) {
    const achado = candidatos.find((c) => cat.test(c.chave) && !escolhidas.includes(c.url));
    if (achado) pegar(achado.url);
  }
  // Sem as três categorias (vitrine de produto, como a Apple): as primeiras páginas de primeiro nível do menu.
  if (escolhidas.length < 2) for (const c of candidatos.filter((x) => x.nivel === 1)) pegar(c.url);
  return escolhidas;
}

/**
 * Título e texto principal da página (h1, h2 e parágrafos), cortado. Página interna costuma ter parágrafo longo (a
 * história da marca), que a leitura da home descarta: aqui ele entra cortado em 600 caracteres.
 */
export function textoDaPagina(html: string, ex: HtmlExtract, max = MAX_TEXTO_PAGINA): string {
  const $ = cheerio.load(html);
  $("script, noscript, svg, style, nav, header, footer").remove();
  const paragrafos = $("main p, article p, section p, p")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((t) => t.length > 40)
    .map((t) => (t.length > 600 ? t.slice(0, 600).replace(/\s+\S*$/, "") : t));
  const partes = [...ex.h1, ...ex.h2, ...paragrafos, ex.description ?? ""].map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
  const unicas = partes.filter((t, i) => partes.indexOf(t) === i);
  const texto = unicas.join("\n");
  return texto.length > max ? texto.slice(0, max).replace(/\s+\S*$/, "") : texto;
}

type Buscar = (url: string) => Promise<{ body: Buffer; finalUrl: string }>;
const buscarPadrao: Buscar = (url) => fetchLimited(url, { timeoutMs: PRAZO_PAGINA_MS, maxBytes: 1_500_000 });

/** Lê as páginas em paralelo; a que falha ou não tem texto fica de fora. Nunca lança. */
export async function lerPaginasInternas(urls: string[], buscar: Buscar = buscarPadrao): Promise<PaginaInterna[]> {
  const lidas = await Promise.allSettled(
    urls.slice(0, MAX_PAGINAS).map(async (url): Promise<PaginaInterna | null> => {
      const r = await buscar(url);
      const html = r.body.toString("utf8");
      const ex = extractFromHtml(html, r.finalUrl);
      const texto = textoDaPagina(html, ex);
      return texto || ex.fotos_site?.length ? { url: fotosSiteLigadas() ? r.finalUrl : url, titulo: ex.h1[0] ?? ex.title ?? null, texto, ...(ex.fotos_site?.length ? { fotos_site: ex.fotos_site } : {}), ...(ex.natureza_fontes?.length ? { natureza_fontes: ex.natureza_fontes } : {}) } : null;
    }),
  );
  return lidas.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
}
