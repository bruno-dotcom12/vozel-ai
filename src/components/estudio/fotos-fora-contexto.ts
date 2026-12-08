"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { emVoo } from "@/lib/client/em-voo";
import { listarMidias } from "@/lib/client/midias";
import type { Personalizacao } from "@/lib/client/artes";
import type { ContextoRevisao } from "@/lib/motor/revisao";

/**
 * Rodada 8.2 (R2 da auditoria): os ids das fotos que não combinam com o negócio ("Suas fotos"). Com a lista, a capa com
 * uma delas bloqueia a peça na hora, e trocar a foto (ou "Usar mesmo assim") solta. null: sem conta ou sem ler ainda;
 * aí vale o que o servidor mandou na pauta.
 */
export const FotosForaContexto = createContext<ReadonlySet<string> | null>(null);

/** Lê a lista de "Suas fotos" (com a conta). `leitura` muda para reler (a troca de aba relê). */
export function useFotosFora(ativo: boolean, leitura: unknown): ReadonlySet<string> | null {
  const [fora, setFora] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    emVoo("midias-fora", () => listarMidias({ limite: 500 })).then(
      (l) => vivo && setFora(new Set(l.filter((m) => m.fora_do_negocio).map((m) => m.id))),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [ativo, leitura]);
  return ativo ? fora : null;
}

/** O contexto da revisão de um post: a foto da capa da personalização e as fotos fora do negócio. */
export function contextoDaCapa(fora: ReadonlySet<string> | null, pers: Personalizacao | undefined): ContextoRevisao | undefined {
  return fora ? { fotoDaCapa: pers?.foto, fotosForaDoNegocio: fora } : undefined;
}

export const useFotosForaDaConta = () => useContext(FotosForaContexto);
