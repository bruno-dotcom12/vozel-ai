import type { Camada, Cena } from "@/lib/editor/cena";

/**
 * Fontes no navegador do editor. A cena diz "titulo" e "corpo" (as fontes da marca) ou o nome de uma família do
 * Google Fonts. Antes de medir texto, as famílias usadas são carregadas do Google Fonts (uma folha de estilo por
 * família, pedida uma vez por página) e o editor espera `document.fonts` ficar pronto.
 */

/** Nome da família de uma camada de texto. */
export function familiaDaCamada(cena: Pick<Cena, "fontes">, fonte: string): string {
  if (fonte === "titulo") return cena.fontes.titulo;
  if (fonte === "corpo") return cena.fontes.corpo;
  return fonte;
}

/** Famílias que a cena usa, sem repetir. */
export function familiasDaCena(cena: Cena): string[] {
  const todas = new Set<string>([cena.fontes.titulo, cena.fontes.corpo]);
  for (const l of cena.laminas) for (const c of l.camadas) if (c.tipo === "texto") todas.add(familiaDaCamada(cena, c.fonte));
  return [...todas].filter(Boolean);
}

/** Endereço da folha do Google Fonts com os pesos que a cena usa (400, 500, 700, 800) e itálico. */
export function urlGoogleFonts(familia: string): string {
  const nome = familia.trim().replace(/\s+/g, "+");
  return `https://fonts.googleapis.com/css2?family=${nome}:ital,wght@0,400;0,500;0,700;0,800;1,400;1,700&display=swap`;
}

const pedidas = new Set<string>();

/** Põe no <head> a folha de cada família ainda não pedida. Família sem os pesos pedidos: o Google cai no mais perto. */
export function pedirFontes(familias: string[]): void {
  if (typeof document === "undefined") return;
  for (const f of familias) {
    if (pedidas.has(f)) continue;
    pedidas.add(f);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = urlGoogleFonts(f);
    link.dataset.editorFonte = f;
    document.head.appendChild(link);
  }
}

/** Pede as fontes e espera o navegador carregar (até `prazo` ms: sem internet, segue com a fonte de reserva). */
export async function carregarFontes(familias: string[], prazo = 4000): Promise<void> {
  pedirFontes(familias);
  if (typeof document === "undefined" || !document.fonts) return;
  const cargas = familias.flatMap((f) => ["400", "700", "800"].map((p) => document.fonts.load(`${p} 32px "${f}"`).catch(() => [])));
  await Promise.race([Promise.all(cargas), new Promise((r) => setTimeout(r, prazo))]);
}

/** Estilo CSS de uma caixa de texto (o mesmo que o desenho usa), para o campo de edição no lugar. */
export function estiloDoTexto(cena: Pick<Cena, "fontes">, c: Extract<Camada, { tipo: "texto" }>, escala: number): React.CSSProperties {
  return {
    fontFamily: `"${familiaDaCamada(cena, c.fonte)}", system-ui, sans-serif`,
    fontSize: c.tamanho * escala,
    fontWeight: c.peso,
    fontStyle: c.italico ? "italic" : "normal",
    color: c.cor,
    textAlign: c.alinhamento === "centro" ? "center" : c.alinhamento === "direita" ? "right" : "left",
    lineHeight: c.entrelinha,
    letterSpacing: `${c.espacamento}em`,
    textTransform: c.maiusculas ? "uppercase" : "none",
    textDecoration: c.riscado ? "line-through" : "none",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  };
}
