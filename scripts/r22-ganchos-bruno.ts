// Pedido urgente do Bruno (11/10): "me dê mais ganchos para avaliar". 6 ganchos por vídeo, um em cada estilo, no Sonnet 5.5 com o prompt refinado, para 8 vídeos.
//   R22_DADOS=<repo principal> R22_TETO=4.6 npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-ganchos-bruno.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotar, DADOS, gastoTotal, listaDeVideos } from "./r22-banca-cortes";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";
import { carregarMecanismos, ganchosEmEstilos, mecanismosDoNicho, selecionarGancho } from "../src/lib/video/gancho-reescrito";
import { palavrasFinais } from "../src/lib/video/legenda";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const SAIDA = path.join(DADOS, "data/qualidade/r22/ganchos-bruno");
const TETO = Number(process.env.R22_TETO ?? 5.0);
const SLUGS = ["pets-dantedogworks-18117429812013598", "bruno-img2613", "estetica-draerickamarinho-18112319633013873", "bruno-img2614", "bruno-8b50", "ia-dev-gabcodes-18115345174800580", "medicina-leonardozapata-17902667643285798", "financas-pessoais-eduardomoreirareal-17897159079606912"];

async function main() {
  const llm = provedorConfigurado("rapido", "gancho-video");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  const nichoDe = new Map(listaDeVideos().map((v) => [v.slug, v.nicho ?? "consultoria"]));
  const seletor = process.argv.includes("--sem-seletor") ? null : provedorConfigurado("rapido", "gancho-seletor");
  const catalogo = carregarMecanismos(path.join(process.cwd(), "catalogo/ganchos-virais.json"));
  const saida: { video: string; resumo_da_fala: string; ganchos: { estilo: string; texto: string }[]; escolhido?: { estilo: string; texto: string; entrega?: string }; mecanismos_usados?: string[] }[] = [];
  for (const slug of SLUGS) {
    if (gastoTotal() > TETO) throw new Error("Teto da frente.");
    const t = JSON.parse(readFileSync(path.join(ONDA1, slug, "transcricao.json"), "utf8")) as Transcricao;
    const e = JSON.parse(readFileSync(path.join(ONDA1, slug, "edicao-B.json"), "utf8")) as EdicaoVideo;
    const fala = palavrasFinais(e, t).map((p) => p.texto).join(" ");
    const nicho = nichoDe.get(slug) ?? "consultoria";
    const mecanismos = mecanismosDoNicho(catalogo, nicho, 6);
    const { valor, dolares } = await medirCusto(() => ganchosEmEstilos({ fala, nicho, llm, mecanismos }));
    anotar(`lente:r22:ganchos-bruno2:${slug}`, llm.nome, dolares);
    const escolha = await selecionarGancho({ fala, candidatos: valor.ganchos, llm: seletor, mecanismos });
    if (escolha.dolares) anotar(`lente:r22:ganchos-bruno2:seletor:${slug}`, seletor?.nome ?? "haiku", escolha.dolares);
    saida.push({ video: slug, resumo_da_fala: valor.resumo, ganchos: valor.ganchos, ...(escolha.texto ? { escolhido: { estilo: escolha.estilo, texto: escolha.texto, ...(escolha.entrega ? { entrega: escolha.entrega } : {}) } } : {}), mecanismos_usados: mecanismos.map((m) => `${m.nicho}: ${m.tipo}`) });
    console.log(`${slug.slice(0, 30).padEnd(31)} ${valor.ganchos.length} ganchos (recusados ${valor.recusados.length}) US$ ${(dolares + escolha.dolares).toFixed(4)} => [${escolha.estilo}] ${escolha.texto}`);
  }
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(path.join(SAIDA, "ganchos-2.json"), JSON.stringify(saida, null, 1));
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}. Salvo em ${SAIDA}/ganchos-2.json`);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
