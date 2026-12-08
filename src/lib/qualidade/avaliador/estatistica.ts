// Rodada 15C (Fase 2): as contas do teste congelado (data/referencias-bruno/02-regua-do-avaliador.md, seções 1 e 5).
// Wilson para o acerto em pares, bootstrap por peça (os pares que reaproveitam a mesma peça não são independentes) e a
// regressão isotônica que leva a nota do juiz para a escala do Bruno. Puro, com semente.

/** Intervalo de Wilson (95% por padrão) para k acertos em n. Sem dado: [0, 1]. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n <= 0) return [0, 1];
  const p = k / n;
  const den = 1 + (z * z) / n;
  const centro = (p + (z * z) / (2 * n)) / den;
  const meia = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, centro - meia), Math.min(1, centro + meia)];
}

/**
 * Regressão isotônica (crescente), pelo algoritmo de juntar blocos vizinhos que violam a ordem (PAV). Devolve a função
 * ajustada: entre dois pontos, interpola; fora da faixa, o valor da ponta.
 */
export function isotonica(xs: number[], ys: number[]): (x: number) => number {
  const pts = xs.map((x, i) => ({ x, y: ys[i] })).sort((a, b) => a.x - b.x);
  const blocos: { soma: number; n: number; xs: number[] }[] = [];
  for (const p of pts) {
    blocos.push({ soma: p.y, n: 1, xs: [p.x] });
    while (blocos.length > 1 && blocos[blocos.length - 2].soma / blocos[blocos.length - 2].n > blocos[blocos.length - 1].soma / blocos[blocos.length - 1].n) {
      const b = blocos.pop()!;
      const a = blocos[blocos.length - 1];
      a.soma += b.soma;
      a.n += b.n;
      a.xs.push(...b.xs);
    }
  }
  const ajuste = new Map<number, number>();
  for (const b of blocos) for (const x of b.xs) ajuste.set(x, b.soma / b.n);
  const xsU = [...ajuste.keys()].sort((a, b) => a - b);
  return (x: number) => {
    if (!xsU.length) return NaN;
    if (x <= xsU[0]) return ajuste.get(xsU[0])!;
    if (x >= xsU[xsU.length - 1]) return ajuste.get(xsU[xsU.length - 1])!;
    const i = xsU.findIndex((v) => v >= x);
    const [x0, x1] = [xsU[i - 1], xsU[i]];
    const [y0, y1] = [ajuste.get(x0)!, ajuste.get(x1)!];
    return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
}

/** Gerador com semente (mulberry32): o mesmo intervalo a cada execução. */
function aleatorio(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Intervalo por bootstrap de peça: sorteia as peças com reposição e refaz a estatística com os pares em que as duas
 * peças foram sorteadas (repetidos pelo número de vezes de cada uma). Percentis de 2,5% e 97,5% por padrão.
 */
export function bootstrapPorPeca<P extends { a: string; b: string }>(
  pares: P[],
  estatistica: (ps: P[]) => number,
  op: { reamostras?: number; semente?: number; nivel?: number } = {},
): [number, number] {
  const pecas = [...new Set(pares.flatMap((p) => [p.a, p.b]))];
  const rnd = aleatorio(op.semente ?? 1);
  const valores: number[] = [];
  for (let r = 0; r < (op.reamostras ?? 1000); r++) {
    const vezes = new Map<string, number>();
    for (let i = 0; i < pecas.length; i++) {
      const p = pecas[Math.floor(rnd() * pecas.length)];
      vezes.set(p, (vezes.get(p) ?? 0) + 1);
    }
    const amostra: P[] = [];
    for (const p of pares) for (let k = 0; k < (vezes.get(p.a) ?? 0) * (vezes.get(p.b) ?? 0); k++) amostra.push(p);
    if (amostra.length) valores.push(estatistica(amostra));
  }
  if (!valores.length) return [0, 1];
  valores.sort((a, b) => a - b);
  const alfa = (1 - (op.nivel ?? 0.95)) / 2;
  const q = (f: number) => valores[Math.min(valores.length - 1, Math.max(0, Math.round(f * (valores.length - 1))))];
  return [q(alfa), q(1 - alfa)];
}
