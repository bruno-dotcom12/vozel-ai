// Diagnóstico (só leitura): a letra que o render calcula, lâmina a lâmina, de um post de uma pasta de amostra.
import { readFileSync } from "node:fs";
process.env.DECISOES_BRUNO_R20 = "1"; process.env.DECISOES_BRUNO_R21 = "1";
async function main() {
  const [arq, idx = "0"] = process.argv.slice(2);
  const e = JSON.parse(readFileSync(arq, "utf8"));
  const post = e.analise.posts[Number(idx)]; const brand = e.analise.brand;
  const { medidasFotoAtras, alvoFotoAtras } = await import("../src/lib/render/templates");
  const { comEnfaseR21 } = await import("../src/lib/render/enfase-r21");
  const { temaDaMarca } = await import("../src/lib/render/tema");
  const { planoDoCarrossel } = await import("../src/lib/render/visual");
  const fotos: Record<string, string> = {}; post.slides.forEach((_: unknown, j: number) => { fotos[`lamina:${j}`] = "x"; });
  const base = { post, template: post.template, brand, tema: temaDaMarca(brand), w: 1080, h: 1350, fotos } as never;
  const plano = planoDoCarrossel(post);
  console.log("lâmina | tipo | fs própria (sem projeção) | fs/fsT própria (projetada) | alvo visto a partir desta lâmina");
  post.slides.forEach((s: { titulo: string; texto: string }, j: number) => {
    if (j === 0 || plano[j].tipo === "fim") return;
    const pj = { ...(base as object), post: comEnfaseR21(post, j), slide: j } as never;
    const m0 = medidasFotoAtras({ ...(base as object), slide: j } as never, j, plano[j] as never);
    const m1 = medidasFotoAtras(pj, j, plano[j] as never);
    const a = alvoFotoAtras(pj);
    console.log(`${j + 1} | ${plano[j].tipo} | ${m0.fs.toFixed(1)}/${m0.fsT.toFixed(1)} | ${m1.fs.toFixed(1)}/${m1.fsT.toFixed(1)} | ${a.fs.toFixed(1)}/${a.fsT.toFixed(1)} | final=${Math.min(m1.fs, a.fs).toFixed(1)}/${Math.min(m1.fsT, a.fsT).toFixed(1)}`);
  });
}
main().catch((x) => { console.error(x); process.exit(1); });
