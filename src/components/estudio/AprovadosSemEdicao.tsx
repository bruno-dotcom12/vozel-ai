"use client";

import type { SemEdicao } from "@/lib/aprendizado/contrato";

const pct = (t: number) => `${Math.round(t * 100)}%`;

/** "29/09" a partir da segunda-feira da semana (AAAA-MM-DD). */
function diaMes(semana: string): string {
  const [, m, d] = semana.split("-");
  return d && m ? `${d}/${m}` : semana;
}

/**
 * O número principal: quantos posts saíram prontos, sem o founder mudar nada. Inteiro (Resultados) com a evolução
 * por semana em barras; compacto (topo do calendário) em uma linha. Sem nenhuma decisão, só a frase que convida a
 * decidir. `onVer` (compacto) leva à versão inteira.
 */
export function AprovadosSemEdicao({
  dados,
  compacto = false,
  discreto = false,
  onVer,
}: {
  dados: SemEdicao;
  compacto?: boolean;
  /** Dentro de "Como você avalia" (fim de Resultados): o número menor, para não disputar com salvamentos e o que chegou. */
  discreto?: boolean;
  onVer?: () => void;
}) {
  const vazio = dados.total_decididos === 0 && !dados.aprovados;
  // Compacto (topo do Calendário, recorte desta pauta): a frase do servidor já diz o recorte e a base.
  if (compacto)
    return (
      <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-tinta-2">
        <span>{dados.frase}</span>
        {onVer && !vazio && (
          <button
            type="button"
            onClick={onVer}
            className="inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Ver em todas as pautas
          </button>
        )}
      </p>
    );

  const maior = Math.max(...dados.semanas.map((s) => s.taxa), 0.01);
  return (
    <section aria-labelledby="titulo-sem-edicao" className="rounded-[2rem] bg-white px-5 py-6 sm:px-7">
      <h2 id="titulo-sem-edicao" className="text-sm font-semibold text-tinta-2">
        Aprovados sem edição
      </h2>
      {!vazio && (
        <p className={`mt-1 font-display font-semibold tabular-nums leading-none tracking-[-0.03em] text-tinta ${discreto ? "text-3xl" : "text-5xl sm:text-6xl"}`}>{pct(dados.taxa)}</p>
      )}
      <p className="mt-3 max-w-xl text-tinta-2">{dados.frase}</p>
      {!vazio && dados.semanas.length > 1 && (
        <ol className="mt-5 flex h-28 items-end gap-2" aria-label="Por semana">
          {dados.semanas.map((s, i) => {
            const ultima = i === dados.semanas.length - 1;
            return (
              <li key={s.semana} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span aria-hidden="true" className="text-[11px] tabular-nums text-tinta-3">
                  {pct(s.taxa)}
                </span>
                <span
                  aria-hidden="true"
                  className={`w-full max-w-10 rounded-t-lg ${ultima ? "bg-pauta" : "bg-tinta/15"}`}
                  style={{ height: `${Math.max(4, (s.taxa / maior) * 72)}%` }}
                />
                <span className="text-[11px] tabular-nums text-tinta-3">
                  <span className="sr-only">Semana de </span>
                  {diaMes(s.semana)}
                  <span className="sr-only">: {pct(s.taxa)}, {s.aprovados_sem_edicao} de {s.total}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
