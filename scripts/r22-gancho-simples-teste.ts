// Teste pago (2 vídeos) da regra simples do gancho: Sonnet 5.5, 5 opções, travas, a primeira que passa.
import { readFileSync } from "node:fs";
import path from "node:path";
import { anotar, DADOS, gastoTotal } from "./r22-banca-cortes";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";
import { ganchoPorRegraSimples } from "../src/lib/video/gancho-reescrito";
import { palavrasFinais } from "../src/lib/video/legenda";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

async function main() {
  const llm = provedorConfigurado("rapido", "gancho-video");
  if (!llm || !llm.nome.includes("sonnet-5-5")) throw new Error(`Modelo inesperado: ${llm?.nome}`);
  for (const [slug, nicho] of [["financas-pessoais-eduardomoreirareal-17897159079606912", "financas-pessoais"], ["bruno-8b50", "consultoria"]] as const) {
    const base = path.join(DADOS, "data/qualidade/r22/banca-cortes", slug);
    const t = JSON.parse(readFileSync(path.join(base, "transcricao.json"), "utf8")) as Transcricao;
    const e = JSON.parse(readFileSync(path.join(base, "edicao-B.json"), "utf8")) as EdicaoVideo;
    const fala = palavrasFinais(e, t).map((p) => p.texto).join(" ");
    const { valor, dolares } = await medirCusto(() => ganchoPorRegraSimples({ fala, nicho, llm }));
    anotar(`lente:r22:gancho-simples:${slug}`, llm.nome, dolares);
    console.log(`${slug.slice(0, 30)}: [${valor.fonte}] ${valor.texto || valor.motivo} (US$ ${dolares.toFixed(4)})`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
