/**
 * Histórico do editor (desfazer e refazer). Cada mudança registra o estado inteiro da cena: a cena é pequena
 * (até 10 lâminas de 40 camadas) e assim desfazer nunca erra.
 * `grupo` junta mudanças seguidas do mesmo tipo num passo só (digitar um tamanho, clicar várias vezes em "+",
 * mover com as setas): o desfazer volta o grupo inteiro.
 */
export interface Historico<T> {
  passado: T[];
  presente: T;
  futuro: T[];
  grupo: string | null;
}

export const LIMITE_HISTORICO = 100;

export function criarHistorico<T>(inicial: T): Historico<T> {
  return { passado: [], presente: inicial, futuro: [], grupo: null };
}

export function registrar<T>(h: Historico<T>, novo: T, grupo: string | null = null): Historico<T> {
  if (novo === h.presente) return h;
  // Mesmo grupo do passo anterior: troca o presente sem abrir outro passo.
  if (grupo && grupo === h.grupo) return { ...h, presente: novo, futuro: [] };
  return { passado: [...h.passado, h.presente].slice(-LIMITE_HISTORICO), presente: novo, futuro: [], grupo };
}

export function desfazer<T>(h: Historico<T>): Historico<T> {
  if (!h.passado.length) return h;
  const anterior = h.passado[h.passado.length - 1];
  return { passado: h.passado.slice(0, -1), presente: anterior, futuro: [h.presente, ...h.futuro], grupo: null };
}

export function refazer<T>(h: Historico<T>): Historico<T> {
  if (!h.futuro.length) return h;
  const [proximo, ...resto] = h.futuro;
  return { passado: [...h.passado, h.presente].slice(-LIMITE_HISTORICO), presente: proximo, futuro: resto, grupo: null };
}

/** Fecha o grupo aberto: a próxima mudança abre um passo novo mesmo que seja do mesmo tipo. */
export function fecharGrupo<T>(h: Historico<T>): Historico<T> {
  return h.grupo ? { ...h, grupo: null } : h;
}
