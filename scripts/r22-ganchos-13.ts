// Rodada 22, banca 13: 3 ganchos fortes por vídeo, tirados dos fatos da fala e conferidos pelo código; o Bruno APROVA antes de qualquer render. Grava roteiro-13/_ganchos.json e docs/rodada-22-video/ganchos-banca-13.md.
//   R22_DADOS=<repo principal> npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-ganchos-13.ts
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { anotar, DADOS, gastoTotal } from "./r22-banca-cortes";
import { palavrasFinais } from "../src/lib/video/legenda";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";
import { lerGanchosFortes, promptDoGanchoForte, type GanchoForte, type RecusaDeGancho } from "../src/lib/video/gancho-forte";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const R = path.join(DADOS, "data/qualidade/r22");
const SLUGS = ["estetica-draerickamarinho-18112319633013873", "pets-dantedogworks-18117429812013598", "bruno-img2613", "bruno-img2614", "bruno-8b50"];
const FREIO = Number(process.env.R22_FREIO ?? 15.0);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;

async function main() {
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo.");
  const saida: Record<string, { atual: string; ganchos: GanchoForte[]; recusas: RecusaDeGancho[] }> = {};
  for (const slug of SLUGS) {
    if (gastoTotal() > FREIO) throw new Error(`Ledger passou de ${FREIO}: AVISAR O MAESTRO.`);
    const t = ler<Transcricao>(path.join(R, "banca-cortes", slug, "transcricao.json"));
    const e = ler<EdicaoVideo>(path.join(R, "banca-imagens-12/V", slug, "edicao-C.json"));
    const fala = palavrasFinais(e, t).map((p) => p.texto).join(" ");
    const atual = e.gancho_tela.texto;
    let ganchos: GanchoForte[] = [];
    let recusas: RecusaDeGancho[] = [];
    for (let tentativa = 0; tentativa < 3 && ganchos.length < 3; tentativa++) {
      const m = await medirCusto(() => llm.gerar("Você escreve ganchos de Reels. Responde só com JSON.", promptDoGanchoForte({ fala, ganchoAtual: atual, recusas })));
      anotar(`lente:r22:ganchos13:${slug}`, llm.nome, m.dolares);
      const r = lerGanchosFortes(m.valor, fala, atual);
      for (const g of r.ganchos) if (!ganchos.some((x) => x.texto.toLowerCase() === g.texto.toLowerCase())) ganchos.push(g);
      recusas = [...recusas, ...r.recusas].slice(-6);
      if (ganchos.length >= 3) break;
    }
    saida[slug] = { atual, ganchos: ganchos.slice(0, 3), recusas };
    console.log(`${slug.slice(0, 24).padEnd(25)} ${ganchos.length} ganchos (recusados ${recusas.length})`);
  }
  mkdirSync(path.join(R, "roteiro-13"), { recursive: true });
  writeFileSync(path.join(R, "roteiro-13/_ganchos.json"), JSON.stringify({ aprovado: false, ganchos: saida }, null, 1));
  const md = ["# Ganchos da banca 13 (para aprovação do Bruno, antes de qualquer render)", "", "Todos tirados de fatos da fala (cada um lista os trechos copiados), até 62 caracteres, parte grifada em cor de acento, no alto, sem fundo de cor. A 1ª opção é a recomendada.", ""];
  for (const [slug, v] of Object.entries(saida)) {
    md.push(`## ${slug}`, `Gancho da banca 12: “${v.atual}”`, "");
    v.ganchos.forEach((g, i) => md.push(`${i + 1}. **${g.texto}** (${g.tipo}; grifo: _${g.grifo}_)`, `   - fatos da fala: ${g.fatos.map((f) => `“${f}”`).join("; ")}`, `   - ${g.porque}`));
    md.push("");
  }
  writeFileSync(path.join(DADOS, "docs/rodada-22-video/ganchos-banca-13.md"), md.join("\n"));
  console.log(`Gasto total no ledger: US$ ${gastoTotal().toFixed(3)}.`);
}
main().catch((er) => { console.error(er); process.exit(1); });
