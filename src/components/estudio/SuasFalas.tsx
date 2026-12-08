"use client";

import { useMemo } from "react";
import { mudarFalas, tirarFala, trocarFala } from "@/lib/client/falas";
import type { ItemMemoria } from "@/lib/client/memoria";
import { AVISO_DA_FALA, EditorDeFalas, PORQUE_DAS_FALAS } from "./FalasReais";
import { historiasLigaveis } from "./historias-ligaveis";
import { definirFalasReais, useFalasReais } from "./useFalasReais";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

/**
 * "Frases que clientes já disseram", em Sobre você (Rodada 19): o que um cliente disse de verdade, cada frase ligada à história a que
 * pertence. O post nunca inventa fala de cliente; com a frase real ele pode citá-la, só no post que conta essa história. Acrescentar,
 * editar e apagar gravam no contexto da conta (`falas_reais`). Sem conta ou sem a rota, não aparece.
 */
export function SuasFalas({ memoria = [] }: { memoria?: ItemMemoria[] }) {
  const { falas, carregada, falhou } = useFalasReais(true, true);
  const historias = useMemo(() => historiasLigaveis(memoria), [memoria]);

  if (falhou && !falas.length) return null;

  return (
    <section id="falas" aria-labelledby="titulo-falas" className="mt-14 scroll-mt-24">
      <h3 id="titulo-falas" className={TITULO}>
        Frases que clientes já disseram
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        {PORQUE_DAS_FALAS} {AVISO_DA_FALA}
      </p>
      {!carregada ? (
        <div className="mt-5 h-24 max-w-xl animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando as suas frases" />
      ) : (
        <div className="mt-5 max-w-xl">
          <EditorDeFalas
            falas={falas}
            historias={historias}
            onAcrescentar={async (nova) => definirFalasReais(await mudarFalas((atuais) => [...atuais, nova]))}
            onEditar={async (id, nova) => definirFalasReais(await mudarFalas((atuais) => trocarFala(atuais, id, nova)))}
            onApagar={async (id) => definirFalasReais(await mudarFalas((atuais) => tirarFala(atuais, id)))}
          />
        </div>
      )}
    </section>
  );
}
