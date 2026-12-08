// Rodada 17 (Prisma, pedido-fase1-prisma.md, item 1): roda a validação (src/lib/regras-motor/validar.ts) sobre propostas de um
// arquivo, com o modelo de verdade e o gasto no livro da rodada (tarefa "prisma:validar-...:<id>"). O catálogo do que o motor já
// tem é o mínimo daqui (as perguntas do avaliador e as REGRA_* da régua); o completo (portões, regras ligadas) é da Forja
// (catalogo.ts) e chega no merge. Teto: US$ 0,05 por proposta e US$ 0,10 por execução (parametrizável); sem --rodar, nada é chamado.
//
//   npx tsx --tsconfig tsconfig.json scripts/r17-validar-proposta.ts --propostas data/qualidade/r17/propostas-teste-prisma.json
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r17-validar-proposta.ts --propostas <arquivo> --rodar [--gabarito <arquivo>] [--excluir id,id] [--teto 0.06] [--teto-total 0.10] [--sem-catalogo]
//   --sem-catalogo   não confere duplicata (para calibrar com perguntas que o avaliador já usa)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR17, conferirTetoR17, gastoR17 } from "./r17-gasto";
import { propostaSchema } from "@/lib/regras-motor/contrato";
import { ARQUIVO_DO_GABARITO, carregarGabarito } from "@/lib/regras-motor/gabarito";
import { validarProposta, type ItemCatalogo } from "@/lib/regras-motor/validar";
import { PERGUNTAS } from "@/lib/qualidade/avaliador/perguntas";
import * as regua from "@/lib/motor/regua";

const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);
const TETO_PRISMA = 1.4;
const TETO_POR_PROPOSTA = Number(arg("--teto") ?? 0.06);
const TETO_TOTAL = Number(arg("--teto-total") ?? 0.1);

/** O catálogo mínimo do motor: as perguntas do avaliador e as REGRA_* da régua, uma linha cada. */
function catalogoMinimo(): ItemCatalogo[] {
  const regras = Object.entries(regua).filter(([nome, v]) => nome.startsWith("REGRA_") && typeof v === "string") as [string, string][];
  return [...PERGUNTAS.map((p) => ({ id: p.id, tipo: "pergunta", texto: p.texto })), ...regras.map(([id, texto]) => ({ id, tipo: "regua", texto }))];
}

async function main() {
  const arquivo = arg("--propostas");
  if (!arquivo) throw new Error("Diga o arquivo: --propostas <arquivo.json> ({ propostas: [{ id, proposta }] }).");
  const itens = (JSON.parse(readFileSync(path.resolve(arquivo), "utf8")) as { propostas: { id: string; proposta: unknown }[] }).propostas.map((x) => ({ id: x.id, proposta: propostaSchema.parse(x.proposta) }));
  const caminhoGabarito = arg("--gabarito") ?? ARQUIVO_DO_GABARITO;
  const gabarito = carregarGabarito(caminhoGabarito);
  const catalogo = process.argv.includes("--sem-catalogo") ? [] : catalogoMinimo();
  const ouro = gabarito?.filter((n) => n.ouro) ?? [];
  console.log(`${itens.length} proposta(s); catálogo de ${catalogo.length} linhas; gabarito ${gabarito ? `${gabarito.length} notas (${ouro.length} ouro; teste ouro: ${ouro.filter((n) => n.parte === "teste" && n.balde === "jogaria").length} jogaria, ${ouro.filter((n) => n.parte === "teste" && n.balde === "postaria").length} postaria)` : `NÃO ENCONTRADO em ${caminhoGabarito}`}.`);
  console.log(`Teto: US$ ${TETO_POR_PROPOSTA} por proposta, US$ ${TETO_TOTAL} no total; Prisma já gastou US$ ${gastoR17("prisma").toFixed(2)} de ${TETO_PRISMA}.`);
  if (!process.argv.includes("--rodar")) {
    console.log("Seco: nenhuma chamada paga. Para rodar: --rodar.");
    return;
  }
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const excluir = (arg("--excluir") ?? "").split(",").filter(Boolean);
  const saida: unknown[] = [];
  for (const { id, proposta } of itens) {
    const v = await validarProposta(proposta, {
      catalogo,
      gabarito,
      excluir_post_ids: excluir,
      teto_usd: TETO_POR_PROPOSTA,
      conferirTeto: (reserva) => {
        conferirTetoR17("prisma", TETO_PRISMA, reserva);
        conferirTetoR17("prisma:validar", TETO_TOTAL, reserva);
      },
      aoGastar: (rotulo, usd) => anotarR17(`prisma:${rotulo}:${id}`, "anthropic", MODELO_AVALIADOR, usd),
    });
    console.log(`\n== ${id}: ${v.parecer.toUpperCase()} (US$ ${v.custo_usd.toFixed(4)})\n${v.motivo}`);
    console.log(`   duplicata_de: ${v.duplicata_de ?? "-"}; conflitos: ${v.conflitos.length}; gabarito: ${v.pergunta_no_gabarito ? `${v.pergunta_no_gabarito.acertos}/${v.pergunta_no_gabarito.total}` : "-"}; aprovados reprovados: ${v.quebra_aprovados.length}; carrosséis aprovados reprovados: ${v.falso_positivo_acervo ? `${v.falso_positivo_acervo.reprovados}/${v.falso_positivo_acervo.total}` : "-"}`);
    saida.push({ id, validacao: v });
  }
  const destino = path.resolve("data/qualidade/r17/validacao-teste.json");
  writeFileSync(destino, JSON.stringify({ gerado_em: new Date().toISOString(), gabarito: caminhoGabarito, modelo: MODELO_AVALIADOR, resultados: saida }, null, 1));
  console.log(`\nGasto de validação na execução: US$ ${gastoR17("prisma:validar").toFixed(3)}; gravado em ${path.relative(process.cwd(), destino)}.`);
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
