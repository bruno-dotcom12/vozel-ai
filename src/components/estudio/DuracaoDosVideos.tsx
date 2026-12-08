"use client";

import { useEffect, useState } from "react";
import { ErroConta, carregarContextoConta, gravarContextoConta, type ContextoDaConta } from "@/lib/client/conta";
import type { Preferencias } from "@/lib/motor/contrato";
import { DURACOES, PORQUE_DURACAO, ehDuracao, type DuracaoVideo } from "./duracao";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

/**
 * "Duração dos vídeos", em Sobre você: o padrão (45 a 60 s) ou o curto (30 a 45 s). Fica no contexto da conta
 * (preferencias.duracao_video), o mesmo que "Ajustar antes" grava, e vale a partir da próxima pauta.
 */
export function DuracaoDosVideos() {
  const [ctx, setCtx] = useState<ContextoDaConta | null>(null);
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora">("carregando");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarContextoConta().then(
      (c) => {
        if (!vivo) return;
        setCtx(c);
        setFase("pronta");
      },
      () => vivo && setFase("fora"),
    );
    return () => {
      vivo = false;
    };
  }, []);

  const atual: DuracaoVideo = ehDuracao(ctx?.dados?.duracao_video) ? ctx!.dados!.duracao_video! : "padrao";

  async function escolher(d: DuracaoVideo) {
    if (!ctx || salvando || d === atual) return;
    setSalvando(true);
    setAviso(null);
    const gravar = (c: ContextoDaConta) => gravarContextoConta(c.versao, { ...(c.dados ?? ({} as Preferencias)), duracao_video: d });
    try {
      let novo: ContextoDaConta;
      try {
        novo = await gravar(ctx);
      } catch (e) {
        // Outra tela gravou o contexto antes (versão mudou): relê e grava por cima só a duração.
        if (!(e instanceof ErroConta && e.status === 409)) throw e;
        novo = await gravar(await carregarContextoConta());
      }
      setCtx(novo);
      setAviso({ tipo: "ok", texto: `Pronto. Os roteiros da próxima pauta saem com ${DURACOES.find((x) => x.id === d)?.faixa}.` });
    } catch {
      setAviso({ tipo: "erro", texto: "Não deu para salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (fase === "fora") return null;

  return (
    <section id="duracao-videos" aria-labelledby="titulo-duracao-videos" className="mt-14 scroll-mt-24">
      <h3 id="titulo-duracao-videos" className={TITULO}>
        Duração dos vídeos
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">{PORQUE_DURACAO}</p>
      {fase === "carregando" ? (
        <div className="mt-5 h-14 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando a duração dos vídeos" />
      ) : (
        <div role="radiogroup" aria-labelledby="titulo-duracao-videos" aria-busy={salvando} className="mt-4 flex flex-wrap gap-2">
          {DURACOES.map((d) => {
            const ativo = atual === d.id;
            return (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={ativo}
                disabled={salvando}
                onClick={() => void escolher(d.id)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60 ${
                  ativo ? "border-tinta bg-tinta text-papel" : "border-tinta/20 bg-white text-tinta hover:border-tinta/40"
                }`}
              >
                {d.nome}
                <span className={`font-normal ${ativo ? "text-papel/80" : "text-tinta-3"}`}>{d.faixa}</span>
              </button>
            );
          })}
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
