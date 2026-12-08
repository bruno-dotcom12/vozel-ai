// Rodada 17 (Forja): as 16 notas do Bruno da R16 (leitura de texto e v2) no formato "notas-pagina-v1", para o teste real do
// proponente e o replay da Fase 3. Sem IA. Lê data/referencias-bruno/avaliacoes-*.json e grava
// data/qualidade/r17/replay/notas-r16.json (a amostra de origem é data/qualidade/r16/amostra).
//   npx tsx scripts/r17-notas-r16.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { arquivoNotasSchema } from "@/lib/regras-motor/contrato";
import { converterNotasR16, type ArquivoAntigo } from "@/lib/regras-motor/notas-da-r16";

const ler = (f: string) => JSON.parse(readFileSync(path.join(process.cwd(), "data/referencias-bruno", f), "utf8")) as ArquivoAntigo;
const arquivo = arquivoNotasSchema.parse(converterNotasR16([ler("avaliacoes-amostra-r16-v2.json"), ler("avaliacoes-texto-r16.json")], { amostra: "data/qualidade/r16/amostra" }));
const destino = path.join(process.cwd(), "data/qualidade/r17/replay/notas-r16.json");
mkdirSync(path.dirname(destino), { recursive: true });
writeFileSync(destino, JSON.stringify(arquivo, null, 1) + "\n");
console.log(`${arquivo.notas.length} notas em ${path.relative(process.cwd(), destino)}`);
for (const n of arquivo.notas) console.log(`  vaga ${n.vaga} ${n.nicho.padEnd(14)} ${n.formato.padEnd(9)} ${n.balde.padEnd(8)} ${n.post_id}`);
