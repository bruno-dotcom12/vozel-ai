// Rodada 10, B2: o pedido curto do kit de prova na tela. O motor põe `pedido_kit` no post (src/lib/motor/contrato.ts)
// e o mesmo texto na revisão, como sugestão. Aqui: reconhecer o item, somar os pedidos da semana para Suas fotos e
// levar o founder do cartão até o envio, já com o pedido. Puro, sem React.
import type { PedidoKit } from "@/lib/motor/contrato";

/** Âncora do envio de fotos em Suas fotos. */
export const ANCORA_ENVIO_FOTOS = "fotos-envio";
/** Âncora da pergunta "É você?" (foto do Instagram esperando confirmação) em Suas fotos. */
export const ANCORA_PERGUNTA_FOTO = "confirmar-foto-instagram";

/** Texto antigo do motor (antes do pedido_kit): "Mande 3 fotos e 1 número desta semana...". */
const KIT_ANTIGO = /^(para [^:]{3,80}:\s*)?mande \d+ fotos?\b/i;

/** O item de revisão é o pedido do kit? Pelo pedido do post ou, em pauta antiga, pelo jeito do texto. */
export function ehItemDeKit(texto: string, pedido?: PedidoKit | null): boolean {
  const t = texto.trim();
  return (!!pedido && t === pedido.texto.trim()) || KIT_ANTIGO.test(t);
}

/** O pedido de um item do kit: o do post, ou (pauta antiga) o montado pelo texto ("Mande 3 fotos e 1 número..."). */
export function pedidoDoItem(texto: string, pedido?: PedidoKit | null): PedidoKit {
  if (pedido && texto.trim() === pedido.texto.trim()) return pedido;
  const t = texto.trim();
  return { fotos: Number(t.match(/mande (\d+) fotos?/i)?.[1] ?? 3), numero: /\bn[úu]mero\b/i.test(t), para: "a próxima pauta", texto: t };
}

/** Os pedidos da pauta, um por texto, na ordem dos posts. */
export function pedidosDaPauta(posts: { pedido_kit?: PedidoKit | null }[]): PedidoKit[] {
  const vistos = new Set<string>();
  const out: PedidoKit[] = [];
  for (const p of posts) {
    const k = p.pedido_kit;
    if (!k || !k.texto || vistos.has(k.texto)) continue;
    vistos.add(k.texto);
    out.push(k);
  }
  return out;
}

const fotos = (n: number) => `${n} ${n === 1 ? "foto" : "fotos"}`;
const quanto = (n: number, numero: boolean) => `${fotos(n)}${numero ? " e 1 número" : ""}`;

/** "Esta semana ajuda: 5 fotos e 1 número", com uma linha por pedido. Sem pedido, null. */
export function resumoDoKit(pedidos: PedidoKit[]): { titulo: string; linhas: string[] } | null {
  if (!pedidos.length) return null;
  const total = pedidos.reduce((s, p) => s + Math.max(0, p.fotos), 0);
  const numero = pedidos.some((p) => p.numero);
  return {
    titulo: `Esta semana ajuda: ${quanto(total, numero)}`,
    linhas: pedidos.map((p) => `${quanto(p.fotos, p.numero)} para ${p.para}`),
  };
}

// O clique é no cartão e Suas fotos só monta depois que a aba troca: o pedido fica guardado aqui (uma loja pequena
// para o useSyncExternalStore) até as fotos chegarem, e a tela que abrir depois também o vê.
let atual: PedidoKit | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

export function assinarPedidoKit(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}
export const lerPedidoKit = () => atual;
export function limparPedidoKit() {
  if (!atual) return;
  atual = null;
  avisar();
}

/** "Mandar fotos": guarda o pedido para Suas fotos e leva até o envio. */
export function pedirFotosDoKit(pedido: PedidoKit, irPara: (ancora: string) => void) {
  atual = pedido;
  avisar();
  irPara(ANCORA_ENVIO_FOTOS);
}

/** O pedido que o botão leva quando a semana tem mais de um: o total, com o título do resumo como texto. */
export function pedidoDaSemana(pedidos: PedidoKit[]): PedidoKit | null {
  if (pedidos.length <= 1) return pedidos[0] ?? null;
  const r = resumoDoKit(pedidos)!;
  return { fotos: pedidos.reduce((s, p) => s + Math.max(0, p.fotos), 0), numero: pedidos.some((p) => p.numero), para: "esta semana", texto: r.titulo };
}

/** Na mesma aba (a entrevista fica acima de Suas fotos): rola até o envio e põe o foco no campo de fotos. */
export function rolarAteEnvio(ancora: string) {
  const alvo = document.getElementById(ancora);
  if (!alvo) return;
  const suave = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  alvo.scrollIntoView?.({ behavior: suave ? "smooth" : "auto", block: "center" });
  alvo.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
}
