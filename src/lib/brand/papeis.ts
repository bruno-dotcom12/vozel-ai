// Rodada 20, onda 1: leitura do CSS por papel. A cor da marca é a cor de ação (botão, link, título, ícone), não a mais
// frequente: o CSS repete cor de superfície, de selo e de alerta muito mais vezes. O papel vem de dois lugares:
// o seletor onde a cor é usada (.btn, a, h1, svg, aviso de cookies) e o nome da variável por onde ela passa
// (--button-primary-background: var(--blue-600)). Variáveis são resolvidas com fallback e cadeia, e contam pelo uso real.
import { parseColor } from "@/lib/color";

/** CSS enorme (de propósito ou não) não pode travar o servidor. */
const LIMITE_CSS = 400_000;

export type Papel = "cta" | "acao" | "marca" | "titulo" | "icone" | "borda" | "superficie" | "texto" | "estado" | "escala";

/** Quanto cada uso vale para dizer "essa é a cor da marca". */
export const PESO_PAPEL: Record<Papel, number> = {
  cta: 10,
  acao: 6,
  marca: 4,
  titulo: 3,
  icone: 1.5,
  superficie: 1,
  texto: 0.6,
  borda: 0.5,
  escala: 0.3,
  estado: 0.1,
};

export type ContagemPapeis = Partial<Record<Papel, number>>;

export interface LeituraCss {
  /** Cor (hex) e quantas vezes ela aparece em cada papel. */
  cores: Map<string, ContagemPapeis>;
  /** Fundo declarado na página (body, html, :root), o último que vale. */
  fundoPagina: string | null;
  /** Cor do texto declarada na página. */
  textoPagina: string | null;
  /** Primeira família de cada pilha usada em títulos (h1, h2, .title...), com contagem. */
  fontesTitulo: Map<string, number>;
  /** Primeira família de cada pilha usada no resto (body primeiro), com contagem. */
  fontesCorpo: Map<string, number>;
  /** Classe de cada família pela pilha em que aparece ("Gilroy", sans-serif → sans). */
  classeDaFonte: Map<string, ClasseFonte>;
  /** Famílias pedidas por @import do Google Fonts dentro do CSS. */
  googleImports: string[];
  /** Se o CSS declara alguma fonte. */
  declaraFonte: boolean;
  /** Fonte declarada no body/html (a que os títulos herdam quando não dizem a sua). */
  fontePagina: string | null;
  /** Peso do título mais forte que não declara família (herda a da página). 0: nenhum. */
  tituloHerdado: number;
}

export type ClasseFonte = "serif" | "sans" | "mono" | "cursive" | "sistema";

// Paletas completas de frameworks aparecem inteiras no CSS e não dizem nada sobre a marca.
const FRAMEWORK_VAR =
  /^--(?:tw-|color-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d+|bs-(?:blue|indigo|purple|pink|red|orange|yellow|green|teal|cyan|gray)|wp--preset--color--(?:black|cyan-bluish-gray|white|pale-pink|vivid-red|luminous-vivid-orange|luminous-vivid-amber|light-green-cyan|vivid-green-cyan|pale-cyan-blue|vivid-cyan-blue|vivid-purple))/i;

const RE_ESTADO =
  /(success|error|danger|warn|alert|positive|negative|critical|caution|notice|notification|toast|badge|chip|pill|\btag\b|selo|sucesso|erro|aviso|valid|invalid|(?:^|[-_])(?:ok|bad|mid|info)(?:$|[-_]))/i;
const RE_ACAO_NOME = /(button|btn|cta|action|link|interactive|clickable)/i;
/** Botão principal: a chamada que a marca mais quer que se clique. */
const RE_PRINCIPAL = /(primary|primario|principal|cta|main|brand)/i;
const RE_SECUNDARIO = /(secondary|secundario|tertiary|ghost|outline|light|subtle|muted|disabled|neutral|link)/i;
const RE_SUPERFICIE_NOME = /(background|backdrop|\bbg\b|-bg|bg-|surface|surf\b|fundo|canvas|card|panel|overlay|(?:^|-)base\b)/i;
/** Cor de campanha, lançamento ou data comemorativa: passa, não é a marca. */
const RE_CAMPANHA = /(campaign|campanha|promo|launch|lancamento|seasonal|holiday|black-?friday|natal|christmas|halloween)/i;
/** Seletor de escopo global: onde a definição de variável vale para o site todo (sub-tema de seção não conta). */
const RE_GLOBAL = /^(?:(?::root|html|body|\*|:host)(?:\[[^\]]*\]|\.[\w-]+)*|\[data-[\w-]+[^\]]*\])$/i;
/** Global: :root, html, body ou só as classes que o próprio <html>/<body> carregam (o tema base aplicado à página). */
const ehGlobal = (seletor: string, classesGlobais?: Set<string>) =>
  seletor.split(",").every((p) => {
    const t = p.trim();
    if (RE_GLOBAL.test(t)) return true;
    const so = t.match(/^(?:\.[\w-]+)+$/);
    return !!so && !!classesGlobais?.size && [...t.matchAll(/\.([\w-]+)/g)].every((m) => classesGlobais.has(m[1]));
  });
const RE_TEXTO_NOME = /(text|ink|\bfg\b|-fg|foreground|content|heading|title|copy|body|font)/i;
const RE_MARCA_NOME = /(primary|brand|accent|marca|principal|highlight|theme|main|key)/i;
const RE_BORDA_NOME = /(border|line|divider|outline|stroke|ring|separator)/i;
const RE_ESCURO = /(dark|night|escuro|prefers-color-scheme:\s*dark)/i;
const RE_COOKIES = /(cookie|consent|lgpd|gdpr|onetrust|\bot-|\bcc-|cky-|adopt|privacy|termly|cmplz|\bcmp)/i;

/** Papel de uma cor pelo nome da variável que a guarda. */
export function papelDoNome(nome: string): Papel {
  const n = nome.replace(/^--/, "");
  if (RE_CAMPANHA.test(n)) return "escala";
  if (RE_ESTADO.test(n)) return "estado";
  if (RE_ACAO_NOME.test(n)) return RE_PRINCIPAL.test(n) && !RE_SECUNDARIO.test(n) && !/hover|active|focus|pressed/i.test(n) ? "cta" : "acao";
  if (RE_SUPERFICIE_NOME.test(n)) return "superficie";
  if (RE_TEXTO_NOME.test(n)) return "texto";
  if (RE_MARCA_NOME.test(n)) return "marca";
  if (RE_BORDA_NOME.test(n)) return "borda";
  return "escala";
}

const RE_SEL_ACAO = /(^|[\s>+~,.#[_-])(button|btn|cta|submit)|\[type=["']?(submit|button)|role=["']?button/i;
const RE_SEL_LINK = /(^|[\s>+~,])a(?=$|[\s:.[,>+~])|link/i;
const RE_SEL_TITULO = /(^|[\s>+~,])h[1-3](?=$|[\s:.[,>+~])|(^|[\s>+~,.#_-])(h[1-3]|title|heading|headline|titulo|display|hero)/i;
const RE_SEL_ICONE = /(^|[\s>+~,])(svg|path|circle|rect)(?=$|[\s:.[,>+~])|icon|logo/i;
const RE_SEL_PAGINA = /^\s*(html|body|:root)(\s*,\s*(html|body|:root))*\s*$/i;

/** Papel de um uso de cor pelo seletor e pela propriedade. null: não conta (aviso de cookies, tema escuro). */
export function papelDoUso(seletor: string, prop: string, classesDeAcao?: Set<string>, classesDeCta?: Set<string>): Papel | null {
  if (RE_COOKIES.test(seletor)) return null;
  const fundo = prop.startsWith("background");
  const borda = prop.startsWith("border") || prop === "outline-color";
  const preenche = prop === "fill" || prop === "stroke";
  if (RE_ESTADO.test(seletor.replace(/:(?:valid|invalid)\b/g, ""))) return "estado";
  const classes = [...seletor.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  const interacao = /:(hover|active|focus|visited)/.test(seletor);
  // Chamada principal: as classes dos primeiros botões da página, ou um botão "primary"/"cta".
  const principal =
    !interacao &&
    (classes.some((c) => classesDeCta?.has(c)) || (RE_SEL_ACAO.test(seletor) && RE_PRINCIPAL.test(seletor) && !RE_SECUNDARIO.test(seletor)));
  const acao = principal || RE_SEL_ACAO.test(seletor) || classes.some((c) => classesDeAcao?.has(c));
  if (acao) return fundo || borda || prop === "color" || preenche ? (principal && (fundo || borda) ? "cta" : "acao") : null;
  if (preenche || RE_SEL_ICONE.test(seletor)) return preenche ? "icone" : fundo ? "superficie" : "icone";
  // Link com fundo pintado é botão (o "Orçamento" do menu); link colorido é ação.
  if (RE_SEL_LINK.test(seletor) && (prop === "color" || fundo)) return "acao";
  if (RE_SEL_TITULO.test(seletor) && prop === "color") return "titulo";
  if (fundo) return "superficie";
  if (borda) return "borda";
  if (prop === "color") return "texto";
  return null;
}

interface Regra {
  seletor: string;
  contexto: string;
  corpo: string;
}

/** Regras sem blocos dentro (as de dentro de @media também), com o seletor e o @ que as envolve. */
export function regrasDoCss(cssBruto: string): Regra[] {
  const css = cssBruto.replace(/\/\*[\s\S]*?\*\//g, "");
  const regras: Regra[] = [];
  const pilha: string[] = [];
  let inicio = 0;
  let aberto = -1;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") {
      pilha.push(css.slice(inicio, i).trim());
      aberto = i + 1;
      inicio = i + 1;
    } else if (ch === "}") {
      const seletor = pilha.pop() ?? "";
      if (aberto >= 0) regras.push({ seletor, contexto: pilha.join(" "), corpo: css.slice(aberto, i) });
      aberto = -1;
      inicio = i + 1;
    } else if (ch === ";" && aberto < 0) {
      inicio = i + 1;
    }
  }
  return regras;
}

function declaracoes(corpo: string): [string, string][] {
  const out: [string, string][] = [];
  // Divide por ; fora de parênteses (url(data:...;base64) tem ;).
  let prof = 0;
  let ini = 0;
  for (let i = 0; i <= corpo.length; i++) {
    const ch = corpo[i];
    if (ch === "(") prof++;
    else if (ch === ")") prof = Math.max(0, prof - 1);
    else if ((ch === ";" && prof === 0) || i === corpo.length) {
      const d = corpo.slice(ini, i);
      const k = d.indexOf(":");
      if (k > 0) out.push([d.slice(0, k).trim().toLowerCase(), d.slice(k + 1).replace(/!important/gi, "").trim()]);
      ini = i + 1;
    }
  }
  return out;
}

const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?|oklch|oklab)\([^()]*\)|\b(?:black|white|red|blue|green|navy|orange|purple|teal|gold|crimson|tomato|coral|indigo|royalblue)\b/g;

/**
 * Tabela de variáveis: a definição global (:root, html, body) vale mais que a de um tema de seção; entre as globais,
 * a primeira clara (o tema escuro só vale se não houver outra, ou se o site é escuro).
 */
function tabelaDeVariaveis(regras: Regra[], temaEscuro = false, classesGlobais?: Set<string>): Map<string, string> {
  const ordem = (global: boolean, escuro: boolean) => (global ? 0 : 2) + (escuro !== temaEscuro ? 1 : 0);
  const melhor = new Map<string, { valor: string; ordem: number }>();
  for (const r of regras) {
    const escuro = RE_ESCURO.test(r.seletor) || RE_ESCURO.test(r.contexto);
    const o = ordem(ehGlobal(r.seletor, classesGlobais), escuro);
    for (const [prop, valor] of declaracoes(r.corpo)) {
      if (!prop.startsWith("--")) continue;
      const atual = melhor.get(prop);
      if (!atual || o < atual.ordem) melhor.set(prop, { valor, ordem: o });
    }
  }
  return new Map([...melhor].map(([k, v]) => [k, v.valor]));
}

/** Troca var(--x, fallback) pelo valor, até 4 níveis. Devolve o texto e os nomes de variável percorridos. */
export function resolverVar(valor: string, vars: Map<string, string>, prof = 0): { texto: string; nomes: string[] } {
  const nomes: string[] = [];
  if (prof > 4 || !valor.includes("var(")) return { texto: valor, nomes };
  let out = "";
  let i = 0;
  while (i < valor.length) {
    const k = valor.indexOf("var(", i);
    if (k < 0) {
      out += valor.slice(i);
      break;
    }
    out += valor.slice(i, k);
    // Acha o parêntese que fecha este var(.
    let p = 1;
    let j = k + 4;
    for (; j < valor.length && p > 0; j++) {
      if (valor[j] === "(") p++;
      else if (valor[j] === ")") p--;
    }
    const dentro = valor.slice(k + 4, j - 1);
    const virgula = dentro.indexOf(",");
    const nome = (virgula >= 0 ? dentro.slice(0, virgula) : dentro).trim();
    const fallback = virgula >= 0 ? dentro.slice(virgula + 1).trim() : "";
    const achado = vars.get(nome);
    nomes.push(nome);
    const sub = resolverVar(achado ?? fallback, vars, prof + 1);
    nomes.push(...sub.nomes);
    out += sub.texto;
    i = j;
  }
  return { texto: out, nomes };
}

function coresDoValor(valor: string): string[] {
  const direto = parseColor(valor);
  if (direto) return [direto];
  return (valor.match(COLOR_RE) ?? []).map((c) => parseColor(c)).filter((c): c is string => !!c);
}

const GENERICAS: Record<string, ClasseFonte> = {
  serif: "serif",
  "sans-serif": "sans",
  monospace: "mono",
  cursive: "cursive",
  "system-ui": "sistema",
  "ui-sans-serif": "sans",
  "ui-serif": "serif",
  "ui-monospace": "mono",
  "-apple-system": "sistema",
  blinkmacsystemfont: "sistema",
};

/** Nome limpo de uma família: sem aspas, e o next/font (__Inter_abc123) vira o nome real. */
export function limparFamilia(raw: string): string {
  let nome = raw.trim().replace(/^['"]|['"]$/g, "").trim();
  const nextFont = nome.match(/^__([A-Za-z0-9_]+?)_[a-f0-9]{5,}$/);
  // next/font guarda o nome em camelCase ("__redHatDisplay_bdb91e"): vira "red Hat Display".
  if (nextFont) nome = nextFont[1].replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return nome;
}

/** Primeira família de uma pilha e a classe que a pilha declara no fim. */
export function lerPilha(pilha: string): { primeira: string; classe: ClasseFonte | null } | null {
  const partes = pilha
    .split(",")
    .map(limparFamilia)
    .filter((p) => p && !/^(inherit|initial|unset|revert)$/i.test(p));
  if (!partes.length) return null;
  let classe: ClasseFonte | null = null;
  for (const p of partes) {
    const g = GENERICAS[p.toLowerCase()];
    if (g && g !== "sistema") {
      classe = g;
      break;
    }
  }
  const sistema = partes.every((p) => GENERICAS[p.toLowerCase()] || /^(segoe ui|roboto|helvetica|helvetica neue|arial|system-ui)$/i.test(p));
  if (!classe && sistema) classe = "sistema";
  return { primeira: partes[0], classe };
}

/** Família de um `font:` abreviado ("700 3rem/1.1 'Outfit', sans-serif"): o que vem depois do tamanho. */
function familiaDoAtalho(valor: string): string | null {
  const m = valor.match(/\d[\d.]*(?:px|rem|em|%|pt|vw|vh)(?:\s*\/\s*[\d.]+[a-z%]*)?\s+(.+)$/i);
  return m ? m[1] : null;
}

/** Título grande (o do topo da página) diz mais da marca que o título pequeno de um card. */
function pesoDoTamanho(corpo: string, vars: Map<string, string>): number {
  const d = declaracoes(corpo).find(([p]) => p === "font-size" || p === "font");
  if (!d) return 1;
  const { texto } = resolverVar(d[1], vars);
  const m = texto.match(/([\d.]+)(px|rem|em)/);
  if (!m) return 1;
  const px = Number(m[1]) * (m[2] === "px" ? 1 : 16);
  return px >= 72 ? 8 : px >= 48 ? 4 : px >= 32 ? 2 : 1;
}

/** Lê os CSS (do HTML e das folhas) e devolve cores por papel, fundo e fontes. */
export function lerCss(
  cssLista: string[],
  classes: { acao?: Set<string>; cta?: Set<string>; titulo?: Set<string>; h1?: Set<string>; globais?: Set<string>; temaEscuro?: boolean } = {},
): LeituraCss {
  const classesDeAcao = classes.acao;
  // Site de tema escuro (html data-theme="dark"): as regras do tema escuro são as que valem.
  const ehEscuro = (r: Regra) => !classes.temaEscuro && (RE_ESCURO.test(r.seletor) || RE_ESCURO.test(r.contexto));
  const temClasse = (seletor: string, conjunto?: Set<string>) =>
    !!conjunto?.size && [...seletor.matchAll(/\.([\w-]+)/g)].some((m) => conjunto.has(m[1]));
  const regras = cssLista.flatMap((c) => regrasDoCss(c.slice(0, LIMITE_CSS)));
  const vars = tabelaDeVariaveis(regras, !!classes.temaEscuro, classes.globais);
  const cores = new Map<string, ContagemPapeis>();
  const somar = (hex: string, papel: Papel, n = 1) => {
    const c = cores.get(hex) ?? {};
    c[papel] = (c[papel] ?? 0) + n;
    cores.set(hex, c);
  };
  let fundoPagina: string | null = null;
  let textoPagina: string | null = null;
  const fontesTitulo = new Map<string, number>();
  const somaTitulo = new Map<string, number>();
  const maiorTitulo = new Map<string, number>();
  const fontesCorpo = new Map<string, number>();
  const classeDaFonte = new Map<string, ClasseFonte>();
  const googleImports: string[] = [];
  let declaraFonte = false;
  let fontePagina: string | null = null;
  let tituloHerdado = 0;
  const contar = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);

  for (const c of cssLista) {
    for (const m of c.slice(0, LIMITE_CSS).matchAll(/@import\s+(?:url\()?['"]?(https?:\/\/fonts\.googleapis\.com[^'")\s]{0,500})/g)) {
      try {
        const u = new URL(m[1]);
        for (const f of u.searchParams.getAll("family").flatMap((x) => x.split("|"))) {
          const nome = f.split(":")[0].replace(/\+/g, " ").trim();
          if (nome && !googleImports.includes(nome)) googleImports.push(nome);
        }
      } catch {
        /* @import quebrado */
      }
    }
  }

  // Variável que guarda a cor e cujo nome diz o papel (--button-primary-background: var(--blue-600)) já é um voto.
  for (const r of regras) {
    if (ehEscuro(r) || RE_COOKIES.test(r.seletor)) continue;
    for (const [prop, valor] of declaracoes(r.corpo)) {
      if (!prop.startsWith("--") || FRAMEWORK_VAR.test(prop)) continue;
      const { texto } = resolverVar(valor, vars);
      const lista = coresDoValor(texto);
      if (!lista.length) continue;
      // Definição fora do escopo global (tema de uma seção) só conta como escala.
      const papel = ehGlobal(r.seletor, classes.globais) ? papelDoNome(prop) : "escala";
      for (const hex of lista) somar(hex, papel);
    }
  }

  for (const r of regras) {
    if (r.seletor.startsWith("@font-face")) {
      if (declaracoes(r.corpo).some(([prop]) => prop === "font-family")) declaraFonte = true;
      continue;
    }
    if (r.seletor.startsWith("@")) continue;
    const escuro = ehEscuro(r);
    const pagina = RE_SEL_PAGINA.test(r.seletor);
    // Classe do h1 só vale num composto sem outra tag (code.titulo não é o título).
    const classesDaRegra = r.seletor
      .split(/[\s>+~,]+/)
      .filter((c) => !/^(?!h1|div|section|header|main|article)[a-z][a-z0-9]*/i.test(c))
      .flatMap((c) => [...c.matchAll(/\.([\w-]+)/g)].map((m) => m[1]));
    // Título principal (h1 ou as classes que só o h1 e os seus pais têm, como no Elementor) pesa mais que h2 e h3.
    const doH1 = /(^|[\s>+~,])h1(?=$|[\s:.[,>+~])|(^|[\s>+~,.#_-])(\.h1|hero|display)/i.test(r.seletor) || classesDaRegra.some((c) => classes.h1?.has(c));
    const titulo = (RE_SEL_TITULO.test(r.seletor) || temClasse(r.seletor, classes.titulo)) && !RE_COOKIES.test(r.seletor);
    const decls = declaracoes(r.corpo);
    if ((titulo || doH1) && !escuro && !decls.some(([p]) => p === "font-family" || p === "font")) {
      const t = pesoDoTamanho(r.corpo, vars);
      if (t >= 2) tituloHerdado = Math.max(tituloHerdado, (doH1 ? 2 : 1) * t);
    }
    for (const [prop, valorBruto] of decls) {
      if (prop.startsWith("--")) continue;
      if (prop === "font-family" || prop === "font") {
        const { texto } = resolverVar(valorBruto, vars);
        const pilha = prop === "font" ? familiaDoAtalho(texto) : texto;
        const lida = pilha ? lerPilha(pilha) : null;
        if (!lida || escuro || RE_COOKIES.test(r.seletor)) continue;
        declaraFonte = true;
        if (pagina) fontePagina = lida.primeira;
        if (lida.classe && !classeDaFonte.has(lida.primeira)) classeDaFonte.set(lida.primeira, lida.classe);
        const tamanho = pesoDoTamanho(r.corpo, vars);
        // Texto enorme (40px ou mais) é título, com ou sem nome de título no seletor (o título do topo no Elementor).
        if (titulo || doH1 || tamanho >= 4) {
          // A regra mais forte decide (o título grande do topo); a repetição em h2 e h3 só desempata.
          const peso = (doH1 ? 2 : 1) * tamanho;
          const soma = (somaTitulo.get(lida.primeira) ?? 0) + peso;
          const maior = Math.max(maiorTitulo.get(lida.primeira) ?? 0, peso);
          somaTitulo.set(lida.primeira, soma);
          maiorTitulo.set(lida.primeira, maior);
          fontesTitulo.set(lida.primeira, maior + Math.min(soma * 0.05, 0.9));
        }
        else contar(fontesCorpo, lida.primeira, pagina ? 5 : 1);
        continue;
      }
      const ehCor = /^(background(-color|-image)?|color|border(-[a-z]+)?(-color)?|fill|stroke|outline-color)$/.test(prop);
      if (!ehCor || escuro) continue;
      const { texto, nomes } = resolverVar(valorBruto, vars);
      const lista = coresDoValor(texto);
      if (!lista.length) continue;
      if (pagina && prop.startsWith("background")) fundoPagina = lista[0];
      if (pagina && prop === "color") textoPagina = lista[0];
      let papel = papelDoUso(r.seletor, prop, classesDeAcao, classes.cta);
      if (papel === "texto" && titulo) papel = "titulo";
      if (!papel) continue;
      // O nome da variável por onde a cor passou pode dizer mais que o seletor.
      const papeisDosNomes = nomes.map(papelDoNome);
      if (papeisDosNomes.includes("estado")) papel = "estado";
      else if (papeisDosNomes.includes("cta")) papel = "cta";
      else if (papeisDosNomes.includes("acao") && papel !== "superficie") papel = "acao";
      for (const hex of lista) somar(hex, papel);
    }
  }
  return { cores, fundoPagina, textoPagina, fontesTitulo, fontesCorpo, classeDaFonte, googleImports, declaraFonte, fontePagina, tituloHerdado };
}

// Cores padrão de frameworks e construtores (Bootstrap 3 a 5, Elementor, link do navegador): aparecem em qualquer site
// que não trocou o tema e não dizem nada da marca.
const PADRAO_DE_FRAMEWORK = new Set([
  "#337ab7", "#286090", "#204d74", "#2e6da4", "#122b40", "#265a88", "#23527c", "#5cb85c", "#449d44", "#5bc0de", "#31b0d5",
  "#f0ad4e", "#ec971f", "#d9534f", "#c9302c", "#31708f", "#3c763d", "#8a6d3b", "#a94442",
  "#007bff", "#0069d9", "#0062cc", "#0056b3", "#6c757d", "#28a745", "#17a2b8", "#ffc107", "#dc3545", "#343a40",
  "#0d6efd", "#0b5ed7", "#0a58ca", "#6610f2", "#6f42c1", "#d63384", "#fd7e14", "#198754", "#20c997", "#0dcaf0",
  "#6ec1e4", "#54595f", "#61ce70", "#0000ee", "#551a8b", "#0000ff",
]);

export const ehPadraoDeFramework = (hex: string) => PADRAO_DE_FRAMEWORK.has(hex.toLowerCase());

/** Força de uma cor como cor da marca: soma dos papéis com peso, com retorno decrescente para repetição. */
export function forcaDaCor(papeis: ContagemPapeis): number {
  let s = 0;
  for (const [papel, n] of Object.entries(papeis) as [Papel, number][]) {
    if (!n) continue;
    s += PESO_PAPEL[papel] * (1 + Math.log(n));
  }
  return s;
}
