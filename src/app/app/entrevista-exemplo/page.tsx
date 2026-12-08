import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { EntrevistaConversa } from "@/components/gravacao/EntrevistaConversa";
import { exemplosLigados } from "@/lib/exemplos";

export const metadata: Metadata = {
  title: "Entrevista em conversa (exemplo) · vozel.ai",
  description: "Uma pergunta por vez, respondida falando ou escrevendo, e o que vira material para os seus posts.",
  robots: { index: false, follow: false },
};

/**
 * A entrevista em conversa com um founder de exemplo, sem conta e sem servidor: para mostrar a tela (demos, auditoria).
 * Na conta, a mesma conversa fica na aba "Sobre você". Em produção, só com EXEMPLOS_ENABLED=1 (senão 404).
 */
export default async function PaginaEntrevistaExemplo() {
  // A variável vale na hora do pedido, não na do build.
  await connection();
  if (!exemplosLigados()) notFound();
  return (
    <main className="min-h-dvh bg-papel text-tinta">
      <header className="border-b border-tinta/10">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center px-4">
          <Link href="/" className="inline-flex min-h-11 items-center font-display text-xl font-semibold tracking-[-0.02em]">
            vozel.ai
          </Link>
        </div>
      </header>
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:pt-10">
        <section aria-labelledby="titulo-entrevista" className="rounded-[2rem] bg-papel-2 px-4 pb-4 pt-6 sm:px-6 sm:pb-6 sm:pt-7">
          <h1 id="titulo-entrevista" className="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl">
            Entrevista da semana
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2 sm:text-base">
            Uma pergunta por vez, e a próxima puxa o fio do que você contou. Responda falando ou escrevendo, e pare quando quiser.
          </p>
          <EntrevistaConversa className="mt-5" exemplo />
        </section>
      </div>
    </main>
  );
}
