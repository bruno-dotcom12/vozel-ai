// Rodada 15C, Fase 3 (Maestro): regrava as cenas das peças escolhidas da amostra pela regra das cenas, sem gerar texto
// novo. Antes do deploy (Bruno, 06/10): gente anônima com rosto natural vale; o founder e o cliente real saem em código;
// a cena que ainda traz tela ou papel vai ao modelo rápido, uma chamada por post, só nas cenas. Grava de volta no arquivo
// da pauta de cada peça.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-cenas.ts            (plano, sem rede)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-cenas.ts --real     (até US$ 0,10)
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15c/amostra");
const GASTO = path.join(RAIZ, "data/qualidade/r15b/gasto.json");
const TETO_USD = 0.1;
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const idDe = (nicho: string, postId: string) => `r15c-${createHash("sha1").update(`${nicho}|${postId}`).digest("hex").slice(0, 10)}`;

async function main() {
  const { regravarCenas, cenaServe, comGenteAnonima } = await import("@/lib/motor/cena-sem-rosto");
  const real = process.argv.includes("--real");
  const llm = real ? (await import("@/lib/llm")).provedorConfigurado("rapido") : null;
  if (real && !llm) throw new Error("Sem o modelo rápido (ANTHROPIC_API_KEY).");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const ids = new Set(ler<{ escolhidos: { id: string }[] }>(path.join(PASTA, "escolhidos.json")).escolhidos.map((x) => x.id));
  let gasto = 0;
  const resumo: string[] = [];
  for (const a of readdirSync(path.join(PASTA, "pautas"))) {
    const arq = path.join(PASTA, "pautas", a);
    const nicho = a.replace(/(-vaga\d+)?\.json$/, "");
    const p = ler<{ analise: { posts: (PostGerado & { quem_aparece?: string })[] }; [k: string]: unknown }>(arq);
    let mudou = false;
    for (const [k, post] of p.analise.posts.entries()) {
      if (!ids.has(idDe(nicho, post.id))) continue;
      const com = post.slides.filter((s) => s.cena?.trim()).length;
      const antes = post.slides.filter((s) => s.cena?.trim() && !cenaServe(s.cena)).length;
      if (!real) {
        const soCodigo = comGenteAnonima(post, { quem: "automatico" });
        resumo.push(`${a}: ${com} cenas, ${antes} fora da regra; em código ficam ${soCodigo.slides.filter((s) => s.cena?.trim() && !cenaServe(s.cena)).length} (tela ou papel, vão ao modelo)`);
        continue;
      }
      if (gasto >= TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} atingido.`);
      const m = await medirCusto(() => regravarCenas(post, "automatico", llm));
      gasto += m.dolares;
      if (m.dolares > 0) {
        const lista = existsSync(GASTO) ? ler<unknown[]>(GASTO) : [];
        lista.push({ tarefa: `r15c-cenas:${a}`, provedor: "anthropic", modelo: llm!.nome, dolares: +m.dolares.toFixed(5), em: new Date().toISOString() });
        writeFileSync(GASTO, JSON.stringify(lista, null, 1));
      }
      const depois = m.valor.post.slides.filter((s) => s.cena?.trim() && !cenaServe(s.cena)).length;
      resumo.push(`${a}: ${com} cenas; fora da regra ${antes} > ${depois} (código ${m.valor.codigo}, modelo ${m.valor.modelo}); US$ ${m.dolares.toFixed(4)}`);
      p.analise.posts[k] = m.valor.post;
      mudou = true;
    }
    if (mudou) writeFileSync(arq, JSON.stringify(p, null, 1) + "\n");
  }
  console.log(resumo.join("\n"));
  if (real) console.log(`gasto: US$ ${gasto.toFixed(4)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
