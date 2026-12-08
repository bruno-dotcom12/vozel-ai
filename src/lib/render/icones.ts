// Ícones do slide de passo, desenhados à mão numa grade de 24 com traço de 2 e pontas redondas (um só estilo).
// A arte desenha em SVG inline; o editor usa os arquivos gerados em public/icones-slide/ (scripts/icones-slide.ts).
// Puro (sem Node).
import type { IconeSlide } from "@/lib/types";

export type TracoIcone =
  | { el: "path"; d: string }
  | { el: "circle"; cx: number; cy: number; r: number }
  | { el: "rect"; x: number; y: number; width: number; height: number; rx: number };

export const ICONES: Record<IconeSlide, TracoIcone[]> = {
  alerta: [
    { el: "path", d: "M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" },
    { el: "path", d: "M12 9.5v4" },
    { el: "path", d: "M12 17h.01" },
  ],
  check: [{ el: "path", d: "M4.5 12.5 9.5 17.5 19.5 6.5" }],
  dinheiro: [
    { el: "rect", x: 2.5, y: 6, width: 19, height: 12, rx: 2 },
    { el: "circle", cx: 12, cy: 12, r: 2.8 },
    { el: "path", d: "M6 9.5v.01M18 14.5v.01" },
  ],
  relogio: [
    { el: "circle", cx: 12, cy: 12, r: 9 },
    { el: "path", d: "M12 7v5l3.5 2" },
  ],
  pergunta: [
    { el: "circle", cx: 12, cy: 12, r: 9 },
    { el: "path", d: "M9.4 9.3a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.5-2.6 4" },
    { el: "path", d: "M12 17.3h.01" },
  ],
  seta: [{ el: "path", d: "M4 12h16M14 6l6 6-6 6" }],
  casa: [
    { el: "path", d: "M3.5 10.5 12 3.5l8.5 7" },
    { el: "path", d: "M5.5 9v11h13V9" },
    { el: "path", d: "M10 20v-5.5h4V20" },
  ],
  pessoa: [
    { el: "circle", cx: 12, cy: 8, r: 4 },
    { el: "path", d: "M4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5" },
  ],
  documento: [
    { el: "path", d: "M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z" },
    { el: "path", d: "M14 3v5h5" },
    { el: "path", d: "M8.5 13h7M8.5 16.5h5" },
  ],
  grafico: [
    { el: "path", d: "M3.5 20.5h17" },
    { el: "path", d: "M5 16l4.5-5 3.5 3 6-7" },
    { el: "path", d: "M15 7h4v4" },
  ],
};

/** O ícone como arquivo SVG, na cor pedida (para o editor, que só aceita imagem por caminho). */
export function svgDoIcone(icone: IconeSlide, cor: string): string {
  const tracos = ICONES[icone]
    .map((t) =>
      t.el === "path" ? `<path d="${t.d}"/>` : t.el === "circle" ? `<circle cx="${t.cx}" cy="${t.cy}" r="${t.r}"/>` : `<rect x="${t.x}" y="${t.y}" width="${t.width}" height="${t.height}" rx="${t.rx}"/>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${tracos}</svg>`;
}
