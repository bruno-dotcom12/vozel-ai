// Rodada 22, banca 11: as checagens automáticas do roteiro BLOQUEIAM a geração (Bruno): gancho até 2 s, CTA dito com elemento visual, um elemento principal por beat, sem informação repetida em camadas.
// O script da banca 11 chama exigirGateLiberado() antes de gastar qualquer centavo. O arquivo vem de scripts/r22-roteiro-11v2.ts.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DADOS } from "./r22-banca-cortes";

export function exigirGateLiberado(rodada: "11" | "12" | "13" | "14" = "11"): void {
  const arq = path.join(DADOS, `data/qualidade/r22/roteiro-${rodada}/_gate.json`);
  if (!existsSync(arq)) throw new Error("GERAÇÃO BLOQUEADA: não há roteiro verificado (rode scripts/r22-roteiro-11v2.ts ou r22-roteiro-12.ts).");
  const g = JSON.parse(readFileSync(arq, "utf8")) as { liberado: boolean; bloqueios: { slug: string; regra: string }[] };
  if (!g.liberado) throw new Error(`GERAÇÃO BLOQUEADA pelas checagens do roteiro:\n${g.bloqueios.map((b) => `  - ${b.slug}: ${b.regra}`).join("\n")}`);
}
