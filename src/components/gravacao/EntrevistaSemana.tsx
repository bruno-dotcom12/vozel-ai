"use client";

import { useEffect, useRef, useState } from "react";
import { contaNaTela } from "@/lib/client/conta";
import {
  carregarEntrevista,
  esperarGravacao,
  gravacoesDaEntrevista,
  maisPerguntas,
  mensagemDaGravacao,
  mensagemDoStatus,
  respostasGuardando,
  responderEntrevista,
  semMaisPerguntas,
  type EntrevistaDaSemana,
} from "@/lib/client/gravacao";
import { ErroConta } from "@/lib/client/conta";
import { Gravador } from "./Gravador";

const LINK = "inline-flex min-h-11 items-center text-sm font-medium text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta disabled:cursor-not-allowed disabled:opacity-40";
const BOTAO_2 =
  "tocavel inline-flex h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** Próxima pergunta sem resposta depois de `depoisDe` (dá a volta). null quando todas foram respondidas. */
function proximaSemResposta(e: EntrevistaDaSemana, depoisDe: string | null): string | null {
  const ids = e.perguntas.map((p) => p.id);
  const inicio = depoisDe ? ids.indexOf(depoisDe) + 1 : 0;
  for (let k = 0; k < ids.length; k++) {
    const id = ids[(inicio + k) % ids.length];
    if (!e.respostas[id]) return id;
  }
  return null;
}

/**
 * Pergunta pedida no endereço pelo "Responder com um áudio" do e-mail de domingo:
 * `?aba=memoria&pergunta=<id>&gravar=1`. Lida uma vez, ao abrir.
 */
function perguntaDoEndereco(): { id: string; gravar: boolean } | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  const id = q.get("pergunta");
  return id && /^[\w-]{1,80}$/.test(id) ? { id, gravar: q.get("gravar") === "1" } : null;
}

/** Tira do endereço a pergunta pedida: recarregar a página não volta a puxar para ela. */
function limparEndereco() {
  const url = new URL(window.location.href);
  url.searchParams.delete("pergunta");
  url.searchParams.delete("gravar");
  if (url.href !== window.location.href) window.history.replaceState(null, "", url.href);
}

const DEMORANDO = "Está demorando mais que o normal. Se quiser, grave de novo ou escreva a resposta.";

/**
 * Entrevista da semana: uma pergunta por vez, respondida por áudio (Gravador) ou texto, com o progresso.
 * No fim, avisa que tudo vai para a memória. Precisa da conta (NEXT_PUBLIC_CONTA_ENABLED) e de sessão.
 * Se a página recarregou enquanto um áudio ainda era guardado, a pergunta mostra "Estamos guardando a sua resposta"
 * em vez de pedir de novo, e segue sozinha quando o servidor termina.
 */
export function EntrevistaSemana({ className, onConcluida }: { className?: string; onConcluida?: () => void }) {
  const conta = contaNaTela();
  const [entrevista, setEntrevista] = useState<EntrevistaDaSemana | null>(null);
  const [atual, setAtual] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(conta);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  /** { pergunta_id: gravacao_id } das respostas que o servidor ainda está guardando. */
  const [guardando, setGuardando] = useState<Record<string, string>>({});
  /** Aviso por pergunta quando uma resposta guardada em segundo plano não deu certo. */
  const [avisos, setAvisos] = useState<Record<string, string>>({});
  // "Quero mais perguntas" quando as da semana acabam. Some se o servidor ainda não tem a rota.
  const [mais, setMais] = useState<{ fase: "pronto" | "buscando" | "fora"; aviso: string }>({ fase: "pronto", aviso: "" });
  // Veio do e-mail de domingo: a pergunta pedida abre primeiro e, com `gravar`, o botão Gravar ganha o foco.
  const [pedida] = useState(perguntaDoEndereco);
  const [doEmail, setDoEmail] = useState(false);
  const cartao = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!conta) return;
    let vivo = true;
    carregarEntrevista()
      // Sem a lista de gravações, a tela segue como antes: só não sabe do que ainda está sendo guardado.
      .then((e) => gravacoesDaEntrevista(e.id).then((g) => ({ e, g }), () => ({ e, g: [] })))
      .then(({ e, g }) => {
        if (!vivo) return;
        setEntrevista(e);
        setGuardando(respostasGuardando(e, g));
        const achou = !!pedida && e.perguntas.some((p) => p.id === pedida.id);
        setAtual(achou ? pedida!.id : proximaSemResposta(e, null));
        setDoEmail(achou && pedida!.gravar);
        if (pedida) limparEndereco();
        setErro("");
      })
      .catch((e: unknown) => {
        if (vivo) setErro(mensagemDaGravacao(e).texto);
      })
      .finally(() => {
        if (vivo) setCarregando(false);
      });
    return () => {
      vivo = false;
    };
    // `pedida` é lida uma vez, ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conta, tentativa]);

  // Leva a pessoa até a pergunta e põe o foco no Gravar: um toque e ela já está falando.
  useEffect(() => {
    if (!doEmail || carregando) return;
    const el = cartao.current;
    if (!el) return;
    el.scrollIntoView?.({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    el.querySelector<HTMLButtonElement>("[data-gravar]")?.focus({ preventScroll: true });
  }, [doEmail, carregando]);

  async function registrar(perguntaId: string, resposta: { gravacaoId: string } | { texto: string }) {
    if (!entrevista) return;
    let nova: EntrevistaDaSemana;
    if ("gravacaoId" in resposta) {
      // O servidor já registrou a resposta ao terminar a transcrição; aqui só recarrega. Se por algum motivo ela
      // não entrou, registra agora (responder de novo só substitui).
      nova = await carregarEntrevista();
      if (!nova.respostas[perguntaId]) nova = await responderEntrevista(entrevista.id, perguntaId, resposta);
    } else nova = await responderEntrevista(entrevista.id, perguntaId, resposta);
    setEntrevista(nova);
    // Só anda se a pessoa ainda está nesta pergunta (uma resposta guardada em segundo plano não tira ninguém do lugar).
    setAtual((a) => (a === perguntaId ? proximaSemResposta(nova, perguntaId) : a));
    if (!proximaSemResposta(nova, null)) onConcluida?.();
  }

  // Acompanha as respostas que o servidor ainda está guardando. Terminou bem, registra; deu erro ou demorou demais,
  // a pergunta volta a pedir a resposta com o motivo em cima.
  const chaveGuardando = Object.entries(guardando)
    .map(([p, g]) => `${p}:${g}`)
    .join(",");
  useEffect(() => {
    if (!chaveGuardando) return;
    const ctl = new AbortController();
    const soltar = (pid: string, aviso?: string) => {
      setGuardando((m) => Object.fromEntries(Object.entries(m).filter(([p]) => p !== pid)));
      if (aviso) setAvisos((a) => ({ ...a, [pid]: aviso }));
    };
    for (const par of chaveGuardando.split(",")) {
      const [pid, gid] = par.split(":");
      esperarGravacao(gid, { sinal: ctl.signal })
        .then((s) => {
          if (ctl.signal.aborted) return;
          if (s.status !== "transcrita") return soltar(pid, s.status === "erro" ? mensagemDoStatus(s.erro).texto : DEMORANDO);
          return registrar(pid, { gravacaoId: gid }).then(
            () => soltar(pid),
            (e: unknown) => soltar(pid, mensagemDaGravacao(e).texto),
          );
        })
        .catch((e: unknown) => {
          if (!ctl.signal.aborted) soltar(pid, mensagemDaGravacao(e).texto);
        });
    }
    return () => ctl.abort();
    // `registrar` muda a cada render; a chave resume o que precisa ser acompanhado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveGuardando]);

  async function pedirMais() {
    if (!entrevista || mais.fase !== "pronto") return;
    setMais({ fase: "buscando", aviso: "" });
    try {
      const nova = await maisPerguntas(entrevista.id);
      const proxima = proximaSemResposta(nova, null);
      setEntrevista(nova);
      setAtual(proxima);
      setMais({ fase: "pronto", aviso: proxima ? "" : "Não vieram perguntas novas agora. Grave o que quiser aqui embaixo." });
    } catch (e) {
      if (semMaisPerguntas(e)) setMais({ fase: "fora", aviso: "" });
      else if (e instanceof ErroConta && e.status === 429) setMais({ fase: "fora", aviso: "Por hoje chega de perguntas novas. Amanhã tem mais, e dá para gravar o que quiser aqui embaixo." });
      else setMais({ fase: "pronto", aviso: mensagemDaGravacao(e).texto });
    }
  }

  if (!conta) {
    return (
      <p className={`text-base text-tinta-2 ${className ?? ""}`}>
        A entrevista da semana fica disponível quando você entra na sua conta.
      </p>
    );
  }

  if (carregando) {
    return (
      <div className={className} role="status" aria-live="polite">
        <div className="h-7 w-72 max-w-full animate-pulse rounded-full bg-papel-2" />
        <div className="mt-4 h-5 w-96 max-w-full animate-pulse rounded-full bg-papel-2" />
        <span className="sr-only">Preparando as perguntas da semana</span>
      </div>
    );
  }

  if (!entrevista) {
    return (
      <div className={className}>
        <p role="alert" className="text-base text-pauta-escura">
          {erro || "Não deu para abrir a entrevista agora."}
        </p>
        <button type="button" onClick={() => { setCarregando(true); setTentativa((t) => t + 1); }} className={`${BOTAO_2} mt-4`}>
          Tentar de novo
        </button>
      </div>
    );
  }

  const total = entrevista.perguntas.length;
  const respondidas = entrevista.perguntas.filter((p) => entrevista.respostas[p.id]).length;
  const pergunta = entrevista.perguntas.find((p) => p.id === atual) ?? null;
  const emGuardo = pergunta ? !!guardando[pergunta.id] : false;
  const aviso = pergunta ? avisos[pergunta.id] : undefined;
  const numero = pergunta ? entrevista.perguntas.indexOf(pergunta) + 1 : total;

  return (
    <section className={className} aria-labelledby="entrevista-titulo">
      <div className="flex items-center gap-3">
        <div
          className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white sm:max-w-60"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={respondidas}
          aria-label="Perguntas respondidas"
        >
          <div className="h-full rounded-full bg-pauta transition-[width] duration-300" style={{ width: `${(respondidas / total) * 100}%` }} />
        </div>
        <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-tinta-2" aria-live="polite">
          {respondidas} de {total} respondidas
        </span>
      </div>

      {pergunta ? (
        <div key={pergunta.id} ref={cartao} className="animate-subir mt-6 rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-8">
          <p className="text-sm text-tinta-3">
            Pergunta {numero} de {total}
          </p>
          <h4 id="entrevista-titulo" className="mt-2 text-balance font-display text-2xl font-semibold leading-tight tracking-[-0.02em]">
            {pergunta.texto}
          </h4>
          {/* O `motivo` é o objetivo interno da pergunta (escrito para o motor); não aparece para o founder. */}
          {doEmail && pergunta.id === pedida?.id && !emGuardo && (
            <p className="mt-3 text-base text-tinta-2">Toque em Gravar e fale do seu jeito. Um minuto basta.</p>
          )}
          {emGuardo ? (
            <p role="status" aria-live="polite" className="mt-6 flex items-center gap-3 rounded-2xl bg-papel px-4 py-3 text-base text-tinta-2">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pisca rounded-full bg-pauta" />
              Estamos guardando a sua resposta. Pode seguir, nada se perde.
            </p>
          ) : (
            <>
              {aviso && (
                <p role="alert" className="mt-4 text-sm text-pauta-escura">
                  {aviso}
                </p>
              )}
              <Gravador
                className="mt-6"
                fonte="entrevista"
                perfil="founder"
                pergunta={pergunta.texto}
                entrevistaId={entrevista.id}
                perguntaId={pergunta.id}
                onTranscrito={(r) => {
                  // Texto escrito já foi registrado por onEscrito; o áudio o servidor registra ao transcrever.
                  if (!r.id) return;
                  registrar(pergunta.id, { gravacaoId: r.id }).catch((e: unknown) => setErro(mensagemDaGravacao(e).texto));
                }}
                onEscrito={(texto) => registrar(pergunta.id, { texto })}
              />
            </>
          )}
          {erro && (
            <p role="alert" className="mt-3 text-sm text-pauta-escura">
              {erro}
            </p>
          )}
          {total - respondidas > 1 && (
            <button type="button" onClick={() => { setErro(""); setAtual(proximaSemResposta(entrevista, pergunta.id)); }} className={`${LINK} mt-5`}>
              {emGuardo ? "Responder a próxima enquanto isso" : "Pular esta pergunta por agora"}
            </button>
          )}
        </div>
      ) : (
        <div className="animate-subir mt-6 rounded-3xl border border-tinta/10 bg-white p-5 sm:p-8">
          <h4 id="entrevista-titulo" className="font-display text-2xl font-semibold tracking-[-0.02em]">
            Pronto, isso vai para a sua memória.
          </h4>
          <p className="mt-2 text-base leading-relaxed text-tinta-2">
            Suas respostas viram histórias, opiniões e provas que a gente usa nos próximos posts. Quer continuar? Tem mais perguntas.
          </p>
          {mais.fase !== "fora" && (
            <button type="button" onClick={() => void pedirMais()} disabled={mais.fase === "buscando"} aria-busy={mais.fase === "buscando"} className={`${BOTAO_2} mt-5`}>
              {mais.fase === "buscando" ? "Buscando perguntas…" : "Quero mais perguntas"}
            </button>
          )}
          <p role="status" aria-live="polite" className={mais.aviso ? "mt-3 text-sm text-tinta-2" : "sr-only"}>
            {mais.aviso}
          </p>
        </div>
      )}
    </section>
  );
}
