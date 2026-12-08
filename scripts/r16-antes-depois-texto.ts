// Rodada 16, consertos da v2 (Forja): o antes e depois do texto de pets e fintech, sem IA. Lê as pautas da v2
// (data/qualidade/r16/amostra/pautas-v2) e as novas (pautas), e grava antes-depois-texto-v2.md com as lâminas, os
// personagens, a outra história e os portões do texto claro em cada versão.
//   npx tsx scripts/r16-antes-depois-texto.ts [--nichos pets,fintech]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import { portaoClaro } from "@/lib/qualidade/portao-claro";
import { tituloVisivel } from "@/lib/qualidade/medidas";

const PASTA = "data/qualidade/r16/amostra";
const i = process.argv.indexOf("--nichos");
const NICHOS = i > 0 ? process.argv[i + 1].split(",") : ["pets", "fintech"];

const ler = (pasta: string, n: string) => {
  const f = path.join(PASTA, pasta, `${n}.json`);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as { analise: { posts: PostGerado[] }; usd?: number }) : null;
};

function bloco(titulo: string, p: PostGerado | undefined): string[] {
  if (!p) return [`### ${titulo}`, "", "(sem post)", ""];
  const portoes = portaoClaro(p);
  return [
    `### ${titulo}`,
    "",
    `Gancho: ${p.gancho}`,
    "",
    ...(p.slides ?? []).map((s, k) => `${k + 1}. **${tituloVisivel(s) || "(sem título)"}** ${s.texto ? `/ ${s.texto.replace(/\n/g, " / ")}` : ""}${s.papel ? ` _(papel: ${s.papel})_` : ""}`),
    "",
    ...(p.personagens?.length ? [`Personagens: ${p.personagens.map((x) => `${x.quem} (${x.papel})`).join("; ")}`] : []),
    ...(p.outra_historia ? [`Outra história (fica para outro post): ${p.outra_historia}`] : []),
    ...(p.fio_da_historia ? [`Fio: ${p.fio_da_historia}`] : []),
    `Portões do texto claro: ${portoes.length ? portoes.map((r) => `${r.codigo}${r.laminas?.length ? ` (lâminas ${r.laminas.map((x) => x + 1).join(", ")})` : ""}`).join("; ") : "nenhum"}`,
    "",
    `Legenda: ${(p.legendas?.[p.rede_principal] ?? "").replace(/\n+/g, " / ")}`,
    "",
  ];
}

const linhas = ["# R16, consertos da v2: o texto de pets e fintech antes e depois (Forja)", ""];
for (const n of NICHOS) {
  const antes = ler("pautas-v2", n);
  const depois = ler("pautas", n);
  linhas.push(`## ${n}`, "", ...bloco("Antes (v2)", antes?.analise.posts[0]), ...bloco(`Depois (motor com os consertos${depois?.usd ? `, US$ ${depois.usd.toFixed(3)}` : ""})`, depois?.analise.posts[0]));
}
writeFileSync(path.join(PASTA, "antes-depois-texto-v2.md"), linhas.join("\n"));
console.log(linhas.join("\n"));
