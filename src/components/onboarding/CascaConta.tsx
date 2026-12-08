import Link from "next/link";
import type { ReactNode } from "react";

/** Moldura das páginas da conta (/entrar e /auth/nova-senha): o mesmo topo do app, conteúdo estreito, celular primeiro. */
export function CascaConta({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-tinta/10 bg-papel">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/lista-de-espera" className="inline-flex min-h-11 shrink-0 items-center font-display text-xl font-semibold tracking-[-0.02em]">
            vozel.ai
          </Link>
        </div>
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-md px-4 py-10 sm:px-6 sm:py-16">
        {children}
      </main>
    </div>
  );
}
