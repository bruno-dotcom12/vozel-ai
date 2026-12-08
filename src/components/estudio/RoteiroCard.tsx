"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { LIMITES_ROTEIRO, edicaoDoRoteiro, pedirAjusteRoteiro, roteiroEditado, type EdicaoRoteiro } from "@/lib/client/ajuste";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { veioDoPost, type VeioDe } from "@/lib/client/origens";
import { comViral } from "@/lib/origens/viral";
import type { PostGerado } from "@/lib/types";
import { AprovarRecusar, JaPostei, Recusado } from "./JaPostei";
import { AjusteFeito, PedirAjuste } from "./PedirAjuste";
import { CaixaSelecao } from "./PostCard";
import { BOTAO_SECUNDARIO, OrigemDaHistoria, SeloFounder, TresLinhas, comLacunas } from "./Partes";
import { NOMES_REDE_VIDEO, diaCurto, duracaoVideo } from "./rotulos";
import type { Escolha, Postado } from "./useFeedback";
import { LerRoteiro, textoDoRoteiro } from "./LerRoteiro";
import { OrigensContexto } from "./origens-contexto";
import { cenasParaMostrar } from "./roteiro-exibicao";
import { PassosDoVideo, passoDoVideo, useVideoDoRoteiro } from "./video/PassosDoVideo";
import { VideoDoRoteiro } from "./video/VideoDoRoteiro";
import type { TipoContaRedes } from "@/lib/video/musicas-apps";
import { videoNaTela } from "@/lib/client/video";

const CAMPO =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";
/** O que aparece na tela durante a cena: menor e mais apagado que a fala. */
const CAMPO_TELA =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-xs leading-snug text-tinta-2 focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";
const LINK_PEQUENO =
  "inline-flex min-h-11 items-center text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** O que o próprio motor já ajustou sozinho (narra o processo): vira uma linha só. */
const FEITO_PELA_IA = /^(tirei|troquei|ajustei|removi|cortei|mudei|reescrevi|suavizei|deixei|substituí)\b/i;

/**
 * "Precisa revisar", arrumado para o founder: primeiro o que falta, preso à parte do roteiro (cada [PREENCHER] vira
 * "Cena 2: ..."), depois os outros pontos do motor; o que a IA já fez sozinha fica à parte, numa linha.
 */
export function revisaoDoRoteiro(r: Pick<RoteiroVideo, "gancho" | "gancho_tela" | "cenas" | "chamada_final" | "precisa_revisao">): { pendentes: string[]; feitos: string[] } {
  const lacunas: string[] = [];
  const achar = (onde: string, texto: string | undefined) => {
    for (const m of (texto ?? "").matchAll(/\[PREENCHER:\s*([^\]]*)\]/g)) lacunas.push(`${onde}: ${m[1].trim() || "complete com as suas palavras"}`);
  };
  achar("Primeiros 3 segundos", r.gancho);
  // Mesma numeração da tela: a cena 1 que repete o gancho não conta.
  const { cenas, telaDoGancho } = cenasParaMostrar(r);
  achar("Primeiros 3 segundos, escrito no vídeo", telaDoGancho);
  cenas.forEach((c, k) => {
    achar(`Cena ${k + 1}`, c.fala);
    achar(`Cena ${k + 1}, escrito no vídeo`, c.tela);
  });
  achar("Para fechar", r.chamada_final);
  const itens = (r.precisa_revisao ?? []).map((x) => x.trim()).filter(Boolean);
  const feitos = itens.filter((x) => FEITO_PELA_IA.test(x));
  // Com as lacunas apontadas por parte, o pedido genérico de completar a fala sai (repetiria sem dizer onde).
  const outros = itens.filter((x) => !FEITO_PELA_IA.test(x) && !(lacunas.length && /\b(complete|preencher|preencha)\b/i.test(x)));
  return { pendentes: [...lacunas, ...outros], feitos };
}

type Rascunho = Required<Pick<RoteiroVideo, "titulo" | "gancho" | "cenas" | "chamada_final" | "legenda">> & { dica_gravacao: string };

/**
 * Roteiro de vídeo curto: o que falar nos primeiros 3 segundos, cena por cena, e a legenda para publicar.
 * "Customizar" edita as partes à mão; com a conta, "Pedir ajuste" muda por texto ou voz. As duas viram edição do
 * roteiro (`edicao`), que o painel guarda e manda como "editado". Roteiro provisório (a geração ainda termina)
 * não mostra as duas ações: o roteiro final vai chegar no lugar dele.
 */
export function RoteiroCard({
  roteiro: original,
  edicao = null,
  onEdicao,
  analiseId,
  podeAjustar = false,
  indice,
  decisao,
  onDecidir,
  resultado,
  onResultado,
  selecao,
  tipoConta,
}: {
  roteiro: RoteiroVideo;
  /** brand.tipo_conta (R22), para a tela do vídeo sugerir só músicas que a conta pode usar. */
  tipoConta?: TipoContaRedes;
  indice: number;
  decisao?: Escolha;
  onDecidir?: (escolha: Escolha | null) => void;
  resultado?: Postado;
  onResultado?: (v: Postado) => void;
  /** Modo de seleção do calendário: uma caixa no topo do card. */
  selecao?: { marcado: boolean; onMarcar: (v: boolean) => void };
  /** Edição do founder sobre o roteiro gerado (null: como veio). */
  edicao?: EdicaoRoteiro | null;
  /** Sem ela, o cartão só mostra (roteiro provisório). */
  onEdicao?: (e: EdicaoRoteiro | null) => void;
  analiseId?: string;
  /** Conta ligada: "Pedir ajuste" por texto ou voz. */
  podeAjustar?: boolean;
}) {
  const r = roteiroEditado(original, edicao);
  const [copiado, setCopiado] = useState(false);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [ajuste, setAjuste] = useState<{ mudancas: string[]; anterior: EdicaoRoteiro | null } | null>(null);
  // Tela do vídeo aberta (novo: envio novo mesmo com vídeo) e "Ler em tela cheia".
  const [video, setVideo] = useState<{ novo: boolean } | null>(null);
  const [vezVideo, setVezVideo] = useState(0);
  const [lendo, setLendo] = useState(false);
  const [roteiroCopiado, setRoteiroCopiado] = useState(false);
  const origens = useContext(OrigensContexto);
  const caixaRevisar = useRef<HTMLDivElement>(null);
  const editavel = !!onEdicao;
  const editado = !!edicao;

  function abrirRascunho() {
    setAjustando(false);
    setAjuste(null);
    setRascunho({
      titulo: r.titulo,
      gancho: r.gancho,
      cenas: (r.cenas ?? []).map((c) => ({ fala: c.fala, tela: c.tela ?? "", como_gravar: c.como_gravar ?? "" })),
      chamada_final: r.chamada_final,
      legenda: r.legenda,
      dica_gravacao: r.dica_gravacao ?? "",
    });
  }

  function salvarRascunho() {
    if (!rascunho || !onEdicao) return;
    const cenas = rascunho.cenas.filter((c) => c.fala.trim() || c.tela?.trim() || c.como_gravar?.trim());
    onEdicao(edicaoDoRoteiro(original, { ...rascunho, cenas }));
    setRascunho(null);
  }

  const mudarCena = (k: number, campo: "fala" | "tela" | "como_gravar", valor: string) =>
    setRascunho((x) => (x ? { ...x, cenas: x.cenas.map((c, j) => (j === k ? { ...c, [campo]: valor } : c)) } : x));
  const rede = NOMES_REDE_VIDEO[r.rede] ?? r.rede;
  const duracao = duracaoVideo(r.duracao_seg);
  // O gancho aparece uma vez: a cena 1 igual a ele não se repete na lista (só exibição).
  const { cenas, telaDoGancho, comoGravarDoGancho } = cenasParaMostrar(r);
  const aprovado = decisao === "aprovado";
  // Veio de: o que o motor mandou no roteiro ou a leitura da conta (mesmo caminho do post), com o link para Sobre você.
  // R20: o Reels de que o roteiro nasceu entra no "Veio de" (também nos roteiros salvos antes).
  const veioDe = comViral(veioDoPost(original as unknown as PostGerado) ?? origens.origens[original.id] ?? null, original) as VeioDe[] | null;
  const prova = r.prova?.trim() || null;
  const revisao = revisaoDoRoteiro(r);
  // Com a conta, depois de aprovar: o caminho do vídeo (gravar, enviar, editar, postar) com um único próximo passo.
  // Vídeo desligado (NEXT_PUBLIC_VIDEO_ENABLED sem 1): nada do vídeo aparece e o cartão fica como antes dele.
  const comVideo = videoNaTela() && aprovado && editavel && podeAjustar;
  const { video: doRoteiro } = useVideoDoRoteiro(original.id, comVideo, vezVideo);
  const passo = passoDoVideo(doRoteiro);

  async function copiarRoteiro() {
    try {
      await navigator.clipboard.writeText(textoDoRoteiro(r));
      setRoteiroCopiado(true);
      setTimeout(() => setRoteiroCopiado(false), 1600);
    } catch {
      /* sem permissão de área de transferência */
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(r.legenda);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch {
      /* sem permissão de área de transferência */
    }
  }

  const cabecalho = (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-tinta/10 px-4 py-2.5">
      {selecao && <CaixaSelecao {...selecao} rotulo={`Selecionar o vídeo ${indice + 1}`} />}
      <p className="min-w-0 flex-1 text-xs text-tinta-3">
        <span className="font-semibold text-tinta">Vídeo {indice + 1}</span> · {rede}
        {duracao && <> · {duracao}</>}
        {r.origem_tema === "founder" && <SeloFounder className="ml-1.5" />}
        {editado && <span className="ml-1.5 inline-flex rounded-full bg-limao/60 px-2 py-0.5 text-[11px] font-semibold text-tinta">editado</span>}
      </p>
      {r.agenda && (
        // A hora da agenda é a de publicar: gravar vem antes (o selo antigo dizia "Gravar" com a hora de publicar).
        <p className="w-full text-xs tabular-nums text-tinta-2 sm:w-auto sm:shrink-0">
          <span className="inline-block rounded-full bg-pauta-escura px-2.5 py-1 font-semibold text-white">
            Publicar {diaCurto(r.agenda.data)}, {r.agenda.horario}
          </span>
          <span className="ml-1.5">grave até a véspera</span>
        </p>
      )}
    </header>
  );

  if (decisao === "pulado") {
    return (
      <article className="flex flex-col overflow-hidden rounded-3xl border border-dashed border-tinta/20 bg-papel/60">
        {cabecalho}
        <Recusado titulo={r.titulo} onDesfazer={() => onDecidir?.(null)} />
      </article>
    );
  }

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-3xl border bg-white ${aprovado ? "border-aprovado ring-2 ring-aprovado/60" : selecao?.marcado ? "border-tinta ring-2 ring-tinta/40" : "border-tinta/10"}`}
      style={{ animation: `subir .6s ${Math.min(indice, 8) * 0.06}s both` }}
    >
      {cabecalho}
      <TresLinhas
        enderecamento={r.enderecamento}
        // Com a prova, o padrão vai para o "Por que este vídeo" (como o post).
        padrao={prova ? undefined : r.padrao_referencia?.nome?.trim()}
        fonte={r.padrao_referencia?.fonte_url}
        origem={r.origem_tema}
        veioDe={veioDe}
        onIrPara={origens.irPara}
        depois="depois de assistir"
      />
      <OrigemDaHistoria origem={original.origem_caso} onIrPara={origens.irPara} />

      <div className="flex flex-1 flex-col px-4 pb-4 pt-4">
        {rascunho ? (
          <FormRoteiro
            rascunho={rascunho}
            onMudar={setRascunho}
            onCena={mudarCena}
            onSalvar={salvarRascunho}
            onCancelar={() => setRascunho(null)}
            onOriginal={
              editado
                ? () => {
                    onEdicao?.(null);
                    setRascunho(null);
                  }
                : undefined
            }
          />
        ) : (
          <>
            {(revisao.pendentes.length > 0 || revisao.feitos.length > 0) && (
              <div ref={caixaRevisar} tabIndex={-1} className="mb-4 scroll-mt-4 rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2.5 text-xs leading-relaxed text-tinta-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-pauta">
                {revisao.pendentes.length > 0 && (
                  <>
                    <p className="font-semibold text-pauta-escura">Revise antes de gravar</p>
                    <ul className="mt-1 space-y-1">
                      {revisao.pendentes.map((x) => (
                        <li key={x} className="flex gap-1.5">
                          <span aria-hidden="true" className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-pauta" />
                          <span>{x}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {revisao.feitos.length > 0 && (
                  <details className={`group/feitos ${revisao.pendentes.length ? "mt-1.5 border-t border-pauta/20 pt-0.5" : ""}`}>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-tinta-2 [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                      {revisao.feitos.length === 1 ? "Ajustamos 1 trecho sozinhos" : `Ajustamos ${revisao.feitos.length} trechos sozinhos`}
                      <span aria-hidden="true" className="inline-block transition group-open/feitos:rotate-90">›</span>
                    </summary>
                    <ul className="mb-1.5 space-y-0.5">
                      {revisao.feitos.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            <h3 className="font-display text-xl font-semibold leading-snug tracking-[-0.01em]">{r.titulo}</h3>

            {prova && (
              <section aria-label="Por que este vídeo" className="mt-3 rounded-2xl bg-papel px-3.5 py-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-tinta-3">Por que este vídeo</h4>
                {r.padrao_referencia?.nome?.trim() && <p className="mt-0.5 text-sm font-semibold leading-snug text-tinta">{r.padrao_referencia.nome.trim()}</p>}
                <p className="mt-1 flex gap-1.5 text-xs leading-snug text-tinta-2">
                  <span aria-hidden="true" className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-pauta" />
                  <span>{prova}</span>
                </p>
              </section>
            )}

            <div className="mt-4 rounded-2xl bg-limao/50 px-4 py-3">
              <p className="text-xs font-semibold text-tinta">Primeiros 3 segundos, olhando para a câmera</p>
              <p className="mt-1 font-display text-lg font-semibold leading-snug text-tinta">{comLacunas(r.gancho)}</p>
              {telaDoGancho && (
                <p className="mt-1 text-xs text-tinta-2">
                  <span className="font-semibold text-tinta-3">Escrito no vídeo:</span> {telaDoGancho}
                </p>
              )}
              {comoGravarDoGancho && (
                <p className="mt-1 text-xs text-tinta-2">
                  <span className="font-semibold text-tinta-3">Como gravar:</span> {comoGravarDoGancho}
                </p>
              )}
            </div>

            {cenas.length > 0 && (
              <ol className="mt-4 space-y-3">
                {cenas.map((c, k) => (
                  <li key={k} className="grid grid-cols-[1.75rem_1fr] gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-papel-2 text-xs font-semibold tabular-nums text-tinta">
                      {k + 1}
                    </span>
                    <div className="min-w-0 text-sm leading-relaxed">
                      <p className="text-tinta">{comLacunas(c.fala)}</p>
                      {c.tela && (
                        <p className="mt-0.5 text-xs text-tinta-2">
                          <span className="font-semibold text-tinta-3">Escrito no vídeo:</span> {c.tela}
                        </p>
                      )}
                      {c.como_gravar && (
                        <p className="mt-0.5 text-xs text-tinta-2">
                          <span className="font-semibold text-tinta-3">Como gravar:</span> {c.como_gravar}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {r.chamada_final && (
              <div className="mt-4 border-t border-tinta/10 pt-3 text-sm">
                <p className="text-xs font-semibold text-tinta-3">Para fechar</p>
                <p className="mt-0.5 leading-relaxed text-tinta">{comLacunas(r.chamada_final)}</p>
              </div>
            )}

            {/* O founder grava na câmera do próprio celular: o roteiro vai junto (tela cheia para ensaiar, ou texto). */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setLendo(true)} className={BOTAO_SECUNDARIO}>
                Ler em tela cheia
              </button>
              <button type="button" onClick={() => void copiarRoteiro()} className={BOTAO_SECUNDARIO}>
                {roteiroCopiado ? <span className="text-aprovado">Copiado ✓</span> : "Copiar roteiro"}
              </button>
            </div>

            {r.dica_gravacao && (
              <p className="mt-3 rounded-2xl bg-papel px-3 py-2 text-xs leading-relaxed text-tinta-2">
                <span className="font-semibold text-tinta">Dica de gravação:</span> {r.dica_gravacao}
              </p>
            )}

            {r.legenda && (
              <details className="group/legenda mt-3 rounded-2xl border border-tinta/10 px-3 text-sm">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-xs font-semibold text-tinta [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                  Legenda para publicar <span aria-hidden="true" className="inline-block transition group-open/legenda:rotate-90">›</span>
                </summary>
                <p className="mb-2.5 max-h-40 overflow-y-auto whitespace-pre-line leading-relaxed text-tinta-2">{comLacunas(r.legenda)}</p>
              </details>
            )}
          </>
        )}

        {ajustando && !rascunho && analiseId && (
          <PedirAjuste
            oQue="o roteiro"
            exemplo="Ex.: abertura mais direta, corta a terceira cena e termina chamando para o link da bio"
            ajustar={async (instrucao) => {
              const x = await pedirAjusteRoteiro(analiseId, r, instrucao);
              return x.status === "ok" ? { status: "ok", resultado: x } : x;
            }}
            onAjustado={(x) => {
              setAjuste({ mudancas: x.mudancas, anterior: edicao });
              setAjustando(false);
              onEdicao?.(edicaoDoRoteiro(original, x.roteiro));
            }}
            onFechar={() => setAjustando(false)}
          />
        )}
        {ajuste && !ajustando && (
          <AjusteFeito
            mudancas={ajuste.mudancas}
            onDesfazer={() => {
              onEdicao?.(ajuste.anterior);
              setAjuste(null);
            }}
            onOutro={() => {
              setAjuste(null);
              setAjustando(true);
            }}
            onFechar={() => setAjuste(null)}
          />
        )}

        {onDecidir && (
          <AprovarRecusar
            decisao={decisao}
            onDecidir={onDecidir}
            revisar={revisao.pendentes.length}
            depois="Dá para aprovar agora e revisar antes de gravar. Os pontos continuam no topo do cartão."
            onRevisar={() => {
              caixaRevisar.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
              caixaRevisar.current?.focus({ preventScroll: true });
            }}
          />
        )}
        {comVideo && !rascunho && (
          <PassosDoVideo
            video={doRoteiro}
            onEnviar={() => setVideo({ novo: true })}
            onAbrir={() => setVideo({ novo: false })}
          />
        )}
        {/* Com a conta, "Já postei" só depois de ter o vídeo pronto (ou se já tem números). */}
        {aprovado && onResultado && (!comVideo || passo === "postar" || !!resultado) && <JaPostei atual={resultado} onSalvar={onResultado} />}
        {editavel && !rascunho && (
          <div className={`mt-2 grid gap-2 ${podeAjustar && analiseId ? "grid-cols-2" : "grid-cols-1"}`}>
            {podeAjustar && analiseId && (
              <button
                type="button"
                aria-expanded={ajustando}
                onClick={() => {
                  setAjuste(null);
                  setAjustando((a) => !a);
                }}
                className={BOTAO_SECUNDARIO}
              >
                Pedir ajuste
              </button>
            )}
            <button type="button" onClick={abrirRascunho} className={BOTAO_SECUNDARIO}>
              Customizar
            </button>
          </div>
        )}
        {video && comVideo && (
          <VideoDoRoteiro
            roteiro={r}
            videoId={video.novo ? null : doRoteiro?.id}
            novo={video.novo}
            tipoConta={tipoConta}
            onFechar={() => {
              setVideo(null);
              setVezVideo((v) => v + 1);
            }}
          />
        )}
        {lendo && <LerRoteiro roteiro={r} onFechar={() => setLendo(false)} />}
        {r.legenda && !rascunho && (
          <button type="button" onClick={copiar} className={`${BOTAO_SECUNDARIO} mt-2 w-full`}>
            {copiado ? <span className="text-aprovado">Copiado ✓</span> : "Copiar legenda"}
          </button>
        )}
      </div>
    </article>
  );
}

/** Edição à mão do roteiro: título, gancho, cenas (fala e o que aparece na tela), fechamento, legenda e dica. */
function FormRoteiro({
  rascunho,
  onMudar,
  onCena,
  onSalvar,
  onCancelar,
  onOriginal,
}: {
  rascunho: Rascunho;
  onMudar: (r: Rascunho) => void;
  onCena: (k: number, campo: "fala" | "tela" | "como_gravar", valor: string) => void;
  onSalvar: () => void;
  onCancelar: () => void;
  onOriginal?: () => void;
}) {
  const campo = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => onMudar({ ...rascunho, [k]: v });
  // Esc com o formulário intocado fecha; com mudança, pergunta antes de descartar (auditoria final, A2).
  const [inicial] = useState(rascunho);
  const [descartar, setDescartar] = useState(false);
  const alterado = JSON.stringify(rascunho) !== JSON.stringify(inicial);
  const continuar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (descartar) continuar.current?.focus();
  }, [descartar]);
  return (
    <form
      className="space-y-3 rounded-2xl bg-papel p-3"
      aria-label="Customizar roteiro"
      onSubmit={(e) => {
        e.preventDefault();
        onSalvar();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        if (descartar) setDescartar(false);
        else if (alterado) setDescartar(true);
        else onCancelar();
      }}
    >
      {descartar && (
        <div role="group" aria-label="Descartar as mudanças?" className="rounded-2xl border border-pauta/40 bg-pauta/5 p-3">
          <p className="text-sm font-semibold text-tinta">Descartar o que você mudou no roteiro?</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={onCancelar} className={BOTAO_SECUNDARIO}>
              Descartar
            </button>
            <button
              ref={continuar}
              type="button"
              onClick={() => setDescartar(false)}
              className="h-11 rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              Continuar editando
            </button>
          </div>
        </div>
      )}
      <label className="block text-xs font-medium text-tinta-3">
        Título
        <input value={rascunho.titulo} maxLength={LIMITES_ROTEIRO.titulo} onChange={(e) => campo("titulo", e.target.value)} className={`${CAMPO} mt-1`} />
      </label>
      <label className="block text-xs font-medium text-tinta-3">
        Primeiros 3 segundos
        <textarea
          rows={2}
          value={rascunho.gancho}
          maxLength={LIMITES_ROTEIRO.gancho}
          onChange={(e) => campo("gancho", e.target.value)}
          className={`${CAMPO} mt-1`}
        />
      </label>
      {rascunho.cenas.map((c, k) => (
        <fieldset key={k} className="space-y-1.5">
          <legend className="flex w-full items-center justify-between text-xs font-medium text-tinta-3">
            Cena {k + 1}
            <button
              type="button"
              onClick={() =>
                campo(
                  "cenas",
                  rascunho.cenas.filter((_, j) => j !== k),
                )
              }
              className={LINK_PEQUENO}
              aria-label={`Tirar a cena ${k + 1}`}
            >
              Tirar
            </button>
          </legend>
          <textarea
            aria-label={`Fala da cena ${k + 1}`}
            rows={3}
            value={c.fala}
            maxLength={LIMITES_ROTEIRO.fala}
            onChange={(e) => onCena(k, "fala", e.target.value)}
            className={CAMPO}
          />
          <input
            aria-label={`Escrito no vídeo, cena ${k + 1}`}
            placeholder="Escrito no vídeo (opcional)"
            value={c.tela ?? ""}
            maxLength={LIMITES_ROTEIRO.tela}
            onChange={(e) => onCena(k, "tela", e.target.value)}
            className={CAMPO_TELA}
          />
          <input
            aria-label={`Como gravar, cena ${k + 1}`}
            placeholder="Como gravar (opcional, só para você)"
            value={c.como_gravar ?? ""}
            maxLength={LIMITES_ROTEIRO.como_gravar}
            onChange={(e) => onCena(k, "como_gravar", e.target.value)}
            className={CAMPO_TELA}
          />
        </fieldset>
      ))}
      <button type="button" onClick={() => campo("cenas", [...rascunho.cenas, { fala: "", tela: "", como_gravar: "" }])} className={LINK_PEQUENO}>
        Adicionar cena
      </button>
      <label className="block text-xs font-medium text-tinta-3">
        Para fechar
        <textarea
          rows={2}
          value={rascunho.chamada_final}
          maxLength={LIMITES_ROTEIRO.chamada_final}
          onChange={(e) => campo("chamada_final", e.target.value)}
          className={`${CAMPO} mt-1`}
        />
      </label>
      <label className="block text-xs font-medium text-tinta-3">
        Legenda para publicar
        <textarea
          rows={4}
          value={rascunho.legenda}
          maxLength={LIMITES_ROTEIRO.legenda}
          onChange={(e) => campo("legenda", e.target.value)}
          className={`${CAMPO} mt-1`}
        />
      </label>
      <label className="block text-xs font-medium text-tinta-3">
        Dica de gravação
        <textarea
          rows={2}
          value={rascunho.dica_gravacao}
          maxLength={LIMITES_ROTEIRO.dica_gravacao}
          onChange={(e) => campo("dica_gravacao", e.target.value)}
          className={`${CAMPO} mt-1`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          className="h-11 rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Salvar
        </button>
        <button type="button" onClick={onCancelar} className={BOTAO_SECUNDARIO}>
          Cancelar
        </button>
        {onOriginal && (
          <button type="button" onClick={onOriginal} className={`ml-auto ${LINK_PEQUENO}`}>
            Voltar ao original
          </button>
        )}
      </div>
    </form>
  );
}
