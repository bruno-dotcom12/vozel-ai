// Um pedido por vez para a mesma leitura: quem pede de novo enquanto o primeiro ainda está no ar recebe a mesma
// promessa. Corta as chamadas em dobro de quando o painel monta duas vezes (modo estrito do React, remontagem) sem
// guardar resposta velha: terminou, a próxima leitura vai ao servidor.
const noAr = new Map<string, Promise<unknown>>();

export function emVoo<T>(chave: string, pedir: () => Promise<T>): Promise<T> {
  const atual = noAr.get(chave) as Promise<T> | undefined;
  if (atual) return atual;
  const p = pedir().finally(() => {
    if (noAr.get(chave) === p) noAr.delete(chave);
  });
  noAr.set(chave, p);
  return p;
}
