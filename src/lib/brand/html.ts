import { extrairFotosDoSite, fotosSiteLigadas } from "./fotos-site";
import { extrairNaturezaDaFonte, fonteNaturezaLigada } from "./natureza-fonte";
import type { FotoSiteMarca, TrechoNaturezaFonte } from "@/lib/types";
import * as cheerio from "cheerio";
import { parseColor } from "@/lib/color";
import { fontsFromGoogleUrl } from "./css";
import { nomeDaMarca } from "./nome";

export interface HtmlExtract {
  fotos_site?: FotoSiteMarca[];
  natureza_fontes?: TrechoNaturezaFonte[];
  title: string | null;
  description: string | null;
  siteName: string | null;
  og: { title: string | null; description: string | null; image: string | null };
  favicon: string | null;
  appleTouchIcon: string | null;
  logo: string | null;
  /** Rodada 20: de onde veio o logo (para a confiança): marcado como logo da marca, ícone do site ou nada. */
  logoOrigem: "marcado" | "icone" | "favicon" | null;
  /** Ícones declarados (icon, apple-touch-icon, mask-icon), do maior para o menor. */
  icones: string[];
  manifest: string | null;
  /** Classes dos botões e chamadas do HTML: o CSS dessas classes é cor de ação. */
  classesDeAcao: string[];
  /** Classes dos títulos (h1 a h3) do HTML: o CSS dessas classes diz a fonte do título. */
  classesDeTitulo: string[];
  /** Classes que só o h1 e os seus pais têm (o CSS delas é a fonte do título principal). */
  classesDeH1: string[];
  /** Classes dos primeiros botões da página (a chamada principal, no topo). */
  classesDeCta: string[];
  /** Fontes pré-carregadas (<link rel="preload" as="font">), pelo nome do arquivo. */
  fontesPrecarregadas: string[];
  /** Classes do <html> e do <body>: o tema aplicado à página toda. */
  classesGlobais: string[];
  /** A página se declara de tema escuro (data-theme="dark", class="dark", color-scheme). */
  temaEscuro: boolean;
  themeColor: string | null;
  h1: string[];
  h2: string[];
  paragrafos: string[];
  /** Blocos curtos com número e rótulo ("100.000 membros ativos", "NPS 86") e depoimentos, como aparecem no site. */
  provas: string[];
  redes: Record<string, string>;
  inlineCss: string;
  stylesheets: string[];
  googleFonts: string[];
  textoVisivel: number;
  /** Idioma declarado no <html lang>. */
  idioma: string | null;
  /** Versões do site em outros idiomas (<link rel="alternate" hreflang>). */
  alternates: { lang: string; href: string }[];
  /** Links do mesmo site, com o texto do link, na ordem da página (até 200). */
  links: { href: string; texto: string }[];
}

const clean = (s: string | undefined | null) =>
  (s ?? "").replace(/\s+/g, " ").trim() || null;

function abs(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href.trim(), base).toString();
  } catch {
    return null;
  }
}

const SOCIAL: [string, RegExp][] = [
  ["instagram", /instagram\.com\/(?!p\/|reel\/|explore\/)[\w.]+/i],
  ["linkedin", /linkedin\.com\/(company|in|school)\/[\w-]+/i],
  ["x", /(?:twitter|x)\.com\/(?!intent|share|home)[\w]+/i],
  ["facebook", /facebook\.com\/(?!sharer|share|dialog|plugins)[\w.-]+/i],
  ["youtube", /youtube\.com\/(@|c\/|channel\/|user\/)[\w-]+/i],
  ["tiktok", /tiktok\.com\/@[\w.]+/i],
];

// Número com unidade ou contexto que costuma ser prova: %, R$, mil, milhão, horas, clientes, NPS...
const RE_PROVA =
  /(\d[\d.,]*\s*(%|x\b|mil\b|milh|bilh|h\b|horas?\b|dias?\b|minutos?\b|anos?\b|meses\b|clientes|membros|empresas|usu[aá]rios|pessoas|lojas|pa[ií]ses|cidades|estrelas|avalia)|R\$\s*\d|\b(NPS|CSAT)\b\s*:?\s*\d|\+\s*(de\s+)?\d)/i;

/**
 * Blocos de prova do site: o menor bloco que junta o número e o rótulo ("100.000" e "Membros ativos" em
 * elementos vizinhos viram "100.000 Membros ativos"). Blocos que contêm outro candidato saem (é a seção inteira).
 */
function blocosComNumero($: cheerio.CheerioAPI, max = 12): string[] {
  const candidatos = uniq(
    $("li, p, span, div, strong, b, h3, h4, h5, dd, dt, figure, figcaption")
      .map((_, el) => $(el).text())
      .get()
      .map((t) => t.replace(/\s+/g, " ").trim())
      .filter((t) => t.length >= 6 && t.length <= 160 && RE_PROVA.test(t) && temRotulo(t)),
    200,
  );
  const menores = candidatos.filter((c) => !candidatos.some((o) => o !== c && o.length < c.length && c.includes(o)));
  // "NPS 86" ou "1 dia útil" sozinhos perdem do que são. Com rótulo curto, sobe para o menor bloco que contém
  // o número e diz a que ele se refere ("RH's clientes NPS 86", "Tempo médio de autorização de internação 1 dia útil").
  const comRotulo = menores.map((c) => {
    if (palavrasDeRotulo(c) >= 3) return c;
    const pai = candidatos.filter((o) => o !== c && o.includes(c) && o.length <= 160).sort((a, b) => a.length - b.length)[0];
    return pai ?? c;
  });
  // Preço é prova fraca para post: vai para o fim, e as provas de resultado ficam com as vagas.
  const preco = (t: string) => /R\$/.test(t);
  const unicos = [...new Set(comRotulo)];
  return [...unicos.filter((t) => !preco(t)), ...unicos.filter(preco)].slice(0, max);
}

const VAZIAS = new Set(["de", "do", "da", "dos", "das", "por", "mais", "com", "até", "ate", "em", "que", "mil", "the", "and"]);
/** Quantas palavras de verdade há além do número ("Membros ativos" tem 2; "+ de 85%" tem 0). */
function palavrasDeRotulo(t: string): number {
  return (t.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !VAZIAS.has(w) && !/^(milh|bilh)/.test(w)).length;
}
const temRotulo = (t: string) => palavrasDeRotulo(t) > 0;

/** Depoimentos marcados como tal no HTML, até 3. */
function depoimentos($: cheerio.CheerioAPI): string[] {
  return uniq(
    $("blockquote, q, [class*='testimonial'], [class*='depoimento'], [class*='review'], [class*='quote']")
      .map((_, el) => $(el).text())
      .get()
      .filter((t) => t.trim().length >= 40 && t.trim().length <= 400)
      .map((t) => `Depoimento no site: "${t.replace(/\s+/g, " ").trim()}"`),
    3,
  );
}

// Texto de rodapé e de aviso: cookies, LGPD, direitos, aviso legal, CNPJ. Não diz nada do que a marca é.
const RE_BOILERPLATE =
  /\bcookies?\b|\blgpd\b|lei geral de prote|gdpr|direitos reservados|todos os direitos|all rights reserved|copyright|©|pol[ií]tica de privacidade|privacy policy|termos (de uso|e condi)|terms (of|and) (use|service|conditions)|aviso legal|\bcnpj\b|consentimento|navegar (neste|no) site/i;

export function ehBoilerplate(t: string): boolean {
  return RE_BOILERPLATE.test(t);
}

function uniq(list: string[], max: number, minLen = 2): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = raw.replace(/\s+/g, " ").trim();
    const k = t.toLowerCase();
    if (t.length < minLen || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

function jsonLd($: cheerio.CheerioAPI): { name?: string; logo?: string } {
  const out: { name?: string; logo?: string } = {};
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).text());
      const nodes: unknown[] = Array.isArray(data) ? data : data["@graph"] ?? [data];
      for (const n of nodes as Record<string, unknown>[]) {
        const type = String(n?.["@type"] ?? "");
        if (!/Organization|Corporation|WebSite|Brand/i.test(type)) continue;
        if (!out.name && typeof n.name === "string") out.name = n.name;
        const logo = n.logo as unknown;
        if (!out.logo) {
          if (typeof logo === "string") out.logo = logo;
          else if (logo && typeof (logo as { url?: string }).url === "string")
            out.logo = (logo as { url: string }).url;
        }
      }
    } catch {
      /* JSON-LD quebrado é comum; ignora */
    }
  });
  return out;
}

export function extractFromHtml(html: string, pageUrl: string): HtmlExtract {
  const $ = cheerio.load(html);
  const meta = (sel: string) => clean($(sel).attr("content"));

  const ld = jsonLd($);
  const iconHref =
    $('link[rel="icon"][type="image/svg+xml"]').attr("href") ??
    $('link[rel="icon"]').last().attr("href") ??
    $('link[rel="shortcut icon"]').attr("href") ??
    "/favicon.ico";

  // Logo (Rodada 20): JSON-LD da organização; depois a imagem do cabeçalho ou do link para a home; depois uma imagem
  // com "logo" que também traga o nome da marca. Logo de cliente ("OpenAI.svg" na vitrine) não serve. Sem nenhum, o
  // maior ícone do site (apple-touch-icon, ícone grande), que costuma ser o símbolo da marca.
  const hostDaPaginaLogo = new URL(pageUrl).hostname.replace(/^www\./, "");
  const rotulo = hostDaPaginaLogo.split(".")[0].toLowerCase().replace(/[^a-z0-9]/g, "");
  const srcDe = (el: Parameters<typeof $>[0]) => {
    const $el = $(el);
    const src = $el.attr("src") ?? $el.attr("data-src") ?? $el.attr("data-lazy-src") ?? null;
    return src && !src.startsWith("data:") ? src : null;
  };
  const linkHome = (el: Parameters<typeof $>[0]) => {
    const href = $(el).closest("a").attr("href");
    if (!href) return false;
    try {
      const u = new URL(href, pageUrl);
      return u.hostname.replace(/^www\./, "") === hostDaPaginaLogo && /^\/?([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(u.pathname.replace(/^\//, "")) && !u.search;
    } catch {
      return false;
    }
  };
  const fala = (el: Parameters<typeof $>[0], palavra: string) => {
    const $el = $(el);
    return [srcDe(el), $el.attr("alt"), $el.attr("class"), $el.attr("id"), $el.attr("title"), $el.parent().attr("class")]
      .join(" ")
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, "")
      .includes(palavra);
  };
  let logo: string | null = abs(ld.logo, pageUrl);
  let logoOrigem: HtmlExtract["logoOrigem"] = logo ? "marcado" : null;
  if (!logo) {
    const noTopo = $("header img, nav img, [class*='header'] img, [id*='header'] img")
      .toArray()
      .filter((el) => srcDe(el) && (linkHome(el) || fala(el, "logo")));
    const paraHome = $("a img").toArray().filter((el) => srcDe(el) && linkHome(el));
    const comNome = rotulo.length >= 3 ? $("img").toArray().filter((el) => srcDe(el) && fala(el, "logo") && fala(el, rotulo)) : [];
    const escolhido = noTopo[0] ?? paraHome[0] ?? comNome[0];
    if (escolhido) {
      logo = abs(srcDe(escolhido), pageUrl);
      logoOrigem = logo ? "marcado" : null;
    }
  }

  // Ícones do maior para o menor (sizes="192x192" vale mais que 16x16; svg vale como grande).
  const tamanho = (el: Parameters<typeof $>[0]) => {
    const $el = $(el);
    if (/svg/i.test($el.attr("type") ?? "") || /\.svg(\?|$)/i.test($el.attr("href") ?? "")) return 512;
    const m = ($el.attr("sizes") ?? "").match(/(\d+)x\d+/);
    if (m) return Number(m[1]);
    return /apple-touch/i.test($el.attr("rel") ?? "") ? 180 : 32;
  };
  const icones = $('link[rel~="icon"], link[rel="shortcut icon"], link[rel^="apple-touch-icon"], link[rel="mask-icon"]')
    .toArray()
    .map((el) => ({ href: abs($(el).attr("href"), pageUrl), t: tamanho(el), mask: $(el).attr("rel") === "mask-icon" }))
    .filter((i): i is { href: string; t: number; mask: boolean } => !!i.href && !i.mask)
    .sort((a, b) => b.t - a.t);
  const iconesUnicos = [...new Set(icones.map((i) => i.href))];
  if (!logo) {
    const grande = icones.find((i) => i.t >= 64);
    if (grande) {
      logo = grande.href;
      logoOrigem = "icone";
    } else if (icones[0]) {
      logo = icones[0].href;
      logoOrigem = "favicon";
    }
  }

  const themeRaw = meta('meta[name="theme-color"]');
  const themeColor = themeRaw ? parseColor(themeRaw) : null;

  const redes: Record<string, string> = {};
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    for (const [rede, re] of SOCIAL) {
      if (!redes[rede] && re.test(href)) redes[rede] = abs(href, pageUrl) ?? href;
    }
  });

  const alternates: { lang: string; href: string }[] = [];
  $('link[rel="alternate"][hreflang]').each((_, el) => {
    const href = abs($(el).attr("href"), pageUrl);
    const lang = clean($(el).attr("hreflang"));
    if (href && lang && alternates.length < 60) alternates.push({ lang, href });
  });

  // Links do mesmo site (sem www), para escolher páginas internas (brand/paginas.ts). Lidos antes de o texto mudar.
  const hostDaPagina = new URL(pageUrl).hostname.replace(/^www\./, "");
  const links: { href: string; texto: string }[] = [];
  const vistosLinks = new Set<string>();
  $("a[href]").each((_, el) => {
    if (links.length >= 200) return;
    const href = abs($(el).attr("href"), pageUrl);
    if (!href || !/^https?:/.test(href)) return;
    const u = new URL(href);
    if (u.hostname.replace(/^www\./, "") !== hostDaPagina) return;
    u.hash = "";
    const chave = u.toString();
    if (vistosLinks.has(chave)) return;
    vistosLinks.add(chave);
    links.push({ href: chave, texto: ($(el).text() || $(el).attr("aria-label") || $(el).attr("title") || "").replace(/\s+/g, " ").trim().slice(0, 120) });
  });

  let inlineCss = "";
  $("style").each((_, el) => {
    inlineCss += $(el).text() + "\n";
  });
  // Folhas adiadas dentro de <noscript> (NitroPack, WP Rocket, loadCSS): o HTML de dentro vem como texto.
  const adiadas: string[] = [];
  $("noscript").each((_, el) => {
    const dentro = $(el).text();
    if (!/<(link|style)\b/i.test(dentro)) return;
    const $n = cheerio.load(dentro);
    $n("style").each((__, st) => {
      inlineCss += $n(st).text() + "\n";
    });
    $n('link[rel~="stylesheet"], link[as="style"]').each((__, l) => {
      const h = $n(l).attr("href");
      if (h) adiadas.push(h);
    });
  });
  // Estilo inline com o seletor da tag e das classes, para o papel da cor (botão, título, link) não se perder.
  $("[style]").each((_, el) => {
    const $el = $(el);
    const classes = ($el.attr("class") ?? "").split(/\s+/).filter((c) => /^[\w-]{1,60}$/.test(c)).slice(0, 6);
    inlineCss += `${(el as { name?: string }).name ?? "x"}${classes.map((c) => "." + c).join("")}{${$el.attr("style")}}\n`;
  });

  // Classes dos botões e chamadas (o CSS delas é cor de ação), fora do aviso de cookies.
  const classesDeAcao = new Set<string>();
  $("button, [role='button'], input[type='submit'], input[type='button'], a[class*='btn'], a[class*='button'], a[class*='cta']").each((_, el) => {
    const $el = $(el);
    if ($el.closest("[class*='cookie'], [id*='cookie'], [class*='consent'], [id*='consent'], [class*='lgpd'], [id*='onetrust']").length) return;
    for (const c of ($el.attr("class") ?? "").split(/\s+/)) {
      if (/^[\w-]{3,60}$/.test(c) && !/^(active|open|show|hidden|flex|block|inline|relative|absolute|w-|h-|p-|m-|text-|font-)/.test(c)) classesDeAcao.add(c);
    }
  });

  // Classes do h1 e dos seus pais que nenhum h2/h3 (nem os pais deles) tem.
  const classesAte = (el: Parameters<typeof $>[0], niveis: number) => {
    const out: string[] = [];
    let atual = $(el);
    for (let i = 0; i <= niveis && atual.length; i++) {
      out.push(...(atual.attr("class") ?? "").split(/\s+/).filter((c) => /^[\w-]{3,60}$/.test(c)));
      atual = atual.parent();
    }
    return out;
  };
  const doH1 = new Set($("h1").toArray().slice(0, 3).flatMap((el) => classesAte(el, 3)));
  for (const el of $("h2, h3").toArray()) for (const c of classesAte(el, 3)) doH1.delete(c);
  // Os primeiros botões da página (fora do aviso de cookies) são a chamada principal.
  const classesDeCta = new Set<string>();
  const botoes = $("button, a[class*='btn'], a[class*='button'], a[class*='cta'], [role='button']")
    .toArray()
    .filter((el) => !$(el).closest("[class*='cookie'], [id*='cookie'], [class*='consent'], [id*='consent'], [id*='onetrust'], [class*='lgpd']").length)
    .filter((el) => !/menu|toggle|close|fechar|search|busca|hamburger|nav-|carousel|slick|swiper|arrow|prev|next/i.test(`${$(el).attr("class") ?? ""} ${$(el).attr("aria-label") ?? ""}`))
    .filter((el) => ($(el).text() ?? "").trim().length >= 3)
    // Botões de consentimento sem classe de cookie ("Aceitar", "Recusar", "Got it").
    .filter((el) => !/^(aceitar|aceito|rejeitar|recusar|concordo|entendi|ok|fechar|accept|reject|deny|allow|agree|got it|close|dismiss|prefer[eê]ncias|preferences|configurar)\b/i.test(($(el).text() ?? "").trim()) && !/(deny|grant|accept|reject|dismiss)/i.test($(el).attr("class") ?? ""))
    .slice(0, 15);
  // Botão que se diz principal ("cta", "primary"): só as classes que dizem isso. Sem nenhum, os 3 primeiros fora do menu.
  const RE_PRINCIPAL = /(cta|primary|primario|principal)/i;
  const fortes = botoes.filter((el) => RE_PRINCIPAL.test($(el).attr("class") ?? ""));
  if (fortes.length) {
    for (const el of fortes.slice(0, 4)) for (const c of ($(el).attr("class") ?? "").split(/\s+/)) if (RE_PRINCIPAL.test(c) && /^[\w-]{3,80}$/.test(c)) classesDeCta.add(c);
  } else {
    for (const el of botoes.filter((b) => !$(b).closest("nav, [class*='menu']").length).slice(0, 3))
      for (const c of ($(el).attr("class") ?? "").split(/\s+/)) if (/^[\w-]{3,60}$/.test(c) && !/^(active|open|show|w-|h-|p-|m-|text-|font-|flex|block)/.test(c)) classesDeCta.add(c);
  }
  const fontesPrecarregadas: string[] = [];
  $('link[rel="preload"][as="font"]').each((_, el) => {
    const arquivo = ($(el).attr("href") ?? "").split(/[?#]/)[0].split("/").pop() ?? "";
    const nome = arquivo
      .replace(/\.(woff2?|ttf|otf|eot)$/i, "")
      .replace(/[._-][a-z0-9]{6,}$/i, "")
      .replace(/[-_](latin|ext|cyrillic|greek|vietnamese|normal|italic|regular|medium|bold|semibold|light|black|thin|extrabold|n\d|i\d|\d{3})\b/gi, "")
      .replace(/[-_]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .trim();
    if (nome && !fontesPrecarregadas.includes(nome)) fontesPrecarregadas.push(nome);
  });
  const temaEscuro =
    /dark/i.test(`${$("html").attr("data-theme") ?? ""} ${$("html").attr("class") ?? ""} ${$("body").attr("data-theme") ?? ""}`) ||
    /^\s*dark\s*$/i.test($('meta[name="color-scheme"]').attr("content") ?? "");
  const classesDeTitulo = new Set<string>();
  $("h1, h2, h3").each((_, el) => {
    for (const c of ($(el).attr("class") ?? "").split(/\s+/)) if (/^[\w-]{3,60}$/.test(c)) classesDeTitulo.add(c);
  });
  const manifest = abs($('link[rel="manifest"]').attr("href"), pageUrl);
  const stylesheets: string[] = [];
  const googleFonts: string[] = [];
  const hrefs = [...$('link[rel~="stylesheet"], link[as="style"]').map((_, el) => $(el).attr("href") ?? "").get(), ...adiadas];
  hrefs.forEach((href) => {
    if (!href) return;
    const full = abs(href, pageUrl);
    if (!full) return;
    if (full.includes("fonts.googleapis.com")) googleFonts.push(...fontsFromGoogleUrl(full));
    else if (!stylesheets.includes(full)) stylesheets.push(full);
  });
  // @import de Google Fonts dentro de <style>
  for (const m of inlineCss.slice(0, 400_000).matchAll(/@import\s+url\(['"]?(https?:\/\/fonts\.googleapis\.com[^'")]{0,500})/g)) {
    googleFonts.push(...fontsFromGoogleUrl(m[1]));
  }

  $("script, noscript, svg, style").remove();
  // Aviso de cookies e barra de consentimento não dizem nada da marca.
  $("[class*='cookie'], [id*='cookie'], [class*='consent'], [id*='consent'], [class*='lgpd'], [id*='lgpd'], [id*='onetrust'], [class*='gdpr']").remove();
  // Elementos inline colados ("Mais de<b>1,8 milhão</b>de") viram palavras grudadas no .text(). Separa com espaço.
  $("br").replaceWith(" ");
  $("span, strong, b, em, i, a, small, sup, sub, div, p, li, button, label").prepend(" ").append(" ");
  const h1 = uniq($("h1").map((_, el) => $(el).text()).get(), 5);
  const h2 = uniq($("h2").map((_, el) => $(el).text()).get(), 10);
  const paragrafos = uniq(
    $("main p, section p, p, [class*='subtitle'], [class*='description']")
      .map((_, el) => $(el).text())
      .get()
      .filter((t) => t.trim().length > 40 && t.trim().length < 600 && !ehBoilerplate(t)),
    8,
    40,
  );
  const provas = [...blocosComNumero($), ...depoimentos($)];
  const textoVisivel = ($("body").text() ?? "").replace(/\s+/g, " ").trim().length;

  return {
    ...(fotosSiteLigadas() ? { fotos_site: extrairFotosDoSite(html, pageUrl) } : {}),
    ...(fonteNaturezaLigada() ? { natureza_fontes: extrairNaturezaDaFonte(html, pageUrl) } : {}),
    title: clean($("title").first().text()),
    description: meta('meta[name="description"]'),
    siteName: meta('meta[property="og:site_name"]') ?? meta('meta[name="application-name"]') ?? clean(ld.name),
    og: {
      title: meta('meta[property="og:title"]') ?? meta('meta[name="twitter:title"]'),
      description: meta('meta[property="og:description"]') ?? meta('meta[name="twitter:description"]'),
      image: abs(meta('meta[property="og:image"]') ?? meta('meta[name="twitter:image"]'), pageUrl),
    },
    favicon: abs(iconHref, pageUrl),
    appleTouchIcon: abs($('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]').attr("href"), pageUrl),
    logo,
    logoOrigem,
    icones: iconesUnicos,
    manifest,
    classesDeAcao: [...classesDeAcao].slice(0, 80),
    classesDeTitulo: [...classesDeTitulo].slice(0, 80),
    classesDeH1: [...doH1].slice(0, 40),
    classesDeCta: [...classesDeCta].slice(0, 20),
    fontesPrecarregadas: fontesPrecarregadas.slice(0, 6),
    temaEscuro,
    classesGlobais: [...new Set(`${$("html").attr("class") ?? ""} ${$("body").attr("class") ?? ""}`.split(/\s+/).filter((c) => /^[\w-]{2,80}$/.test(c)))].slice(0, 30),
    themeColor,
    h1,
    h2,
    paragrafos,
    provas,
    redes,
    inlineCss,
    stylesheets,
    googleFonts: [...new Set(googleFonts)],
    textoVisivel,
    idioma: clean($("html").attr("lang")),
    alternates,
    links,
  };
}

/**
 * Nome da marca: site_name ou pedaço do title que bate com o domínio, depois o jeito como o
 * texto do site escreve o domínio, e por fim o domínio capitalizado. Regras em ./nome.ts.
 */
export function guessBrandName(
  ex: Pick<HtmlExtract, "siteName" | "title" | "og">,
  dominio: string,
  textos: string[] = [],
): string {
  return nomeDaMarca({ siteName: ex.siteName, title: ex.title, ogTitle: ex.og.title, dominio, textos });
}
