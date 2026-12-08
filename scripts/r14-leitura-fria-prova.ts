// Prova paga da volta 1 do juiz, frente TEXTO (Rodada 14): 2 peças reais da amostra r14 que o juiz reprovou (o print
// com a founder e o cliente trocados e o carrossel que aponta para o número do desenho) passam pelo portão com as
// regras novas (qualidade/leitura-fria.ts) e pela reescrita do modelo dos posts. Custo no livro como
// prova:r14-leitura-fria-prova (~US$ 0,1). Uso: npx tsx --tsconfig tsconfig.json scripts/r14-leitura-fria-prova.ts
import { existsSync, readFileSync } from "node:fs";

const RAIZ = process.cwd();
for (const arq of [`${RAIZ}/.env.local`, `${RAIZ}/../../../.env.local`]) {
  if (!existsSync(arq)) continue;
  for (const l of readFileSync(arq, "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const IDS = (process.argv.find((a) => a.startsWith("--ids="))?.slice(6) ?? "r14-96971e0a7a,r14-835c565664").split(",");

async function main() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { aplicarPortao, portao } = await import("@/lib/qualidade/portao");
  const a = JSON.parse(readFileSync(`${RAIZ}/data/qualidade/r14/amostra-notas-r14.json`, "utf8"));
  const posts = IDS.map((id) => {
    const it = a.itens.find((x: { id: string }) => x.id === id);
    const p = it.arte?.post ?? {};
    return {
      id,
      rede_principal: it.rede,
      formato: it.formato,
      template: p.template ?? "capa-gancho",
      gancho: it.post.gancho,
      slides: it.post.slides,
      legendas: { [it.rede]: it.post.legenda },
      hashtags: it.post.hashtags ?? [],
      ...(p.autor ? { autor: p.autor } : {}),
      ...(p.viral_origem ? { viral_origem: p.viral_origem } : {}),
      trilho: "founder",
      padrao_inspirador: "",
      por_que: "",
    };
  });
  const llm = provedorConfigurado("posts");
  if (!llm) throw new Error("sem chave do modelo dos posts");
  const marcas = Object.fromEntries(IDS.map((id) => [id, a.itens.find((x: { id: string }) => x.id === id).marca]));
  const saida: string[] = [];
  let total = 0;
  for (const p of posts) {
    const ctx = { marca: { nome: marcas[p.id] } };
    const antes = portao(p as never, ctx).map((r) => r.codigo);
    const { valor, dolares } = await medirCusto(() => aplicarPortao([p as never], llm, ctx, { prazoMs: 90_000 }));
    total += dolares;
    const depois = valor.posts[0];
    saida.push(`\n## ${p.id} (${p.template})  US$ ${dolares.toFixed(4)}`);
    saida.push(`portão antes: ${antes.join(", ") || "-"}`);
    saida.push(`portão depois: ${portao(depois, ctx).map((r) => r.codigo).join(", ") || "-"}`);
    saida.push(`ANTES gancho: ${p.gancho}`);
    p.slides.forEach((s: { titulo: string; texto: string }, k: number) => saida.push(`  ${k + 1}. ${s.titulo} | ${s.texto}`));
    saida.push(`  legenda: ${p.legendas[p.rede_principal].replace(/\n+/g, " / ")}`);
    saida.push(`DEPOIS gancho: ${depois.gancho}`);
    depois.slides.forEach((s, k) => saida.push(`  ${k + 1}. ${s.titulo} | ${s.texto}${s.visual ? ` [${JSON.stringify(s.visual)}]` : ""}`));
    saida.push(`  legenda: ${(depois.legendas[depois.rede_principal] ?? "").replace(/\n+/g, " / ")}`);
    saida.push(`  revisão: ${(depois.precisa_revisao ?? []).join(" | ") || "-"}`);
  }
  saida.unshift(`modelo ${llm.nome}; custo total US$ ${total.toFixed(4)}`);
  console.log(saida.join("\n"));
  // O livro grava depois (fora de requisição): espera um pouco.
  await new Promise((r) => setTimeout(r, 3000));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
