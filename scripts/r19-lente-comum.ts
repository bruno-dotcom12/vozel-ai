// Rodada 19, Lente: o que as bancas do Haiku 5.5 têm em comum (chaves, teto, livro de gasto, braços de modelo, medição).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR19, conferirTetoR19 } from "./r19-gasto";

export const RAIZ = process.cwd();
export const PASTA = path.join(RAIZ, "data/qualidade/r19/lente");
/** Onda 1: US$ 2,30 (gasto 1,73); Onda 2: mais US$ 0,80 em cima disso, e US$ 0,25 a mais autorizados pelo Maestro (07/10) para fechar a banca de 8 pautas. */
export const TETO_ETAPA = 2.81;
export const PREFIXO_LENTE = "lente";

/** Lê só as chaves pedidas do .env.local (o da worktree ou o da pasta principal). Nunca imprime. */
export function carregarChaves(nomes: string[]) {
  const arq = [path.join(RAIZ, ".env.local"), path.join(RAIZ, "../social.Ai-1/.env.local")].find(existsSync);
  if (!arq) throw new Error("Falta o .env.local.");
  for (const l of readFileSync(arq, "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && nomes.includes(m[1]) && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  for (const n of nomes) if (!process.env[n]) throw new Error(`Falta ${n} no .env.local.`);
}

export const escrever = (nome: string, dados: unknown) => {
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(path.join(PASTA, nome), JSON.stringify(dados, null, 1));
};
export const lerSeExiste = <T>(nome: string, vazio: T): T => (existsSync(path.join(PASTA, nome)) ? (JSON.parse(readFileSync(path.join(PASTA, nome), "utf8")) as T) : vazio);

/** Para antes de passar do teto da etapa (US$ 2,30) ou da rodada; `reserva` é o que a próxima chamada deve custar. */
export const conferirTeto = (reserva: number) => conferirTetoR19(PREFIXO_LENTE, TETO_ETAPA, reserva);
export const gastar = (tarefa: string, modelo: string, dolares: number) => anotarR19(`${PREFIXO_LENTE}:haiku:${tarefa}`, "anthropic", modelo, dolares);

/** Os braços de modelo e esforço (as opções que o cliente real recebe). `sem`: raciocínio desligado; `pensa`: adaptativo. */
export interface Braco { id: string; nome: string; modelo: string; op: { esforco?: "low" | "medium" | "high"; semPensar?: boolean; pensar?: boolean } }
export const BRACOS: Record<string, Braco> = {
  h45: { id: "h45", nome: "Haiku 4.5 (hoje nas rápidas)", modelo: "claude-haiku-4-5", op: {} },
  "h55-sem": { id: "h55-sem", nome: "Haiku 5.5, esforço low, sem raciocínio", modelo: "claude-haiku-5-5", op: { esforco: "low", semPensar: true } },
  "h55-low": { id: "h55-low", nome: "Haiku 5.5, esforço low, raciocínio adaptativo", modelo: "claude-haiku-5-5", op: { esforco: "low", pensar: true } },
  "h55-med": { id: "h55-med", nome: "Haiku 5.5, esforço medium, raciocínio adaptativo", modelo: "claude-haiku-5-5", op: { esforco: "medium", pensar: true } },
  s55: { id: "s55", nome: "Sonnet 5.5 (hoje nos juízes)", modelo: "claude-sonnet-5-5", op: {} },
};

/** As opções que o cliente real recebe para um braço (a escrita com prefixo também obedece: sem raciocínio, ou adaptativo). */
export const opcoes = (b: Braco, maxTokens = 8000, timeoutMs = 120_000) => ({
  timeoutMs,
  maxTokens,
  ...b.op,
  pensarNaEscrita: b.op.semPensar ? (false as const) : b.op.pensar ? ("adaptativo" as const) : undefined,
});

export const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);
export const bracosDe = (padrao: string) => (arg("--bracos") ?? padrao).split(",").map((id) => {
  const b = BRACOS[id];
  if (!b) throw new Error(`Braço desconhecido: ${id}`);
  return b;
});
export const mediana = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);

/**
 * Roda `fn` e devolve o custo exato (sem o arredondamento de 4 casas do medirCusto, que come as chamadas de US$ 0,0004) e o
 * tempo, lendo as linhas "[ia]" que o cliente escreve. As linhas continuam indo para o log.
 */
export async function medir<T>(fn: () => Promise<T>): Promise<{ valor: T; dolares: number; ms: number }> {
  const { custoDoLog } = await import("@/lib/llm/custo");
  const linhas: string[] = [];
  const original = console.info;
  console.info = (...a: unknown[]) => {
    if (typeof a[0] === "string" && a[0].startsWith("[ia]")) linhas.push(a[0]);
    original(...a);
  };
  const t0 = Date.now();
  try {
    const valor = await fn();
    return { valor, dolares: custoDoLog(linhas.join("\n")).total, ms: Date.now() - t0 };
  } catch (e) {
    Object.assign(e as object, { dolares: custoDoLog(linhas.join("\n")).total });
    throw e;
  } finally {
    console.info = original;
  }
}

