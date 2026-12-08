"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef } from "react";
import { urlArte } from "@/lib/client/artes";
import { analiseProvisoria, precisaCapa } from "@/lib/client/capas";
import { NICHOS, type BrandProfile } from "@/lib/types";
import type { EstadoAoVivo } from "./useGeracao";
import { useCapasAoVivo } from "./useCapas";

/** Depois do "posts_prontos", a tela espera as capas no máximo isso antes de abrir o painel (a capa segue lá). */
export const ESPERA_MAXIMA_CAPAS_MS = 40_000;

/**
 * A geração ao vivo: a pesquisa no topo e um cartão por post (escrevendo, pintando a capa, pronto).
 * Os posts são escritos ao mesmo tempo e chegam fora de ordem: cada um cai no seu lugar pelo índice.
 * Um post só aparece como pronto com o texto e a capa. Com `postsProntos` (o motor fechou os textos), quando as
 * capas terminam a tela chama `onPronto` e o painel abre; o que falta (calendário, roteiros) chega depois.
 */
export function AoVivo({
  estado,
  quantidade,
  totalVirais,
  viraisPorNicho,
  brand,
  nicho,
  publico,
  postsProntos = false,
  onPronto,
}: {
  estado: EstadoAoVivo;
  quantidade: number;
  totalVirais: number;
  /** Posts da base por nicho: com o nicho conhecido, a tela diz o número do nicho, não o da base inteira. */
  viraisPorNicho?: Partial<Record<string, number>>;
  brand: BrandProfile;
  nicho?: string;
  publico?: string;
  postsProntos?: boolean;
  onPronto?: () => void;
}) {
  // Em ordem de índice (chegam fora de ordem), para a análise provisória e as capas seguirem a pauta.
  const prontos = Object.entries(estado.posts)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, p]) => p);
  // Posts em checagem (evento "capa"): a capa começa a ser pintada antes do texto final chegar.
  const emChecagem = Object.entries(estado.capas ?? {})
    .filter(([i]) => !estado.posts[Number(i)])
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, p]) => p);
  // O id da análise vem de qualquer post que já chegou: a capa fica guardada por análise e post, e o painel a reaproveita.
  const analiseId = (prontos[0]?.post.id ?? emChecagem[0]?.id)?.replace(/-p\d+$/, "") ?? "ao-vivo";
  const provisoria = useMemo(
    () => analiseProvisoria({ id: analiseId, brand, posts: prontos.map((p) => p.post), nicho, publico }),
    [analiseId, brand, prontos, nicho, publico],
  );
  const paraPintar = useMemo(() => [...prontos.filter((p) => p.previa).map((p) => p.post), ...emChecagem], [prontos, emChecagem]);
  const capas = useCapasAoVivo(provisoria, paraPintar);
  const escrevendo = estado.escrevendo;
  // Se o motor mandar um post além do pedido, ele aparece em vez de sumir.
  const total = Math.max(quantidade, ...Object.keys(estado.posts).map((k) => Number(k) + 1), (escrevendo?.indice ?? -1) + 1);
  // Capa terminou (ou não precisa): só as prévias ao vivo pedem capa aqui; as outras o painel pede.
  const capaFeita = (p: (typeof prontos)[number]) => {
    if (!p.previa || !precisaCapa(provisoria, p.post)) return true;
    const e = capas[p.post.id]?.estado;
    return e === "pronta" || e === "erro";
  };
  const completos = prontos.filter(capaFeita).length;
  const textosProntos = prontos.length >= total;
  const tudoPronto = postsProntos && textosProntos && completos >= prontos.length;

  // A função muda a cada render de quem usa; o prazo das capas não deve recomeçar por isso.
  const aoPronto = useRef(onPronto);
  useEffect(() => {
    aoPronto.current = onPronto;
  });
  useEffect(() => {
    if (!postsProntos) return;
    if (tudoPronto) {
      aoPronto.current?.();
      return;
    }
    // Capa demorando demais não segura o founder: o painel abre e a capa entra lá quando ficar pronta.
    const t = setTimeout(() => aoPronto.current?.(), ESPERA_MAXIMA_CAPAS_MS);
    return () => clearTimeout(t);
  }, [postsProntos, tudoPronto]);

  const r = estado.resumo;
  const nomeNicho = NICHOS.find((n) => n.id === nicho)?.nome;
  const doNicho = nomeNicho && viraisPorNicho?.[nicho!] ? { nome: nomeNicho, total: viraisPorNicho[nicho!]! } : null;
  const linha = tudoPronto
    ? "Posts prontos. Abrindo."
    : textosProntos
      ? completos < prontos.length
        ? `Textos prontos. Pintando ${prontos.length - completos === 1 ? "a última capa" : `as últimas ${prontos.length - completos} capas`}.`
        : postsProntos
          ? "Posts prontos. Abrindo."
          : "Posts prontos. Fechando o calendário e os roteiros."
      : prontos.length
        ? `${completos} de ${total} posts prontos. Os outros estão sendo escritos ao mesmo tempo, e as capas chegam em seguida.`
        : `Escrevendo os ${total} posts ao mesmo tempo. As capas chegam em seguida.`;

  return (
    <div className="animate-subir rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-7" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 truncate font-display text-lg font-semibold tracking-[-0.01em]">Criando os posts da {brand.nome}</p>
        <span className="flex shrink-0 items-center gap-2 rounded-full bg-papel px-3 py-1 text-xs font-medium text-tinta-2">
          <span className="h-2 w-2 animate-pisca rounded-full bg-pauta" /> ao vivo
        </span>
      </div>
      <p className="mt-1 text-sm text-tinta-2">{linha}</p>

      <ul className="mt-4 flex flex-wrap gap-2 text-xs text-tinta-2">
        <li className="rounded-full border border-tinta/10 bg-papel px-3 py-1">
          {doNicho ? (
            <>
              Comparamos com <strong className="text-tinta">{doNicho.total} posts fortes de {doNicho.nome}</strong>
            </>
          ) : (
            <>
              Comparamos com <strong className="text-tinta">{totalVirais} posts que deram certo</strong>
            </>
          )}
          {r?.virais_ao_vivo ? (
            <>
              {" "}
              e <strong className="text-tinta">{r.virais_ao_vivo} recentes</strong> do seu mercado
            </>
          ) : null}
        </li>
        {r?.concorrentes.length ? (
          <li className="rounded-full border border-tinta/10 bg-papel px-3 py-1">
            <strong className="text-tinta">{r.concorrentes.length} concorrentes</strong>: {r.concorrentes.join(", ")}
          </li>
        ) : null}
        {r?.em_alta.length ? (
          <li className="rounded-full border border-tinta/10 bg-papel px-3 py-1">
            Em alta: <strong className="text-tinta">{r.em_alta.slice(0, 2).join(", ")}</strong>
          </li>
        ) : null}
      </ul>

      <ol className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Array.from({ length: total }).map((_, i) => {
          const pronto = estado.posts[i];
          if (pronto) {
            const capa = capas[pronto.post.id];
            return (
              <li key={i} className="overflow-hidden rounded-2xl border border-tinta/10 bg-papel">
                <div className="relative aspect-[4/5]">
                  <img
                    src={urlArte(provisoria, pronto.post, { slide: 0, tamanho: "feed", foto: capa?.url ?? null })}
                    alt={`Post ${i + 1}: ${pronto.post.gancho}`}
                    className="h-full w-full object-cover"
                  />
                  {capa?.estado === "pintando" && (
                    <div className="absolute inset-x-0 top-0 flex h-1/2 items-center justify-center overflow-hidden">
                      {capa.parcial ? (
                        <img src={capa.parcial} alt="" className="absolute inset-0 h-full w-full scale-105 object-cover blur-sm" />
                      ) : (
                        <div className="absolute inset-0 animate-pulse bg-papel-3/70" />
                      )}
                      <span className="relative rounded-full bg-tinta/80 px-3 py-1 text-[11px] font-semibold text-papel">Pintando a capa…</span>
                    </div>
                  )}
                </div>
                {capaFeita(pronto) ? (
                  <p className="px-3 py-2 text-[11px] font-semibold text-aprovado">✓ Post {i + 1} pronto</p>
                ) : (
                  <p className="px-3 py-2 text-[11px] font-semibold text-tinta-3">Post {i + 1}: texto pronto, falta a capa</p>
                )}
              </li>
            );
          }
          const checando = estado.capas?.[i];
          if (checando) {
            // Texto escrito, em checagem: a capa já pinta ao fundo; o texto cru não aparece.
            const capa = capas[checando.id];
            return (
              <li key={i} className="relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl border border-tinta/10 bg-papel p-3">
                {capa?.url || capa?.parcial ? (
                  <img src={capa.url ?? capa.parcial} alt="" className={`absolute inset-0 h-full w-full object-cover ${capa.url ? "" : "scale-105 blur-sm"}`} />
                ) : (
                  <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-papel-3/60" />
                )}
                <div className="relative rounded-xl bg-white/90 px-2.5 py-2 backdrop-blur-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-tinta-2">Conferindo o texto…</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-tinta-3">{capa?.url ? "Capa pronta." : "A capa já está sendo pintada."}</p>
                </div>
              </li>
            );
          }
          if (escrevendo?.indice === i) {
            return (
              <li key={i} className="flex aspect-[4/5] flex-col justify-end rounded-2xl border border-pauta/30 bg-papel p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-pauta-escura">Escrevendo…</p>
                {escrevendo.gancho ? <p className="mt-1 font-display text-base font-semibold leading-tight text-tinta">{escrevendo.gancho}</p> : null}
                <span className="mt-1 inline-block h-4 w-0.5 animate-pisca bg-pauta" aria-hidden="true" />
              </li>
            );
          }
          return (
            // Sendo escrito em paralelo, sem gancho ainda: as linhas pulsam no lugar do texto.
            <li key={i} className="flex aspect-[4/5] flex-col justify-end gap-2 rounded-2xl bg-papel p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-tinta-3">Escrevendo…</p>
              <span className="h-2.5 w-4/5 animate-pulse rounded bg-papel-3" />
              <span className="h-2.5 w-3/5 animate-pulse rounded bg-papel-3" />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
