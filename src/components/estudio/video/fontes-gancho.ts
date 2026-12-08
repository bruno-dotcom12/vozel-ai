// Letras do gancho no estilo do viral (Rodada 15): as famílias de título dos pares de fonte (estilos-edicao.ts
// TITULO_DO_PAR, as mesmas da arte e do render, arquivos em assets/fonts) e o Inter, para a prévia mostrar o gancho com
// a letra que vai sair no MP4. No módulo de fontes, como o guia do Next pede (igual à fonte da capa): só é pedida onde a
// prévia do vídeo aparece, e sem preload (o navegador baixa só a família que o gancho usa).
import { Barlow_Condensed, DM_Serif_Display, Instrument_Serif, Inter, Newsreader, Schibsted_Grotesk } from "next/font/google";

const barlow = Barlow_Condensed({ weight: ["700", "800"], subsets: ["latin"], display: "swap", preload: false, variable: "--font-gancho-barlow-condensed" });
const schibsted = Schibsted_Grotesk({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-gancho-schibsted" });
const newsreader = Newsreader({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-gancho-newsreader" });
const dmSerif = DM_Serif_Display({ weight: "400", subsets: ["latin"], display: "swap", preload: false, variable: "--font-gancho-dm-serif" });
const instrumentSerif = Instrument_Serif({ weight: "400", subsets: ["latin"], display: "swap", preload: false, variable: "--font-gancho-instrument-serif" });
const inter = Inter({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-gancho-inter" });

/** As variáveis CSS das letras do gancho (vão no quadro da prévia). */
export const classesFontesGancho = [barlow, schibsted, newsreader, dmSerif, instrumentSerif, inter].map((f) => f.variable).join(" ");

/** Família do render -> variável CSS da prévia. Fora da lista (fonte própria da marca): o nome direto. */
const VARIAVEL: Record<string, string> = {
  "Barlow Condensed": "--font-gancho-barlow-condensed",
  "Schibsted Grotesk": "--font-gancho-schibsted",
  Newsreader: "--font-gancho-newsreader",
  "DM Serif Display": "--font-gancho-dm-serif",
  "Instrument Serif": "--font-gancho-instrument-serif",
  Inter: "--font-gancho-inter",
};

export function familiaDoGancho(fonte: string): string {
  const v = VARIAVEL[fonte.trim()];
  return `${v ? `var(${v}), ` : ""}"${fonte}", var(--font-display), ui-sans-serif, system-ui, sans-serif`;
}
