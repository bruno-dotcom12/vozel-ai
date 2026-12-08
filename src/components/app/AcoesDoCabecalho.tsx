"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { SaldoCreditos } from "@/components/creditos/Creditos";

const LINK_OUTRO =
  "inline-flex h-11 shrink-0 items-center rounded-full border border-tinta/15 bg-white px-4 text-sm font-medium transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * O lado direito do cabeçalho: saldo de créditos, Sair e "Recomeçar" (ou "Outro site"). Do sm para cima, na linha. No
 * celular, num menu (auditoria da noite, B3: com o saldo e o Recomeçar, o cabeçalho passava de 390 px e cortava).
 * `compacto` (painel aberto, com as abas no cabeçalho): o saldo fica na linha e Sair e Recomeçar vão para o menu em
 * qualquer largura; o cabeçalho mora num max-w-6xl e, com as abas, não cabe mais nada (reauditoria: em 1280 px o selo
 * virava "s.." e as abas quebravam).
 */
export function AcoesDoCabecalho({
  dentro,
  email,
  onSair,
  outro,
  compacto = false,
}: {
  /** Conta ligada e a pessoa dentro (mostra saldo e Sair). */
  dentro: boolean;
  email?: string | null;
  onSair: () => void;
  /** "Recomeçar" ou "Outro site", quando há uma pauta aberta. */
  outro: { href: string; rotulo: string } | null;
  compacto?: boolean;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);

  // Fecha com Esc (devolvendo o foco ao botão) e com um toque fora.
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAberto(false);
      botao.current?.focus();
    };
    const toque = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!painel.current?.contains(alvo) && !botao.current?.contains(alvo)) setAberto(false);
    };
    document.addEventListener("keydown", tecla);
    document.addEventListener("mousedown", toque);
    return () => {
      document.removeEventListener("keydown", tecla);
      document.removeEventListener("mousedown", toque);
    };
  }, [aberto]);

  if (!dentro && !outro) return null;

  const sair = (
    <button
      type="button"
      onClick={() => {
        setAberto(false);
        onSair();
      }}
      title={email ? `Sair da conta ${email}` : undefined}
      className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-tinta-3 underline decoration-tinta/20 underline-offset-4 transition-colors hover:text-tinta hover:decoration-tinta"
    >
      {/* O nome acessível começa pelo que está escrito ("Sair"), para o comando de voz achar o botão. */}
      Sair
      {email && <span className="sr-only"> (conectado como {email})</span>}
    </button>
  );

  return (
    <>
      <div data-acoes-linha className="hidden items-center gap-3 sm:flex sm:gap-4">
        {/* Rodada 11: saldo de créditos do piloto, discreto; some com os créditos fora do ar. */}
        {dentro && <SaldoCreditos />}
        <span data-acoes-extras className={compacto ? "hidden" : "contents"}>
          {dentro && sair}
          {outro && (
            <Link href={outro.href} className={LINK_OUTRO}>
              {outro.rotulo}
            </Link>
          )}
        </span>
      </div>

      <button
        ref={botao}
        type="button"
        aria-label="Menu"
        aria-expanded={aberto}
        aria-controls={`${id}-menu`}
        onClick={() => setAberto((v) => !v)}
        className={`tocavel inline-flex h-11 min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-tinta/15 bg-white text-tinta transition-colors hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${compacto ? "" : "sm:hidden"}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {aberto ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      <div
        ref={painel}
        id={`${id}-menu`}
        hidden={!aberto}
        className={`fixed inset-x-4 top-16 z-50 mt-1 space-y-4 rounded-3xl border border-tinta/10 bg-white p-4 shadow-lg ${compacto ? "sm:left-auto sm:w-72" : "sm:hidden"}`}
      >
        {/* Compacto, o saldo já está na linha do sm para cima: no menu, só no celular. */}
        {dentro && (compacto ? <div className="sm:hidden"><SaldoCreditos emLinha /></div> : <SaldoCreditos emLinha />)}
        {outro && (
          <Link href={outro.href} onClick={() => setAberto(false)} className={`${LINK_OUTRO} w-full justify-center`}>
            {outro.rotulo}
          </Link>
        )}
        {dentro && <div className="flex justify-end border-t border-tinta/10 pt-2">{sair}</div>}
      </div>
    </>
  );
}
