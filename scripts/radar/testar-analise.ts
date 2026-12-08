// Roda a análise de viral (a mesma do radar) em posts JÁ GRAVADOS pela coleta, sem gravar nada, para calibrar o
// pedido: pega os 2 posts de maior múltiplo de cada perfil em nicho_posts e imprime a análise e o custo. Não chama a
// API da Meta (a cota é da coleta): as imagens vêm dos links que a coleta guardou (valem ~48 h depois da leitura).
//
//   npx tsx --env-file=.env.local scripts/radar/testar-analise.ts melissa nathfinancas ...
import { provedorConfigurado } from "../../src/lib/llm";
import { analisarViral, type PostPendente } from "../../src/lib/radar/analise";
import { clienteRadar } from "../../src/lib/radar/analise-banco";

async function main() {
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem IA configurada.");
  const banco = clienteRadar();
  let total = 0;
  for (const usuario of process.argv.slice(2).map((u) => u.replace(/^@/, "").toLowerCase())) {
    const { data, error } = await banco.from("nicho_posts").select("*").eq("usuario", usuario).order("multiplo", { ascending: false, nullsFirst: false }).limit(2);
    if (error) throw new Error(`nicho_posts: ${error.code ?? "erro"}`);
    if (!data?.length) console.log(`\n== @${usuario}: nenhum post gravado pela coleta.`);
    for (const r of data ?? []) {
      const post = { ...r, filhos_urls: Array.isArray(r.filhos_urls) ? r.filhos_urls : [], multiplo: r.multiplo === null ? null : Number(r.multiplo) } as PostPendente;
      try {
        const a = await analisarViral(post, llm);
        total += a.dolares;
        console.log(`\n== ${post.nicho} @${usuario} ${r.permalink} (${post.multiplo}x) US$ ${a.dolares}\n${JSON.stringify(a.analise, null, 2)}`);
      } catch (e) {
        console.log(`\n== @${usuario} ${r.permalink}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }
  console.log(`\nTotal: US$ ${total.toFixed(4)} com ${llm.nome}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
