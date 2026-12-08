"use client";

import { useEffect, useState } from "react";
import { buscarParecidos, textoDoNumero } from "@/lib/client/virais";
import type { RespostaVirais, ViralParecido } from "@/lib/radar/contrato";
import { NICHOS, type Nicho } from "@/lib/types";
import { NotaDaOrigem, ViralMini } from "./ViralMini";

/** Virais que mostramos na grade. */
const LIMITE = 6;
/** Período dos virais em Resultados (o mesmo que viraisDoNicho usa). */
const DIAS = 30;
const TITULO = "font-display text-2xl font-semibold tracking-[-0.02em] sm:text-3xl";

/**
 * Sinal honesto: quanto o post passou do normal do próprio perfil ou, sem isso, compartilhamentos (que dizem "mandaram
 * para alguém"). Curtidas e visualizações soltas não entram: não dizem o que salva nem o que é compartilhado.
 */
export function temSinalHonesto(v: Pick<ViralParecido, "multiplo" | "numero">): boolean {
  if (v.multiplo != null && Number.isFinite(v.multiplo) && v.multiplo > 1) return true;
  return v.numero?.rotulo === "compartilhamentos" && !!textoDoNumero(v);
}

/**
 * O que está rendendo no nicho: até 6 posts reais com o sinal honesto (múltiplo sobre o normal do perfil, ou
 * compartilhamentos), com a nota de onde vieram em cima, junto da frase. O título diz o que a lista é: "agora" só
 * quando há posts do radar; só da base, "Posts fortes do seu nicho".
 * Com `dados` (conta: vieram em /api/conta/resultados) desenha na hora; sem, busca pelo `nicho` na rota pública.
 * Sem nenhum post com sinal honesto, explica quando o radar está lendo; com o radar desligado, a seção não aparece.
 */
export function NichoAgora({ nicho, dados }: { nicho: Nicho; dados?: RespostaVirais | null }) {
  const [buscado, setBuscado] = useState<{ nicho: Nicho; r: RespostaVirais | null } | null>(null);
  const precisaBuscar = dados === undefined;
  useEffect(() => {
    if (!precisaBuscar) return;
    let vivo = true;
    buscarParecidos({ nicho, limite: LIMITE }).then(
      (r) => vivo && setBuscado({ nicho, r }),
      () => vivo && setBuscado({ nicho, r: null }),
    );
    return () => {
      vivo = false;
    };
  }, [nicho, precisaBuscar]);

  const r = precisaBuscar ? (buscado?.nicho === nicho ? buscado.r : undefined) : dados;
  const nome = NICHOS.find((n) => n.id === nicho)?.nome ?? "seu nicho";

  if (r === undefined) {
    return (
      <section aria-labelledby="titulo-nicho-agora" aria-busy="true" className="border-t border-tinta/10 pt-10">
        <h2 id="titulo-nicho-agora" className={TITULO}>
          O que está rendendo no seu nicho
        </h2>
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6" aria-hidden="true">
          {[0, 1, 2].map((k) => (
            <li key={k} className="aspect-[4/6] animate-pulse rounded-2xl bg-papel-2" />
          ))}
        </ul>
      </section>
    );
  }
  if (!r) return null;
  const virais = r.virais.filter(temSinalHonesto).slice(0, LIMITE);

  if (!virais.length) {
    if (!r.radar_ligado) return null;
    return (
      <section aria-labelledby="titulo-nicho-agora" className="border-t border-tinta/10 pt-10">
        <h2 id="titulo-nicho-agora" className={TITULO}>
          O que está rendendo no seu nicho
        </h2>
        <p className="mt-2 max-w-2xl text-tinta-2">
          O radar ainda está lendo os perfis de {nome}, toda noite. Quando um post passar muito do normal do próprio perfil, ele aparece aqui, com o número e o link.
        </p>
      </section>
    );
  }

  const doRadar = virais.some((v) => v.origem === "radar");
  // A frase do nicho só aparece quando fala da mesma origem que a lista (radar com radar, base com base).
  const fraseDaBase = !!r.frase_nicho && /nossa base/i.test(r.frase_nicho);
  const frase = r.frase_nicho && fraseDaBase !== doRadar ? r.frase_nicho : null;

  return (
    <section aria-labelledby="titulo-nicho-agora" className="border-t border-tinta/10 pt-10">
      <div className="max-w-2xl">
        <h2 id="titulo-nicho-agora" className={TITULO}>
          {doRadar ? "O que está rendendo no seu nicho agora" : "Posts fortes do seu nicho"}
        </h2>
        {frase && <p className="mt-3 text-pretty text-lg leading-snug text-tinta sm:text-xl">{frase}</p>}
        <div className="mt-2">
          <NotaDaOrigem virais={virais} radar_ligado={r.radar_ligado} dias={DIAS} nicho={nicho} recorte="nicho" />
        </div>
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        {virais.map((v) => (
          <li key={v.id}>
            <ViralMini viral={v} variante="grade" />
          </li>
        ))}
      </ul>
    </section>
  );
}
