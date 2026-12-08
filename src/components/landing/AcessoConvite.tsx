"use client";

import { useEffect, useState } from "react";
import { voltaSegura } from "@/lib/auth/retorno";

// Lista de espera com a criação fechada: o aviso de "só convidados" (quando o /app mandou para cá com ?acesso=convite)
// e o link discreto para quem já tem acesso. Lê a busca no navegador para a página continuar estática.

function lerBusca(): URLSearchParams {
  try {
    return new URL(window.location.href).searchParams;
  } catch {
    return new URLSearchParams();
  }
}

/** Uma linha simples quando a pessoa entrou mas ainda não tem convite. */
export function AvisoConvite() {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMostrar(lerBusca().get("acesso") === "convite");
  }, []);
  if (!mostrar) return null;
  return (
    <p role="status" className="mx-auto mt-6 max-w-xl rounded-2xl bg-papel-2 px-4 py-3 text-left text-base leading-relaxed text-tinta">
      Por enquanto o acesso está liberado só para convidados. Entre na lista abaixo e avisamos por e-mail quando abrir para você.
    </p>
  );
}

/** "Já tenho acesso: entrar", levando junto a página do app de onde a pessoa veio (ex.: o link da pauta no e-mail). */
export function LinkEntrar() {
  const [href, setHref] = useState("/entrar");
  useEffect(() => {
    const volta = lerBusca().get("volta");
    const segura = volta ? voltaSegura(volta) : "/app";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (segura !== "/app") setHref(`/entrar?volta=${encodeURIComponent(segura)}`);
  }, []);
  return (
    <p className="mt-4 text-sm text-tinta-3 sm:text-center">
      <a href={href} className="inline-flex min-h-11 items-center underline decoration-tinta/30 underline-offset-4 transition-colors hover:text-tinta hover:decoration-tinta">
        Já tenho acesso: entrar
      </a>
    </p>
  );
}
