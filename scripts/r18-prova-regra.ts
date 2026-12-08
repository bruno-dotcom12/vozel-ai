// Rodada 18: cópia de r17-prova-regra.ts que anota no livro da R18 (scripts/r18-gasto.ts), teto das provas US$ 1,20.
// Rodada 17 (Prisma, pedido-fase1-prisma.md, item 3): a prova curta de uma regra aprovada. Escolhe 2 pautas do alcance dela
// no banco fixo (data/qualidade/r17/banco-prova.json), escreve cada uma SEM e COM a regra (o motor da Forja, só texto) e o
// juiz às cegas da R16 lê cada par nas duas ordens (vitória só quando as duas concordam). "liga" quando a versão com a regra
// ganha ou empata nos dois pares; uma derrota reprova. Grava com gravarProva do repositório da Forja. Até US$ 0,45 por prova.
// Regra SÓ do estrategista (decisão do Bruno, 07/10): prova pela cadeia inteira (estrategista e escrita), 1 par e teto de ~US$ 0,70,
// "liga" se não perder; o script percebe sozinho pela regra e usa rodarCadeiaComRegras da Forja.
// o teto do terminal (Prisma, US$ 1,40) e o da rodada (US$ 8) são conferidos antes de cada etapa e cada chamada é anotada no
// livro (scripts/r17-gasto.ts, tarefa "prisma:prova:..."). Só texto: regra de arte ou de imagem não é provada aqui (avise o
// Maestro). A prova real é da Fase 3; sem --rodar, nada é chamado.
//
//   npx tsx --tsconfig tsconfig.json scripts/r17-prova-regra.ts --regra <id ou 8 primeiros> [--sem-banco]   (seco: plano e estimativa)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r17-prova-regra.ts --regra <id> --rodar [--sem-banco] [--completo] [--nao-gravar]
//   --sem-banco              regras em data/regras-motor/regras.json (ou REGRAS_MOTOR_ARQUIVO), livro de custos de IA desligado e as
//                            chaves do banco fora do processo. SEM a flag o script usa o BANCO REAL (lê a regra e grava a prova nele).
//   --regra-json <arquivo>   a regra de um arquivo (regraMotorSchema), sem o repositório
//   --completo               roda os dois pares mesmo depois de uma derrota
//   --nao-gravar             mostra o veredicto sem gravar
//
// O motor e o repositório são da Forja (src/lib/regras-motor/prova-motor.ts e repositorio.ts) e entram em importação tardia:
// sem eles, o seco ainda mostra o plano e o --rodar para com a mensagem do que falta.
import { readFileSync } from "node:fs";
import path from "node:path";
import { anotarR18 as anotarR17, conferirTetoR18 as conferirTetoR17, gastoR18 as gastoR17 } from "./r18-gasto";
import { ligarSemBanco } from "./r17-sem-banco";
import { regraMotorSchema, type Prova, type RegraMotor } from "@/lib/regras-motor/contrato";
import { bancoProvaSchema, escolherPautas, ESTIMATIVA_CADEIA, ESTIMATIVA_MOTOR, exigeImagem, provarRegra, RESERVA_JUIZ_PAR, soDoEstrategista, TETO_PROVA_CADEIA_USD, TETO_PROVA_USD, type PautaDaProva, type RodarMotorComRegras } from "@/lib/regras-motor/prova";

// --sem-banco liga o modo sem banco de verdade, antes de qualquer importação do repositório (ver scripts/r17-sem-banco.ts).
// Sem a flag o script usa o banco real: --regra lê dele e --rodar grava a prova nele.
const SEM_BANCO = process.argv.includes("--sem-banco");
if (SEM_BANCO) ligarSemBanco();

const RAIZ = process.cwd();
const TETO_PRISMA = 1.2; // R18: o teto das provas curtas da rodada (prefixo prisma:prova no livro da R18)
const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);
const tem = (nome: string) => process.argv.includes(nome);

interface ProvaMotor {
  rodarMotorComRegras: RodarMotorComRegras;
  custoEstimadoDaProva?: (pauta: PautaDaProva, regras: readonly RegraMotor[]) => number;
  /** A cadeia inteira (estrategista e escrita), para a regra só do estrategista. */
  rodarCadeiaComRegras?: RodarMotorComRegras;
  custoEstimadoDaCadeia?: (pauta: PautaDaProva, regras: readonly RegraMotor[]) => number;
}
interface Repositorio {
  listarRegras: (estado?: RegraMotor["estado"]) => Promise<RegraMotor[]>;
  gravarProva: (id: string, prova: Prova) => Promise<unknown>;
}

/** Importação tardia das peças da Forja: o caminho é montado em tempo de execução, então o tsc não exige que existam. */
async function daForja<T>(arquivo: string): Promise<T> {
  const caminho = `@/lib/regras-motor/${arquivo}`;
  try {
    return (await import(/* @vite-ignore */ caminho)) as T;
  } catch (erro) {
    throw new Error(`Falta src/lib/regras-motor/${arquivo}.ts (é da Forja; chega no merge da Fase 1): ${erro instanceof Error ? erro.message : "erro"}`);
  }
}

async function carregarRegra(): Promise<RegraMotor> {
  const arquivo = arg("--regra-json");
  if (arquivo) return regraMotorSchema.parse(JSON.parse(readFileSync(path.resolve(arquivo), "utf8")));
  const id = arg("--regra");
  if (!id) throw new Error("Diga a regra: --regra <id ou 8 primeiros> (ou --regra-json <arquivo>).");
  const repo = await daForja<Repositorio>("repositorio");
  const todas = await repo.listarRegras();
  const achadas = todas.filter((r) => r.id === id || r.id.startsWith(id));
  if (achadas.length !== 1) throw new Error(achadas.length ? `"${id}" serve para ${achadas.length} regras; use mais caracteres.` : `Nenhuma regra com o id "${id}".`);
  return achadas[0];
}

async function main() {
  const regra = await carregarRegra();
  const banco = bancoProvaSchema.parse(JSON.parse(readFileSync(path.resolve(arg("--banco") ?? "data/qualidade/r17/banco-prova.json"), "utf8")));
  const cadeia = soDoEstrategista(regra);
  const pautas = escolherPautas(regra, banco.pautas, cadeia ? 1 : 2);
  const tetoDaProva = cadeia ? TETO_PROVA_CADEIA_USD : TETO_PROVA_USD;
  const rodar = tem("--rodar");

  if (SEM_BANCO) console.log("Sem banco: regras no arquivo local, livro de custos de IA desligado, chaves do banco fora do processo.");
  console.log(`Regra ${regra.id.slice(0, 8)} (${regra.estado}): "${regra.principio}"`);
  console.log(`Alcance: ${regra.alcance.etapas.join(", ")}; formatos: ${regra.alcance.formatos.join(", ") || "todos"}.`);
  if (exigeImagem(regra)) {
    console.log("Esta regra mexe na arte ou na imagem: a prova curta só compara texto. Avise o Maestro (a prova com imagem custa mais). Nada foi chamado.");
    process.exitCode = 2;
    return;
  }
  if (cadeia) console.log("Regra só do estrategista: prova pela cadeia inteira (estrategista e escrita), 1 par, liga se não perder.");
  console.log(`Pautas da prova: ${pautas.map((p) => `${p.id} (${p.formato}${p.fio ? ", fio" : ""})`).join(" e ") || "nenhuma"}.`);
  const motor = await dentroOuNada(() => daForja<ProvaMotor>("prova-motor"));
  const estimar = cadeia ? (motor?.custoEstimadoDaCadeia ?? (() => ESTIMATIVA_CADEIA)) : (motor?.custoEstimadoDaProva ?? (() => ESTIMATIVA_MOTOR));
  const comRegra: RegraMotor[] = [{ ...regra, estado: "ligada" }];
  const estimativa = pautas.reduce((s, p) => s + estimar(p, []) + estimar(p, comRegra) + RESERVA_JUIZ_PAR, 0);
  console.log(`Estimativa: US$ ${estimativa.toFixed(2)} (teto da prova US$ ${tetoDaProva}; Prisma já gastou US$ ${gastoR17("prisma:prova").toFixed(2)} de ${TETO_PRISMA}; rodada US$ ${gastoR17().toFixed(2)}).`);
  if (!rodar) {
    console.log(`Seco: nenhuma chamada paga.${motor ? "" : " (O motor da Forja ainda não está aqui: a estimativa usa o padrão.)"} Para rodar: --rodar.`);
    return;
  }
  if (!motor) throw new Error("Falta src/lib/regras-motor/prova-motor.ts (é da Forja): sem ele não há como escrever a pauta com e sem a regra.");
  if (cadeia && !motor.rodarCadeiaComRegras) throw new Error("Falta rodarCadeiaComRegras em src/lib/regras-motor/prova-motor.ts (é da Forja): a regra é só do estrategista e se prova pela cadeia inteira.");

  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const { MODELO_SONNET } = await import("@/lib/llm");
  const r = await provarRegra(
    regra,
    banco.pautas,
    {
      motor: motor.rodarMotorComRegras,
      custoEstimado: motor.custoEstimadoDaProva,
      cadeia: motor.rodarCadeiaComRegras,
      custoEstimadoCadeia: motor.custoEstimadoDaCadeia,
      conferirTeto: (reserva) => conferirTetoR17("prisma:prova", TETO_PRISMA, reserva),
      aoGastar: (rotulo, usd) => anotarR17(`prisma:${rotulo}`, "anthropic", rotulo.includes(":juiz:") ? MODELO_AVALIADOR : rotulo.includes(":cadeia-") ? "cadeia (estrategista Opus e escrita Sonnet)" : MODELO_SONNET, usd),
    },
    { parar_na_derrota: !tem("--completo") },
  );
  if (r.status === "nao_provada") {
    console.error(`Não provada (nada foi gravado): ${r.motivo}`);
    process.exitCode = 2;
    return;
  }
  for (const p of r.prova.pares) console.log(`- ${p.pauta} (${p.formato}): ${p.vencedor}${p.certeza ? `, certeza ${p.certeza}` : ""}\n  ${p.porque}`);
  console.log(`Resultado: ${r.prova.resultado === "liga" ? "LIGA (a versão com a regra ganhou ou empatou em todos os pares)" : "REPROVA (a versão sem a regra ganhou um par)"}. Custo US$ ${r.prova.custo_usd.toFixed(3)}.`);
  if (tem("--nao-gravar")) {
    console.log("Não gravei (--nao-gravar).");
    return;
  }
  const repo = await daForja<Repositorio>("repositorio");
  await repo.gravarProva(regra.id, r.prova);
  console.log(`Gravado no estado ${r.prova.resultado === "liga" ? "ligada" : "reprovada_na_prova"}${SEM_BANCO ? " (arquivo local, sem banco)" : " (banco real)"}.`);
}

/** Tenta uma peça da Forja; se ela ainda não existe, devolve null (o seco segue sem ela). */
async function dentroOuNada<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch {
    return null;
  }
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
