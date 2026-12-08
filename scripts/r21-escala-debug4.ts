import { readFileSync } from "node:fs";
process.env.DECISOES_BRUNO_R20 = "1"; process.env.DECISOES_BRUNO_R21 = "1";
async function main() {
  const { laminasForaDaEscala } = await import("../src/lib/render/escala-r21");
  for (const [dir, ...ids] of [["sax-coffee", 0, 1], ["atelie-ise", 0, 1], ["pilates-harmonia", 0, 1], ["b2f-comercial", 0, 1]] as [string, ...number[]][]) {
    const e = JSON.parse(readFileSync(`data/qualidade/r21/automatico-revisao9/${dir}/estado.json`, "utf8"));
    for (const k of (ids.length ? ids : [0])) {
      const p = e.analise.posts[k]; if (!p) continue;
      console.log(dir, p.id, JSON.stringify(await laminasForaDaEscala(p, e.analise.brand)));
    }
  }
}
main().catch((x) => { console.error(x); process.exit(1); });
