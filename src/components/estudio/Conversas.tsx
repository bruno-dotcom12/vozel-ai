"use client";

import { useCallback, useEffect, useState } from "react";
import {
  NOME_DA_CLASSE,
  decidirMensagem,
  desfazerResposta,
  esperaVoce,
  haQuanto,
  lerCaixa,
  mensagemDaCaixa,
  ordenarFila,
  responder,
  responderPergunta,
  sincronizarCaixa,
  type Caixa,
  type ClasseDaMensagem,
  type MensagemDaCaixa,
  type RespostaDaCaixa,
} from "@/lib/client/caixa";
import { emVoo } from "@/lib/client/em-voo";
import { Clientes } from "./Clientes";

/** De quanto em quanto tempo a caixa relê sozinha enquanto o painel está aberto. */
const INTERVALO_CAIXA_MS = 90_000;

/**
 * A caixa do painel: lê ao abrir e de tempos em tempos (só com a conta). `disponivel` falso ou a rota ainda fora do
 * ar: a aba Conversas não aparece. `abrir` puxa o histórico da rede uma vez (sincronizar) e relê.
 */
export function useCaixa(ativo: boolean) {
  const [caixa, setCaixa] = useState<Caixa | null>(null);
  const [leitura, setLeitura] = useState(0);
  const reler = useCallback(() => setLeitura((n) => n + 1), []);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    emVoo(`caixa:${leitura}`, () => lerCaixa({ abertas: true })).then(
      (c) => vivo && setCaixa(c),
      () => vivo && setCaixa((c) => c ?? { disponivel: false, mensagens: [] }),
    );
    const t = setTimeout(reler, INTERVALO_CAIXA_MS);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [ativo, leitura, reler]);
  const trocar = useCallback((m: MensagemDaCaixa) => setCaixa((c) => (c ? { ...c, mensagens: c.mensagens.map((x) => (x.id === m.id ? m : x)) } : c)), []);
  const esperando = (caixa?.mensagens ?? []).filter(esperaVoce).length;
  return { caixa, disponivel: !!caixa?.disponivel, esperando, reler, trocar };
}

export type EstadoCaixa = ReturnType<typeof useCaixa>;

const COR_CLASSE: Record<ClasseDaMensagem, string> = {
  possivel_cliente: "bg-pauta-escura text-white",
  pergunta: "bg-tinta text-papel",
  critica: "border border-pauta/50 bg-pauta/5 text-pauta-escura",
  elogio: "bg-salvia/10 text-salvia",
  spam: "bg-papel-2 text-tinta-3",
  outro: "bg-papel-2 text-tinta-2",
};

const PRIMARIO =
  "tocavel inline-flex h-11 items-center justify-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30";
const SECUNDARIO =
  "inline-flex h-11 items-center justify-center rounded-full border border-tinta/20 px-4 text-sm font-semibold text-tinta transition hover:border-tinta/40 hover:bg-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60";
const LINK =
  "-my-3 inline-flex min-h-11 items-center px-1 font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** "Comentário no Instagram", "Mensagem no Instagram pessoal". */
function deOnde(m: MensagemDaCaixa): string {
  const rede = m.rede === "linkedin" ? "LinkedIn" : "Instagram";
  return `${m.tipo === "dm" ? "Mensagem" : "Comentário"} no ${rede}${m.conta?.papel === "pessoal" ? " pessoal" : ""}`;
}

function primeiraLinha(t: string | null | undefined): string {
  return (t ?? "").split("\n").map((x) => x.trim()).find((x) => x && !x.startsWith("#")) ?? "";
}

/** O estado da resposta já aprovada: saindo (com desfazer), enviada, ou o que deu errado. */
function SituacaoDaResposta({ r, onDesfazer, desfazendo }: { r: RespostaDaCaixa; onDesfazer: () => void; desfazendo: boolean }) {
  const [agora, setAgora] = useState(() => Date.now());
  const saindo = r.estado === "agendada" && r.enviar_em ? Math.max(0, Math.ceil((new Date(r.enviar_em).getTime() - agora) / 1000)) : null;
  useEffect(() => {
    if (saindo === null || saindo <= 0) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [saindo]);
  const desfazer = r.pode_desfazer && (
    <button type="button" onClick={onDesfazer} disabled={desfazendo} className={LINK}>
      {desfazendo ? "desfazendo…" : "desfazer"}
    </button>
  );
  return (
    <div className="mt-3 rounded-2xl bg-papel px-3 py-2.5 text-sm">
      <p className="whitespace-pre-line text-tinta">{r.texto}</p>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-tinta-2" role="status" aria-live="polite">
        {r.estado === "agendada" && <span>{saindo ? `Sai em ${saindo} s.` : "Saindo agora."}</span>}
        {r.estado === "enviando" && <span>Saindo agora.</span>}
        {r.estado === "enviada" && <span className="font-semibold text-aprovado">Respondida{r.enviada_em ? ` ${haQuanto(r.enviada_em)}` : ""}.</span>}
        {r.estado === "falhou" && <span className="text-pauta-escura">Não saiu{r.motivo ? `: ${r.motivo}` : "."}</span>}
        {desfazer}
      </p>
    </div>
  );
}

/** Uma mensagem: quem, de onde, a classe, o texto, o post e o rascunho na voz do founder, aprovado em um toque. */
export function CartaoMensagem({ m, onMudou }: { m: MensagemDaCaixa; onMudou: (m: MensagemDaCaixa) => void }) {
  const [texto, setTexto] = useState(m.rascunho ?? "");
  const [indo, setIndo] = useState<"responder" | "ignorar" | "desfazer" | null>(null);
  const [erro, setErro] = useState("");
  const nome = m.autor.nome || (m.autor.usuario ? `@${m.autor.usuario}` : "Alguém");
  // A resposta que saiu (ou está saindo). A que falhou volta para o campo, com o motivo, para tentar de novo.
  const ativa = m.resposta && ["agendada", "enviando", "enviada"].includes(m.resposta.estado) ? m.resposta : null;
  const lendo = !m.classe && m.estado === "nova";
  // A memória não sabe responder: a tela pede a resposta ao founder, curta e com as palavras dele.
  const precisaDeVoce = m.estado === "precisa_de_voce" || (!!m.pergunta_founder?.trim() && !m.rascunho);
  // O que as guardas notaram na fala do founder (só para mostrar; nada foi cortado).
  const [avisosGuarda, setAvisosGuarda] = useState<string[]>([]);

  async function mandar() {
    const t = texto.trim();
    if (!t) return setErro("Escreva a resposta antes de mandar.");
    setIndo("responder");
    setErro("");
    try {
      const resposta = await responder(m.id, t);
      onMudou({ ...m, rascunho: t, resposta, ...(resposta.estado === "enviada" ? { estado: "respondida" as const } : {}) });
      if (resposta.estado === "falhou") setErro(resposta.motivo ? `Não saiu: ${resposta.motivo}` : "Não saiu. Tente de novo em instantes.");
    } catch (e) {
      setErro(mensagemDaCaixa(e));
    } finally {
      setIndo(null);
    }
  }

  /** A fala do founder: manda na hora (enviar) ou vira o rascunho para revisar antes. */
  async function responderComAFala(enviar: boolean) {
    const t = texto.trim();
    if (!t) return setErro("Escreva a sua resposta antes.");
    setIndo("responder");
    setErro("");
    try {
      const r = await responderPergunta(m.id, t, enviar);
      setAvisosGuarda(r.avisos);
      onMudou(r.resposta ? { ...r.mensagem, resposta: r.resposta } : r.mensagem);
      if (r.mensagem.rascunho) setTexto(r.mensagem.rascunho);
      if (r.resposta?.estado === "falhou") setErro(r.resposta.motivo ? `Não saiu: ${r.resposta.motivo}` : "Não saiu. Tente de novo em instantes.");
    } catch (e) {
      setErro(mensagemDaCaixa(e));
    } finally {
      setIndo(null);
    }
  }

  async function dispensar() {
    setIndo("ignorar");
    setErro("");
    try {
      onMudou(await decidirMensagem(m.id, m.estado === "ignorada" ? "reabrir" : "ignorar"));
    } catch (e) {
      setErro(mensagemDaCaixa(e));
    } finally {
      setIndo(null);
    }
  }

  async function desfazer() {
    if (!m.resposta) return;
    setIndo("desfazer");
    setErro("");
    try {
      const resposta = await desfazerResposta(m.resposta.id);
      onMudou({ ...m, resposta, estado: m.estado === "respondida" ? "classificada" : m.estado });
    } catch (e) {
      setErro(mensagemDaCaixa(e));
    } finally {
      setIndo(null);
    }
  }

  // O rascunho editado fica guardado na conta ao sair do campo (volta igual em outro aparelho).
  function guardarRascunho() {
    if (texto.trim() === (m.rascunho ?? "").trim()) return;
    void decidirMensagem(m.id, "rascunho", texto.trim()).then(onMudou, () => undefined);
  }

  return (
    <article className="rounded-3xl border border-tinta/10 bg-white p-4" aria-labelledby={`autor-${m.id}`}>
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-papel-2 font-display text-base font-semibold text-tinta-2">
          {nome.replace(/^@/, "").charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p id={`autor-${m.id}`} className="truncate font-semibold text-tinta">
            {nome}
          </p>
          <p className="text-xs text-tinta-3">
            {deOnde(m)} · <time dateTime={m.recebida_em}>{haQuanto(m.recebida_em)}</time>
          </p>
        </div>
        {m.classe ? (
          <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold leading-none ${COR_CLASSE[m.classe]}`}>{NOME_DA_CLASSE[m.classe]}</span>
        ) : (
          lendo && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-papel-2 px-2.5 py-1 text-xs font-medium text-tinta-2">
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pisca rounded-full bg-pauta" />
              Lendo
            </span>
          )
        )}
      </header>

      <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-tinta">{m.texto}</p>
      {m.post && (primeiraLinha(m.post.legenda) || m.post.link) && (
        <p className="mt-2 text-xs text-tinta-3">
          No post:{" "}
          {m.post.link ? (
            <a href={m.post.link} target="_blank" rel="noreferrer" className="underline decoration-tinta/30 underline-offset-2 hover:text-tinta">
              {primeiraLinha(m.post.legenda) || "abrir o post"}
            </a>
          ) : (
            primeiraLinha(m.post.legenda)
          )}
        </p>
      )}
      {m.avisos.length > 0 && (
        <ul className="mt-3 space-y-0.5 rounded-2xl border border-pauta/30 bg-pauta/5 px-3 py-2 text-xs leading-relaxed text-tinta-2">
          {m.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      {ativa ? (
        <SituacaoDaResposta r={ativa} onDesfazer={desfazer} desfazendo={indo === "desfazer"} />
      ) : m.estado === "ignorada" ? (
        <p className="mt-3 text-sm text-tinta-3">
          Dispensada.{" "}
          <button type="button" onClick={dispensar} disabled={!!indo} className={LINK}>
            trazer de volta
          </button>
        </p>
      ) : (
        <div className="mt-3">
          {precisaDeVoce && (
            <div className="mb-3 rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2.5">
              <p className="text-xs font-semibold text-pauta-escura">Precisa de você</p>
              <p className="mt-0.5 text-[15px] leading-snug text-tinta">{m.pergunta_founder}</p>
            </div>
          )}
          <label htmlFor={`resposta-${m.id}`} className="text-xs font-semibold text-tinta-2">
            {precisaDeVoce
              ? "Sua resposta, com as suas palavras"
              : m.rascunho
                ? "Rascunho na sua voz. Mude o que quiser."
                : lendo
                  ? "O rascunho chega em instantes. Pode escrever a sua."
                  : "Sua resposta"}
          </label>
          <textarea
            id={`resposta-${m.id}`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            // Na pergunta ao founder não há rascunho a guardar: o texto é a resposta dele.
            onBlur={precisaDeVoce ? undefined : guardarRascunho}
            rows={precisaDeVoce ? 2 : Math.min(6, Math.max(2, Math.ceil(texto.length / 42)))}
            maxLength={precisaDeVoce ? 600 : 2200}
            className="mt-1 w-full resize-y rounded-2xl border border-tinta/15 bg-papel/40 px-3 py-2.5 text-[15px] leading-relaxed text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta"
          />
          {precisaDeVoce && <p className="mt-1.5 text-xs text-tinta-3">Vai do jeito que você escrever e fica guardado no que sabemos sobre você.</p>}
          {m.aviso_envio && <p className="mt-1.5 text-xs text-tinta-3">{m.aviso_envio}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => (precisaDeVoce ? void responderComAFala(true) : void mandar())}
              disabled={!!indo || !texto.trim()}
              aria-busy={indo === "responder"}
              className={PRIMARIO}
            >
              {indo === "responder" ? "Mandando…" : precisaDeVoce ? "Enviar" : "Responder"}
            </button>
            {precisaDeVoce && (
              <button type="button" onClick={() => void responderComAFala(false)} disabled={!!indo || !texto.trim()} className={SECUNDARIO}>
                Ver antes de mandar
              </button>
            )}
            <button type="button" onClick={dispensar} disabled={!!indo} className={SECUNDARIO}>
              Dispensar
            </button>
          </div>
        </div>
      )}
      {avisosGuarda.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs leading-relaxed text-tinta-2" aria-label="Vale olhar">
          {avisosGuarda.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      {erro && (
        <p className="mt-2 text-sm text-pauta-escura" role="alert">
          {erro}
        </p>
      )}
    </article>
  );
}

/**
 * Aba "Conversas": o que chegou nos posts (comentários e mensagens), com a classe e um rascunho na voz do founder.
 * Nada sai sozinho nesta fase: cada resposta é aprovada com um toque e pode ser desfeita enquanto não sai.
 */
export function Conversas({ estado }: { estado: EstadoCaixa }) {
  const { caixa, reler, trocar } = estado;
  // Rodada 11, Onda C: a caixa tem duas abas, as conversas e os clientes (quem pediu algo depois de um post).
  const [aba, setAba] = useState<"conversas" | "clientes">("conversas");
  const [destaque, setDestaque] = useState<string | null>(null);
  const [sincronizado, setSincronizado] = useState(false);
  const [vistas, setVistas] = useState<MensagemDaCaixa[] | null>(null);
  const [abrindoVistas, setAbrindoVistas] = useState(false);

  // Ao abrir, puxa o que a rede tem e ainda não chegou pelo aviso (uma vez por visita).
  useEffect(() => {
    let vivo = true;
    emVoo("caixa:sincronizar", sincronizarCaixa).then(
      (r) => {
        if (!vivo) return;
        setSincronizado(true);
        if (r.novas) reler();
      },
      () => vivo && setSincronizado(true),
    );
    return () => {
      vivo = false;
    };
  }, [reler]);

  // Resposta aprovada: relê quando ela deve ter saído, para o estado mudar sozinho.
  const proxima = (caixa?.mensagens ?? [])
    .map((m) => (m.resposta?.estado === "agendada" && m.resposta.enviar_em ? new Date(m.resposta.enviar_em).getTime() : null))
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b)[0];
  useEffect(() => {
    if (!proxima) return;
    const t = setTimeout(reler, Math.max(3000, proxima - Date.now() + 4000));
    return () => clearTimeout(t);
  }, [proxima, reler]);

  async function verRespondidas() {
    setAbrindoVistas(true);
    try {
      const c = await lerCaixa({ abertas: false, limite: 30 });
      setVistas(c.mensagens.filter((m) => !esperaVoce(m)));
    } catch {
      setVistas([]);
    } finally {
      setAbrindoVistas(false);
    }
  }

  const mensagens = caixa?.mensagens ?? [];
  const fila = ordenarFila(mensagens.filter(esperaVoce));
  // As que o founder acabou de responder ficam à vista com o "desfazer" até a releitura.
  const recentes = mensagens.filter((m) => !esperaVoce(m) && m.resposta && ["agendada", "enviando", "enviada"].includes(m.resposta.estado));
  // "Responder" na aba Clientes: volta para as conversas e rola até a mensagem da pessoa.
  function responderLead(mensagemId: string) {
    setAba("conversas");
    setDestaque(mensagemId);
    requestAnimationFrame(() => document.getElementById(`mensagem-${mensagemId}`)?.scrollIntoView?.({ block: "center" }));
  }
  const maisAntiga = fila.reduce<string | null>((min, m) => (!min || m.recebida_em < min ? m.recebida_em : min), null);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-6 sm:pt-10">
      <h2 className="font-display text-3xl font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[2.5rem]">Conversas</h2>
      <p className="mt-2 max-w-xl text-tinta-2">Comentários e mensagens dos seus posts, com um rascunho na sua voz. Nada sai sem o seu toque.</p>

      <div role="tablist" aria-label="Caixa" className="mt-6 inline-flex rounded-full bg-papel-2 p-1">
        {(["conversas", "clientes"] as const).map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            id={`aba-caixa-${a}`}
            aria-selected={aba === a}
            aria-controls={`painel-caixa-${a}`}
            onClick={() => setAba(a)}
            className={`tocavel inline-flex h-11 items-center rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${aba === a ? "bg-white text-tinta shadow-sm" : "text-tinta-2 hover:text-tinta"}`}
          >
            {a === "conversas" ? "Conversas" : "Clientes"}
          </button>
        ))}
      </div>

      {aba === "clientes" ? (
        <div role="tabpanel" id="painel-caixa-clientes" aria-labelledby="aba-caixa-clientes">
          <Clientes onResponder={responderLead} />
        </div>
      ) : (
      <div role="tabpanel" id="painel-caixa-conversas" aria-labelledby="aba-caixa-conversas">
      {!caixa ? (
        <div className="mt-8 space-y-3" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-3xl bg-papel-2/70" />
          ))}
        </div>
      ) : !caixa.disponivel ? (
        <p className="mt-8 rounded-2xl bg-papel-2 px-4 py-3 text-sm text-tinta-2">{caixa.motivo || "A caixa de entrada ainda não está ligada para a sua conta."}</p>
      ) : (
        <>
          <p className="mt-6 text-sm text-tinta-2" role="status">
            {fila.length ? (
              <>
                <span className="font-semibold text-tinta">{fila.length === 1 ? "1 esperando você" : `${fila.length} esperando você`}</span>
                {maisAntiga && <>, a mais antiga {haQuanto(maisAntiga)}. Responder na primeira hora ajuda o post a chegar em mais gente.</>}
              </>
            ) : sincronizado ? (
              "Nada esperando resposta. Quando alguém comentar ou mandar mensagem, aparece aqui com um rascunho na sua voz."
            ) : (
              "Buscando o que chegou nas suas redes…"
            )}
          </p>
          <ul className="mt-4 space-y-3">
            {[...fila, ...recentes].map((m) => (
              <li key={m.id} id={`mensagem-${m.id}`} className={destaque === m.id ? "rounded-3xl ring-2 ring-pauta ring-offset-2 ring-offset-papel" : undefined}>
                <CartaoMensagem m={m} onMudou={trocar} />
              </li>
            ))}
          </ul>

          <div className="mt-8 border-t border-tinta/10 pt-6">
            {vistas === null ? (
              <button type="button" onClick={verRespondidas} disabled={abrindoVistas} className={SECUNDARIO}>
                {abrindoVistas ? "Abrindo…" : "Ver respondidas e dispensadas"}
              </button>
            ) : vistas.length ? (
              <>
                <h3 className="text-sm font-semibold text-tinta-3">Respondidas e dispensadas</h3>
                <ul className="mt-3 space-y-3">
                  {vistas.map((m) => (
                    <li key={m.id} id={`mensagem-${m.id}`}>
                      <CartaoMensagem m={m} onMudou={(n) => setVistas((l) => (l ?? []).map((x) => (x.id === n.id ? n : x)))} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-tinta-3">Nada respondido ou dispensado ainda.</p>
            )}
          </div>
        </>
      )}
      </div>
      )}
    </div>
  );
}
