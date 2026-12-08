// Rodada 19: o livro de gasto de todos os terminais (data/qualidade/r19/gasto.json). Teto da rodada inteira US$ 24,
// aviso ao passar de US$ 21 (Bruno, 07/10; era 16 e 13, depois 20 e 17; subiu com a conferência das notas). Cada pedido também traz o teto do terminal, que o script passa em `teto`.
import { execSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Um livro só para todos os worktrees (auditoria da Fase 2, M5): o arquivo da pasta principal do repositório (a dona
 * do .git), não o de cada worktree. Fora de um repositório git, o da pasta atual.
 */
function raizPrincipal(): string {
  try {
    const comum = execSync("git rev-parse --path-format=absolute --git-common-dir", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return path.dirname(comum);
  } catch {
    return process.cwd();
  }
}

export const GASTO_R19 = path.join(raizPrincipal(), "data/qualidade/r19/gasto.json");
export const TETO_RODADA_R19 = 24;
export const AVISO_RODADA_R19 = 23.5;

interface Gasto { tarefa: string; provedor: string; modelo: string; dolares: number; em: string }

const ler = (): Gasto[] => (existsSync(GASTO_R19) ? (JSON.parse(readFileSync(GASTO_R19, "utf8")) as Gasto[]) : []);

/**
 * Auditoria da Fase 2 (M5): dois terminais podem anotar ao mesmo tempo (o texto da Forja e as imagens da Vitral na
 * amostra). A trava é um arquivo criado com exclusividade; ler, somar e gravar acontecem com ela. Trava esquecida por um
 * processo que caiu (mais de 30 s) é tirada.
 */
function comTrava(fazer: () => void) {
  const trava = `${GASTO_R19}.trava`;
  const ate = Date.now() + 10_000;
  for (;;) {
    try {
      closeSync(openSync(trava, "wx"));
      break;
    } catch {
      try {
        if (Date.now() - statSync(trava).mtimeMs > 30_000) unlinkSync(trava);
      } catch {
        // a trava sumiu entre as duas chamadas: tenta de novo
      }
      if (Date.now() > ate) throw new Error(`Livro da R19 travado há mais de 10 s (${trava}).`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    fazer();
  } finally {
    try {
      unlinkSync(trava);
    } catch {
      // já tirada
    }
  }
}

/** O gasto da rodada inteira, ou só das tarefas que começam com `prefixo` (por exemplo "prisma"). */
export const gastoR19 = (prefixo = "") => ler().filter((g) => g.tarefa.startsWith(prefixo)).reduce((s, g) => s + g.dolares, 0);

/** Anota uma chamada paga. `tarefa` começa pelo nome do terminal: "forja:prova:pets", "prisma:juiz:vaga-9". */
export function anotarR19(tarefa: string, provedor: string, modelo: string, dolares: number) {
  comTrava(() => {
    const lista = ler();
    lista.push({ tarefa, provedor, modelo, dolares: +dolares.toFixed(5), em: new Date().toISOString() });
    const tmp = `${GASTO_R19}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(lista, null, 1));
    renameSync(tmp, GASTO_R19);
  });
  const total = gastoR19();
  if (total >= AVISO_RODADA_R19 && total - dolares < AVISO_RODADA_R19) console.error(`[gasto] AVISO: a R19 passou de US$ ${AVISO_RODADA_R19} (US$ ${total.toFixed(2)}).`);
}

/** Para antes de passar do teto do terminal (`prefixo`, `teto`) ou da rodada: `reserva` é o que a próxima etapa deve custar. */
export function conferirTetoR19(prefixo: string, teto: number, reserva = 0) {
  const meu = gastoR19(prefixo);
  if (meu + reserva > teto) throw new Error(`Teto de ${prefixo} (US$ ${teto}): gasto US$ ${meu.toFixed(2)}, a etapa pede US$ ${reserva.toFixed(2)}.`);
  const total = gastoR19();
  if (total + reserva > TETO_RODADA_R19) throw new Error(`Teto da R19 (US$ ${TETO_RODADA_R19}): gasto US$ ${total.toFixed(2)}, a etapa pede US$ ${reserva.toFixed(2)}.`);
}
