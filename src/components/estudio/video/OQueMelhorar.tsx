"use client";

import { useEffect, useState } from "react";
import { lerRevisaoVideo, minutoSegundo, type AchadoVideo, type RevisaoVideo } from "@/lib/client/revisao-video";

/** Quantos itens a tela mostra: o founder resolve o mais importante primeiro. */
const MAX_ITENS = 3;
const INTERVALO_MS = 4000;

/** O aviso que vai para o envio de um vídeo novo ("Regravar só este trecho", enquanto a emenda não existe). */
export function avisoDeRegravar(a: AchadoVideo): string {
  const quando = a.fim_s != null ? `de ${minutoSegundo(a.inicio_s)} a ${minutoSegundo(a.fim_s)}` : `a partir de ${minutoSegundo(a.inicio_s)}`;
  return `Regrave ${quando}: ${a.o_que_fazer}`;
}

/**
 * "O que melhorar" na edição do vídeo gravado (Rodada 12): o que a revisão da Lente achou (checagens no código e o que
 * regravar), no máximo 3 itens do mais importante ao menos, cada um com o momento do vídeo (tocar leva a prévia até lá)
 * e uma frase do que fazer. "Regravar só este trecho" leva ao envio de um vídeo novo com o aviso (a emenda de trecho
 * ainda não existe). Bom para sair: "Pode publicar", sem lista. Nunca nota em número. Sem a revisão no servidor, nada.
 */
export function OQueMelhorar({
  videoId,
  onIr,
  onRegravar,
  intervaloMs = INTERVALO_MS,
}: {
  videoId: string;
  /** Vai para um instante do vídeo original (ms). */
  onIr: (ms: number) => void;
  /** Recebe o aviso do que regravar e leva ao envio. Sem ela, o botão não aparece. */
  onRegravar?: (aviso: string) => void;
  intervaloMs?: number;
}) {
  const [revisao, setRevisao] = useState<RevisaoVideo | null | undefined>(undefined);
  const [volta, setVolta] = useState(0);

  useEffect(() => {
    let vivo = true;
    lerRevisaoVideo(videoId).then(
      (r) => vivo && setRevisao(r),
      () => vivo && setRevisao(null),
    );
    return () => {
      vivo = false;
    };
  }, [videoId, volta]);

  // Enquanto o vídeo é assistido, consulta de novo a cada tanto.
  const analisando = revisao?.estado === "analisando";
  useEffect(() => {
    if (!analisando) return;
    const t = setTimeout(() => setVolta((v) => v + 1), intervaloMs);
    return () => clearTimeout(t);
  }, [analisando, intervaloMs, revisao]);

  if (!revisao) return null;

  if (revisao.estado === "analisando")
    return (
      <p role="status" className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm text-tinta-2">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pisca rounded-full bg-pauta" />
        Assistindo ao seu vídeo para ver o que dá para melhorar…
      </p>
    );

  if (revisao.estado === "erro")
    return <p className="rounded-2xl bg-white px-4 py-3 text-sm text-tinta-3">Não deu para revisar este vídeo agora. Você pode editar e publicar assim mesmo.</p>;

  if (revisao.pode_publicar)
    return (
      <section aria-label="Revisão do vídeo" className="flex items-start gap-3 rounded-2xl bg-white px-4 py-3">
        <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-aprovado text-white">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
          </svg>
        </span>
        <span className="min-w-0">
          <span className="block font-semibold text-tinta">Pode publicar</span>
          <span className="block text-sm text-tinta-2">O vídeo está bom para sair. Se quiser, ajuste a legenda e a capa aqui embaixo.</span>
        </span>
      </section>
    );

  const itens = revisao.achados.slice(0, MAX_ITENS);
  if (!itens.length) return null;
  return (
    <section aria-labelledby="titulo-o-que-melhorar" className="rounded-3xl bg-white p-4 sm:p-5">
      <h3 id="titulo-o-que-melhorar" className="text-base font-semibold text-tinta">
        O que melhorar
      </h3>
      <p className="mt-0.5 text-sm text-tinta-2">Do mais importante ao menos. Toque no tempo para ver o momento no vídeo.</p>
      <ul aria-label="O que melhorar" className="mt-3 divide-y divide-tinta/10">
        {itens.map((a) => (
          <li key={a.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
            <button
              type="button"
              onClick={() => onIr(Math.round(a.inicio_s * 1000))}
              aria-label={`Ir para ${minutoSegundo(a.inicio_s)} no vídeo`}
              className={`tocavel inline-flex h-11 min-w-16 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${a.gravidade === "alta" ? "border-pauta/50 text-pauta-escura hover:border-pauta" : "border-tinta/15 text-tinta hover:border-tinta/40"}`}
            >
              <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
                <path d="M2 1.2v7.6L8.5 5z" />
              </svg>
              {minutoSegundo(a.inicio_s)}
            </button>
            <div className="min-w-0 flex-1">
              <p className="leading-snug text-tinta">{a.o_que_fazer}</p>
              {a.trecho && <p className="mt-1 text-sm text-tinta-3">{`Você fala: “${a.trecho}”`}</p>}
              {a.regravar_trecho && onRegravar && (
                <button
                  type="button"
                  onClick={() => onRegravar(avisoDeRegravar(a))}
                  className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Regravar só este trecho
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
