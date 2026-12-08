"use client";

import { FREQUENCIAS, estagioSugerido, type Frequencia } from "@/lib/motor/constantes";
import type { Preferencias } from "@/lib/motor/contrato";
import { Chip } from "./ui";

export type TempoSemana = NonNullable<Preferencias["tempo_semana"]>;
export type GravaVideo = NonNullable<Preferencias["grava_video"]>;

const TEMPOS: { id: TempoSemana; nome: string }[] = [
  { id: "ate_30", nome: "Até 30 min" },
  { id: "ate_1h", nome: "Cerca de 1 hora" },
  { id: "mais_1h", nome: "Mais de 1 hora" },
];

const GRAVA: { id: GravaVideo; nome: string }[] = [
  { id: "sim", nome: "Sim" },
  { id: "nao", nome: "Ainda não" },
];

const SUBTITULO = "font-display text-lg font-semibold tracking-[-0.01em]";

/**
 * "Seu ritmo" (Rodada 9, docs/pesquisa/frequencia-ideal.md, 5.3): duas perguntas escolhem o estágio (quanto tempo por
 * semana e se grava vídeo) e os três estágios aparecem com o tempo do founder ao lado, para escolher pelo tempo e não
 * pelo número de posts. A regra do estágio é do motor (estagioSugerido); a founder pode trocar.
 */
export function SeuRitmo({
  tempo,
  grava,
  frequencia,
  onTempo,
  onGrava,
  onFrequencia,
}: {
  tempo: TempoSemana | undefined;
  grava: GravaVideo | undefined;
  frequencia: Frequencia;
  onTempo: (t: TempoSemana) => void;
  onGrava: (g: GravaVideo) => void;
  onFrequencia: (f: Frequencia) => void;
}) {
  const sugestao = estagioSugerido({ tempo_semana: tempo, grava_video: grava });
  const respondeu = !!tempo || !!grava;
  const semReel = grava === "nao";

  return (
    <section aria-labelledby="titulo-ritmo" className="space-y-5">
      <h3 id="titulo-ritmo" className="sr-only">
        Seu ritmo
      </h3>
      <fieldset>
        <legend className={SUBTITULO}>Quanto tempo por semana você tem para isso?</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {TEMPOS.map((t) => (
            <Chip key={t.id} ativo={tempo === t.id} onClick={() => onTempo(t.id)}>
              {t.nome}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={SUBTITULO}>Você grava vídeo falando para a câmera?</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {GRAVA.map((g) => (
            <Chip key={g.id} ativo={grava === g.id} onClick={() => onGrava(g.id)}>
              {g.nome}
            </Chip>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={SUBTITULO}>Seu ritmo</legend>
        <p className="mt-1 text-sm text-tinta-3">{respondeu ? "Escolha pelo tempo que cabe na sua semana." : "Responda acima e a gente sugere. O padrão é o Constante."}</p>
        <div role="radiogroup" aria-label="Seu ritmo" className="mt-3 space-y-2">
          {FREQUENCIAS.map((f) => {
            const ativo = frequencia === f.id;
            const sugerido = sugestao.frequencia === f.id;
            const mix = semReel && sugerido ? sugestao.mix : f.mix;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => onFrequencia(f.id)}
                className={`flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-2xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${
                  ativo ? "border-tinta bg-tinta text-papel" : "border-tinta/15 bg-white text-tinta hover:border-tinta/40"
                }`}
              >
                <span className="flex items-center gap-2 text-base font-semibold">
                  {f.nome}
                  {sugerido && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ativo ? "bg-papel/15 text-papel" : "bg-pauta/10 text-pauta-escura"}`}>sugerido</span>
                  )}
                </span>
                <span className={`text-sm font-semibold tabular-nums ${ativo ? "text-papel" : "text-tinta"}`}>{f.tempo}</span>
                <span className={`basis-full text-sm ${ativo ? "text-papel/80" : "text-tinta-2"}`}>{mix}</span>
              </button>
            );
          })}
        </div>
        {respondeu && sugestao.porque && <p className="mt-3 text-sm leading-relaxed text-tinta-2">{sugestao.porque}</p>}
        {semReel && (
          <p className="mt-2 text-sm leading-relaxed text-tinta-2">
            Quando quiser gravar, é só responder &quot;Sim&quot; aqui e a pauta volta a ter roteiros de vídeo.
          </p>
        )}
      </fieldset>
    </section>
  );
}
