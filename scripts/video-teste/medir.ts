// Teste Gemini x Claude (Rodada 7, 5b), passo 4: compara cada braço com o gabarito e escreve o relatório
// (.teste-video/RELATORIO.md). Critério sem gabarito humano ainda fica de fora da conta (aparece como "sem gabarito").
//
//   npx tsx scripts/video-teste/medir.ts
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { geminiGanhaComFolga, pontuarReel, resumirBraco, type ExecucaoReel, type GabaritoReel, type ResumoBraco } from "../../src/lib/video/reels/medicao";
import { PASTA_TESTE } from "./comum";

const fmt = (v: number | null) => (v === null ? "sem gabarito" : `${v}%`);

async function main() {
  const gabaritos = JSON.parse(await readFile(path.join(PASTA_TESTE, "gabarito.json"), "utf8")) as GabaritoReel[];
  const pasta = path.join(PASTA_TESTE, "respostas");
  const arquivos = (await readdir(pasta)).filter((a) => a.endsWith(".json")).sort();
  const resumos: ResumoBraco[] = [];
  const detalhe: string[] = [];
  for (const a of arquivos) {
    const execucoes = JSON.parse(await readFile(path.join(pasta, a), "utf8")) as ExecucaoReel[];
    const braco = a.replace(/\.json$/, "");
    const r = resumirBraco(braco, execucoes, gabaritos);
    // O braço com a transcrição recebe a própria fala do gabarito: esse critério não vale para ele.
    if (braco.startsWith("claude-fala")) r.acerto.fala = null;
    resumos.push(r);
    detalhe.push(`### ${braco}`, "", "| Reel | nota | fala | texto na tela | cortes F1 | estilo | duração | virada | erro |", "|---|---|---|---|---|---|---|---|---|");
    for (const e of execucoes) {
      const g = gabaritos.find((x) => x.id === e.id);
      if (!g) continue;
      if (!e.resposta) {
        detalhe.push(`| ${e.id} | 0 | | | | | | | ${e.erro ?? "sem resposta"} |`);
        continue;
      }
      const n = pontuarReel(e.resposta, g);
      const s = (x: { semelhanca: number } | null) => (x ? x.semelhanca.toFixed(2) : "-");
      const b = (x: { acerto: boolean } | null) => (x ? (x.acerto ? "ok" : "erro") : "-");
      detalhe.push(`| ${e.id} | ${Math.round(n.nota * 100)} | ${s(n.fala)} | ${s(n.texto_tela)} | ${n.cortes.f1.toFixed(2)} | ${b(n.estilo)} | ${n.duracao.erro_s?.toFixed(1) ?? "-"} s | ${b(n.virada)} | |`);
    }
    detalhe.push("");
  }

  const revisados = gabaritos.filter((g) => g.revisado).length;
  const linhas = [
    "# Teste Gemini x Claude nos Reels virais do radar",
    "",
    `Reels: ${gabaritos.length}. Gabarito revisado por pessoa: ${revisados}/${gabaritos.length}.`,
    "",
    "| Braço | nota média | fala 3 s | texto na tela 3 s | cortes (F1>=0,7) | F1 médio | ritmo | estilo legenda | duração | virada | falhas | US$/Reel | s/Reel |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...resumos.map((r) =>
      `| ${r.braco} | ${r.nota_media} | ${fmt(r.acerto.fala)} | ${fmt(r.acerto.texto_tela)} | ${fmt(r.acerto.cortes)} | ${r.f1_cortes_medio} | ${fmt(r.acerto.ritmo)} | ${fmt(r.acerto.estilo)} | ${fmt(r.acerto.duracao)} | ${fmt(r.acerto.virada)} | ${r.falhas} | ${r.custo_por_reel_usd} | ${r.segundos_por_reel} |`),
    "",
  ];
  const gem = resumos.filter((r) => r.braco.startsWith("gemini")).sort((a, b) => b.nota_media - a.nota_media)[0];
  const cla = resumos.filter((r) => r.braco.startsWith("claude--")).sort((a, b) => b.nota_media - a.nota_media)[0];
  if (gem && cla) {
    const v = geminiGanhaComFolga(gem, cla);
    linhas.push(`**Decisão pela regra combinada:** ${v.ganha ? "o Gemini ganha com folga e entra só na análise dos Reels do radar" : "fica o Claude"} (${gem.braco} contra ${cla.braco}: ${v.motivo}).`, "");
  }
  if (revisados < gabaritos.length) linhas.push("Atenção: gabarito ainda não revisado por pessoa; os números de cortes e fala vêm do scdet e da transcrição.", "");
  linhas.push("## Por Reel", "", ...detalhe);
  await writeFile(path.join(PASTA_TESTE, "RELATORIO.md"), linhas.join("\n"));
  console.log(linhas.slice(0, 6 + resumos.length + 2).join("\n"));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
