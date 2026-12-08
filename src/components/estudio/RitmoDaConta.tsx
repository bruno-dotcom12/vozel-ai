"use client";

import { useEffect, useState } from "react";
import { SeuRitmo, type GravaVideo, type TempoSemana } from "@/components/onboarding/SeuRitmo";
import { carregarContextoConta, mudarContextoConta } from "@/lib/client/conta";
import { FREQUENCIAS, estagioSugerido, type Frequencia } from "@/lib/motor/constantes";
import type { Preferencias } from "@/lib/motor/contrato";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

/**
 * "Seu ritmo", em Sobre você (Rodada 9): as duas perguntas do onboarding e os três estágios, com o tempo por semana ao
 * lado, gravados no contexto da conta. É aqui que o ajuste de 4 semanas da reunião de sexta leva (#ritmo). Vale a partir
 * da próxima pauta.
 */
export function RitmoDaConta() {
  const [dados, setDados] = useState<Preferencias | null>(null);
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora">("carregando");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarContextoConta().then(
      (c) => {
        if (!vivo) return;
        setDados(c.dados ?? ({} as Preferencias));
        setFase("pronta");
        // Veio do link do e-mail da reunião (#ritmo): rola até aqui depois de carregar.
        if (window.location.hash === "#ritmo") requestAnimationFrame(() => document.getElementById("ritmo")?.scrollIntoView?.({ block: "start" }));
      },
      () => vivo && setFase("fora"),
    );
    return () => {
      vivo = false;
    };
  }, []);

  const tempo = dados?.tempo_semana;
  const grava = dados?.grava_video;
  const frequencia: Frequencia = dados?.frequencia_escolhida ?? estagioSugerido({ tempo_semana: tempo, grava_video: grava }).frequencia;

  async function mudar(mudanca: Partial<Preferencias>) {
    if (!dados || salvando) return;
    const antes = dados;
    setDados({ ...dados, ...mudanca });
    setSalvando(true);
    setAviso(null);
    try {
      const novo = await mudarContextoConta(mudanca);
      setDados(novo.dados);
      const f = novo.dados?.frequencia_escolhida;
      setAviso({ tipo: "ok", texto: `Pronto. A próxima pauta sai no ${FREQUENCIAS.find((x) => x.id === f)?.nome ?? "Constante"}.` });
    } catch {
      setDados(antes);
      setAviso({ tipo: "erro", texto: "Não deu para salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (fase === "fora") return null;

  return (
    <section id="ritmo" aria-labelledby="titulo-ritmo-conta" aria-busy={salvando} className="mt-14 scroll-mt-24">
      <h3 id="titulo-ritmo-conta" className={TITULO}>
        Seu ritmo
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">Quantos posts por semana, pelo tempo que cabe na sua semana. A cada 4 semanas, a gente sugere ajustar.</p>
      {fase === "carregando" ? (
        <div className="mt-5 h-48 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando o seu ritmo" />
      ) : (
        <div className="mt-5 rounded-3xl border border-tinta/10 bg-white px-5 py-5 sm:px-6">
          <SeuRitmo
            tempo={tempo}
            grava={grava}
            frequencia={frequencia}
            onTempo={(t: TempoSemana) => void mudar({ tempo_semana: t, frequencia_escolhida: estagioSugerido({ tempo_semana: t, grava_video: grava }).frequencia })}
            onGrava={(g: GravaVideo) => void mudar({ grava_video: g, frequencia_escolhida: estagioSugerido({ tempo_semana: tempo, grava_video: g }).frequencia })}
            onFrequencia={(f) => void mudar({ frequencia_escolhida: f })}
          />
        </div>
      )}
      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
