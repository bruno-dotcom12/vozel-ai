// Quais quadros do Reels o Claude recebe (braço Claude do teste, Rodada 7, 5b). O Claude não vê vídeo: recebe a capa e
// quadros soltos, então a escolha decide o que ele consegue medir. Três fontes, nesta prioridade:
// 1. o gancho: um quadro a cada meio segundo nos 3 primeiros segundos (texto na tela e legenda da fala);
// 2. logo depois de cada troca de plano detectada (ritmo de cortes e o que muda);
// 3. um quadro a intervalos regulares, para não deixar buraco em plano longo (virada, legenda).
// Acima do teto, fica o gancho inteiro e o resto é amostrado por igual ao longo do vídeo.

export const GANCHO_MS = 3000;
export const PASSO_GANCHO_MS = 500;
/** Depois do corte, para pegar o plano novo e não a transição. */
export const DEPOIS_DO_CORTE_MS = 200;
export const PASSO_REGULAR_MS = 3000;
/** Dois quadros mais perto que isso contam como o mesmo. */
export const DISTANCIA_MIN_MS = 600;
export const MAX_QUADROS_PADRAO = 28;

export function planoDeQuadros(duracaoMs: number, cortesMs: number[], op: { max?: number; passoRegularMs?: number } = {}): number[] {
  const max = Math.max(8, op.max ?? MAX_QUADROS_PADRAO);
  const fim = Math.max(0, duracaoMs - 250);
  const dentro = (t: number) => Math.min(Math.max(0, Math.round(t)), fim);
  const gancho: number[] = [];
  for (let t = 0; t <= Math.min(GANCHO_MS, fim); t += PASSO_GANCHO_MS) gancho.push(dentro(t));

  const resto: number[] = [];
  const perto = (t: number, lista: number[]) => lista.some((x) => Math.abs(x - t) < DISTANCIA_MIN_MS);
  const candidatos = [
    ...cortesMs.map((c) => c + DEPOIS_DO_CORTE_MS),
    ...Array.from({ length: Math.floor(duracaoMs / (op.passoRegularMs ?? PASSO_REGULAR_MS)) + 1 }, (_, i) => i * (op.passoRegularMs ?? PASSO_REGULAR_MS)),
    fim,
  ]
    .map(dentro)
    .filter((t) => t > GANCHO_MS + DISTANCIA_MIN_MS / 2)
    .sort((a, b) => a - b);
  for (const t of candidatos) if (!perto(t, resto)) resto.push(t);

  const vagas = Math.max(0, max - gancho.length);
  const escolhidos = resto.length <= vagas ? resto : amostrar(resto, vagas);
  return [...new Set([...gancho, ...escolhidos])].sort((a, b) => a - b);
}

/** `n` itens espalhados por igual, sempre com o primeiro e o último. */
export function amostrar<T>(lista: T[], n: number): T[] {
  if (n <= 0) return [];
  if (lista.length <= n) return [...lista];
  if (n === 1) return [lista[0]];
  return Array.from({ length: n }, (_, i) => lista[Math.round((i * (lista.length - 1)) / (n - 1))]);
}

/** Transcrição em linhas "[ini-fim] texto" de ~3 s, para o braço Claude com fala. */
export function transcricaoComTempos(palavras: { texto: string; ini_ms: number; fim_ms: number }[], blocoMs = 3000): string {
  const linhas: string[] = [];
  let atual: typeof palavras = [];
  const fechar = () => {
    if (!atual.length) return;
    linhas.push(`[${(atual[0].ini_ms / 1000).toFixed(1)}-${(atual[atual.length - 1].fim_ms / 1000).toFixed(1)}] ${atual.map((p) => p.texto.trim()).join(" ")}`);
    atual = [];
  };
  for (const p of palavras) {
    if (atual.length && p.ini_ms - atual[0].ini_ms >= blocoMs) fechar();
    atual.push(p);
  }
  fechar();
  return linhas.join("\n");
}
