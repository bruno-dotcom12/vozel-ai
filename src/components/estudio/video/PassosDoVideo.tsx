"use client";

import { useEffect, useState } from "react";
import type { VideoEnvio } from "@/lib/video/contrato";
import { listarVideos } from "@/lib/client/video";

export type PassoVideo = "gravar" | "enviar" | "editando" | "revisar" | "postar";

/** Onde o vídeo do roteiro está: sem vídeo, grava; envio parado ou com erro, envia; depois edita e posta. */
export function passoDoVideo(video: VideoEnvio | null): PassoVideo {
  if (!video) return "gravar";
  switch (video.estado) {
    case "enviando":
    case "erro":
      return "enviar";
    case "transcrevendo":
    case "editando":
      return "editando";
    case "pronto":
    case "renderizando":
      return "revisar";
    case "renderizado":
      return "postar";
  }
}

/**
 * O vídeo mais novo deste roteiro na conta. `vez` muda quando a tela do vídeo fecha, para ler de novo.
 * Sem conta (ou a rota fora do ar), fica null: o cartão mostra o primeiro passo.
 */
export function useVideoDoRoteiro(roteiroId: string, ativo: boolean, vez: number): { video: VideoEnvio | null; lido: boolean } {
  const [lido, setLido] = useState<{ chave: string; video: VideoEnvio | null } | null>(null);
  const chave = `${roteiroId}|${vez}`;
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    listarVideos().then(
      (vs) => vivo && setLido({ chave, video: vs.find((v) => v.roteiro_id === roteiroId) ?? null }),
      () => vivo && setLido({ chave, video: null }),
    );
    return () => {
      vivo = false;
    };
  }, [ativo, chave, roteiroId]);
  // Enquanto relê, vale o que já se sabia (o cartão não pisca).
  return { video: lido?.video ?? null, lido: lido?.chave === chave };
}

const ETAPAS: { passo: PassoVideo; rotulo: string }[] = [
  { passo: "gravar", rotulo: "Gravar" },
  { passo: "enviar", rotulo: "Enviar" },
  { passo: "editando", rotulo: "Editar" },
  { passo: "postar", rotulo: "Postar" },
];
const ORDEM: Record<PassoVideo, number> = { gravar: 0, enviar: 1, editando: 2, revisar: 2, postar: 3 };

const PRIMARIO =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const LINK =
  "inline-flex min-h-11 items-center text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * Depois de aprovar o roteiro: onde o vídeo está (Gravar, Enviar, Editar, Postar) e um único próximo passo.
 * O vídeo é gravado na câmera do próprio celular; o site recebe, edita e publica.
 */
export function PassosDoVideo({
  video,
  onEnviar,
  onAbrir,
}: {
  video: VideoEnvio | null;
  /** Abre o envio (sem vídeo, ou para mandar outro). */
  onEnviar: () => void;
  /** Abre a tela do vídeo que já existe. */
  onAbrir: () => void;
}) {
  const passo = passoDoVideo(video);
  const agora = ORDEM[passo];
  const erro = video?.estado === "erro";
  const texto: Record<PassoVideo, string> = {
    gravar: "Grave com a câmera do seu celular, do seu jeito. Depois envie aqui: a gente corta, põe legenda e o gancho na tela.",
    enviar: erro ? video?.erro || "Este vídeo não deu certo. Envie de novo." : "O envio parou no meio. Escolha o mesmo vídeo para continuar de onde parou.",
    editando: "Estamos cortando as pausas e pondo a legenda. Leva uns 2 minutos para cada minuto de vídeo.",
    revisar: "Seu vídeo está editado. Confira a legenda, o gancho e a capa antes de postar.",
    postar: "Vídeo pronto. Baixe o MP4 ou publique como Reels.",
  };
  const botao: Record<PassoVideo, [string, () => void]> = {
    gravar: ["Já gravei: enviar o vídeo", onEnviar],
    enviar: [erro ? "Enviar de novo" : "Continuar o envio", onEnviar],
    editando: ["Ver o vídeo", onAbrir],
    revisar: ["Revisar o vídeo", onAbrir],
    postar: ["Abrir o vídeo", onAbrir],
  };

  return (
    <section aria-label="Seu vídeo" className="mt-3 rounded-2xl bg-papel px-3.5 pb-2 pt-3">
      <ol className="flex items-center gap-1.5 text-[11px] font-semibold">
        {ETAPAS.map((e, i) => {
          const feito = i < agora;
          const atual = i === agora;
          return (
            <li key={e.passo} aria-current={atual ? "step" : undefined} className="flex min-w-0 flex-1 items-center gap-1.5">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full tabular-nums ${feito ? "bg-aprovado text-white" : atual ? (erro ? "bg-pauta-escura text-white" : "bg-tinta text-papel") : "bg-papel-3 text-tinta-3"}`}
              >
                {feito ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3 w-3 fill-none stroke-current" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  i + 1
                )}
              </span>
              <span className={`truncate ${atual ? "text-tinta" : "text-tinta-3"}`}>
                {e.rotulo}
                {feito && <span className="sr-only"> (feito)</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <p role="status" className={`mt-2.5 text-xs leading-relaxed ${erro ? "text-pauta-escura" : "text-tinta-2"}`}>
        {texto[passo]}
      </p>
      <button type="button" onClick={botao[passo][1]} className={`${PRIMARIO} mt-2.5`}>
        {botao[passo][0]}
      </button>
      <div className="flex flex-wrap justify-center gap-x-4">
        {(passo === "revisar" || passo === "postar") && (
          <button type="button" onClick={onEnviar} className={LINK}>
            Enviar outro vídeo
          </button>
        )}
      </div>
    </section>
  );
}
