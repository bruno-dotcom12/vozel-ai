// Diagnóstico (só leitura): tamanhos de letra no markup de cada lâmina, como o render de verdade monta.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
process.env.DECISOES_BRUNO_R20 = "1"; process.env.DECISOES_BRUNO_R21 = "1";
async function main() {
  const [dir, id] = process.argv.slice(2);
  const e = JSON.parse(readFileSync(`${dir}/estado.json`, "utf8"));
  const post = e.analise.posts.find((p: { id: string }) => p.id === id); const brand = e.analise.brand;
  const reg = JSON.parse(readFileSync(`${dir}/fotos-render-${id}.json`, "utf8")) as { lamina: number; carregou: boolean }[];
  const px = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=";
  const fotos: Record<string, string> = {}; reg.forEach((r) => { if (r.carregou) fotos[`lamina:${r.lamina - 1}`] = px; });
  const { Arte, totalDeImagens } = await import("../src/lib/render/templates");
  const { comEnfaseR21 } = await import("../src/lib/render/enfase-r21");
  const { temaDaMarca, TAMANHOS, tamanhoPadrao } = await import("../src/lib/render/tema");
  const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho", post.viral_origem?.dna?.quadro)];
  for (let i = 0; i < totalDeImagens(post.template, post); i++) {
    const props = { post: comEnfaseR21(post, i), template: post.template, slide: i, brand, tema: temaDaMarca(brand), w, h, foto: null, fotos };
    const html = renderToStaticMarkup(createElement(Arte, props as never));
    const itens = [...html.matchAll(/font-size:([\d.]+)px[^"]*"[^>]*>([^<]*)</g)].filter((m) => m[2].trim().length > 3).map((m) => `${Number(m[1]).toFixed(0)}px "${m[2].slice(0, 22)}"`);
    if (process.env.DUMP === String(i + 1)) console.log(html);
    console.log(`l${i + 1} foto=${!!fotos[`lamina:${i}`]}: ${itens.join(" · ")}`);
  }
}
main().catch((x) => { console.error(x); process.exit(1); });
