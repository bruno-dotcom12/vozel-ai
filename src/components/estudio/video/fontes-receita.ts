// Letras das receitas de legenda (banca 14) que o gancho e a capa ainda não pedem: Montserrat 800/900 e Plus Jakarta Sans 800. As outras (Inter, Instrument Serif) vêm de fontes-gancho.ts.
// Mesmo cuidado de sempre: no módulo de fontes, sem preload; o navegador só baixa a família que a receita usa.
import { Montserrat, Plus_Jakarta_Sans } from "next/font/google";

const montserrat = Montserrat({ weight: ["800", "900"], subsets: ["latin"], display: "swap", preload: false, variable: "--font-receita-montserrat" });
const jakarta = Plus_Jakarta_Sans({ weight: "800", subsets: ["latin"], display: "swap", preload: false, variable: "--font-receita-jakarta" });

/** As variáveis CSS das letras das receitas (vão no quadro da legenda). */
export const classesFontesReceita = [montserrat, jakarta].map((f) => f.variable).join(" ");

const VARIAVEL: Record<string, string> = {
  Inter: "--font-gancho-inter",
  "Inter ExtraBold": "--font-gancho-inter",
  "Inter Medium": "--font-gancho-inter",
  "Montserrat ExtraBold": "--font-receita-montserrat",
  "Montserrat Black": "--font-receita-montserrat",
  "Instrument Serif": "--font-gancho-instrument-serif",
  "Plus Jakarta Sans ExtraBold": "--font-receita-jakarta",
};

/** A família CSS da fonte do render (`fonte.ass` do catálogo); fora da lista cai na fonte do site, nunca quebra. */
export const familiaDaReceita = (ass: string): string => `${VARIAVEL[ass] ? `var(${VARIAVEL[ass]}), ` : ""}var(--font-display), ui-sans-serif, system-ui, sans-serif`;
