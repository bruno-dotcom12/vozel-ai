"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { contaNaTela } from "@/lib/client/conta";
import { carregarEntrevista, mensagemDaGravacao, type EntrevistaDaSemana } from "@/lib/client/gravacao";
import {
  ajudaDoTipo,
  contagem,
  conversaNoServidor,
  falaDeExemplo,
  GRUPOS_MATERIAL,
  leituraDoMedidor,
  lerMaterial,
  MATERIAL_VAZIO,
  motorDeExemplo,
  motorDoServidor,
  novidades,
  PRIMEIRA_DE_EXEMPLO,
  type GrupoMaterial,
  type MaterialConversa,
  type MotorConversa,
  type PerguntaConversa,
  type RespostaConversa,
} from "@/lib/client/conversa";
import { EntrevistaSemana } from "./EntrevistaSemana";
import { Gravador } from "./Gravador";

const LINK =
  "inline-flex min-h-11 items-center text-sm font-medium text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const BOTAO_2 =
  "tocavel inline-flex h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const CARTAO = "rounded-3xl border border-tinta/10 bg-white shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)]";
/** Conversa mais longa que isso mostra só as últimas trocas, com "Ver a conversa toda". */
const TROCAS_VISIVEIS = 2;

/** Como a resposta aparece na conversa (o que foi mandado ao servidor pode ser só o id do áudio). */
type Exibicao = { tipo: "texto"; texto: string } | { tipo: "audio"; texto: string; duracaoS: number } | { tipo: "pulo" };
type Troca = { pergunta: PerguntaConversa; resposta: Exibicao };
type Fase = "abrindo" | "conversa" | "fim" | "antiga" | "sem_conta" | "erro";

function relogio(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Pergunta pedida pelo "Responder com um áudio" do e-mail de domingo: `?aba=memoria&pergunta=<id>&gravar=1`. */
function perguntaDoEndereco(): { id: string; gravar: boolean } | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  const id = q.get("pergunta");
  return id && /^[\w-]{1,80}$/.test(id) ? { id, gravar: q.get("gravar") === "1" } : null;
}

function limparEndereco() {
  const url = new URL(window.location.href);
  url.searchParams.delete("pergunta");
  url.searchParams.delete("gravar");
  if (url.href !== window.location.href) window.history.replaceState(null, "", url.href);
}

/** Primeira pergunta da conversa: a do e-mail, se veio de lá; senão a primeira sem resposta da semana. */
function primeiraPergunta(e: EntrevistaDaSemana, pedida: string | null): PerguntaConversa | null {
  const p = e.perguntas.find((x) => x.id === pedida) ?? e.perguntas.find((x) => !e.respostas[x.id]) ?? e.perguntas[0];
  return p ? { texto: p.texto, tipo: "entrevista", id: p.id } : null;
}

/** O que o aparelho guarda da conversa da semana: dá para ver as respostas e seguir de onde parou depois de sair. */
type Guardada = {
  atual: PerguntaConversa | null;
  trocas: Troca[];
  medidor: number;
  material: MaterialConversa;
  modo: "gravar" | "escrever";
  rascunho: string;
  encerrada: { fala: string } | null;
};
const chaveGuardada = (entrevistaId: string) => `vozel:conversa:${entrevistaId}`;

function lerGuardada(entrevistaId: string): Guardada | null {
  try {
    const g = JSON.parse(window.localStorage.getItem(chaveGuardada(entrevistaId)) ?? "null") as Partial<Guardada> | null;
    if (!g || !Array.isArray(g.trocas) || (!g.atual?.texto && !g.encerrada)) return null;
    return {
      atual: g.atual?.texto ? g.atual : null,
      trocas: g.trocas.filter((t) => typeof t?.pergunta?.texto === "string" && !!t.resposta),
      medidor: Math.max(0, Math.min(100, Number(g.medidor) || 0)),
      material: lerMaterial(g.material),
      modo: g.modo === "escrever" ? "escrever" : "gravar",
      rascunho: typeof g.rascunho === "string" ? g.rascunho : "",
      encerrada: g.encerrada && typeof g.encerrada.fala === "string" ? g.encerrada : null,
    };
  } catch {
    return null;
  }
}

function guardarConversa(entrevistaId: string, g: Guardada) {
  try {
    window.localStorage.setItem(chaveGuardada(entrevistaId), JSON.stringify(g));
  } catch {
    /* sem armazenamento (aba anônima): a conversa segue, só não volta depois de recarregar */
  }
}

const semMovimento = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Entrevista em conversa: uma pergunta escrita por vez, respondida por áudio ou texto. Depois de cada resposta a IA
 * decide a próxima (puxar a história, pedir o número, a opinião contrária, mudar de tema ou encerrar), e o medidor
 * "o que já tenho para os seus posts" enche. No fim, mostra o que virou material. Tudo vai para a memória no servidor.
 *
 * Com `exemplo`, roda inteira no aparelho com um founder de exemplo (nada sai do aparelho). Sem a rota da conversa no
 * servidor (404/501), volta para a entrevista de antes, pergunta por pergunta.
 */
export function EntrevistaConversa({ className, onConcluida, exemplo = false }: { className?: string; onConcluida?: () => void; exemplo?: boolean }) {
  const conta = contaNaTela();
  const [fase, setFase] = useState<Fase>(exemplo ? "conversa" : conta ? "abrindo" : "sem_conta");
  const [tentativa, setTentativa] = useState(0);
  const [erroAbrir, setErroAbrir] = useState("");
  const [motor, setMotor] = useState<MotorConversa | null>(() => (exemplo ? motorDeExemplo() : null));
  const [entrevistaId, setEntrevistaId] = useState<string | undefined>(undefined);
  const [atual, setAtual] = useState<PerguntaConversa | null>(exemplo ? PRIMEIRA_DE_EXEMPLO : null);
  const [trocas, setTrocas] = useState<Troca[]>([]);
  const [medidor, setMedidor] = useState(0);
  const [material, setMaterial] = useState<MaterialConversa>(MATERIAL_VAZIO);
  const [novos, setNovos] = useState<{ grupo: GrupoMaterial; texto: string }[]>([]);
  /** A resposta que está indo agora: a tela mostra enquanto a IA pensa na próxima. */
  const [pensando, setPensando] = useState<Exibicao | null>(null);
  /** O Gravador está subindo o áudio ou esperando a transcrição. */
  const [ouvindo, setOuvindo] = useState(false);
  /** Áudio ou pulo que não chegou: fica aqui para "Tentar de novo" sem gravar outra vez. */
  const [falhou, setFalhou] = useState<{ resposta: RespostaConversa; exibicao: Exibicao; erro: string } | null>(null);
  const [encerrada, setEncerrada] = useState<{ fala: string } | null>(null);
  const [verTudo, setVerTudo] = useState(false);
  const [modo, setModo] = useState<"gravar" | "escrever">("gravar");
  /** O que está escrito no campo e ainda não foi mandado: sobrevive a parar, recarregar e voltar. */
  const [rascunho, setRascunho] = useState("");
  /** "Prefiro outro assunto" com texto no campo pede um segundo toque antes de descartar. */
  const [confirmarPulo, setConfirmarPulo] = useState(false);
  const [pedida] = useState(perguntaDoEndereco);
  const [doEmail, setDoEmail] = useState(false);
  const cartao = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primeiraTroca = useRef(true);

  // Abre: a entrevista da semana (para a primeira pergunta) e se o servidor já tem a conversa.
  useEffect(() => {
    if (exemplo || !conta) return;
    let vivo = true;
    Promise.all([carregarEntrevista(), conversaNoServidor()])
      .then(([e, existe]) => {
        if (!vivo) return;
        // Sem a conversa no servidor, a entrevista de antes cuida de tudo (inclusive da pergunta do e-mail).
        if (!existe) return setFase("antiga");
        const g = lerGuardada(e.id);
        const p = primeiraPergunta(e, pedida?.id ?? null);
        if (!p && !g) return setFase("antiga");
        setEntrevistaId(e.id);
        setMotor(motorDoServidor(e.id));
        if (g) {
          // Conversa já começada nesta semana: volta com as respostas à vista, onde parou.
          setAtual(g.atual);
          setTrocas(g.trocas);
          setMedidor(g.medidor);
          setMaterial(g.material);
          setModo(g.rascunho ? "escrever" : g.modo);
          setRascunho(g.rascunho);
          setEncerrada(g.encerrada);
        } else setAtual(p);
        setDoEmail(!!pedida?.gravar && !g?.encerrada);
        if (pedida) limparEndereco();
        setFase(g?.encerrada || !(g ? g.atual : p) ? "fim" : "conversa");
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        setErroAbrir(mensagemDaGravacao(e).texto);
        setFase("erro");
      });
    return () => {
      vivo = false;
    };
    // `pedida` é lida uma vez, ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exemplo, conta, tentativa]);

  // Guarda no aparelho a cada passo (menos no exemplo).
  useEffect(() => {
    if (exemplo || !entrevistaId || (fase !== "conversa" && fase !== "fim")) return;
    guardarConversa(entrevistaId, { atual, trocas, medidor, material, modo, rascunho, encerrada });
  }, [exemplo, entrevistaId, fase, atual, trocas, medidor, material, modo, rascunho, encerrada]);

  // Veio do e-mail: leva até a pergunta e põe o foco no botão de gravar. Um toque e a pessoa já está falando.
  useEffect(() => {
    if (!doEmail || fase !== "conversa") return;
    const el = cartao.current;
    el?.scrollIntoView?.({ block: "center", behavior: semMovimento() ? "auto" : "smooth" });
    el?.querySelector<HTMLButtonElement>("[data-gravar]")?.focus({ preventScroll: true });
  }, [doEmail, fase]);

  // A cada pergunta nova (menos a primeira), o foco vai para ela: quem usa leitor de tela ouve a pergunta.
  useEffect(() => {
    if (!atual) return;
    if (primeiraTroca.current) {
      primeiraTroca.current = false;
      return;
    }
    titulo.current?.focus({ preventScroll: true });
  }, [atual]);

  async function mandar(resposta: RespostaConversa, exibicao: Exibicao): Promise<void> {
    if (!motor || !atual) return;
    setFalhou(null);
    setNovos([]);
    setConfirmarPulo(false);
    setPensando(exibicao);
    try {
      const r = await motor.responder(atual, resposta);
      const mostrada: Exibicao =
        exibicao.tipo === "audio" && r.resposta_transcrita ? { ...exibicao, texto: r.resposta_transcrita } : exibicao;
      setTrocas((t) => [...t, { pergunta: atual, resposta: mostrada }]);
      setNovos(novidades(material, r.material));
      setMaterial(r.material);
      setMedidor((m) => Math.max(m, r.medidor));
      setRascunho("");
      setDoEmail(false);
      if (r.proxima.tipo === "encerrar" || !r.proxima.pergunta) {
        setEncerrada({ fala: r.proxima.pergunta });
        setFase("fim");
        onConcluida?.();
      } else setAtual({ texto: r.proxima.pergunta, tipo: r.proxima.tipo, tema: r.proxima.tema });
    } catch (e) {
      const texto = mensagemDaGravacao(e).texto;
      // Texto escrito: o erro aparece no campo, que continua com o que a pessoa escreveu.
      if (exibicao.tipo === "texto") throw e;
      setFalhou({ resposta, exibicao, erro: texto });
    } finally {
      setPensando(null);
    }
  }

  function pararAqui() {
    setFase("fim");
    onConcluida?.();
  }

  function recomecarExemplo() {
    setMotor(motorDeExemplo());
    setAtual(PRIMEIRA_DE_EXEMPLO);
    setTrocas([]);
    setMedidor(0);
    setMaterial(MATERIAL_VAZIO);
    setNovos([]);
    setEncerrada(null);
    setFalhou(null);
    setVerTudo(false);
    setRascunho("");
    setFase("conversa");
  }

  function outroAssunto() {
    if (rascunho.trim() && !confirmarPulo) return setConfirmarPulo(true);
    void mandar({ pular: true }, { tipo: "pulo" });
  }

  const simularEnvio = useMemo(
    () =>
      exemplo
        ? async () => {
            await new Promise((r) => setTimeout(r, 900));
            return { texto: falaDeExemplo(atual?.texto ?? "") };
          }
        : undefined,
    [exemplo, atual?.texto],
  );

  if (fase === "antiga") return <EntrevistaSemana className={className} onConcluida={onConcluida} />;

  if (fase === "sem_conta") {
    return (
      <p className={`text-base text-tinta-2 ${className ?? ""}`}>
        A entrevista da semana fica disponível quando você entra na sua conta.
      </p>
    );
  }

  if (fase === "abrindo") {
    return (
      <div className={className} role="status" aria-live="polite">
        <div className={`${CARTAO} p-5 sm:p-8`}>
          <div className="h-2 w-full animate-pulse rounded-full bg-papel-2" />
          <div className="mt-8 h-7 w-4/5 animate-pulse rounded-full bg-papel-2" />
          <div className="mt-3 h-7 w-3/5 animate-pulse rounded-full bg-papel-2" />
        </div>
        <span className="sr-only">Preparando a primeira pergunta</span>
      </div>
    );
  }

  if (fase === "erro") {
    return (
      <div className={className}>
        <p role="alert" className="text-base text-pauta-escura">
          {erroAbrir || "Não deu para abrir a entrevista agora."}
        </p>
        <button type="button" onClick={() => { setFase("abrindo"); setTentativa((t) => t + 1); }} className={`${BOTAO_2} mt-4`}>
          Tentar de novo
        </button>
      </div>
    );
  }

  const escondidas = verTudo ? 0 : Math.max(0, trocas.length - TROCAS_VISIVEIS);
  const ocupado = !!pensando || ouvindo;

  return (
    <section className={className} aria-label="Entrevista em conversa">
      {exemplo && (
        <p className="mb-4 text-sm text-tinta-2">
          Conversa de exemplo, com um founder de uma agenda para clínicas. O que você gravar ou escrever aqui não sai do seu aparelho.
        </p>
      )}

      {trocas.length > 0 && (
        <ol className="mb-5 space-y-5" aria-label="O que você já respondeu">
          {escondidas > 0 && (
            <li>
              <button type="button" onClick={() => setVerTudo(true)} className={LINK}>
                Ver a conversa toda ({contagem(trocas.length, "resposta", "respostas")})
              </button>
            </li>
          )}
          {trocas.slice(escondidas).map((t, i) => (
            <li key={escondidas + i}>
              <TrocaFeita troca={t} />
            </li>
          ))}
        </ol>
      )}

      {fase === "fim" ? (
        <Fechamento
          encerrada={!!encerrada}
          fala={encerrada?.fala ?? ""}
          medidor={medidor}
          material={material}
          exemplo={exemplo}
          onContinuar={encerrada ? undefined : () => setFase("conversa")}
          onRecomecar={exemplo ? recomecarExemplo : undefined}
        />
      ) : atual ? (
        <div ref={cartao} className={`${CARTAO} overflow-hidden`}>
          <Medidor medidor={medidor} material={material} novos={novos} />
          <div key={atual.texto} className="animate-subir border-t border-tinta/10 p-5 sm:p-8">
            <h4
              ref={titulo}
              tabIndex={-1}
              className="text-balance font-display text-2xl font-semibold leading-tight tracking-[-0.02em] outline-none sm:text-[1.75rem]"
            >
              {atual.texto}
            </h4>
            <p className="mt-2 text-base text-tinta-2">
              {doEmail ? "Toque em Responder falando e conte do seu jeito. Um minuto basta." : ajudaDoTipo(atual.tipo)}
            </p>

            {pensando && <Esperando exibicao={pensando} />}
            {!pensando && ouvindo && (
              <p role="status" aria-live="polite" className="mt-6 flex items-center gap-3 text-base text-tinta-2">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pisca rounded-full bg-pauta" />
                Ouvindo o seu áudio…
              </p>
            )}

            {falhou && !pensando && (
              <div className="mt-6">
                <RespostaDada exibicao={falhou.exibicao} />
                <p role="alert" className="mt-3 text-sm text-pauta-escura">
                  {falhou.erro}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <button type="button" onClick={() => void mandar(falhou.resposta, falhou.exibicao)} className={BOTAO_2}>
                    Tentar de novo
                  </button>
                  <button type="button" onClick={() => setFalhou(null)} className={LINK}>
                    Responder de outro jeito
                  </button>
                </div>
              </div>
            )}

            {/* Fica montado enquanto o áudio sobe (desmontar cancelaria a espera), só escondido. */}
            <div hidden={ocupado || !!falhou}>
              <Gravador
                key={atual.texto}
                className="mt-6"
                fonte="entrevista"
                perfil="founder"
                pergunta={atual.texto}
                entrevistaId={entrevistaId}
                alimentarMemoria={false}
                rotuloGravar="Responder falando"
                modoInicial={modo}
                textoInicial={rascunho}
                onTexto={(t) => {
                  setRascunho(t);
                  setConfirmarPulo(false);
                }}
                simularEnvio={simularEnvio}
                onOcupado={setOuvindo}
                onTranscrito={(r) => {
                  // Texto escrito já foi por onEscrito.
                  if (!r.id) return;
                  setModo("gravar");
                  const exibicao: Exibicao = { tipo: "audio", texto: r.texto, duracaoS: r.duracaoS };
                  void mandar(exemplo ? { texto: r.texto } : { gravacao_id: r.id }, exibicao);
                }}
                onEscrito={(texto) => {
                  setModo("escrever");
                  return mandar({ texto }, { tipo: "texto", texto });
                }}
              />
            </div>

            {confirmarPulo && !ocupado && (
              <p role="alert" className="mt-4 text-sm text-pauta-escura">
                O que você escreveu ainda não foi enviado. Envie antes, ou toque de novo para descartar.
              </p>
            )}
            {!ocupado && (
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-tinta/10 pt-3">
                <button type="button" onClick={outroAssunto} className={LINK}>
                  {confirmarPulo ? "Descartar o texto e mudar de assunto" : "Prefiro outro assunto"}
                </button>
                {trocas.length > 0 && (
                  <button type="button" onClick={pararAqui} className={LINK}>
                    Parar por aqui
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** "O que já tenho para os seus posts": a barra que enche, quanto tem de cada coisa e o que acabou de entrar. */
function Medidor({ medidor, material, novos }: { medidor: number; material: MaterialConversa; novos: { grupo: GrupoMaterial; texto: string }[] }) {
  const leitura = leituraDoMedidor(medidor);
  const ultimo = novos[novos.length - 1];
  const grupo = ultimo ? GRUPOS_MATERIAL.find((g) => g.chave === ultimo.grupo) : undefined;
  return (
    <div className="bg-papel/60 px-5 py-4 sm:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <p id="medidor-titulo" className="text-sm font-semibold text-tinta">
          O que já tenho para os seus posts
        </p>
        <p className="text-sm text-tinta-2">{leitura}</p>
      </div>
      <div
        className="mt-2.5 h-2 overflow-hidden rounded-full bg-papel-3"
        role="progressbar"
        aria-labelledby="medidor-titulo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={medidor}
        aria-valuetext={leitura}
      >
        <div
          className="h-full rounded-full bg-pauta transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{ width: `${Math.max(medidor, medidor > 0 ? 3 : 0)}%` }}
        />
      </div>
      <p className="mt-2 text-sm tabular-nums text-tinta-2">
        {GRUPOS_MATERIAL.map((g) => contagem(material[g.chave].length, g.um, g.varios)).join(" · ")}
      </p>
      <p aria-live="polite" className={ultimo ? "mt-1 text-sm text-tinta" : "sr-only"}>
        {ultimo && (
          <>
            <span className="font-semibold text-pauta-escura">
              Guardei {grupo?.artigo} {grupo?.um}:
            </span>{" "}
            {ultimo.texto}
          </>
        )}
      </p>
    </div>
  );
}

/** A resposta como aparece na conversa: o texto escrito, ou o áudio com o que a IA entendeu. */
function RespostaDada({ exibicao }: { exibicao: Exibicao }) {
  if (exibicao.tipo === "pulo") return <p className="text-base italic text-tinta-3">Preferiu outro assunto.</p>;
  if (exibicao.tipo === "texto") return <p className="whitespace-pre-line text-base leading-relaxed text-tinta-2">{exibicao.texto}</p>;
  return (
    <div>
      <p className="inline-flex items-center gap-2 rounded-full bg-papel-2 px-3 py-1 text-sm font-medium tabular-nums text-tinta-2">
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <rect x="5.5" y="1.75" width="5" height="8" rx="2.5" />
          <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" />
        </svg>
        Áudio de {relogio(exibicao.duracaoS)}
      </p>
      {exibicao.texto && <p className="mt-2 text-base leading-relaxed text-tinta-2">“{exibicao.texto}”</p>}
    </div>
  );
}

/** Uma troca já feita: a pergunta em negrito e a resposta embaixo, como uma entrevista impressa. */
function TrocaFeita({ troca }: { troca: Troca }) {
  return (
    <div className="px-1 sm:px-2">
      <p className="text-balance font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-tinta">{troca.pergunta.texto}</p>
      <div className="mt-1.5">
        <RespostaDada exibicao={troca.resposta} />
      </div>
    </div>
  );
}

/** Estado curto de espera: a resposta que foi e a IA pensando na próxima. */
function Esperando({ exibicao }: { exibicao: Exibicao }) {
  return (
    <div className="mt-6">
      {exibicao.tipo !== "pulo" && (
        <div className="rounded-2xl bg-papel px-4 py-3">
          <RespostaDada exibicao={exibicao} />
        </div>
      )}
      <p role="status" aria-live="polite" className="mt-4 flex items-center gap-3 text-base text-tinta-2">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pisca rounded-full bg-pauta" />
        {exibicao.tipo === "pulo" ? "Buscando outro assunto…" : "Pensando na próxima pergunta…"}
      </p>
    </div>
  );
}

/** Fim da conversa: o que virou material, por grupo. */
function Fechamento({
  encerrada,
  fala,
  medidor,
  material,
  exemplo,
  onContinuar,
  onRecomecar,
}: {
  encerrada: boolean;
  fala: string;
  medidor: number;
  material: MaterialConversa;
  exemplo: boolean;
  onContinuar?: () => void;
  onRecomecar?: () => void;
}) {
  const grupos = GRUPOS_MATERIAL.filter((g) => material[g.chave].length);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className={`${CARTAO} animate-subir overflow-hidden`}>
      <Medidor medidor={medidor} material={material} novos={[]} />
      <div className="border-t border-tinta/10 p-5 sm:p-8">
        <h4 ref={titulo} tabIndex={-1} className="text-balance font-display text-2xl font-semibold leading-tight tracking-[-0.02em] outline-none sm:text-[1.75rem]">
          {encerrada && medidor >= 100 ? "Pronto. Já tenho material para a sua próxima pauta." : "Guardei o que você contou até aqui."}
        </h4>
        {fala && encerrada && <p className="mt-2 max-w-xl text-base leading-relaxed text-tinta-2">{fala}</p>}

        {grupos.length ? (
          <div className="mt-6">
            {grupos.map((g) => (
              <div key={g.chave} className="grid gap-1.5 border-t border-tinta/10 py-3.5 sm:grid-cols-[7.5rem_1fr] sm:gap-6">
                <h5 className="text-sm font-semibold leading-6 text-tinta">
                  {g.titulo} <span className="font-normal tabular-nums text-tinta-3">{material[g.chave].length}</span>
                </h5>
                <ul className="space-y-2">
                  {material[g.chave].map((t) => (
                    <li key={t} className="text-pretty text-base leading-snug text-tinta-2">
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 max-w-xl text-base leading-relaxed text-tinta-2">
            Desta vez não saiu história, número nem opinião nova. Tudo bem: o que você contou já está na sua memória.
          </p>
        )}

        <p className="mt-4 max-w-xl text-sm leading-relaxed text-tinta-2">
          {exemplo
            ? "Na sua conta, tudo isso vai para a sua memória e entra na pauta de domingo."
            : "Tudo isso já está na sua memória e entra na pauta de domingo."}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          {onContinuar && (
            <button type="button" onClick={onContinuar} className={BOTAO_2}>
              Continuar a conversa
            </button>
          )}
          {onRecomecar && (
            <button type="button" onClick={onRecomecar} className={BOTAO_2}>
              Ver o exemplo de novo
            </button>
          )}
          {!exemplo && (
            <a href="#parte-contou" className={LINK}>
              Ver na memória
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
