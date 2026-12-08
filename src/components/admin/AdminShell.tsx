import Link from "next/link";
import type { ReactNode } from "react";
import { PortaoAdmin } from "./PortaoAdmin";

export function AdminShell({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-tinta/15 bg-papel">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-3">
          <Link href="/" className="inline-flex min-h-11 shrink-0 items-center font-serif text-2xl italic leading-none">
            vozel<span className="text-pauta">.</span>ai
          </Link>
          {/* No celular, uma linha que rola de lado: com 44 px por link, quebrar em várias linhas deixava o cabeçalho fixo alto. */}
          <nav className="retranca -mx-4 flex gap-x-4 overflow-x-auto whitespace-nowrap px-4 text-tinta-3 sm:mx-0 sm:flex-wrap sm:justify-end sm:overflow-visible sm:px-0">
            <Link href="/admin/virais" className="inline-flex min-h-11 items-center hover:text-pauta">Virais</Link>
            <Link href="/admin/radar" className="inline-flex min-h-11 items-center hover:text-pauta">Radar</Link>
            <Link href="/admin/entrevistas" className="inline-flex min-h-11 items-center hover:text-pauta">Entrevistas</Link>
            <Link href="/admin/lista-de-espera" className="inline-flex min-h-11 items-center hover:text-pauta">Lista de espera</Link>
            <Link href="/admin/aprendizado" className="inline-flex min-h-11 items-center hover:text-pauta">Aprendizado</Link>
            <Link href="/admin/custos" className="inline-flex min-h-11 items-center hover:text-pauta">Custos</Link>
            <Link href="/admin/notas" className="inline-flex min-h-11 items-center hover:text-pauta">Notas</Link>
            <Link href="/admin/regras" className="inline-flex min-h-11 items-center hover:text-pauta">Regras</Link>
            <Link href="/admin/convites" className="inline-flex min-h-11 items-center hover:text-pauta">Convites</Link>
            <Link href="/admin/creditos" className="inline-flex min-h-11 items-center hover:text-pauta">Créditos</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-8">
        <PortaoAdmin>
          <p className="retranca text-pauta">Área interna do time</p>
          <h1 className="mt-2 font-serif text-4xl leading-tight sm:text-5xl">{titulo}</h1>
          <p className="mt-2 max-w-2xl text-tinta-2">{subtitulo}</p>
          <div className="mt-8">{children}</div>
        </PortaoAdmin>
      </main>
    </div>
  );
}

/** Em produção sem Supabase, o que for salvo some a cada deploy. Deixa isso visível para o time. */
export function AvisoTemporario({ armazenamento }: { armazenamento: string }) {
  if (armazenamento !== "local") return null;
  return (
    <p className="mt-4 border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">
      Sem Supabase configurado: em produção, o que for salvo aqui é temporário e some a cada deploy. Localmente vai para os arquivos do
      repositório. Veja DEPLOY.md para ligar o Supabase.
    </p>
  );
}
