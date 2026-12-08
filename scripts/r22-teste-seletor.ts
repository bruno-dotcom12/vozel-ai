// Teste offline do seletor de ganchos com as notas do Bruno (11/10): em pelo menos 6 dos 8 vídeos o seletor tem de escolher um gancho que ele chamou de "forte".
//   R22_DADOS=<repo principal> npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-teste-seletor.ts [--sem-juiz]
import { readFileSync } from "node:fs";
import path from "node:path";
import { anotar, DADOS, gastoTotal } from "./r22-banca-cortes";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";
import { blocoGostoDoBruno, carregarNotasDoBruno, selecionarGancho } from "../src/lib/video/gancho-reescrito";
import { palavrasFinais } from "../src/lib/video/legenda";
import { provedorConfigurado } from "../src/lib/llm";

const R = path.join(DADOS, "data/qualidade/r22");
// Valida o seletor com o gosto do Bruno nas DUAS levas (R22_LEVA=1|2), deixando o próprio vídeo fora dos exemplos do juiz.
const LEVA = process.env.R22_LEVA === "2" ? "respostas-bruno-2.json" : "respostas-bruno.json";
const resp = JSON.parse(readFileSync(path.join(R, "ganchos-bruno", LEVA), "utf8")) as { ganchos: { video: string; estilo: string; texto: string; nota: "forte" | "ok" | "fraco" }[] };
const notas = process.argv.includes("--sem-gosto") ? [] : carregarNotasDoBruno();
const limpo = (t: string) => t.replace(/^[“"]+|[”"]+$/g, "").trim();

async function main() {
  const semJuiz = process.argv.includes("--sem-juiz");
  const llm = semJuiz ? null : provedorConfigurado("rapido", "gancho-seletor");
  console.log(`Juiz: ${llm?.nome ?? "sem juiz (só o código)"}`);
  let fortes = 0, ok = 0, fracos = 0, dolares = 0;
  const videos = [...new Set(resp.ganchos.map((g) => g.video))];
  for (const video of videos) {
    const t = JSON.parse(readFileSync(path.join(R, "banca-cortes", video, "transcricao.json"), "utf8")) as Transcricao;
    const e = JSON.parse(readFileSync(path.join(R, "banca-cortes", video, "edicao-B.json"), "utf8")) as EdicaoVideo;
    const fala = palavrasFinais(e, t).map((p) => p.texto).join(" ");
    const doVideo = resp.ganchos.filter((g) => g.video === video);
    const r = await selecionarGancho({ fala, candidatos: doVideo.map((g) => ({ estilo: g.estilo, texto: limpo(g.texto) })), llm, gosto: blocoGostoDoBruno(notas, video) });
    dolares += r.dolares;
    const escolhido = r.indice >= 0 ? doVideo[r.indice] : null;
    const nota = escolhido?.nota ?? "nenhum";
    if (nota === "forte") fortes++; else if (nota === "ok") ok++; else fracos++;
    console.log(`${video.slice(0, 28).padEnd(29)} => [${nota}] ${escolhido?.estilo ?? "-"}: ${r.texto}  (tinha ${doVideo.filter((g) => g.nota === "forte").length} fortes)`);
  }
  if (dolares) anotar(`lente:r22:seletor-ganchos:teste-leva${process.env.R22_LEVA ?? "1"}`, llm?.nome ?? "haiku", dolares);
  console.log(`\nFortes ${fortes} de ${videos.length}; ok ${ok}; fracos ou nenhum ${fracos}; US$ ${dolares.toFixed(4)}; gasto acumulado US$ ${gastoTotal().toFixed(4)}. ${fortes >= 6 ? "PASSOU (>= 6)" : "NÃO PASSOU"}`);
}
void main();
