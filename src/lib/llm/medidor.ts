// Medidor das chamadas de IA. Cada linha de uso ("[ia] ..." e "[imagem] ...") passa por aqui (registrarLinhaIa):
// 1. vai para o log, como sempre;
// 2. soma na execução medida (medirCusto), para a pauta de domingo e a capa registrarem quanto custaram;
// 3. vai para o livro de custos (custos_ia), com a conta e a ação da requisição (marcarCusto na rota, comTarefa
//    para rotular um trecho).
import { AsyncLocalStorage } from "node:async_hooks";
import { custoDoLog } from "./custo";
import { registrarNoLivro, type ContextoCusto } from "./livro";

export type { ContextoCusto } from "./livro";

const medidor = new AsyncLocalStorage<string[]>();
const contexto = new AsyncLocalStorage<ContextoCusto>();

/** Chamado a cada linha de uso da IA: guarda na execução medida, se houver uma, e grava no livro de custos. */
export function anotarUso(linha: string): void {
  medidor.getStore()?.push(linha);
  registrarNoLivro(linha, contexto.getStore());
}

/** Escreve a linha de uso no log e a registra (medidor e livro de custos). */
export function registrarLinhaIa(linha: string): void {
  console.info(linha);
  anotarUso(linha);
}

/**
 * Conta e rota da requisição para o livro de custos, dali em diante (tudo o que a rota chamar, inclusive o que roda
 * depois da resposta). Chame no corpo da rota, logo depois de saber a conta: dentro de uma função chamada com await
 * não vale para quem chamou.
 */
export function marcarCusto(dados: ContextoCusto): void {
  contexto.enterWith({ ...contexto.getStore(), ...dados });
}

/** Roda `fn` com a conta (e a rota, se vier) no livro de custos: o cron e o retorno do VPS, que não têm sessão. */
export function comContaDoCusto<T>(dados: ContextoCusto, fn: () => Promise<T>): Promise<T> {
  return contexto.run({ ...contexto.getStore(), ...dados }, fn);
}

/** Rotula as chamadas de IA de `fn` com uma ação (memoria, capa, gancho...), por cima da ação da rota. */
export function comTarefa<T>(tarefa: string, fn: () => Promise<T>): Promise<T> {
  return contexto.run({ ...contexto.getStore(), tarefa }, fn);
}

export const contextoDoCusto = (): ContextoCusto | undefined => contexto.getStore();

/**
 * Roda `fn` somando o custo das chamadas de IA feitas dentro dela (US$, estimado pelos preços do custo.ts). Medição
 * dentro de outra (o editor final dentro da pauta) também soma na de fora.
 */
export async function medirCusto<T>(fn: () => Promise<T>): Promise<{ valor: T; dolares: number }> {
  const fora = medidor.getStore();
  const linhas: string[] = [];
  const valor = await medidor.run(linhas, fn).finally(() => fora?.push(...linhas));
  return { valor, dolares: Math.round(custoDoLog(linhas.join("\n")).total * 10000) / 10000 };
}
