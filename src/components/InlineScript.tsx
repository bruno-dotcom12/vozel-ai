"use client";

/**
 * Script inline que roda enquanto o navegador lê o HTML (antes da primeira pintura), como no guia do Next 16
 * ("Preventing flash before hydration"): no servidor sai como text/javascript; no navegador, o React o desenha como
 * text/plain (não roda de novo e não gera o aviso de <script> no console). suppressHydrationWarning cobre a troca do tipo.
 */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
