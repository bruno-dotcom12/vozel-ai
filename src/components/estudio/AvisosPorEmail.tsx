"use client";

import { useEffect, useState } from "react";
import { ErroConta } from "@/lib/client/conta";
import { gravarAvisos, lerAvisos, mensagemDosAvisos, type Avisos, type ChaveAviso } from "@/lib/client/avisos";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

const OPCOES: { chave: ChaveAviso; nome: string; explica: string }[] = [
  { chave: "reuniao", nome: "Reunião de sexta", explica: "Toda sexta, o que funcionou na semana, por quê e o que muda na próxima pauta." },
  { chave: "primeira_hora", nome: "Comentários na primeira hora", explica: "Quando um post seu recebe comentários logo que sai, para você responder enquanto ele ainda corre." },
  { chave: "linkedin_comentarios", nome: "Comentários no LinkedIn", explica: "O LinkedIn não deixa responder daqui: avisamos com o link e um rascunho para você responder no app." },
  { chave: "perfis_alvo", nome: "Lembrete dos perfis do LinkedIn", explica: "Um lembrete por dia com os perfis que você escolheu, para comentar nos posts deles." },
];

/** Interruptor no mesmo desenho do "Receber a pauta no domingo". */
function Interruptor({ ligado, rotulo, ocupado, onMudar }: { ligado: boolean; rotulo: string; ocupado: boolean; onMudar: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-labelledby={rotulo}
      aria-busy={ocupado}
      onClick={onMudar}
      className="relative inline-flex h-11 w-16 shrink-0 items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
    >
      <span aria-hidden="true" className={`absolute inset-x-1 h-7 rounded-full transition-colors ${ligado ? "bg-aprovado" : "bg-tinta/20"}`} />
      <span aria-hidden="true" className={`absolute h-5 w-5 rounded-full bg-white shadow transition-transform ${ligado ? "translate-x-9" : "translate-x-2"}`} />
    </button>
  );
}

/**
 * "Avisos por e-mail", em Sobre você: a reunião de sexta, a primeira hora, os comentários do LinkedIn e o lembrete
 * dos perfis-alvo. Os e-mails levam para cá (#avisos). Sem a rota ou sem conta, não aparece.
 */
export function AvisosPorEmail() {
  const [avisos, setAvisos] = useState<Avisos | null>(null);
  const [fora, setFora] = useState(false);
  const [salvando, setSalvando] = useState<ChaveAviso | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    lerAvisos().then(
      (a) => {
        if (!vivo) return;
        setAvisos(a);
        // Veio do link do e-mail: rola até aqui depois de carregar.
        if (window.location.hash === "#avisos") requestAnimationFrame(() => document.getElementById("avisos")?.scrollIntoView?.({ block: "start" }));
      },
      (e: unknown) => {
        if (!vivo) return;
        if (e instanceof ErroConta && (e.status === 404 || e.status === 401)) setFora(true);
        else setErro(mensagemDosAvisos(e));
      },
    );
    return () => {
      vivo = false;
    };
  }, []);

  async function mudar(chave: ChaveAviso) {
    if (!avisos || salvando) return;
    const antes = avisos;
    setAvisos({ ...avisos, [chave]: !avisos[chave] });
    setSalvando(chave);
    setErro("");
    try {
      setAvisos(await gravarAvisos({ [chave]: !antes[chave] }));
    } catch (e) {
      setAvisos(antes);
      setErro(mensagemDosAvisos(e));
    } finally {
      setSalvando(null);
    }
  }

  // Desligado no servidor: nada para a founder fazer aqui, então a seção não aparece (P-e da auditoria).
  if (fora || avisos?.disponivel === false) return null;

  return (
    <section id="avisos" aria-labelledby="titulo-avisos" className="mt-14 scroll-mt-24">
      <h3 id="titulo-avisos" className={TITULO}>
        Avisos por e-mail
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">Escolha o que vale um e-mail. O resto fica só aqui no painel.</p>
      {!avisos ? (
        !erro && <div className="mt-5 h-40 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando os avisos" />
      ) : (
        <ul className="mt-5 divide-y divide-tinta/10 rounded-3xl border border-tinta/10 bg-white px-5 sm:px-6">
          {OPCOES.map((o) => (
            <li key={o.chave} className="flex items-center justify-between gap-4 py-3.5">
              <div className="min-w-0">
                <p id={`aviso-${o.chave}`} className="text-base font-semibold text-tinta">
                  {o.nome}
                </p>
                <p className="mt-0.5 text-sm leading-snug text-tinta-2">{o.explica}</p>
              </div>
              <Interruptor ligado={avisos[o.chave]} rotulo={`aviso-${o.chave}`} ocupado={salvando === o.chave} onMudar={() => void mudar(o.chave)} />
            </li>
          ))}
        </ul>
      )}
      {erro && (
        <p role="alert" className="mt-3 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </section>
  );
}
