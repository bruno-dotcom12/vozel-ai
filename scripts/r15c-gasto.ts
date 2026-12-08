// Rodada 15C (Fase 2): o livro de gasto da Prisma (data/qualidade/r15b/gasto.json, o mesmo da 15B e da 15C) e o teto
// dela nesta fase (US$ 5, aviso ao passar de US$ 4).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const GASTO = path.join(process.cwd(), "data/qualidade/r15b/gasto.json");
export const TAREFA_R15C = "avaliador-prisma-r15c";
export const TETO_R15C = 5;
export const AVISO_R15C = 4;

interface Gasto { tarefa: string; provedor: string; modelo: string; dolares: number; em: string }

const ler = (): Gasto[] => (existsSync(GASTO) ? (JSON.parse(readFileSync(GASTO, "utf8")) as Gasto[]) : []);

export const gastoR15c = () => ler().filter((g) => g.tarefa.startsWith(TAREFA_R15C)).reduce((s, g) => s + g.dolares, 0);

export function anotarR15c(rotulo: string, modelo: string, dolares: number) {
  const lista = ler();
  lista.push({ tarefa: `${TAREFA_R15C}:${rotulo}`, provedor: "anthropic", modelo, dolares: +dolares.toFixed(5), em: new Date().toISOString() });
  writeFileSync(GASTO, JSON.stringify(lista, null, 1));
  const total = gastoR15c();
  if (total >= AVISO_R15C && total - dolares < AVISO_R15C) console.error(`[gasto] AVISO: a Prisma passou de US$ ${AVISO_R15C} na Fase 2 (US$ ${total.toFixed(2)}).`);
}

/** Para antes de passar do teto: `reserva` é o que a próxima etapa deve custar. */
export function conferirTeto(reserva = 0) {
  const total = gastoR15c();
  if (total + reserva > TETO_R15C) throw new Error(`Teto da Prisma na Fase 2 (US$ ${TETO_R15C}): gasto US$ ${total.toFixed(2)}, a etapa pede US$ ${reserva.toFixed(2)}.`);
}
