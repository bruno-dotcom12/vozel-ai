import { hexToRgb, rgbToHsl } from "@/lib/color";
import { ICON_FONT } from "./css";

/** Fonte de ícones (Font Awesome, Material Icons...): não é fonte de texto. */
export const isFonteDeIcone = (nome: string) => ICON_FONT.test(nome);

// Pares do Google Fonts que funcionam bem em post estático (títulos pesados, corpo legível).
export const PARES_FONTES = [
  { titulo: "Space Grotesk", corpo: "Inter", estilo: "tech" },
  { titulo: "Sora", corpo: "Inter", estilo: "moderno" },
  { titulo: "Plus Jakarta Sans", corpo: "Plus Jakarta Sans", estilo: "amigavel" },
  { titulo: "DM Serif Display", corpo: "DM Sans", estilo: "editorial" },
  { titulo: "Archivo Black", corpo: "Archivo", estilo: "impacto" },
  { titulo: "Fraunces", corpo: "Manrope", estilo: "acolhedor" },
] as const;

/** Fontes que o renderizador sabe baixar do Google Fonts (nome exato da família). */
export const FONTES_SUPORTADAS = new Set([
  "Inter", "Space Grotesk", "Sora", "Plus Jakarta Sans", "DM Serif Display", "DM Sans",
  "Archivo", "Archivo Black", "Fraunces", "Manrope", "Poppins", "Montserrat", "Roboto",
  "Open Sans", "Lato", "Nunito", "Nunito Sans", "Raleway", "Work Sans", "Rubik", "Outfit",
  "Urbanist", "Figtree", "Lexend", "Epilogue", "Syne", "Bricolage Grotesque", "Playfair Display",
  "Merriweather", "Lora", "Source Sans 3", "IBM Plex Sans", "Barlow", "Kanit", "Oswald",
  "Mulish", "Quicksand", "Red Hat Display", "Instrument Sans", "Instrument Serif", "Onest",
  "Geist", "Josefin Sans", "Karla", "Libre Franklin", "Heebo", "Hanken Grotesk", "Unbounded",
]);

/**
 * Sugere um par quando o site não declara fontes úteis. A escolha usa a cor principal:
 * cores frias e saturadas pedem algo mais tech, quentes pedem algo mais acolhedor.
 */
export function sugerirPar(corPrimaria: string) {
  const rgb = hexToRgb(corPrimaria);
  if (!rgb) return PARES_FONTES[1];
  const { h, s, l } = rgbToHsl(rgb);
  if (s < 0.2) return PARES_FONTES[3];
  if (l < 0.3) return PARES_FONTES[4];
  if (h >= 180 && h < 280) return PARES_FONTES[0];
  if (h >= 280 || h < 20) return PARES_FONTES[2];
  if (h < 70) return PARES_FONTES[5];
  return PARES_FONTES[1];
}

/** Casa um nome de fonte achado no site com uma família conhecida (ignora pesos e sufixos). */
export function normalizarFonte(nome: string): string | null {
  const limpo = nome
    .replace(/['"]/g, "")
    .replace(/\b(variable|var|vf|regular|bold|medium|semibold|light|black|web|pro|display)\b/gi, (m) =>
      /display/i.test(m) ? m : "",
    )
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const f of FONTES_SUPORTADAS) {
    if (f.toLowerCase() === limpo.toLowerCase()) return f;
  }
  // Começo igual só vale quando o resto é variação da mesma família ("Inter Tight" sim, "Roboto Slab" não).
  for (const f of FONTES_SUPORTADAS) {
    const resto = limpo.toLowerCase().slice(f.length).trim();
    if (limpo.toLowerCase().startsWith(f.toLowerCase()) && /^((variable|vf|var|text|web|pro|ui|tight|\d+|semi condensed|condensed|expanded|narrow)\s*)*$/.test(resto)) return f;
  }
  return null;
}

export type ClasseDeFonte = "serif" | "sans" | "mono" | "cursive" | "sistema";

// Fontes comerciais e de sistema comuns em sites, pela família suportada mais parecida (desenho, não nome).
const PARECIDAS: [RegExp, string][] = [
  [/futura|century gothic|gilroy|cera\b|sofia pro|product sans|google sans|galano|brandon|tt commons|eina|apercu|avant ?garde/i, "Outfit"],
  [/gotham|proxima ?nova|montserrat/i, "Montserrat"],
  [/avenir|museo sans|nunito/i, "Figtree"],
  [/circular|graphik|aeonik|matter\b|basier|untitled sans|gt walsheim|calibre/i, "DM Sans"],
  [/helvetica|arial|neue haas|aktiv grotesk|suisse|sf pro|san francisco|segoe|neue montreal|founders grotesk|gt america|favorit|\binter\b|system-ui|-apple-system|blinkmacsystemfont/i, "Inter"],
  [/grotesk|grotesque/i, "Hanken Grotesk"],
  [/frutiger|myriad|calibri|lucida|trebuchet|gill sans|source sans|fira sans|tahoma|verdana/i, "Open Sans"],
  [/didot|bodoni|canela|gt super|domaine|\bogg\b|editorial new|playfair|ivy ?presto|tiempos headline/i, "Playfair Display"],
  [/recoleta|cooper|windsor|fraunces/i, "Fraunces"],
  [/times|georgia|garamond|tiempos|freight|charter|minion|caslon|baskerville|cambria|palatino|book antiqua/i, "Lora"],
  [/slab|rockwell|clarendon|courier/i, "Merriweather"],
  [/bebas|impact|league gothic|knockout|anton|condensed|compressed|narrow|oswald|din\b/i, "Oswald"],
  [/rounded|vag|quicksand|varela/i, "Quicksand"],
];

const POR_CLASSE: Record<ClasseDeFonte, string> = {
  sans: "Inter",
  sistema: "Inter",
  serif: "Lora",
  mono: "Space Grotesk",
  cursive: "Fraunces",
};

/**
 * Família suportada para um nome achado no site. Primeiro o nome em si (com sufixos e prefixos de marca, como
 * "NotionInter" ou "archivo-semi-condensed"), depois a fonte conhecida mais parecida e, por fim, a classe que a pilha
 * declara (serif, sans, mono). `aproximada` diz se a família é outra que não a do site.
 */
export function fonteSuportada(nome: string, classe?: ClasseDeFonte | null): { familia: string; aproximada: boolean } | null {
  const exata = normalizarFonte(nome);
  if (exata) return { familia: exata, aproximada: false };
  // Família suportada no fim de um nome composto em CamelCase ("NotionInter", "BrandManrope").
  for (const f of FONTES_SUPORTADAS) {
    const compacta = f.replace(/\s+/g, "");
    if (nome.length > compacta.length + 2 && new RegExp(`[a-z]${compacta}$`).test(nome.replace(/\s+/g, ""))) return { familia: f, aproximada: false };
  }
  for (const [re, familia] of PARECIDAS) if (re.test(nome)) return { familia, aproximada: true };
  const pelaPalavra: ClasseDeFonte | null = /mono|code/i.test(nome)
    ? "mono"
    : /sans/i.test(nome)
      ? "sans"
      : /serif/i.test(nome)
        ? "serif"
        : /script|hand|brush|signature/i.test(nome)
          ? "cursive"
          : null;
  const c = pelaPalavra ?? classe ?? null;
  return c ? { familia: POR_CLASSE[c], aproximada: true } : null;
}
