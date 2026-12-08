"use client";

import { useEffect, useSyncExternalStore } from "react";
import { lerFalas } from "@/lib/client/falas";
import type { FalaReal } from "@/lib/motor/contrato";

// As falas reais da conta, lidas uma vez e divididas entre as telas que as mostram (Sobre você, a pergunta no cartão do post e a linha
// "fala real neste post"). Quem grava devolve a lista nova com `definirFalasReais`, e todas as telas abertas a veem.
let lista: FalasLidas | null = null;
let pedido: Promise<void> | null = null;
const ouvintes = new Set<() => void>();
type FalasLidas = { falas: FalaReal[]; falhou: boolean };

const avisar = () => ouvintes.forEach((f) => f());
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};

/** A lista que a tela acabou de gravar (ou de ler). */
export function definirFalasReais(falas: FalaReal[]) {
  lista = { falas, falhou: false };
  avisar();
}

/** Para os testes e para quando a conta troca: a próxima tela lê de novo. */
export function limparFalasReais() {
  lista = null;
  pedido = null;
  avisar();
}

function carregar(atualizar: boolean) {
  if (pedido || (lista && !atualizar)) return;
  pedido = lerFalas()
    .then(
      (falas) => void (lista = { falas, falhou: false }),
      // Sem sessão ou sem a rota: o bloco não aparece e ninguém insiste.
      () => void (lista = { falas: lista?.falas ?? [], falhou: true }),
    )
    .finally(() => {
      pedido = null;
      avisar();
    });
}

/**
 * As falas da conta. `ativo` falso: nada é pedido. `atualizar`: lê do servidor ao abrir, mesmo com a lista na memória
 * (Sobre você mostra o que a conta tem agora).
 */
export function useFalasReais(ativo: boolean, atualizar = false) {
  const lidas = useSyncExternalStore(
    assinar,
    () => lista,
    () => null,
  );
  useEffect(() => {
    if (ativo) carregar(atualizar);
  }, [ativo, atualizar]);
  return { falas: lidas?.falas ?? [], carregada: lidas !== null, falhou: lidas?.falhou === true };
}
