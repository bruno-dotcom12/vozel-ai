"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { VideoEnvio } from "@/lib/video/contrato";
import {
  ACEITA_VIDEO,
  cancelarVideo,
  enviarVideo,
  esquecerPendente,
  foiCancelado,
  lerMetadados,
  mensagemDoEnvio,
  problemaDoArquivo,
  tamanhoLegivel,
  type Metadados,
} from "@/lib/client/video";
import { BOTAO_SECUNDARIO } from "../Partes";
import { avisoDeDuracao } from "../duracao";
import { ClipesDoNegocio } from "./ClipesDoNegocio";

type Estado =
  | { fase: "escolher"; erro?: string }
  | { fase: "conferindo"; arquivo: File }
  | { fase: "enviando"; arquivo: File; meta: Metadados; enviados: number; faltaS: number | null }
  | { fase: "parado"; arquivo: File; meta: Metadados; enviados: number; erro: string };

const PRIMARIO =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-tinta px-6 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const LINK_PEQUENO =
  "inline-flex min-h-11 items-center text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

function faltaLegivel(s: number): string {
  if (s < 45) return "menos de 1 min";
  const min = Math.round(s / 60);
  return min <= 1 ? "cerca de 1 min" : `cerca de ${min} min`;
}

type PropsEnviarVideo = {
  roteiroId?: string | null;
  postId?: string | null;
  onEnviado: (video: VideoEnvio, arquivo: File) => void;
  /** Abre a tela do vídeo com dados de exemplo (só fora de produção). */
  onExemplo?: () => void;
  /** Avisa quando as partes estão subindo (true) e quando pararam (false): a tela pergunta antes de fechar. */
  onEnviando?: (enviando: boolean) => void;
  /** O arquivo escolhido, na hora (antes de conferir e enviar): a tela já mostra a prévia com ele. null: desistiu. */
  onEscolhido?: (arquivo: File | null) => void;
};

/**
 * Tela de envio: o vídeo principal e, logo abaixo, o campo opcional dos clipes do negócio (R22). Os dois são
 * independentes: o campo dos clipes fica no mesmo lugar do início ao fim, então a fila dele não se perde quando o
 * principal começa a subir.
 */
export function EnviarVideo(props: PropsEnviarVideo) {
  return (
    <>
      <EnviarVideoPrincipal {...props} />
      <ClipesDoNegocio roteiroId={props.roteiroId} postId={props.postId} />
    </>
  );
}

/**
 * Envio do vídeo da galeria: escolhe o arquivo (mp4 ou mov, HEVC incluso), confere tamanho e duração no próprio
 * navegador e manda em partes direto para o armazenamento, com progresso, tempo que falta e cancelar. Se a internet
 * cai, continua de onde parou (mesmo depois de fechar a aba, escolhendo o mesmo arquivo).
 */
function EnviarVideoPrincipal({
  roteiroId,
  postId,
  onEnviado,
  onExemplo,
  onEnviando,
  onEscolhido,
}: PropsEnviarVideo) {
  const [estado, setEstado] = useState<Estado>({ fase: "escolher" });
  const [arrastando, setArrastando] = useState(false);
  const controle = useRef<AbortController | null>(null);
  const idNoServidor = useRef<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  useEffect(() => () => controle.current?.abort(), []);

  // Enquanto sobe: avisa a tela e o navegador pergunta antes de sair da página (o envio pararia).
  const subindo = estado.fase === "enviando";
  const avisar = useEffectEvent((v: boolean) => onEnviando?.(v));
  useEffect(() => {
    avisar(subindo);
    if (!subindo) return;
    const sair = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", sair);
    return () => window.removeEventListener("beforeunload", sair);
  }, [subindo]);

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    const primeiro = problemaDoArquivo(arquivo, null);
    if (primeiro) return setEstado({ fase: "escolher", erro: primeiro });
    // A prévia com o arquivo local aparece já; a conferência e o envio seguem por baixo.
    onEscolhido?.(arquivo);
    setEstado({ fase: "conferindo", arquivo });
    const meta = await lerMetadados(arquivo);
    const problema = problemaDoArquivo(arquivo, meta.duracao_s);
    if (problema) {
      onEscolhido?.(null);
      return setEstado({ fase: "escolher", erro: problema });
    }
    void enviar(arquivo, meta, 0);
  }

  async function enviar(arquivo: File, meta: Metadados, jaEnviados: number) {
    const c = new AbortController();
    controle.current = c;
    // Avisa já (o efeito abaixo confirma e desliga): quem fecha a tela precisa saber na hora.
    onEnviando?.(true);
    const inicio = { t: performance.now(), bytes: jaEnviados };
    setEstado({ fase: "enviando", arquivo, meta, enviados: jaEnviados, faltaS: null });
    try {
      const video = await enviarVideo(arquivo, {
        signal: c.signal,
        metadados: meta,
        roteiro_id: roteiroId,
        post_id: postId,
        onId: (id) => (idNoServidor.current = id),
        onProgresso: (enviados) => {
          const passou = (performance.now() - inicio.t) / 1000;
          const taxa = passou > 3 ? (enviados - inicio.bytes) / passou : 0;
          const faltaS = taxa > 0 ? (arquivo.size - enviados) / taxa : null;
          setEstado((e) => (e.fase === "enviando" && !c.signal.aborted ? { ...e, enviados, faltaS } : e));
        },
      });
      onEnviado(video, arquivo);
    } catch (e) {
      if (foiCancelado(e)) return;
      setEstado((atual) => ({ fase: "parado", arquivo, meta, enviados: atual.fase === "enviando" ? atual.enviados : jaEnviados, erro: mensagemDoEnvio(e) }));
    }
  }

  function cancelar() {
    setConfirmarCancelar(false);
    controle.current?.abort();
    const id = idNoServidor.current;
    idNoServidor.current = null;
    esquecerPendente();
    if (id) void cancelarVideo(id).catch(() => undefined);
    onEscolhido?.(null);
    setEstado({ fase: "escolher" });
  }

  if (estado.fase === "enviando" || estado.fase === "parado") {
    const pct = Math.floor((estado.enviados / estado.arquivo.size) * 100);
    const parado = estado.fase === "parado";
    return (
      <div className="mx-auto max-w-md py-6">
        <p className="truncate text-sm font-semibold text-tinta" title={estado.arquivo.name}>
          {estado.arquivo.name}
        </p>
        <div
          role="progressbar"
          aria-label="Envio do vídeo"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="mt-3 h-3 overflow-hidden rounded-full bg-papel-2"
        >
          <div className={`h-full rounded-full transition-[width] duration-300 ease-out ${parado ? "bg-tinta-3" : "bg-pauta"}`} style={{ width: `${Math.max(2, pct)}%` }} />
        </div>
        <p className="mt-2 flex justify-between gap-3 font-mono text-xs tabular-nums text-tinta-2">
          <span>
            {tamanhoLegivel(estado.enviados)} de {tamanhoLegivel(estado.arquivo.size)}
          </span>
          <span>{pct}%</span>
        </p>
        {/* Rodada 8: acima de 3 min o Reels não chega em quem ainda não segue. Avisa, sem barrar o envio. */}
        {avisoDeDuracao(estado.meta.duracao_s) && <p className="mt-3 rounded-2xl border border-pauta/30 bg-pauta/5 px-3 py-2 text-sm leading-relaxed text-tinta-2">{avisoDeDuracao(estado.meta.duracao_s)}</p>}

        {parado ? (
          <>
            <p role="alert" className="mt-4 text-sm leading-relaxed text-pauta-escura">
              {estado.erro}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void enviar(estado.arquivo, estado.meta, estado.enviados)} className={PRIMARIO}>
                Continuar de onde parou
              </button>
              <button type="button" onClick={cancelar} className={BOTAO_SECUNDARIO}>
                Cancelar envio
              </button>
            </div>
          </>
        ) : (
          <>
            <p role="status" className="mt-4 text-sm leading-relaxed text-tinta-2">
              {estado.faltaS != null ? `Falta ${faltaLegivel(estado.faltaS)}.` : "Enviando…"} Deixe esta tela aberta até terminar.
            </p>
            {confirmarCancelar ? (
              <div role="group" aria-label="Cancelar o envio?" className="mt-4 rounded-2xl border border-pauta/40 bg-pauta/5 p-3">
                <p className="text-sm font-semibold text-tinta">Cancelar o envio? O que já subiu é apagado.</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" onClick={cancelar} className={BOTAO_SECUNDARIO}>
                    Sim, cancelar
                  </button>
                  <button type="button" onClick={() => setConfirmarCancelar(false)} className={PRIMARIO}>
                    Continuar enviando
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmarCancelar(true)} className={`${BOTAO_SECUNDARIO} mt-4`}>
                Cancelar envio
              </button>
            )}
          </>
        )}
        {estado.meta.largura && estado.meta.altura && estado.meta.largura > estado.meta.altura && (
          <p className="mt-4 rounded-2xl bg-papel-2/60 px-3 py-2 text-xs leading-relaxed text-tinta-2">
            Este vídeo foi gravado deitado. O Reels é em pé: a gente centraliza em você e corta as laterais.
          </p>
        )}
      </div>
    );
  }

  const conferindo = estado.fase === "conferindo";
  const erro = estado.fase === "escolher" ? estado.erro : undefined;
  return (
    <div className="mx-auto max-w-md py-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          void escolher(e.dataTransfer.files[0]);
        }}
        className={`flex flex-col items-center rounded-3xl border-2 border-dashed px-5 py-9 text-center transition ${arrastando ? "border-pauta bg-pauta/5" : "border-tinta/15 bg-white"}`}
      >
        <svg viewBox="0 0 48 48" aria-hidden="true" className="h-12 w-12 fill-none stroke-tinta" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <rect x="13" y="5" width="22" height="38" rx="5" />
          <path d="M24 30V17m0 0-5 5m5-5 5 5" className="stroke-pauta" />
        </svg>
        <h3 className="mt-3 font-display text-xl font-semibold tracking-[-0.01em] text-tinta">Envie o vídeo que você gravou</h3>
        <p className="mt-1 max-w-xs text-sm leading-relaxed text-tinta-2">Do jeito que saiu da câmera do celular. A gente corta, põe legenda e o gancho na tela.</p>
        <label className={`${PRIMARIO} mt-5 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta ${conferindo ? "pointer-events-none opacity-60" : ""}`}>
          {conferindo ? "Conferindo o vídeo…" : "Escolher da galeria"}
          <input
            ref={campo}
            type="file"
            accept={ACEITA_VIDEO}
            disabled={conferindo}
            className="sr-only"
            onChange={(e) => {
              void escolher(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <p className="mt-3 text-xs text-tinta-3">mp4 ou mov, em pé, até 10 min e 500 MB</p>
      </div>
      {erro && (
        <p role="alert" className="mt-3 text-sm leading-relaxed text-pauta-escura">
          {erro}
        </p>
      )}
      {onExemplo && (
        <p className="mt-4 text-center">
          <button type="button" onClick={onExemplo} className={LINK_PEQUENO}>
            Ver a tela com um vídeo de exemplo
          </button>
        </p>
      )}
    </div>
  );
}
