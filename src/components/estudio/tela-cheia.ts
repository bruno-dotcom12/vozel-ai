"use client";

import { useEffect, type RefObject } from "react";

/**
 * Tela cheia de verdade para quem navega pelo teclado ou leitor de tela: enquanto a tela (um portal no body) está
 * aberta, o resto da página fica `inert` (o Tab não sai dela e o leitor não lê o que está atrás). Ao fechar, só
 * perde o `inert` o que esta tela marcou.
 */
export function useFocoPreso(raiz: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const marcados: Element[] = [];
    for (const irmao of Array.from(document.body.children)) {
      if (irmao === el || irmao.contains(el) || irmao.hasAttribute("inert") || irmao.tagName === "SCRIPT" || irmao.tagName === "STYLE") continue;
      irmao.setAttribute("inert", "");
      marcados.push(irmao);
    }
    return () => marcados.forEach((m) => m.removeAttribute("inert"));
  }, [raiz]);
}

/** O foco está num controle que usa Espaço e setas por conta própria (botão, link, campo). */
export function focoEmControle(alvo: EventTarget | null): boolean {
  return alvo instanceof Element && !!alvo.closest("button, a[href], input, textarea, select, [contenteditable='true'], [role='radio'], [role='slider']");
}
