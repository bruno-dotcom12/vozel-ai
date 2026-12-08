"use client";

import { useState, useSyncExternalStore } from "react";
import { mensagemRetornoCanva } from "@/lib/client/canva";

const lerParametro = () => new URLSearchParams(window.location.search).get("canva");
const semAssinatura = () => () => {};

/**
 * A aba que foi ao Canva pode voltar ao app com `?canva=` (voltou, cancelado, expirou, desligado, erro).
 * Mostra uma linha dizendo o que aconteceu; fechar tira o parâmetro da URL.
 */
export function AvisoCanva() {
  // Só no navegador: no servidor não há parâmetro, e a primeira pintura bate com o HTML.
  const valor = useSyncExternalStore(semAssinatura, lerParametro, () => null);
  const [fechado, setFechado] = useState(false);
  const aviso = mensagemRetornoCanva(valor);
  if (!aviso || fechado) return null;

  function fechar() {
    setFechado(true);
    const url = new URL(window.location.href);
    url.searchParams.delete("canva");
    window.history.replaceState(null, "", url.href);
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
      <p
        role={aviso.tipo === "erro" ? "alert" : "status"}
        className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-sm leading-snug ${aviso.tipo === "erro" ? "bg-pauta/10 text-pauta-escura" : "bg-aprovado/10 text-tinta"}`}
      >
        <span className="min-w-0 flex-1">{aviso.texto}</span>
        <button
          type="button"
          onClick={fechar}
          className="shrink-0 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Fechar
        </button>
      </p>
    </div>
  );
}
