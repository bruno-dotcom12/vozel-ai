"use client";

import { useId, useMemo } from "react";
import type { EdicaoVideo } from "@/lib/video/contrato";
import { entradaDoEstilo } from "@/lib/video/musicas-apps";
import { opcoesDeMusica, tomPelaEnergia } from "@/lib/video/musica-escolha";

type Musica = NonNullable<EdicaoVideo["musica"]>;

const minutos = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * Música do vídeo: o interruptor (ligada de padrão) e a escolha da faixa entre as licenciadas, a recomendada para o tom do vídeo primeiro. A faixa fica baixinha e abaixa quando a pessoa fala. Para ouvir, o
 * link leva à página oficial da faixa; a gente não toca nem entrega o arquivo fora do vídeo. Vale como qualquer edição: mudou, o vídeo é gerado de novo.
 */
export function TrilhaDoVideo({ edicao, semente, onMusica, onTique }: { edicao: EdicaoVideo; semente: string; onMusica: (m: Musica) => void; onTique?: (ligado: boolean) => void }) {
  const id = useId();
  const ativa = edicao.musica?.ativa !== false;
  const energia = entradaDoEstilo(edicao.estilo_edicao?.id, edicao.estilo_edicao?.ritmo).energia;
  const opcoes = useMemo(() => opcoesDeMusica({ semente, tom: tomPelaEnergia(energia) }), [semente, energia]);
  const tique = edicao.tique_teclado !== false;
  const escolhida = edicao.musica?.faixa ?? opcoes[0]?.id ?? null;
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta">
        <input
          type="checkbox"
          role="switch"
          checked={ativa}
          onChange={(e) => onMusica({ ativa: e.target.checked, faixa: edicao.musica?.faixa ?? null })}
          aria-describedby={`${id}-ajuda`}
          className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-tinta,#16130f)]"
        />
        <span>
          <span className="block text-sm font-semibold text-tinta">{ativa ? "Música de fundo ligada" : "Música de fundo desligada"}</span>
          <span id={`${id}-ajuda`} className="mt-0.5 block text-sm leading-relaxed text-tinta-2">
            {ativa ? "Fica baixinha e abaixa quando você fala." : "O vídeo sai só com a sua voz."}
          </span>
        </span>
      </label>
      {onTique && (
        <label className="mt-1 flex min-h-11 cursor-pointer items-start gap-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta">
          <input type="checkbox" role="switch" checked={tique} onChange={(e) => onTique(e.target.checked)} aria-describedby={`${id}-tique`} className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-tinta,#16130f)]" />
          <span>
            <span className="block text-sm font-semibold text-tinta">{tique ? "Som de teclado ligado" : "Som de teclado desligado"}</span>
            <span id={`${id}-tique`} className="mt-0.5 block text-sm leading-relaxed text-tinta-2">
              Um toque leve de teclado quando as palavras aparecem. Vale com ou sem música.
            </span>
          </span>
        </label>
      )}
      {ativa && (
        <ul role="radiogroup" aria-label="Faixa da música" className="mt-2 divide-y divide-tinta/10">
          {opcoes.map((o) => {
            const marcada = escolhida === o.id;
            return (
              <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta">
                  <input
                    type="radio"
                    name={`${id}-faixa`}
                    checked={marcada}
                    onChange={() => onMusica({ ativa: true, faixa: o.recomendada ? null : o.id })}
                    className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-tinta,#16130f)]"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`text-sm ${marcada ? "font-semibold" : "font-medium"} text-tinta`}>{o.titulo}</span>
                      {o.recomendada && <span className="rounded-full bg-pauta/15 px-2 py-0.5 text-[11px] font-semibold text-pauta-escura">Recomendada</span>}
                    </span>
                    <span className="block text-xs leading-relaxed text-tinta-3">
                      {o.autor} · {minutos(o.duracao_s)} · {o.porque}
                    </span>
                  </span>
                </label>
                <a
                  href={o.pagina}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Ouvir ${o.titulo} na página oficial`}
                  className="inline-flex min-h-11 items-center text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Ouvir
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
