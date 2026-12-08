// Rodada 15 (arte): as medidas tipográficas de cada lâmina da amostra re-desenhada (o "typeset" do impeccable adaptado
// para a peça de feed): letra do título e do corpo, a razão entre elas, caracteres por linha do corpo, palavras na
// lâmina e a fração vazia. Sem IA. Grava data/qualidade/r15/arte/medidas.json e imprime um resumo.
//   npx tsx --tsconfig tsconfig.json scripts/r15-arte-medidas.ts
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import { dnaVisualSchema } from "@/lib/radar/dna-contrato";
import { comCorpoUnico, diagramaDaLamina } from "@/lib/render/pecas/lamina";
import { linhasDoDesenho, type TextoDesenho } from "@/lib/render/pecas/diagrama";
import { fracaoVazia } from "@/lib/render/pecas/vazio";
import { dnaDoPost, marcaDoBrand, plantaDoPost } from "@/lib/render/planta";

const RAIZ = process.cwd();
const AMOSTRA = path.join(RAIZ, "data/qualidade/r14/amostra-v1");
const FOTOS_R15 = path.join(RAIZ, "data/qualidade/r15/arte/fotos-laminas.json");
const FIO_DEMO = path.join(RAIZ, "data/qualidade/r15/arte/fio-demo.json");
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);
const { escolhidos } = JSON.parse(readFileSync(path.join(AMOSTRA, "escolhidos.json"), "utf8")) as { escolhidos: { id: string; nicho: string; formato: string }[] };
const fotosR15 = existsSync(FOTOS_R15) ? (JSON.parse(readFileSync(FOTOS_R15, "utf8")) as Record<string, Record<string, string>>) : {};
const saida: unknown[] = [];
for (const e of escolhidos) {
  if (e.formato === "roteiro") continue;
  const pauta = JSON.parse(readFileSync(path.join(AMOSTRA, "pautas", `${e.nicho}.json`), "utf8")) as { analise: { brand: never; posts: PostGerado[] }; fotosLaminas?: Record<string, Record<string, string>> };
  const original = pauta.analise.posts.find((p) => `r14-${hash(`${e.nicho}|${p.id}`)}` === e.id);
  // A peça marcada como fio na prova (fio-demo.json) é medida como fio, como o render desenha.
  const demo = existsSync(FIO_DEMO) ? (JSON.parse(readFileSync(FIO_DEMO, "utf8")) as Record<string, { cenas?: Record<string, string> }>)[e.id] : undefined;
  const post = original && demo ? ({ ...original, template: "print-x", fio: true, slides: original.slides.map((s, i) => ({ titulo: "", texto: [s.titulo, s.texto].filter((t) => t?.trim()).join("\n"), ...(demo.cenas?.[String(i)] ? { cena: demo.cenas[String(i)] } : {}) })) } as PostGerado) : original;
  if (!post || !dnaDoPost(post) || (!demo && !dnaVisualSchema.safeParse(post.viral_origem?.dna).success)) continue;
  const fotos = fotosR15[e.id] ?? pauta.fotosLaminas?.[post.id] ?? {};
  const temFoto = (i: number) => !!fotos[String(i)] || (i === 0 && !!post.midia_id);
  const img = { tem: (c: string) => c.startsWith("lamina:") && temFoto(Number(c.split(":")[1])) };
  const pl = comCorpoUnico(plantaDoPost(post, dnaDoPost(post)!, marcaDoBrand(pauta.analise.brand, "instagram", false), { temFoto }), 1080, 1350, img);
  for (const l of pl.laminas) {
    const d = diagramaDaLamina(pl, l.i, 1080, 1350, img);
    const ts = d.elementos.filter((x): x is TextoDesenho => x.tipo === "texto");
    const t = ts.find((x) => x.campo === "titulo");
    const c = ts.find((x) => x.campo === "texto");
    const cpl = c ? Math.round(c.paragrafos.join(" ").length / Math.max(1, linhasDoDesenho(c).length)) : null;
    const palavras = ts.filter((x) => x.campo === "titulo" || x.campo === "texto").reduce((a, x) => a + x.palavras, 0);
    saida.push({ id: e.id, lamina: l.i + 1, composicao: l.composicao, par: pl.fontes.titulo.par, titulo: t ? Math.round(t.fs) : null, corpo: c ? Math.round(c.fs) : null, razao: t && c ? Math.round((t.fs / c.fs) * 10) / 10 : null, caracteres_por_linha: cpl, palavras, vazio: Math.round(fracaoVazia(d) * 100) / 100 });
  }
}
writeFileSync(path.join(RAIZ, "data/qualidade/r15/arte/medidas.json"), JSON.stringify(saida, null, 1));
for (const m of saida as Record<string, unknown>[]) console.log(Object.values(m).join("\t"));
