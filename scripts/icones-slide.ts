// Gera public/icones-slide/<icone>-<branco|escuro>.svg a partir de src/lib/render/icones.ts, para o editor (que só
// aceita imagem por caminho). Rode de novo se mudar um traço: npx tsx --tsconfig tsconfig.json scripts/icones-slide.ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { svgDoIcone } from "../src/lib/render/icones";
import { ICONES_SLIDE } from "../src/lib/render/visual";

const pasta = path.join("public", "icones-slide");
mkdirSync(pasta, { recursive: true });
for (const icone of ICONES_SLIDE) {
  writeFileSync(path.join(pasta, `${icone}-branco.svg`), svgDoIcone(icone, "#ffffff"));
  writeFileSync(path.join(pasta, `${icone}-escuro.svg`), svgDoIcone(icone, "#121212"));
}
console.log(`${ICONES_SLIDE.length * 2} ícones em ${pasta}`);
