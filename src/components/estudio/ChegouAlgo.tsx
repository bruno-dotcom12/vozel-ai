"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { assinarResultados, estadoResultados, juntarSinal, mensagemDeResultados, recarregarResultados, registrarSinal } from "@/lib/client/resultados";
import { MAX_TEXTO_SINAL, ORDEM_SINAL, ROTULO_SINAL, type PostResultado, type TipoSinal } from "@/lib/resultados/contrato";

/** Exemplo do campo de texto, para cada tipo: mostra o tamanho certo (uma linha) e o que vale contar. */
const EXEMPLO: Record<TipoSinal, string> = {
  lead: "Ex.: dona de clínica pediu orçamento pelo direct",
  cliente: "Ex.: fechou o plano anual depois do carrossel",
  convite: "Ex.: convite para falar no podcast do setor",
  imprensa: "Ex.: jornalista pediu uma entrevista",
  mensagem: "Ex.: um cliente antigo voltou a conversar",
  outro: "Conte com as suas palavras",
};

/** O que o registro ensina, dito para cada tipo (um lead vale mais que mil curtidas só faz sentido para lead). */
const DEPOIS_DE_REGISTRAR: Record<TipoSinal, string> = {
  lead: "Um lead vale mais que mil curtidas: a próxima pauta vai pesar isso.",
  cliente: "Cliente fechado é o sinal mais forte que um post pode dar. A próxima pauta vai pesar isso.",
  convite: "Convite é sinal de autoridade. A próxima pauta vai pesar isso.",
  imprensa: "Imprensa procurando é sinal de autoridade. A próxima pauta vai pesar isso.",
  mensagem: "Conversa que começa por causa de um post mostra que ele tocou alguém. A próxima pauta vai pesar isso.",
  outro: "A próxima pauta vai pesar isso.",
};

/** O gancho entre aspas sem a pontuação do fim, para a frase terminar com um ponto só. */
const semPontoFinal = (t: string) => t.trim().replace(/[.!?…:;,\s]+$/u, "");

/** Estado do cache de Resultados (o mesmo da aba), para a lista de posts publicados. */
export function useResultadosConta() {
  return useSyncExternalStore(assinarResultados, estadoResultados, estadoResultados);
}

/** Os publicados mais recentes primeiro, para achar o post rápido. */
function recentes(posts: PostResultado[]): PostResultado[] {
  const t = (p: PostResultado) => (p.publicado_em ? Date.parse(p.publicado_em) || 0 : 0);
  return [...posts].sort((a, b) => t(b) - t(a)).slice(0, 12);
}

function IconeChegou({ className = "" }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M3.5 13.5 6 5.5A2 2 0 0 1 7.9 4h8.2A2 2 0 0 1 18 5.5l2.5 8" />
      <path d="M3.5 13.5V18a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4.5h-5l-1.5 2.5h-4L8.5 13.5Z" />
    </svg>
  );
}

/**
 * Botão sempre à mão (no cabeçalho, com a conta): "Chegou algo por causa de um post?". Abre a folha de registro.
 * `onVer` leva à linha do tempo em Resultados, depois de registrar.
 */
export function BotaoChegouAlgo({ onVer, compacto = false }: { onVer?: () => void; /** No cabeçalho do painel, com as abas: só o ícone até xl. */ compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const fechar = useCallback(() => {
    setAberto(false);
    requestAnimationFrame(() => botao.current?.focus());
  }, []);
  return (
    <>
      <button
        ref={botao}
        type="button"
        onClick={() => setAberto(true)}
        aria-haspopup="dialog"
        title="Chegou algo por causa de um post?"
        // No celular só o ícone (o cabeçalho transbordava, auditoria da noite B3); o nome acessível fica inteiro.
        // No cabeçalho do painel (compacto), só o ícone até xl: com as abas, o texto apertava o resto (reauditoria, 1280 px).
        className={`tocavel inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-tinta/25 bg-white px-0 text-sm font-semibold text-tinta transition-colors hover:border-tinta/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${compacto ? "xl:px-3.5" : "sm:px-3.5"}`}
      >
        <IconeChegou className={compacto ? "xl:-ml-0.5" : "sm:-ml-0.5"} />
        <span className={compacto ? "sr-only xl:not-sr-only" : "sr-only sm:not-sr-only"}>Chegou algo?</span>
      </button>
      {aberto && <FolhaChegouAlgo onFechar={fechar} onVer={onVer} />}
    </>
  );
}

/**
 * Registrar o que chegou por causa de um post: o tipo (lead, cliente, convite, imprensa, mensagem, outro), uma linha
 * opcional e de qual post veio, entre os publicados recentes. No celular é uma folha que sobe de baixo; no computador,
 * um quadro no meio da tela. É o sinal mais forte que a próxima pauta recebe.
 */
export function FolhaChegouAlgo({ onFechar, onVer, postInicial }: { onFechar: () => void; onVer?: () => void; postInicial?: { analise_id: string; post_id: string } }) {
  const titulo = useId();
  const painel = useRef<HTMLDivElement>(null);
  const r = useResultadosConta();
  const [tipo, setTipo] = useState<TipoSinal | null>(null);
  const [texto, setTexto] = useState("");
  const [post, setPost] = useState<{ analise_id: string; post_id: string } | null>(postInicial ?? null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState<TipoSinal | null>(null);
  const [erroTipo, setErroTipo] = useState(false);

  useEffect(() => {
    if (estadoResultados().fase === "ocioso") void recarregarResultados();
  }, []);

  // Abre com o foco no quadro; Esc fecha; Tab não sai do quadro; a página de trás não rola.
  useEffect(() => {
    painel.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onFechar();
        return;
      }
      if (e.key !== "Tab" || !painel.current) return;
      const focaveis = [...painel.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), textarea, a[href]")].filter(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0,
      );
      if (!focaveis.length) return;
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === painel.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
    };
  }, [onFechar]);

  const posts = r.dados ? recentes(r.dados.posts) : [];
  // O post que veio de fora da lista (aberto a partir de um post) continua escolhível.
  const escolhido = post ? posts.find((p) => p.analise_id === post.analise_id && p.post_id === post.post_id) : null;

  async function registrar() {
    if (!tipo) {
      setErroTipo(true);
      painel.current?.querySelector<HTMLInputElement>("input[name='tipo-sinal']")?.focus();
      return;
    }
    setEnviando(true);
    setErro("");
    try {
      const s = await registrarSinal({ tipo, ...(texto.trim() ? { texto: texto.trim() } : {}), ...(post ? { analise_id: post.analise_id, post_id: post.post_id } : {}) });
      juntarSinal(s);
      setFeito(tipo);
      // A lista e as frases de "o que funcionou" mudam com o sinal novo.
      void recarregarResultados();
    } catch (e) {
      setErro(mensagemDeResultados(e, "registrar"));
    } finally {
      setEnviando(false);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" onClick={onFechar} className="absolute inset-0 animate-[esmaecer_.2s_ease-out_both] bg-tinta/45" />
      <div
        ref={painel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titulo}
        aria-busy={enviando}
        className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[1.75rem] bg-papel shadow-[0_-20px_60px_-30px_rgba(22,19,15,.5)] outline-none folha-sobe sm:max-w-[34rem] sm:rounded-[1.75rem] sm:shadow-[0_40px_80px_-40px_rgba(22,19,15,.55)]"
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-5 sm:px-7 sm:pt-7">
          <h2 id={titulo} className="text-balance font-display text-2xl font-semibold leading-[1.1] tracking-[-0.02em]">
            {feito ? "Registrado" : "Chegou algo por causa de um post?"}
          </h2>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-tinta-2 transition-colors hover:bg-papel-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-pauta"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {feito ? (
          <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7 sm:pb-7">
            <p className="flex items-start gap-3 text-tinta-2" role="status">
              <span aria-hidden="true" className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-aprovado text-white">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              </span>
              <span>
                <strong className="text-tinta">{ROTULO_SINAL[feito].frase}</strong>
                {escolhido ? <> por causa de “{semPontoFinal(escolhido.gancho)}”.</> : "."} {DEPOIS_DE_REGISTRAR[feito]}
              </span>
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {onVer && (
                <button
                  type="button"
                  onClick={() => {
                    onFechar();
                    onVer();
                  }}
                  className="tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Ver em Resultados
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFeito(null);
                  setTipo(null);
                  setTexto("");
                  setPost(null);
                }}
                className="tocavel inline-flex h-11 items-center rounded-full border border-tinta/20 px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta/40 hover:bg-papel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Registrar outro
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 sm:px-7">
              <p className="text-sm leading-relaxed text-tinta-2">Um lead vale mais que mil curtidas. Conte o que chegou e a próxima pauta aprende com isso.</p>

              <fieldset className="mt-5" aria-describedby={erroTipo ? `${titulo}-erro-tipo` : undefined}>
                <legend className="text-sm font-semibold text-tinta">O que chegou?</legend>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ORDEM_SINAL.map((t) => {
                    const ativo = tipo === t;
                    return (
                      <label
                        key={t}
                        className={`relative flex min-h-[4.25rem] cursor-pointer flex-col justify-center rounded-2xl border px-3.5 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta ${
                          ativo ? "border-tinta bg-tinta text-papel" : "border-tinta/15 bg-white hover:border-tinta/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name="tipo-sinal"
                          value={t}
                          checked={ativo}
                          onChange={() => {
                            setTipo(t);
                            setErroTipo(false);
                          }}
                          className="sr-only"
                        />
                        <span className="text-sm font-semibold leading-tight">{ROTULO_SINAL[t].nome}</span>
                        <span className={`mt-0.5 text-xs leading-snug ${ativo ? "text-papel/75" : "text-tinta-3"}`}>{ROTULO_SINAL[t].dica}</span>
                      </label>
                    );
                  })}
                </div>
                {erroTipo && (
                  <p id={`${titulo}-erro-tipo`} role="alert" className="mt-2 text-sm text-pauta-escura">
                    Escolha o que chegou para registrar.
                  </p>
                )}
              </fieldset>

              <div className="mt-5">
                <label htmlFor={`${titulo}-texto`} className="text-sm font-semibold text-tinta">
                  Conte em uma linha <span className="font-normal text-tinta-3">(opcional)</span>
                </label>
                <textarea
                  id={`${titulo}-texto`}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value.slice(0, MAX_TEXTO_SINAL))}
                  maxLength={MAX_TEXTO_SINAL}
                  rows={2}
                  placeholder={EXEMPLO[tipo ?? "outro"]}
                  className="mt-2 block w-full resize-none rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-snug outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta"
                />
                {texto.length > MAX_TEXTO_SINAL - 60 && (
                  <p className="mt-1 text-right text-xs tabular-nums text-tinta-3" aria-live="polite">
                    {MAX_TEXTO_SINAL - texto.length} letras restantes
                  </p>
                )}
              </div>

              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-tinta">Veio de qual post?</legend>
                {r.fase === "carregando" || (r.fase === "ocioso" && !r.dados) ? (
                  <div className="mt-2 flex gap-2.5" aria-hidden="true">
                    {[0, 1, 2, 3].map((k) => (
                      <div key={k} className="aspect-[4/5] w-[5.5rem] shrink-0 animate-pulse rounded-xl bg-papel-2" />
                    ))}
                  </div>
                ) : (
                  <>
                    {!posts.length && <p className="mt-1 text-sm text-tinta-3">Ainda não há posts publicados por aqui. Dá para registrar mesmo assim.</p>}
                    <div className="-mx-5 mt-2 flex snap-x scroll-px-5 gap-2.5 overflow-x-auto px-5 pb-2 sm:-mx-7 sm:scroll-px-7 sm:px-7">
                      <OpcaoPost ativo={!post} onEscolher={() => setPost(null)} titulo="Não sei qual">
                        <span className="flex h-full w-full items-center justify-center bg-papel-2 px-2 text-center text-xs font-semibold leading-tight text-tinta-2">Não sei qual</span>
                      </OpcaoPost>
                      {posts.map((p) => (
                        <OpcaoPost
                          key={`${p.analise_id}|${p.post_id}`}
                          ativo={!!post && post.analise_id === p.analise_id && post.post_id === p.post_id}
                          onEscolher={() => setPost({ analise_id: p.analise_id, post_id: p.post_id })}
                          titulo={p.gancho}
                          legenda={p.miniatura || p.capa ? p.gancho : undefined}
                        >
                          <CapaPost post={p} />
                        </OpcaoPost>
                      ))}
                    </div>
                  </>
                )}
              </fieldset>
            </div>

            <div className="border-t border-tinta/10 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-7 sm:pb-6 sm:pt-4">
              {erro && (
                <p role="alert" className="mb-3 text-sm text-pauta-escura">
                  {erro}
                </p>
              )}
              <button
                type="button"
                onClick={() => void registrar()}
                disabled={enviando}
                className="tocavel inline-flex h-12 w-full items-center justify-center rounded-full bg-tinta px-6 text-base font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-wait disabled:opacity-70 sm:w-auto"
              >
                {enviando ? "Registrando…" : "Registrar"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Uma opção da lista de posts: a capa 4:5 e o começo do gancho embaixo. */
function OpcaoPost({ ativo, onEscolher, titulo, legenda, children }: { ativo: boolean; onEscolher: () => void; titulo: string; legenda?: string; children: React.ReactNode }) {
  return (
    <label className="group/op w-[5.5rem] shrink-0 cursor-pointer snap-start">
      <input type="radio" name="post-do-sinal" checked={ativo} onChange={onEscolher} aria-label={titulo} className="peer sr-only" />
      <span
        className={`relative block aspect-[4/5] overflow-hidden rounded-xl transition-[box-shadow] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pauta ${
          ativo ? "shadow-[0_0_0_2.5px_var(--color-tinta)]" : "shadow-[0_0_0_1px_rgba(22,19,15,.12)] group-hover/op:shadow-[0_0_0_1px_rgba(22,19,15,.4)]"
        }`}
      >
        {children}
        {ativo && (
          <span aria-hidden="true" className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-tinta text-papel">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
      </span>
      {legenda && <span className={`mt-1.5 line-clamp-2 text-[11px] leading-snug ${ativo ? "font-semibold text-tinta" : "text-tinta-2"}`}>{legenda}</span>}
    </label>
  );
}

/**
 * A capa do post: a imagem que a rede guardou; senão, a arte desenhada com o modelo, a cor e a foto do founder; se
 * nenhuma carregar, o gancho num quadrinho.
 */
export function CapaPost({ post, grande = false }: { post: Pick<PostResultado, "miniatura" | "capa" | "gancho">; grande?: boolean }) {
  const fontes = [post.miniatura, post.capa].filter((x): x is string => !!x);
  const [falhas, setFalhas] = useState(0);
  const src = fontes[falhas];
  if (src) {
    return <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhas((n) => n + 1)} className="h-full w-full object-cover" />;
  }
  return (
    <span aria-hidden="true" className={`flex h-full w-full flex-col justify-end bg-papel-2 ${grande ? "p-2" : "p-1.5"}`}>
      <span className={`line-clamp-5 font-display font-semibold leading-[1.15] text-tinta ${grande ? "text-[11px]" : "text-[9px]"}`}>{post.gancho.trim()}</span>
    </span>
  );
}
