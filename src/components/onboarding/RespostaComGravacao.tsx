"use client";

import { useEffect, useRef, useState } from "react";
import { Gravador, type Fonte } from "@/components/gravacao/Gravador";
import { duracaoFalada, juntarResposta, lembrarResposta, respostaDoCampo, type RespostaDoCampo } from "@/lib/client/onboarding";

const LINK = "text-sm font-medium text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta";

/**
 * Campo de resposta do onboarding com a conta ligada: escreve ou grava. A resposta gravada nunca aparece como
 * texto. O campo vira "Resposta gravada ✓" com a duração e as ações "Gravar de novo" e "Prefiro escrever"; a
 * transcrição vai por trás para `valor` (as preferências, que o motor e a memória usam) só quando o servidor
 * termina de transcrever. Se a pessoa já tinha escrito, o escrito fica na tela com o selo "e uma resposta gravada".
 */
export function RespostaComGravacao({
  campo,
  id,
  valor,
  onChange,
  limite,
  fonte,
  pergunta,
  limiteSegundos,
  rows = 2,
  placeholder,
  className,
  onKeyDown,
  onOcupado,
}: {
  /** Chave estável do campo (ex.: "saber:historia"), para lembrar o que foi gravado quando o passo abre de novo. */
  campo: string;
  /** id do textarea (o label aponta para ele). */
  id: string;
  valor: string;
  onChange: (valor: string) => void;
  limite: number;
  fonte: Fonte;
  pergunta?: string;
  limiteSegundos?: number;
  rows?: number;
  placeholder?: string;
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onOcupado?: (ocupado: boolean) => void;
}) {
  const [resposta, setResposta] = useState<RespostaDoCampo>(() => respostaDoCampo(campo, valor));
  // Muda a cada gravação guardada: o Gravador volta ao começo, com "Gravar de novo".
  const [versao, setVersao] = useState(0);
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const focar = useRef(false);
  const atual = useRef(resposta);
  useEffect(() => {
    atual.current = resposta;
  }, [resposta]);
  useEffect(() => {
    if (!focar.current) return;
    focar.current = false;
    campoRef.current?.focus();
  });

  // O valor mudou por fora (resposta salva que chegou depois, outra tela): vale o que veio, como escrito.
  if (valor !== juntarResposta(resposta, limite)) {
    const r = respostaDoCampo(campo, valor);
    if (r.escrito !== resposta.escrito || r.gravada?.texto !== resposta.gravada?.texto) setResposta(r);
  }

  function trocar(r: RespostaDoCampo) {
    const novo = juntarResposta(r, limite);
    lembrarResposta(campo, r, novo);
    setResposta(r);
    atual.current = r;
    onChange(novo);
  }

  const { escrito, gravada } = resposta;
  const soGravada = !!gravada && !escrito.trim();
  const duracao = gravada ? duracaoFalada(gravada.duracaoS) : "";

  return (
    <div>
      {soGravada ? (
        <div className="mt-3 rounded-2xl border border-pauta/30 bg-pauta/5 px-4 py-3" aria-live="polite">
          <p className="font-semibold text-tinta">
            Resposta gravada <span aria-hidden>✓</span>
            <span className="sr-only">, </span>
            <span className="ml-2 text-sm font-normal tabular-nums text-tinta-2">{duracao}</span>
          </p>
          <p className="mt-0.5 text-sm text-tinta-3">O que você contou vai direto para os seus posts.</p>
        </div>
      ) : (
        <>
          <textarea
            ref={campoRef}
            id={id}
            rows={rows}
            maxLength={limite}
            value={escrito}
            onChange={(e) => trocar({ escrito: e.target.value, gravada })}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            className={className}
          />
          {gravada && (
            <p className="mt-2 text-sm text-tinta-2" aria-live="polite">
              <span aria-hidden className="text-pauta-escura">✓ </span>e uma resposta gravada <span className="tabular-nums text-tinta-3">({duracao})</span>
            </p>
          )}
        </>
      )}
      <div className="mt-3 flex flex-wrap items-start gap-x-5 gap-y-2">
        <Gravador
          key={versao}
          fonte={fonte}
          pergunta={pergunta}
          limiteSegundos={limiteSegundos}
          alimentarMemoria={false}
          semEscrever
          rotuloGravar={gravada ? "Gravar de novo" : "Gravar"}
          onOcupado={onOcupado}
          onTranscrito={(r) => {
            // Só a transcrição pronta entra; o texto escrito continua como estava.
            if (!r.texto.trim()) return;
            trocar({ escrito: atual.current.escrito, gravada: { texto: r.texto, duracaoS: r.duracaoS } });
            setVersao((v) => v + 1);
          }}
        />
        {soGravada && (
          <button
            type="button"
            onClick={() => {
              // Escrever no lugar da gravação: o campo abre vazio e a transcrição sai das respostas.
              focar.current = true;
              trocar({ escrito: "", gravada: null });
            }}
            className={`mt-3.5 ${LINK}`}
          >
            Prefiro escrever
          </button>
        )}
      </div>
    </div>
  );
}
