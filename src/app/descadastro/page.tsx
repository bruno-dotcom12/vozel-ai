import type { Metadata } from "next";
import Link from "next/link";
import { NOME_AVISO, tipoDoToken } from "@/lib/alertas/tipos";
import { ConfirmarDescadastro } from "./ConfirmarDescadastro";

export const metadata: Metadata = {
  title: "Parar de receber e-mails · vozel.ai",
  robots: { index: false, follow: false },
};

/**
 * Link "Parar de receber" do e-mail de domingo. O clique no e-mail já é a confirmação: a página descadastra ao abrir
 * (pelo navegador, para os leitores de e-mail que abrem links sozinhos não descadastrarem ninguém).
 */
export default async function Descadastro({ searchParams }: { searchParams: Promise<{ [chave: string]: string | string[] | undefined }> }) {
  const t = (await searchParams).t;
  const token = typeof t === "string" && t.length <= 512 ? t : "";
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-tinta/[0.06]">
        <div className="mx-auto flex h-16 w-full max-w-2xl items-center px-4 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center font-display text-xl font-semibold tracking-[-0.02em]">
            vozel.ai
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 sm:px-6 sm:py-24">
        <ConfirmarDescadastro token={token} nome={(() => { const t = tipoDoToken(token); return t ? NOME_AVISO[t] : "a pauta de domingo"; })()} />
      </main>
    </div>
  );
}
