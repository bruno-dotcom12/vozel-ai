"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Gravador } from "@/components/gravacao/Gravador";
import { LIMITE_INSTRUCAO, instrucaoComResposta, mensagemDoAjuste } from "@/lib/client/ajuste";
import { BOTAO_SECUNDARIO } from "./Partes";

const CAMPO =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta placeholder:text-tinta-3 focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";
const BOTAO =
  "inline-flex h-10 items-center rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";

/** O que o motor responde a um pedido: o resultado ajustado ou uma pergunta, quando o pedido é ambíguo. */
export type RespostaAjuste<T> = { status: "ok"; resultado: T } | { status: "pergunta"; pergunta: string };

/**
 * Pedir ajuste por texto ou voz, sem precisar aprovar antes. `ajustar` manda o pedido ao motor com o conteúdo como
 * está na tela (post ou roteiro); se o pedido for ambíguo, mostra a pergunta do motor e deixa responder.
 * Com o resultado, chama `onAjustado`.
 */
export function PedirAjuste<T>({
  ajustar,
  onAjustado,
  onFechar,
  exemplo = "Ex.: gancho mais curto, tira o número do segundo slide e troca usuário por cliente",
  oQue = "o texto",
}: {
  ajustar: (instrucao: string) => Promise<RespostaAjuste<T>>;
  onAjustado: (resultado: T) => void;
  onFechar: () => void;
  /** Exemplo no campo vazio. */
  exemplo?: string;
  /** O que é ajustado, para a frase de ajuda ("o texto", "o roteiro"). */
  oQue?: string;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [pedido, setPedido] = useState("");
  const [pergunta, setPergunta] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const raiz = useRef<HTMLFormElement>(null);

  useEffect(() => {
    campo.current?.focus({ preventScroll: true });
  }, [pergunta]);

  // Ao abrir, o painel inteiro entra na tela (com folga para a barra fixa de Aprovar e Recusar embaixo).
  useEffect(() => {
    const suave = typeof window.matchMedia === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    raiz.current?.scrollIntoView?.({ block: "nearest", behavior: suave ? "smooth" : "auto" });
  }, []);

  async function enviar(conteudo: string) {
    const t = conteudo.trim();
    if (t.length < 2 || enviando) return;
    const instrucao = pergunta ? instrucaoComResposta(pedido, pergunta, t) : t.slice(0, LIMITE_INSTRUCAO);
    setEnviando(true);
    setErro("");
    try {
      const r = await ajustar(instrucao);
      if (r.status === "pergunta") {
        setPedido(instrucao);
        setPergunta(r.pergunta);
        setTexto("");
        return;
      }
      onAjustado(r.resultado);
    } catch (e) {
      setErro(mensagemDoAjuste(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      ref={raiz}
      className="mt-3 scroll-mb-48 scroll-mt-20 rounded-2xl bg-papel p-3"
      aria-labelledby={`${id}-titulo`}
      aria-busy={enviando}
      onSubmit={(e) => {
        e.preventDefault();
        void enviar(texto);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !enviando) onFechar();
      }}
    >
      {pergunta ? (
        <div role="status" aria-live="polite">
          <p id={`${id}-titulo`} className="text-xs font-medium text-tinta-3">
            Antes de ajustar, uma dúvida
          </p>
          <p className="mt-1 text-sm font-semibold leading-snug text-tinta">{pergunta}</p>
        </div>
      ) : (
        <>
          <p id={`${id}-titulo`} className="text-sm font-semibold text-tinta">
            O que você quer mudar?
          </p>
          <p className="mt-0.5 text-xs text-tinta-3">Escreva ou fale. A gente ajusta {oQue} e mostra o que mudou.</p>
        </>
      )}
      <label htmlFor={`${id}-campo`} className="sr-only">
        {pergunta ? "Sua resposta" : "O que você quer mudar"}
      </label>
      <textarea
        ref={campo}
        id={`${id}-campo`}
        rows={3}
        maxLength={LIMITE_INSTRUCAO}
        value={texto}
        disabled={enviando}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void enviar(texto);
          }
        }}
        placeholder={pergunta ? "Responda do seu jeito" : exemplo}
        className={`${CAMPO} mt-2.5`}
      />
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={enviando || texto.trim().length < 2} className={BOTAO}>
          {enviando ? "Ajustando…" : pergunta ? "Responder" : "Ajustar"}
        </button>
        <button type="button" onClick={onFechar} disabled={enviando} className={BOTAO_SECUNDARIO}>
          Cancelar
        </button>
      </div>
      {!enviando && (
        <Gravador
          className="mt-3 border-t border-tinta/10 pt-3"
          fonte="manual"
          alimentarMemoria={false}
          semEscrever
          limiteSegundos={90}
          rotuloGravar={pergunta ? "Responder falando" : "Falar o ajuste"}
          onTranscrito={(r) => {
            setTexto(r.texto);
            void enviar(r.texto);
          }}
        />
      )}
      {enviando && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-tinta-2">
          <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
          Ajustando. Leva alguns segundos.
        </p>
      )}
      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </form>
  );
}

/** Depois do ajuste: o que mudou, em poucas linhas, com desfazer e pedir outro. */
export function AjusteFeito({ mudancas, onDesfazer, onOutro, onFechar }: { mudancas: string[]; onDesfazer: () => void; onOutro: () => void; onFechar: () => void }) {
  return (
    <div role="status" aria-live="polite" className="mt-3 rounded-2xl bg-aprovado/10 px-3 py-2.5 text-sm text-tinta">
      <p className="font-semibold">Post ajustado</p>
      {mudancas.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-tinta-2 marker:text-aprovado">
          {mudancas.slice(0, 5).map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <p className="mt-1 flex flex-wrap gap-x-4 text-sm font-semibold">
        <button type="button" onClick={onOutro} className="inline-flex min-h-11 items-center underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
          Pedir outro ajuste
        </button>
        <button type="button" onClick={onDesfazer} className="inline-flex min-h-11 items-center underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
          Desfazer
        </button>
        <button type="button" onClick={onFechar} className="ml-auto inline-flex min-h-11 items-center text-tinta-3 underline decoration-tinta/20 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
          Ok
        </button>
      </p>
    </div>
  );
}
