// Refaz múltiplo e viral dos posts já coletados do radar com as regras atuais (mediana por tipo, piso absoluto,
// sorteio e promoção fora), sem chamar a Meta. Mostra o antes e o top 10 depois. Sem --gravar, só mostra.
//
//   npx tsx --env-file=.env.local scripts/radar/recalcular.ts [nicho] [--gravar]
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { repositorioRadarSupabase } from "../../src/lib/radar/banco";
import { calcularLeitura, recalcularRadar } from "../../src/lib/radar/coleta";
import { IDS_NICHO, type Nicho } from "../../src/lib/types";

async function top10(nicho?: Nicho) {
  let q = clienteRadar()
    .from("nicho_posts")
    .select("usuario, media_type, media_product_type, curtidas, comentarios, visualizacoes, multiplo, viral")
    .order("multiplo", { ascending: false, nullsFirst: false })
    .limit(10);
  if (nicho) q = q.eq("nicho", nicho);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    usuario: r.usuario,
    tipo: r.media_product_type === "REELS" || r.media_type === "VIDEO" ? "reels" : r.media_type === "CAROUSEL_ALBUM" ? "carrossel" : "foto",
    curtidas: r.curtidas,
    comentarios: r.comentarios,
    visualizacoes: r.visualizacoes,
    multiplo: r.multiplo,
    viral: r.viral,
  }));
}

async function virais(nicho?: Nicho) {
  let q = clienteRadar().from("nicho_posts").select("id", { count: "exact", head: true }).eq("viral", true);
  if (nicho) q = q.eq("nicho", nicho);
  const { count } = await q;
  return count ?? 0;
}

async function main() {
  const args = process.argv.slice(2);
  const nicho = args.find((a) => (IDS_NICHO as readonly string[]).includes(a)) as Nicho | undefined;
  const gravar = args.includes("--gravar");
  console.log(`Virais antes: ${await virais(nicho)}`);
  console.table(await top10(nicho));
  const repo = repositorioRadarSupabase();
  if (!gravar) {
    // Simulação: calcula sem gravar e mostra o top 10 que ficaria.
    const linhas: Record<string, unknown>[] = [];
    let viraisDepois = 0;
    for (const p of await repo.perfisComPosts({ nicho })) {
      const posts = await repo.postsDoPerfil(p.id, 60);
      const calc = calcularLeitura({ usuario: p.usuario, ig_id: p.ig_id, nome: p.nome, seguidores: p.seguidores, posts, chamadas: 0 }, posts[0]?.fonte ?? "meta-business-discovery");
      viraisDepois += calc.posts.filter((x) => x.viral).length;
      for (const x of calc.posts) linhas.push({ usuario: p.usuario, tipo: x.tipo_medida, curtidas: x.curtidas, comentarios: x.comentarios, visualizacoes: x.visualizacoes, multiplo: x.multiplo, viral: x.viral, promocional: x.promocional });
    }
    console.log(`Virais depois (simulado): ${viraisDepois}`);
    console.table(linhas.sort((a, b) => Number(b.multiplo ?? -1) - Number(a.multiplo ?? -1)).slice(0, 10));
    console.log("Nada gravado. Rode com --gravar para aplicar.");
    return;
  }
  const r = await recalcularRadar({ repositorio: repo, nicho });
  console.log(`Recalculado: ${r.perfis} perfis, ${r.posts} posts, ${r.promocionais} de sorteio ou promoção.`);
  console.log(`Virais depois: ${await virais(nicho)}`);
  console.table(await top10(nicho));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
