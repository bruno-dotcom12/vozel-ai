"use client";

import { useEffect, useState } from "react";
import type { Personalizacao } from "@/lib/client/artes";
import type { Midia } from "@/lib/client/midias";
import { midiasDoRosto } from "@/lib/client/rosto-no-cartao";
import type { PostGerado } from "@/lib/types";

/**
 * Quais fotos da biblioteca o cartão mostra com o rosto do founder: a da capa e a da chamada final. A foto que ele
 * escolheu no painel Fotos ("midia:<id>") vale mais que a do engine; "Sem rosto neste post" (rosto_midia_id nulo na
 * personalização) tira as duas, a menos que ele escolha uma foto depois.
 */
export function idsDoRostoNoCartao(post: Pick<PostGerado, "rosto_midia_id" | "rosto_fecho_midia_id">, pers: Pick<Personalizacao, "foto" | "rosto_midia_id">): { capa: string | null; fecho: string | null } {
  const doPainel = pers.foto?.startsWith("midia:") ? pers.foto.slice(6) : null;
  const capa = doPainel ?? (pers.rosto_midia_id !== undefined ? pers.rosto_midia_id : (post.rosto_midia_id ?? null));
  const fecho = pers.rosto_midia_id === null ? null : (post.rosto_fecho_midia_id ?? null);
  return { capa: capa || null, fecho: fecho || null };
}

export interface RostoNoCartao {
  capa: string | null;
  fecho: string | null;
  /** A biblioteca, lida uma vez (null: ainda lendo, ou o post não tem foto da biblioteca para conferir). */
  midias: Midia[] | null;
  /** A foto é criada com IA: lido da mídia (origem), nunca da resposta da rota. */
  capaIA: boolean;
  fechoIA: boolean;
}

/** Só pede a biblioteca quando o post tem alguma foto dela; sem a rota ou sem conta, nada de aviso. */
export function useRostoNoCartao(post: PostGerado, pers: Personalizacao): RostoNoCartao {
  const { capa, fecho } = idsDoRostoNoCartao(post, pers);
  const precisa = !!(capa || fecho);
  const [midias, setMidias] = useState<Midia[] | null>(null);
  useEffect(() => {
    if (!precisa) return;
    let vivo = true;
    midiasDoRosto().then(
      (l) => vivo && setMidias(l),
      () => vivo && setMidias([]),
    );
    return () => {
      vivo = false;
    };
  }, [precisa]);
  const ehIA = (id: string | null) => !!id && !!midias?.some((m) => m.id === id && m.origem === "gerada_ia");
  return { capa, fecho, midias, capaIA: ehIA(capa), fechoIA: ehIA(fecho) };
}
