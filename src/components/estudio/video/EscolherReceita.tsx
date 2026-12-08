"use client";

import { useId } from "react";
import type { EdicaoVideo } from "@/lib/video/contrato";
import { TAMANHOS_DA_TELA, opcoesDeLegenda, tamanhoDaEdicao, type IdDoTamanho } from "@/lib/video/legenda-escolha";
import type { IdDaReceitaDeLegenda } from "@/lib/video/legenda-catalogo";
import { LegendaDaReceitaNaTela } from "./LegendaDaReceitaNaTela";
import { CameraDeExemplo } from "./Previa";

const AMOSTRA = [
  { indice: 0, texto: "o preço" },
  { indice: 1, texto: "subiu" },
  { indice: 2, texto: "81%" },
];

/**
 * Escolha do jeito da legenda: as 11 receitas do catálogo com uma miniatura de cada (a recomendada primeiro, com selo) e, logo abaixo, o tamanho (P, M, G, GG). Tudo vale para o vídeo inteiro e a
 * prévia grande muda na hora. Sem receita escolhida, vale o estilo simples de antes (fica nos botões abaixo).
 */
export function EscolherReceita({ edicao, onReceita, onTamanho }: { edicao: EdicaoVideo; onReceita: (id: IdDaReceitaDeLegenda | null) => void; onTamanho: (id: IdDoTamanho) => void }) {
  const nome = useId();
  const escolhida = edicao.legenda.receita ?? null;
  const opcoes = opcoesDeLegenda(edicao);
  const tamanho = tamanhoDaEdicao(edicao);
  return (
    <div>
      <div role="radiogroup" aria-label="Jeito da legenda" className="-mx-1 flex snap-x items-start gap-2.5 overflow-x-auto px-1 pb-1">
        {opcoes.map((o) => {
          const marcado = escolhida === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={marcado}
              aria-describedby={`${nome}-${o.id}`}
              onClick={() => onReceita(marcado ? null : o.id)}
              className="group w-[6.5rem] shrink-0 snap-start text-left focus-visible:outline-none"
            >
              <span
                aria-hidden="true"
                className={`relative block aspect-[9/13] overflow-hidden rounded-2xl ring-offset-2 ring-offset-papel transition [container-type:inline-size] group-focus-visible:ring-2 group-focus-visible:ring-pauta ${marcado ? "ring-2 ring-tinta" : "ring-1 ring-tinta/15 group-hover:ring-tinta/40"}`}
              >
                <CameraDeExemplo />
                <span className="absolute inset-x-[5%] bottom-[22%] flex justify-center">
                  <LegendaDaReceitaNaTela receita={o.id} palavras={AMOSTRA} falada={1} acento={edicao.legenda.cor_destaque} escala={1.5} />
                </span>
              </span>
              <span className={`mt-1.5 block text-xs leading-tight ${marcado ? "font-semibold text-tinta" : "text-tinta-2"}`}>{o.nome}</span>
              {o.recomendada && <span className="mt-0.5 inline-block rounded-full bg-pauta/15 px-2 py-0.5 text-[0.68rem] font-semibold text-pauta-escura">Recomendada</span>}
              {o.soImpacto && <span className="mt-0.5 block text-[0.68rem] leading-tight text-tinta-3">Cobre o rosto</span>}
              <span id={`${nome}-${o.id}`} className="sr-only">
                {o.bomPara}
              </span>
            </button>
          );
        })}
      </div>
      {edicao.legenda.receita_motivo && <p className="mt-1.5 text-xs leading-relaxed text-tinta-3">{edicao.legenda.receita_motivo}</p>}
      {escolhida && <p className="mt-1.5 text-xs leading-relaxed text-tinta-2">{opcoes.find((o) => o.id === escolhida)?.bomPara}</p>}
      <fieldset className="mt-3 flex flex-wrap items-center gap-2">
        <legend className="sr-only">Tamanho da legenda</legend>
        <span aria-hidden="true" className="text-xs font-medium text-tinta-3">
          Tamanho
        </span>
        {TAMANHOS_DA_TELA.map((t) => (
          <label key={t.id} className="cursor-pointer">
            <input type="radio" name="tamanho-da-legenda" value={t.id} checked={tamanho === t.id} onChange={() => onTamanho(t.id)} aria-label={`${t.nome} (${t.id})`} className="peer sr-only" />
            <span className="inline-flex h-11 min-w-11 items-center justify-center rounded-full border border-tinta/15 px-3 text-sm font-semibold text-tinta-2 transition peer-checked:border-tinta peer-checked:bg-tinta peer-checked:text-papel peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pauta">
              {t.id}
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
