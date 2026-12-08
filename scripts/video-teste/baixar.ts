// Teste Gemini x Claude (Rodada 7, 5b), passo 1: escolhe os Reels virais do radar (healthtech e e-commerce) no banco
// e baixa o vídeo e a capa pelos endereços da API oficial da Meta já guardados em nicho_posts (media_url e
// thumbnail_url). Nunca lê página do Instagram. Os endereços expiram em dias: rode logo depois da coleta.
// Os arquivos ficam só nesta máquina, em .teste-video/ (fora do git), e são apagados no fim do teste.
//
//   npx tsx --env-file=.env.local scripts/video-teste/baixar.ts [--por-nicho 10] [--max-por-perfil 3]
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { fetchLimited } from "../../src/lib/brand/fetch";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { escolherReels, type ReelCandidato } from "../../src/lib/video/reels/selecao";
import { PASTA_TESTE } from "./comum";

const NICHOS = ["healthtech", "ecommerce-dtc"] as const;

function arg(nome: string, padrao: number): number {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? Number(process.argv[i + 1]) || padrao : padrao;
}

async function existe(p: string) {
  return stat(p).then((s) => s.size > 0, () => false);
}

async function main() {
  const porNicho = arg("--por-nicho", 10);
  const maxPorPerfil = arg("--max-por-perfil", 3);
  const c = clienteRadar();
  const { data, error } = await c
    .from("nicho_posts")
    .select("id,nicho,usuario,legenda,permalink,media_url,thumbnail_url,multiplo,visualizacoes,curtidas,comentarios,idioma,publicado_em,media_product_type")
    .in("nicho", NICHOS as unknown as string[])
    .eq("media_type", "VIDEO")
    .eq("viral", true)
    .not("media_url", "is", null);
  if (error) throw new Error(`nicho_posts: ${error.code ?? error.message}`);
  const ids = (data ?? []).map((r) => r.id as string);
  const { data: an } = await c.from("nicho_analises").select("post_id,status,serve_de_modelo,tema_do_nicho,texto_gancho,estrutura").in("post_id", ids);
  const analises = new Map((an ?? []).map((a) => [a.post_id as string, a]));

  const candidatos: ReelCandidato[] = (data ?? []).map((r) => ({
    id: r.id,
    nicho: r.nicho,
    usuario: r.usuario,
    multiplo: r.multiplo,
    idioma: r.idioma,
    analise_ok: analises.get(r.id)?.status === "ok",
    tema_do_nicho: analises.get(r.id)?.tema_do_nicho ?? null,
  }));
  const escolhidos = escolherReels(candidatos, { nichos: [...NICHOS], porNicho, maxPorPerfil });
  console.log(`Candidatos: ${candidatos.length}. Escolhidos: ${escolhidos.length} (${NICHOS.map((n) => `${n} ${escolhidos.filter((e) => e.nicho === n).length}`).join(", ")}).`);

  await mkdir(PASTA_TESTE, { recursive: true });
  const selecao = [];
  for (const e of escolhidos) {
    const r = data!.find((x) => x.id === e.id)!;
    const pasta = path.join(PASTA_TESTE, e.id);
    await mkdir(pasta, { recursive: true });
    const video = path.join(pasta, "video.mp4");
    const capa = path.join(pasta, "capa.jpg");
    let ok = true;
    for (const [url, destino, accept, max] of [
      [r.media_url, video, "video/*", 200_000_000],
      [r.thumbnail_url, capa, "image/*", 10_000_000],
    ] as const) {
      if (!url || (await existe(destino))) continue;
      try {
        const { body } = await fetchLimited(url, { accept, maxBytes: max, timeoutMs: 120_000 });
        await writeFile(destino, body);
      } catch (err) {
        ok = destino !== video && ok;
        console.log(`  ${e.id}: falhou ${path.basename(destino)} (${(err as Error).message.slice(0, 80)})`);
      }
    }
    const a = analises.get(e.id);
    selecao.push({
      id: e.id, nicho: r.nicho, usuario: r.usuario, permalink: r.permalink, legenda: r.legenda, idioma: r.idioma,
      multiplo: r.multiplo, visualizacoes: r.visualizacoes, curtidas: r.curtidas, comentarios: r.comentarios,
      publicado_em: r.publicado_em, video_ok: ok && (await existe(video)), capa_ok: await existe(capa),
      // Linha de base: o que o radar de hoje (Haiku, só capa + legenda) disse.
      radar_hoje: a?.status === "ok" ? { texto_gancho: a.texto_gancho, estrutura: a.estrutura } : null,
    });
    console.log(`  ${e.nicho.padEnd(14)} @${e.usuario.padEnd(20)} ${ok ? "ok" : "SEM VÍDEO"}`);
  }
  await writeFile(path.join(PASTA_TESTE, "selecao.json"), JSON.stringify(selecao, null, 2));
  console.log(`selecao.json: ${selecao.filter((s) => s.video_ok).length} vídeos baixados em ${PASTA_TESTE}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
