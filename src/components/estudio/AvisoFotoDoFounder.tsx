"use client";

import { useContext, useSyncExternalStore } from "react";
import { EVENTO_PEDIR_FOTO, lerPedirFoto } from "@/lib/client/artes";
import type { PostGerado } from "@/lib/types";
import { ANCORA_ENVIO_FOTOS } from "./kit";
import { OrigensContexto } from "./origens-contexto";

function ouvir(avisar: () => void) {
  window.addEventListener(EVENTO_PEDIR_FOTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(EVENTO_PEDIR_FOTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

/**
 * Rodada 14: o viral deste post mostra o criador e a conta ainda não tem foto do founder marcada como Sou eu
 * (`pedir_foto` de /api/imagem). Só no post do founder: um aviso curto, com o atalho para Suas fotos em Sobre você.
 */
export function AvisoFotoDoFounder({ analiseId, post }: { analiseId: string; post: Pick<PostGerado, "id" | "trilho"> }) {
  const { irPara } = useContext(OrigensContexto);
  const pede = useSyncExternalStore(
    ouvir,
    () => post.trilho === "founder" && lerPedirFoto(analiseId).has(post.id),
    () => false,
  );
  if (!pede) return null;
  return (
    <p className="mt-3 rounded-xl bg-papel px-3 py-2 text-xs leading-snug text-tinta-2" role="status">
      Para usar o formato deste viral, mande uma foto sua em Sobre você.
      {irPara && (
        <>
          {" "}
          <button
            type="button"
            onClick={() => irPara(ANCORA_ENVIO_FOTOS)}
            className="inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Mandar foto
          </button>
        </>
      )}
    </p>
  );
}
