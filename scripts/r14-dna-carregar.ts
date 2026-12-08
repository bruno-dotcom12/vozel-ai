// Rodada 14: carrega o DNA visual, a leitura do vídeo e a mídia guardada (data/radar/dna/<post_id>.json, gerados por
// scripts/r14-dna.ts) nas colunas dna_visual, video_lido e midia de nicho_analises, pela RPC gravar_dna_viral.
// Depende da migração 202610030200 aplicada. Cada registro passa pelo contrato antes (dnaRegistroSchema); viral sem
// linha em nicho_analises (o Reels que nunca foi analisado) fica de fora e aparece no resumo. Não soma custo (o
// custo do lote já está no livro custos_ia como prova:r14-dna). Pode rodar de novo: grava o mesmo valor.
//
//   npx tsx --env-file=.env.local scripts/r14-dna-carregar.ts --seco     (só confere: quantos, quais faltam no banco)
//   npx tsx --env-file=.env.local scripts/r14-dna-carregar.ts
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { clienteRadar } from "../src/lib/radar/analise-banco";
import { dnaRegistroSchema, type DnaRegistro } from "../src/lib/radar/dna-contrato";

const PASTA = path.resolve("data/radar/dna");
const seco = process.argv.includes("--seco");

async function main() {
  const registros: DnaRegistro[] = [];
  let fora = 0;
  for (const nome of readdirSync(PASTA).filter((n) => n.endsWith(".json") && n !== "indice.json").sort()) {
    const r = dnaRegistroSchema.safeParse(JSON.parse(readFileSync(path.join(PASTA, nome), "utf8")));
    if (r.success) registros.push(r.data);
    else {
      fora++;
      console.warn(`fora do contrato: ${nome}`);
    }
  }
  const cliente = clienteRadar();
  // Quais têm linha em nicho_analises (a RPC só atualiza).
  const existentes = new Set<string>();
  for (let i = 0; i < registros.length; i += 200) {
    const { data, error } = await cliente.from("nicho_analises").select("post_id").in("post_id", registros.slice(i, i + 200).map((r) => r.post_id));
    if (error) throw new Error(`nicho_analises: ${error.code ?? error.message}`);
    for (const l of data ?? []) existentes.add(String((l as { post_id: unknown }).post_id));
  }
  // A coluna existe? (a migração 0200 aplicada)
  const { error: semColuna } = await cliente.from("nicho_analises").select("dna_visual").limit(1);
  const comAnalise = registros.filter((r) => existentes.has(r.post_id));
  const semAnalise = registros.filter((r) => !existentes.has(r.post_id));
  console.log(`${registros.length} registros (${fora} fora do contrato); ${comAnalise.length} com análise no banco, ${semAnalise.length} sem (ficam só no arquivo do repo)`);
  console.log(`DNA ${comAnalise.filter((r) => r.dna).length}, vídeo lido ${comAnalise.filter((r) => r.video).length}, mídia no bucket ${comAnalise.filter((r) => r.midia.laminas.length).length}`);
  if (semColuna) console.log(`ATENÇÃO: a coluna dna_visual não existe (${semColuna.code ?? semColuna.message}): aplique a migração 202610030200 antes.`);
  if (seco) {
    if (semAnalise.length) console.log(`sem análise: ${semAnalise.map((r) => r.post_id).join(", ")}`);
    console.log("--seco: nada gravado.");
    return;
  }
  if (semColuna) {
    process.exitCode = 1;
    return;
  }
  let ok = 0;
  let falhas = 0;
  for (const r of comAnalise) {
    const { data, error } = await cliente.rpc("gravar_dna_viral", { p_post_id: r.post_id, p_campos: { dna_visual: r.dna, video_lido: r.video, midia: r.midia } });
    if (error || (data as { status?: string } | null)?.status !== "ok") {
      falhas++;
      console.error(`${r.post_id}: ${error?.code ?? (data as { status?: string } | null)?.status ?? "erro"}`);
    } else ok++;
  }
  console.log(`gravados ${ok}, falhas ${falhas}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
