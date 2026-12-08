import { fotosSiteLigadas, reunirFotosDoSite } from "./fotos-site";
import { fonteNaturezaLigada } from "./natureza-fonte";
import type { BrandInput, BrandProfile, NivelConfianca } from "@/lib/types";
import { isNeutral } from "@/lib/color";
import sharp from "sharp";
import { lerCss } from "./papeis";
import { escolherFontes, montarPaleta, novoVotos, votarCss, votarExtra, type OrigemVoto } from "./paleta";
import { coresDeImagens, coresDoFeed, fotoEhMarca, paletaDoFeed, semPele, tomDePele } from "./cores-feed";
import { fetchLimited, FetchError, normalizeUrl, type Buscar } from "./fetch";
import { extractFromHtml, guessBrandName, type HtmlExtract } from "./html";
import { sugerirPar } from "./fonts";
import { ehSemSite } from "./sem-site";
import { lerPerfilInstagram, urlDoPerfil, usuarioDoInstagram } from "./instagram";
import { escolherPaginas, lerPaginasInternas, PRAZO_PAGINA_MS, versaoEmPortugues } from "./paginas";
import type { PaginaInterna, PerfilInstagram } from "@/lib/types";

export interface ReadBrandOptions {
  /** Cores extraídas no navegador a partir de um print do grid do Instagram. */
  paletaInstagram?: string[];
  timeoutMs?: number;
  /** Rodada 10: lê 2 a 3 páginas internas do site e o Instagram público do @ (padrão: sim). */
  completa?: boolean;
  /** Quem baixa site, CSS e imagens (padrão: o fetch seguro). A bateria fixa de testes passa uma réplica sem rede. */
  buscar?: Buscar;
}

// Folhas de bibliotecas (ícones, carrossel, animação): não dizem nada da marca e ocupam vaga.
const RE_CSS_DE_BIBLIOTECA = /(font-?awesome|fontawesome|\/all\.min\.css|bootstrap[\w.-]*\.css|swiper|slick|animate(\.min)?\.css|jquery|owl\.carousel|fancybox|lightbox|aos\.css|select2|dashicons|elementor-icons|eicons)/i;

/**
 * Até 8 folhas de estilo: as do tema do próprio site primeiro (style, main, theme, app...), depois as do mesmo domínio
 * na ordem da página; bibliotecas (ícones, carrossel, reset, Bootstrap puro, plugins) por último.
 */
export function escolherFolhas(folhas: string[], pagina: string, max = 8): string[] {
  const host = new URL(pagina).hostname.replace(/^www\./, "");
  const nota = (u: string, i: number) => {
    let n = -i * 0.01;
    try {
      const url = new URL(u);
      const arquivo = url.pathname.split("/").pop() ?? "";
      if (url.hostname.replace(/^www\./, "").endsWith(host) || host.endsWith(url.hostname.replace(/^www\./, "").split(".").slice(-2).join("."))) n += 1;
      if (/(^|[-_.])(style|styles|main|theme|app|global|custom|site|index|base|layout|tema|estilo)s?([-_.]|$)/i.test(arquivo) && !/bootstrap/i.test(arquivo)) n += 3;
      // CSS modular: o arquivo das cores, dos tokens e do botão diz mais da marca que qualquer outro.
      if (/(^|[-_.])(button|buttons|btn|cta|colou?rs?|cores|tokens?|variables|vars|brand|marca|root|fonts?|typography|type|tipografia)([-_.]|$)/i.test(arquivo)) n += 4;
      if (/\/plugins\/|normalize|reset|bootstrap|rrssb|share|social|form\.css|print/i.test(url.pathname)) n -= 2;
    } catch {
      return -99;
    }
    return n;
  };
  return folhas
    .filter((s) => !RE_CSS_DE_BIBLIOTECA.test(s))
    .map((u, i) => ({ u, n: nota(u, i) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.u);
}

/**
 * Cores com corpo de uma imagem (logo, ícone, foto), da que mais aparece para a menos, e a largura real. ICO com PNG
 * dentro também.
 */
async function lerImagem(url: string, buscar: Buscar): Promise<{ cores: string[]; largura: number; ico: boolean }> {
  if (url.startsWith("data:")) return { cores: [], largura: 0, ico: false };
  const { body } = await buscar(url, { timeoutMs: 5000, maxBytes: 4_000_000, accept: "image/*" });
  if (body.length < 60 || body.length > 2_500_000) return { cores: [], largura: 0, ico: false };
  let img = body;
  const ico = body[0] === 0 && body[1] === 0 && body[2] === 1;
  const png = body.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (ico && png > 0) img = body.subarray(png);
  const largura = await sharp(img)
    .metadata()
    .then((m) => m.width ?? 0)
    .catch(() => 0);
  return { cores: paletaDoFeed(await coresDeImagens([img])) ?? [], largura, ico };
}

const handle = (s?: string) => {
  if (!s) return undefined;
  const t = s.trim();
  if (!t) return undefined;
  const fromUrl = t.match(/(?:instagram|linkedin|twitter|x|facebook)\.com\/(?:company\/|in\/)?([\w.-]+)/i);
  return "@" + (fromUrl ? fromUrl[1] : t).replace(/^@/, "").replace(/\/$/, "");
};

/**
 * Marca de quem não tem site, lida do perfil público do Instagram: nome e bio, cores da foto de perfil e dos últimos
 * posts e as legendas recentes (que a IA usa como voz real da marca). Perfil que não abre vira erro, como site fora do ar.
 */
async function readBrandInstagram(usuario: string, input: BrandInput, opts: ReadBrandOptions): Promise<BrandProfile> {
  const buscar = opts.buscar ?? fetchLimited;
  const perfil = await lerPerfilInstagram(usuario, opts.timeoutMs ?? 9000, buscar);
  const avisos = ["Sem site: lemos o perfil público do Instagram (bio e últimos posts). Confira as cores e o resumo do negócio."];
  // Rodada 20: a foto de perfil que é um logo manda na cor; as fotos dos posts (pessoas, cenário) só completam, e
  // tom de pele nunca vira cor da marca.
  const baixar = async (u: string | null) => {
    if (!u) return null;
    const { body } = await buscar(u, { timeoutMs: 5000, maxBytes: 2_500_000, accept: "image/*" });
    return body.length > 100 ? body : null;
  };
  const [fotoBuf, ...postsBuf] = await Promise.all([perfil.foto, ...perfil.posts.slice(0, 4).map((p) => p.imagem)].map((u) => baixar(u).catch(() => null)));
  const corFoto = fotoBuf ? await coresDeImagens([fotoBuf]) : [];
  const corPosts = await coresDeImagens(postsBuf.filter((b): b is Buffer => !!b));
  const marcaNaFoto = fotoEhMarca(corFoto);
  const votos = novoVotos();
  (paletaDoFeed(marcaNaFoto ? corFoto : semPele(corFoto)) ?? []).forEach((hex, i) => votarExtra(votos, hex, marcaNaFoto ? "logo" : "og-image", (marcaNaFoto ? 10 : 3) / (i + 1)));
  (paletaDoFeed(semPele(corPosts)) ?? []).forEach((hex, i) => votarExtra(votos, hex, marcaNaFoto ? "og-image" : "instagram-print", (marcaNaFoto ? 1.5 : 4) / (i + 1)));
  (opts.paletaInstagram ?? []).filter((h) => !tomDePele(h)).forEach((hex, i) => votarExtra(votos, hex.toLowerCase(), "instagram-print", (marcaNaFoto ? 2 : 7) / (i + 1)));
  if (votos.size === 0) avisos.push("Não consegui tirar as cores do perfil. Usei uma paleta padrão; troque a cor principal no painel.");
  const { paleta, confianca: confiancaCor } = montarPaleta(votos);
  const par = sugerirPar(paleta.primaria);
  const url = urlDoPerfil(perfil.usuario);
  const bio = perfil.bio.trim();
  return {
    url,
    dominio: `instagram.com/${perfil.usuario}`,
    nome: perfil.nome,
    title: perfil.nome,
    description: bio || null,
    og: { title: perfil.nome, description: bio || null, image: perfil.foto },
    favicon: null,
    appleTouchIcon: null,
    logo: perfil.foto,
    themeColor: null,
    headings: { h1: [], h2: [] },
    paragrafos: bio ? [bio] : [],
    provas: [],
    redesEncontradas: { instagram: url },
    handles: { instagram: `@${perfil.usuario}`, linkedin: handle(input.linkedin), x: handle(input.x), facebook: handle(input.facebook) },
    paleta,
    fontes: { titulo: par.titulo, corpo: par.corpo, encontradas: [], sugeridas: true },
    avisos,
    confianca: { cor: marcaNaFoto ? confiancaCor : confiancaCor === "alta" ? "media" : confiancaCor, fonte: "baixa", logo: marcaNaFoto ? "alta" : "baixa" },
    lidoEm: new Date().toISOString(),
    instagram: perfil,
  };
}

export async function readBrand(input: BrandInput, opts: ReadBrandOptions = {}): Promise<BrandProfile> {
  const usuarioIg = usuarioDoInstagram(input.url);
  if (usuarioIg) return readBrandInstagram(usuarioIg, input, opts);
  const avisos: string[] = [];
  const buscar = opts.buscar ?? fetchLimited;
  const url = normalizeUrl(input.url);
  // Endereço interno das marcas sem site: não existe para ler.
  if (ehSemSite(url)) throw new Error("Marca sem site: envie o perfil montado no onboarding, não a url.");
  const dominio = new URL(url).hostname.replace(/^www\./, "");
  let ex: HtmlExtract | null = null;
  let finalUrl = url;

  try {
    const res = await buscar(url, { timeoutMs: opts.timeoutMs ?? 9000 });
    finalUrl = res.finalUrl;
    let html = res.body.toString("utf8");
    ex = extractFromHtml(html, finalUrl);
    // Rodada 10: site em outro idioma com versão em português (apple.com tem /br/): a marca é lida em português.
    const pt = opts.completa !== false ? versaoEmPortugues(ex, finalUrl) : null;
    if (pt) {
      try {
        const r = await buscar(pt, { timeoutMs: 6000 });
        const exPt = extractFromHtml(r.body.toString("utf8"), r.finalUrl);
        if (exPt.textoVisivel >= 300 || exPt.h1.length) {
          html = r.body.toString("utf8");
          ex = exPt;
          finalUrl = r.finalUrl;
        }
      } catch {
        /* sem a versão em português, fica a original */
      }
    }
    if (/cf-browser-verification|challenge-platform|Just a moment\.\.\.|captcha/i.test(html) && ex.textoVisivel < 800) {
      avisos.push("O site tem proteção contra robôs. Li só o que estava disponível; confira as cores e o texto antes de gerar.");
    }
    if (ex.textoVisivel < 300 && ex.h1.length === 0) {
      avisos.push("O site parece montado todo em JavaScript e mostrou pouco texto para leitura. Use a descrição e revise o resumo do negócio.");
    }
  } catch (e) {
    const err = e as FetchError;
    const motivo =
      err.kind === "timeout"
        ? "O site demorou demais para responder."
        : err.kind === "bloqueado"
          ? "O site bloqueou a leitura automática."
          : err.kind === "invalido"
            ? "Esse endereço não pode ser lido."
            : "Não consegui abrir o site.";
    avisos.push(`${motivo} Segui com o que deu para inferir pelo domínio; você pode ajustar cores e fontes no painel.`);
  }

  // Páginas internas e Instagram público em paralelo com as cores (Rodada 10): são a melhor prova do que a marca é
  // e do que ela posta. Falha em qualquer um não para a leitura do site.
  const completa = opts.completa !== false;
  const paginasLidas: Promise<PaginaInterna[]> = completa && ex ? lerPaginasInternas(escolherPaginas(ex.links, finalUrl), (u) => buscar(u, { timeoutMs: PRAZO_PAGINA_MS, maxBytes: 1_500_000 })).catch(() => []) : Promise.resolve([]);
  const arrobaIg = usuarioDoInstagram(handle(input.instagram) ?? handle(ex?.redes.instagram));
  const instagramLido: Promise<PerfilInstagram | null> = completa && arrobaIg ? lerPerfilInstagram(arrobaIg, 6000, buscar).catch(() => null) : Promise.resolve(null);

  // CSS do HTML e até 6 folhas (as do próprio domínio primeiro, sem bibliotecas de ícone e carrossel).
  const cssLista: string[] = [];
  let todasAsFolhasLidas = true;
  if (ex) {
    cssLista.push(ex.inlineCss);
    const sheets = escolherFolhas(ex.stylesheets, finalUrl);
    todasAsFolhasLidas = sheets.length === ex.stylesheets.length;
    const results = await Promise.allSettled(
      sheets.map((s) => buscar(s, { timeoutMs: 5000, maxBytes: 1_500_000, accept: "text/css,*/*;q=0.1" })),
    );
    for (const r of results) if (r.status === "fulfilled") cssLista.push(r.value.body.toString("utf8"));
    if (sheets.length && results.every((r) => r.status === "rejected")) {
      avisos.push("Não consegui baixar as folhas de estilo; a paleta veio só do HTML e das imagens.");
    }
  }
  const leitura = ex
    ? lerCss(cssLista, {
        acao: new Set(ex.classesDeAcao),
        cta: new Set(ex.classesDeCta),
        titulo: new Set(ex.classesDeTitulo),
        h1: new Set(ex.classesDeH1),
        globais: new Set(ex.classesGlobais),
        temaEscuro: ex.temaEscuro,
      })
    : null;

  // Votos: CSS por papel + theme-color + logo e ícones (a marca desenhada) + og:image (foto, vale pouco) + print do Instagram.
  const votos = novoVotos();
  if (leitura) votarCss(votos, leitura);
  if (ex?.themeColor && !isNeutral(ex.themeColor)) votarExtra(votos, ex.themeColor, "theme-color", 8);
  const imagens: [string | null, OrigemVoto, number][] = [
    [ex?.logo ?? null, ex?.logoOrigem === "marcado" ? "logo" : "icone", 8],
    ...(ex?.icones ?? []).filter((u) => u !== ex?.logo).slice(0, 2).map((u): [string, OrigemVoto, number] => [u, "icone", 5]),
    [ex?.og.image ?? null, "og-image", 2],
  ];
  const lidas = await Promise.allSettled(
    imagens.filter(([u]) => !!u).map(async ([u, origem, w]) => ({ u: u!, ...(await lerImagem(u!, buscar)), origem, w })),
  );
  let larguraDoLogo = 0;
  for (const r of lidas) {
    if (r.status !== "fulfilled") continue;
    // .ico não abre no render do post: não serve de logo, por maior que seja.
    if (r.value.u === ex?.logo) larguraDoLogo = r.value.ico ? 0 : r.value.largura;
    r.value.cores.forEach((hex, i) => votarExtra(votos, hex, r.value.origem, r.value.w / (i + 1)));
  }
  // Ícone declarado sem tamanho: vale como logo quando a imagem é grande de verdade.
  const logoOrigem = ex?.logoOrigem === "favicon" && larguraDoLogo >= 64 ? "icone" : ex?.logoOrigem ?? null;
  (opts.paletaInstagram ?? []).forEach((hex, i) => votarExtra(votos, hex.toLowerCase(), "instagram-print", 7 / (i + 1)));

  // Rodada 13: site sem cor de marca e com Instagram: as cores vêm das imagens do feed (sharp, sem IA).
  const semCor = () => ![...votos.values()].some((v) => !isNeutral(v.hex) && (v.papeis.acao || v.papeis.marca || v.papeis.titulo || v.extras.logo || v.extras.icone || v.extras["theme-color"]));
  if (semCor()) {
    const ig = await instagramLido;
    const doFeed = ig ? await coresDoFeed(ig.posts.map((p) => p.imagem), buscar).catch(() => null) : null;
    doFeed?.forEach((hex, i) => votarExtra(votos, hex, "instagram-print", 7 / (i + 1)));
    if (doFeed) avisos.push("O site não mostrou as cores da marca; usei as do seu feed do Instagram. Confira no painel.");
  }
  // Sem fundo no CSS lido, o theme-color neutro costuma ser o fundo da página (o do topo no celular).
  const fundoDoTema = ex?.themeColor && isNeutral(ex.themeColor) ? ex.themeColor : null;
  const { paleta, confianca: confiancaCor } = montarPaleta(votos, { fundo: leitura?.fundoPagina ?? fundoDoTema, texto: leitura?.textoPagina });
  if (confiancaCor === "baixa") avisos.push("Não achei com segurança a cor da marca no site. Confira a cor principal no painel.");

  // Fontes: título pelas regras de título, depois Google Fonts, depois o resto do CSS; nome real guardado.
  const { fontes, confianca: confiancaFonte } = escolherFontes(leitura, ex?.googleFonts ?? [], paleta.primaria, {
    precarregadas: ex?.fontesPrecarregadas,
    todasAsFolhasLidas,
  });
  if (fontes.sugeridas && fontes.encontradas.length) {
    avisos.push(`O site usa ${fontes.encontradas[0]}, que não consegui usar. Sugeri ${fontes.titulo === fontes.corpo ? fontes.titulo : `${fontes.titulo} e ${fontes.corpo}`} como alternativa parecida.`);
  } else if (fontes.aproximada && fontes.original?.titulo && fontes.original.titulo !== "padrão do navegador") {
    avisos.push(`O site usa ${fontes.original.titulo} nos títulos, que não está no Google Fonts. Usei ${fontes.titulo}, a mais parecida.`);
  }
  const confiancaLogo: NivelConfianca = logoOrigem === "marcado" ? "alta" : logoOrigem === "icone" ? "media" : "baixa";

  const redesEncontradas = (ex?.redes ?? {}) as BrandProfile["redesEncontradas"];
  const handles = {
    instagram: handle(input.instagram) ?? handle(redesEncontradas.instagram),
    linkedin: handle(input.linkedin) ?? handle(redesEncontradas.linkedin),
    x: handle(input.x) ?? handle(redesEncontradas.x),
    facebook: handle(input.facebook) ?? handle(redesEncontradas.facebook),
  };

  const [paginas, instagram] = await Promise.all([paginasLidas, instagramLido]);

  return {
    ...(fotosSiteLigadas() ? { fotos_site: reunirFotosDoSite(ex?.fotos_site, ...paginas.map((p) => p.fotos_site)) } : {}),
    ...(fonteNaturezaLigada() && ex?.natureza_fontes?.length ? { natureza_fontes: ex.natureza_fontes } : {}),
    url: finalUrl,
    dominio,
    nome: guessBrandName(
      ex ?? { siteName: null, title: null, og: { title: null, description: null, image: null } },
      dominio,
      ex ? [...ex.h1, ...ex.h2, ...ex.paragrafos, ex.description ?? "", ex.og.description ?? ""] : [],
    ),
    title: ex?.title ?? null,
    description: ex?.description ?? ex?.og.description ?? null,
    og: ex?.og ?? { title: null, description: null, image: null },
    favicon: ex?.favicon ?? null,
    appleTouchIcon: ex?.appleTouchIcon ?? null,
    // Favicon pequeno não serve de logo dentro do post: fica só no campo favicon.
    logo: logoOrigem === "favicon" ? null : (ex?.logo ?? null),
    themeColor: ex?.themeColor ?? null,
    headings: { h1: ex?.h1 ?? [], h2: ex?.h2 ?? [] },
    paragrafos: ex?.paragrafos ?? [],
    provas: ex?.provas ?? [],
    redesEncontradas,
    handles,
    paleta,
    fontes,
    avisos,
    confianca: { cor: confiancaCor, fonte: confiancaFonte, logo: confiancaLogo },
    lidoEm: new Date().toISOString(),
    ...(paginas.length ? { paginas } : {}),
    ...(instagram ? { instagram } : {}),
  };
}
