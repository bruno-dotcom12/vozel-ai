// Prova paga da humanização (Rodada 14): 2 peças reais da amostra r13, Opus 5.5, custo no livro como
// prova:r14-humanizar-prova (~US$ 0,08 por rodada). Uso: npx tsx scripts/r14-humanizar-prova.ts
import { existsSync, readFileSync } from "node:fs";

const RAIZ = process.cwd();
for (const arq of [`${RAIZ}/.env.local`, `${RAIZ}/../../../.env.local`]) {
  if (!existsSync(arq)) continue;
  for (const l of readFileSync(arq, "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { humanizarPosts } = await import("@/lib/motor/humanizar");
  const { marcasDaPeca } = await import("@/lib/qualidade/marcas-ia");
  const { pecaDoPost } = await import("@/lib/qualidade/portao");
  const a = JSON.parse(readFileSync(`${RAIZ}/data/qualidade/amostra-notas.json`, "utf8"));
  const ids = ["r13-d93644b691", "r13-251f874ac7"];
  const posts = ids.map((id) => {
    const it = a.itens.find((x: { id: string }) => x.id === id);
    const p = it.arte?.post ?? {};
    return {
      ...p,
      id,
      rede_principal: it.rede,
      gancho: it.post.gancho,
      slides: it.post.slides,
      legendas: { [it.rede]: it.post.legenda },
      hashtags: it.post.hashtags ?? [],
      trilho: p.trilho ?? "founder",
      padrao_inspirador: "",
      por_que: "",
    };
  });
  const llm = provedorConfigurado("humanizar");
  if (!llm) throw new Error("sem ANTHROPIC_API_KEY");
  const { valor, dolares } = await medirCusto(() => humanizarPosts(posts as never, llm, { prazoMs: 90_000 }));
  const saida: string[] = [`modelo ${llm.nome}; custo US$ ${dolares}; humanizados ${valor.humanizados}, descartados ${valor.descartados}, falhas ${valor.falhas}`];
  valor.posts.forEach((p, i) => {
    const antes = posts[i] as never;
    const ma = marcasDaPeca(pecaDoPost(antes));
    const md = marcasDaPeca(pecaDoPost(p));
    saida.push(`\n## ${p.id}  marcas ${ma.length} -> ${md.length}`);
    saida.push(`ANTES gancho: ${(antes as { gancho: string }).gancho}`);
    saida.push(`DEPOIS gancho: ${p.gancho}`);
    (p.slides ?? []).forEach((s, k) => saida.push(`  ${k + 1}. ${s.titulo} | ${s.texto}`));
    saida.push(`legenda: ${p.legendas[p.rede_principal]}`);
    saida.push(`marcas que sobraram: ${md.map((m) => `${m.marca} ${m.onde}`).join("; ")}`);
  });
  console.log(saida.join("\n"));
  // O livro grava depois (fora de requisição): espera um pouco.
  await new Promise((r) => setTimeout(r, 3000));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
