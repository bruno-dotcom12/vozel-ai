import Link from "next/link";
import type { ReactNode } from "react";
import { CONTATO, RESPONSAVEL, VIGENCIA } from "@/lib/legal";

const container = "mx-auto w-full max-w-2xl px-5 sm:px-8";

/** Casca das páginas de Termos e Privacidade: mesmo cabeçalho e rodapé da lista de espera, texto em coluna estreita. */
export function PaginaLegal({ titulo, resumo, vigencia = VIGENCIA, children }: { titulo: string; resumo: string; vigencia?: string; children: ReactNode }) {
  return <div className="min-h-screen bg-papel text-tinta">
    <a href="#conteudo" className="sr-only focus:not-sr-only focus:p-4">Pular para o conteúdo</a>
    <header className="border-b border-tinta/[0.06]">
      <div className={`${container} flex h-16 items-center justify-between gap-4`}>
        <Link href="/lista-de-espera" className="inline-flex min-h-11 items-center font-display text-xl font-semibold tracking-tight">vozel.ai</Link>
        <nav aria-label="Documentos" className="flex gap-5 text-sm text-tinta-2">
          <Link href="/termos" className="inline-flex min-h-11 items-center hover:text-tinta">Termos</Link>
          <Link href="/privacidade" className="inline-flex min-h-11 items-center hover:text-tinta">Privacidade</Link>
        </nav>
      </div>
    </header>
    <main id="conteudo" className={`${container} py-10 sm:py-14`}>
      <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.03em] sm:text-4xl">{titulo}</h1>
      <p className="mt-2 text-sm text-tinta-3">Em vigor desde {vigencia}.</p>
      <p className="mt-6 text-lg leading-relaxed text-tinta-2">{resumo}</p>
      <div className="legal mt-10 space-y-8 text-base leading-relaxed text-tinta-2 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-tinta [&_li]:mt-2 [&_strong]:font-semibold [&_strong]:text-tinta [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </main>
    <footer className={`${container} flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-tinta/10 py-6 text-sm text-tinta-3`}>
      <span className="font-display font-semibold text-tinta">vozel.ai</span>
      <span>Dúvidas: <Contato /></span>
    </footer>
  </div>;
}

/** Quem responde pelos dados. Sem preencher em src/lib/legal.ts, aparece "a definir". */
export function Responsavel() {
  return <strong>{RESPONSAVEL || "a definir"}</strong>;
}

export function Contato() {
  return CONTATO
    ? <a href={`mailto:${CONTATO}`} className="underline underline-offset-4 hover:text-tinta">{CONTATO}</a>
    : <span>a definir</span>;
}
