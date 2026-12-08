"use client";

import { useId, useState } from "react";
import type { HistoriaGuardada } from "@/lib/client/historias";

const BOTAO =
  "tocavel inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-4 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const LINK =
  "inline-flex min-h-11 items-center px-2 text-sm font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * "Próximas histórias" (Rodada 17): as outras histórias que ficaram fora dos posts, no resumo de "Gerar pauta nova".
 * "Fazer um post sobre isso" escolhe uma (só uma entra) e a pauta nova leva o assunto; "Descartar" guarda que não
 * serve. Sem histórias, a seção não existe.
 */
export function ProximasHistorias({
  historias,
  escolhida,
  erro,
  onEscolher,
  onDescartar,
}: {
  historias: HistoriaGuardada[];
  /** O id da que vai entrar na pauta nova. */
  escolhida: string | null;
  erro?: string;
  onEscolher: (id: string | null) => void;
  onDescartar: (id: string) => void;
}) {
  const base = useId();
  // Descartar não tem volta pela tela: pergunta na própria linha antes de mandar.
  const [confirmando, setConfirmando] = useState<string | null>(null);
  if (!historias.length) return null;
  return (
    <section aria-labelledby={`${base}-titulo`} className="mt-8">
      <h2 id={`${base}-titulo`} className="font-display text-xl font-semibold tracking-[-0.015em]">
        Próximas histórias
      </h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed text-tinta-2">
        Histórias suas que ficaram fora dos posts, para não misturar duas num só. Escolha uma para virar post na pauta nova, ou descarte as que não servem.
      </p>
      <ul className="mt-3 divide-y divide-tinta/10 rounded-3xl border border-tinta/10 bg-white px-5 sm:px-6">
        {historias.map((h) => {
          const dela = h.id === escolhida;
          return (
            <li key={h.id} className="py-4">
              <p id={`${base}-${h.id}`} className="break-words text-base leading-snug text-tinta">
                {h.texto}
              </p>
              {confirmando === h.id ? (
                <div className="mt-2">
                  <p className="text-sm font-semibold text-tinta">Descartar esta história? Ela deixa de aparecer nas próximas pautas.</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <button
                      type="button"
                      aria-describedby={`${base}-${h.id}`}
                      onClick={() => {
                        setConfirmando(null);
                        onDescartar(h.id);
                      }}
                      className={BOTAO}
                    >
                      Sim, descartar
                    </button>
                    <button type="button" aria-describedby={`${base}-${h.id}`} onClick={() => setConfirmando(null)} className={LINK}>
                      Voltar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {dela ? (
                    <>
                      <p className="text-sm font-semibold text-aprovado">Entra na pauta nova.</p>
                      <button type="button" aria-describedby={`${base}-${h.id}`} onClick={() => onEscolher(null)} className={LINK}>
                        Tirar
                      </button>
                    </>
                  ) : (
                    <button type="button" aria-describedby={`${base}-${h.id}`} onClick={() => onEscolher(h.id)} className={BOTAO}>
                      Fazer um post sobre isso
                    </button>
                  )}
                  <button type="button" aria-describedby={`${base}-${h.id}`} onClick={() => setConfirmando(h.id)} className={LINK}>
                    Descartar
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </section>
  );
}
