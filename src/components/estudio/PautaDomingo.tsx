"use client";

import { useEffect, useState } from "react";
import { ErroConta } from "@/lib/client/conta";
import { gravarEmailSemanal, lerEmailSemanal, rotuloHora, type EmailSemanal } from "@/lib/client/email-semanal";

/** Horários oferecidos no domingo (Brasília): de manhã cedo até a noite. */
const HORAS = Array.from({ length: 16 }, (_, i) => i + 6);

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

/**
 * "Receber a pauta no domingo", em "Sobre você": liga ou desliga o e-mail de domingo e escolhe o horário.
 * O e-mail traz os posts da semana para aprovar e a pergunta da semana para responder com um áudio.
 * Sem a rota no servidor (ou sem conta), não aparece; com o envio desligado no servidor, explica e não deixa mexer.
 */
export function PautaDomingo() {
  const [estado, setEstado] = useState<EmailSemanal | null>(null);
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora" | "erro">("carregando");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    lerEmailSemanal().then(
      (e) => {
        if (!vivo) return;
        setEstado(e);
        setFase("pronta");
      },
      (e: unknown) => {
        if (!vivo) return;
        // Rota ainda não existe ou sem sessão: o bloco simplesmente não aparece.
        setFase(e instanceof ErroConta && (e.status === 404 || e.status === 401) ? "fora" : "erro");
      },
    );
    return () => {
      vivo = false;
    };
  }, []);

  async function mudar(mudanca: { ligado?: boolean; hora?: number }) {
    if (!estado || salvando) return;
    const antes = estado;
    setEstado({ ...estado, ...mudanca });
    setSalvando(true);
    setAviso(null);
    try {
      const novo = await gravarEmailSemanal(mudanca);
      setEstado(novo);
      setAviso({ tipo: "ok", texto: novo.ligado ? `Pronto. A pauta chega no domingo às ${rotuloHora(novo.hora)}.` : "Pronto. O e-mail de domingo está desligado." });
    } catch (e) {
      setEstado(antes);
      setAviso({ tipo: "erro", texto: e instanceof ErroConta && e.status !== 0 ? "Não deu para salvar agora. Tente de novo." : "Sem conexão agora. Confira a internet e tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (fase === "fora") return null;

  return (
    <section id="pauta-domingo" aria-labelledby="titulo-pauta-domingo" className="mt-14 scroll-mt-24">
      <h3 id="titulo-pauta-domingo" className={TITULO}>
        Pauta de domingo por e-mail
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        Todo domingo, a pauta da semana chega no seu e-mail com os posts prontos para aprovar e uma pergunta para você responder com um áudio.
      </p>

      {fase === "carregando" && <div className="mt-5 h-20 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando a opção do e-mail" />}

      {fase === "erro" && (
        <p role="alert" className="mt-5 text-sm text-tinta-2">
          Não deu para ler essa opção agora. Recarregue a página para tentar de novo.
        </p>
      )}

      {fase === "pronta" && estado && (
        <div className="mt-5 rounded-3xl border border-tinta/10 bg-white px-5 py-4 sm:px-6">
          {!estado.disponivel ? (
            <p className="text-base text-tinta-2">
              O envio por e-mail ainda não está ligado. Quando estiver, é só voltar aqui e ligar; nada do que você já fez muda.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4">
                <span id="rotulo-pauta-domingo" className="text-base font-semibold text-tinta">
                  Receber a pauta no domingo
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={estado.ligado}
                  aria-labelledby="rotulo-pauta-domingo"
                  aria-busy={salvando}
                  onClick={() => void mudar({ ligado: !estado.ligado })}
                  className="group relative inline-flex h-11 w-16 shrink-0 items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  <span aria-hidden="true" className={`absolute inset-x-1 h-7 rounded-full transition-colors ${estado.ligado ? "bg-aprovado" : "bg-tinta/20"}`} />
                  <span aria-hidden="true" className={`absolute h-5 w-5 rounded-full bg-white shadow transition-transform ${estado.ligado ? "translate-x-9" : "translate-x-2"}`} />
                </button>
              </div>
              {estado.ligado && (
                <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-tinta/10 pt-3">
                  <label htmlFor="hora-pauta-domingo" className="text-sm text-tinta-2">
                    Horário (de Brasília)
                  </label>
                  <select
                    id="hora-pauta-domingo"
                    value={estado.hora}
                    disabled={salvando}
                    onChange={(e) => void mudar({ hora: Number(e.target.value) })}
                    className="h-11 rounded-full border border-tinta/20 bg-white px-4 text-base text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60"
                  >
                    {(HORAS.includes(estado.hora) ? HORAS : [...HORAS, estado.hora].sort((a, b) => a - b)).map((h) => (
                      <option key={h} value={h}>
                        {rotuloHora(h)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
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
