"use client";

import Link from "next/link";
import { criacaoAberta, LINK_ESPERA } from "@/lib/criacao";
import { useDentro } from "./useDentro";

/** Evento que o Estudio escuta para abrir o campo de URL e levar o foco até ele. */
export const EVENTO_COMECAR = "socialai:comecar";

export function BotaoComecar({ className }: { className: string }) {
  const dentro = useDentro();
  // Quem já tem conta vai direto ao painel, na última pauta (com a criação aberta ou não).
  if (dentro)
    return (
      <Link href="/app" className={className}>
        Abrir meu painel
      </Link>
    );
  // Com a criação pausada, todo "Começar agora" da landing vira convite para a lista de espera.
  if (!criacaoAberta()) {
    return (
      <Link href={LINK_ESPERA} className={className}>
        Quero testar primeiro
      </Link>
    );
  }
  return (
    <a
      href="#topo"
      onClick={(e) => {
        e.preventDefault();
        window.dispatchEvent(new Event(EVENTO_COMECAR));
      }}
      className={className}
    >
      Começar agora
    </a>
  );
}
