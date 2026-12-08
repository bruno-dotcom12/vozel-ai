// Auditoria final (B1, a ponta): a pauta antecipada só entra na conta quando o clique a confirma, no fim da geração, mas
// o painel já abre com os posts prontos. O que grava na pauta da conta nesse intervalo (a personalização de cada post)
// espera a pauta chegar, em vez de dar 404 e se perder. A geração (useGeracao) marca a pauta como chegando e solta quando
// a confirmação termina; quem grava espera, com prazo.

/** Prazo da espera: depois dele, o pedido segue (e a rota responde o que tiver). */
export const PRAZO_PAUTA_NA_CONTA_MS = 120_000;

const chegando = new Map<string, { promessa: Promise<void>; soltar: () => void }>();

/** A pauta ainda não está na conta. Devolve a função que solta quem espera (chamada uma vez, na confirmação). */
export function pautaChegando(id: string): () => void {
  const atual = chegando.get(id);
  if (atual) return atual.soltar;
  let soltar!: () => void;
  const promessa = new Promise<void>((r) => void (soltar = r));
  const item = {
    promessa,
    soltar: () => {
      soltar();
      chegando.delete(id);
    },
  };
  chegando.set(id, item);
  return item.soltar;
}

/** Espera a pauta entrar na conta (sem pauta chegando, na hora). */
export function esperarPautaNaConta(id: string, prazoMs = PRAZO_PAUTA_NA_CONTA_MS): Promise<void> {
  const atual = chegando.get(id);
  if (!atual) return Promise.resolve();
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([atual.promessa, new Promise<void>((r) => void (t = setTimeout(r, prazoMs)))]).finally(() => clearTimeout(t));
}
