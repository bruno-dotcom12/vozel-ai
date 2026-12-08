"use client";

import { useId, useState } from "react";
import { Gravador } from "@/components/gravacao/Gravador";
import { ErroConta } from "@/lib/client/conta";
import type { PedidoDeAjuste, RespostaAjusteVideo } from "@/lib/client/video";

const PRIMARIO =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const LINK =
  "inline-flex min-h-11 items-center text-sm font-semibold underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const CAMPO =
  "h-11 min-w-0 flex-1 rounded-full border border-tinta/15 bg-white px-4 text-sm text-tinta placeholder:text-tinta-3 focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta disabled:opacity-60";

type Estado =
  | { fase: "pedir"; erro?: string }
  | { fase: "pensando"; dito: string }
  | { fase: "pergunta"; pedido: string; texto: string; opcoes: string[] }
  | { fase: "feito"; resumo: string[] }
  | { fase: "nao_da"; texto: string };

function mensagem(e: unknown): string {
  if (e instanceof ErroConta) {
    if (e.status === 409) return "Este vídeo mudou em outra aba. Carregue a versão nova e peça de novo.";
    if (e.status === 429) return "Muitos pedidos seguidos. Espere um minuto e peça de novo.";
    if (e.status === 404 || e.status === 501 || e.status === 503) return "Pedir ajuste ainda não está ligado aqui. Mude pelos controles abaixo.";
    return e.message;
  }
  return "Não deu para ajustar agora. Tente de novo.";
}

/**
 * "Pedir ajuste" do vídeo, por voz ou texto: "corta a parte do preço", "legenda amarela", "deixa com 30 segundos".
 * Enquanto a IA pensa, um estado curto; a proposta vai direto para a prévia (`onProposta`) e aqui fica o resumo com
 * Desfazer. Pedido ambíguo volta como pergunta com as opções em botões; o que a edição não sabe fazer volta com
 * calma ("isso ainda não dá"), sem inventar.
 */
export function AjusteDoVideo({
  pedir,
  onProposta,
  onDesfazer,
  simularVoz,
}: {
  /** Manda o pedido (a tela salva o que está pendente antes). */
  pedir: (pedido: PedidoDeAjuste) => Promise<RespostaAjusteVideo>;
  /** Aplica a proposta na prévia (e grava pelo PUT de sempre). */
  onProposta: (r: RespostaAjusteVideo) => void;
  /** Volta à edição de antes do último ajuste. */
  onDesfazer: () => void;
  /** Tela de exemplo: a voz grava de verdade, mas não sobe (texto fixo). */
  simularVoz?: (duracaoS: number) => Promise<{ texto: string }>;
}) {
  const id = useId();
  const [estado, setEstado] = useState<Estado>({ fase: "pedir" });
  const [texto, setTexto] = useState("");
  const [ouvindo, setOuvindo] = useState(false);

  /** Texto novo, ou a opção tocada (vai separada: o servidor junta com o pedido e a pergunta). */
  async function enviar(pedido: PedidoDeAjuste) {
    const dito = "texto" in pedido ? pedido.texto.trim() : pedido.escolha.opcao;
    if ("texto" in pedido && dito.length < 2) return;
    // A pergunta seguinte continua presa ao pedido de origem.
    const origem = "texto" in pedido ? dito : pedido.escolha.pedido;
    setEstado({ fase: "pensando", dito });
    try {
      const r = await pedir("texto" in pedido ? { texto: dito } : pedido);
      if (r.pergunta?.texto && r.pergunta.opcoes?.length) return setEstado({ fase: "pergunta", pedido: origem, texto: r.pergunta.texto, opcoes: r.pergunta.opcoes });
      if (r.nao_da || !r.operacoes.length) return setEstado({ fase: "nao_da", texto: r.nao_da || "Isso ainda não dá por aqui." });
      onProposta(r);
      setTexto("");
      setEstado({ fase: "feito", resumo: r.resumo });
    } catch (e) {
      setEstado({ fase: "pedir", erro: mensagem(e) });
    }
  }

  const titulo = (
    <h3 id={`${id}-titulo`} className="font-display text-base font-semibold tracking-[-0.01em] text-tinta">
      Pedir ajuste
    </h3>
  );

  if (estado.fase === "pensando")
    return (
      <section aria-labelledby={`${id}-titulo`} aria-busy="true" className="scroll-mt-[calc(34svh+6rem)] rounded-2xl bg-papel-2/50 p-3.5 lg:scroll-mt-6">
        {titulo}
        <p className="mt-1 line-clamp-2 text-sm italic text-tinta-2">{/^[“"]/.test(estado.dito) ? estado.dito : `“${estado.dito}”`}</p>
        <p role="status" className="mt-2 flex items-center gap-2 text-sm font-medium text-tinta">
          <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
          Entendendo o pedido…
        </p>
      </section>
    );

  if (estado.fase === "pergunta")
    return (
      <section aria-labelledby={`${id}-titulo`} className="scroll-mt-[calc(34svh+6rem)] rounded-2xl bg-papel-2/50 p-3.5 lg:scroll-mt-6">
        {titulo}
        <p role="status" className="mt-1 text-sm font-semibold leading-snug text-tinta">
          {estado.texto}
        </p>
        <div className="mt-2.5 grid gap-2">
          {estado.opcoes.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => void enviar({ escolha: { pedido: estado.pedido, pergunta: { texto: estado.texto, opcoes: estado.opcoes }, opcao: o } })}
              className="min-h-11 rounded-2xl border border-tinta/15 bg-white px-3.5 py-2 text-left text-sm text-tinta transition hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              {o}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setEstado({ fase: "pedir" })} className={`${LINK} mt-1 text-tinta-2`}>
          Pedir outra coisa
        </button>
      </section>
    );

  if (estado.fase === "feito")
    return (
      <section aria-labelledby={`${id}-titulo`} className="scroll-mt-[calc(34svh+6rem)] rounded-2xl bg-aprovado/10 p-3.5 lg:scroll-mt-6">
        {titulo}
        <div role="status" aria-live="polite">
          <p className="mt-0.5 text-sm font-semibold text-tinta">Pronto, já está na prévia.</p>
          {estado.resumo.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-tinta-2 marker:text-aprovado">
              {estado.resumo.slice(0, 6).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-1 flex flex-wrap gap-x-5">
          <button
            type="button"
            onClick={() => {
              onDesfazer();
              setEstado({ fase: "pedir" });
            }}
            className={LINK}
          >
            Desfazer
          </button>
          <button type="button" onClick={() => setEstado({ fase: "pedir" })} className={LINK}>
            Pedir outro ajuste
          </button>
        </p>
      </section>
    );

  if (estado.fase === "nao_da")
    return (
      <section aria-labelledby={`${id}-titulo`} className="scroll-mt-[calc(34svh+6rem)] rounded-2xl bg-papel-2/50 p-3.5 lg:scroll-mt-6">
        {titulo}
        <p role="status" className="mt-1 text-sm leading-relaxed text-tinta-2">
          {estado.texto}
        </p>
        <button type="button" onClick={() => setEstado({ fase: "pedir" })} className={`${LINK} text-tinta`}>
          Pedir outra coisa
        </button>
      </section>
    );

  return (
    <section aria-labelledby={`${id}-titulo`} className="scroll-mt-[calc(34svh+6rem)] rounded-2xl bg-papel-2/50 p-3.5 lg:scroll-mt-6">
      {titulo}
      <p className="mt-0.5 text-xs leading-relaxed text-tinta-3">Fale ou escreva. Ex.: “corta a parte do preço”, “legenda amarela”, “deixa com 30 segundos”.</p>
      <Gravador
        className="mt-2.5"
        fonte="manual"
        alimentarMemoria={false}
        semEscrever
        limiteSegundos={60}
        rotuloGravar="Falar o ajuste"
        simularEnvio={simularVoz}
        onOcupado={setOuvindo}
        onTranscrito={(r) => void enviar({ texto: r.texto })}
      />
      <form
        className="mt-2.5 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar({ texto });
        }}
      >
        <label htmlFor={`${id}-campo`} className="sr-only">
          Escrever o ajuste
        </label>
        <input
          id={`${id}-campo`}
          value={texto}
          maxLength={500}
          disabled={ouvindo}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ou escreva aqui"
          enterKeyHint="send"
          className={CAMPO}
        />
        <button type="submit" disabled={ouvindo || texto.trim().length < 2} className={PRIMARIO}>
          Ajustar
        </button>
      </form>
      {estado.erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {estado.erro}
        </p>
      )}
    </section>
  );
}
