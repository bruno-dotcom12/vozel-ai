"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarrasAprovacao } from "@/components/graficos/BarrasAprovacao";
import { NOMES_FORMATO } from "@/lib/feedback";
import { apagarSinal, mensagemDeResultados, recarregarResultados, tirarSinal } from "@/lib/client/resultados";
import type { SemEdicao } from "@/lib/aprendizado/contrato";
import { PESO_SINAL, ROTULO_SINAL, type PostResultado, type SinalNegocio, type TipoSinal } from "@/lib/resultados/contrato";
import { aCada100, descreverSinais, oQueFuncionou, ordenarPosts, taxaGuardar } from "@/lib/resultados/ranking";
import type { Analise } from "@/lib/types";
import { CapaPost, FolhaChegouAlgo, useResultadosConta } from "./ChegouAlgo";
import { formatarNumero } from "./JaPostei";
import { NichoAgora } from "./NichoAgora";
import { nichoDaAnalise } from "./nicho";
import { PlacarDaSemana } from "./PlacarDaSemana";
import { NOMES_REDE } from "./rotulos";
import type { Feedback } from "./useFeedback";

/** Posts à vista antes do "Ver todos". */
const VISIVEIS = 6;

const BOTAO_ESCURO =
  "tocavel inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-tinta px-5 text-sm font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const BOTAO_CLARO =
  "tocavel inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-tinta/20 px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta/40 hover:bg-papel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const LINK =
  "inline-flex min-h-11 items-center text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const TITULO = "font-display text-2xl font-semibold tracking-[-0.02em] sm:text-3xl";

/** Sem conta: os posts desta pauta com os números informados em "Já postei" (ou publicados pelo app, sem número). */
function postsLocais(analise: Analise, fb: Feedback): PostResultado[] {
  const lista: PostResultado[] = [];
  const numerosDe = (r: { alcance: number | null; curtidas: number | null; comentarios: number | null; salvamentos: number | null; compartilhamentos?: number | null }) => ({
    alcance: r.alcance, visualizacoes: null, curtidas: r.curtidas, comentarios: r.comentarios,
    salvamentos: r.salvamentos, compartilhamentos: r.compartilhamentos ?? null, seguidores_ganhos: null, cliques_site: null,
  });
  const linkDe = (l?: string) => (l && /^https:\/\//.test(l) ? l : null);
  for (const p of analise.posts) {
    const r = fb.resultados[p.id];
    if (!r) continue;
    const numeros = numerosDe(r);
    const algum = [r.alcance, r.curtidas, r.comentarios, r.salvamentos, r.compartilhamentos].some((x) => x != null);
    lista.push({
      analise_id: analise.id, post_id: p.id, gancho: p.gancho, formato: p.formato, padrao_id: p.padrao_inspirador || null,
      rede: r.pelo_app?.rede === "instagram" || r.pelo_app?.rede === "linkedin" ? r.pelo_app.rede : p.rede_principal,
      publicado_em: r.pelo_app?.em ?? null, link: linkDe(r.link), miniatura: null,
      fonte: algum ? "manual" : "sem_numeros", janela: null, numeros, taxa_guardar: taxaGuardar(numeros), sinais: 0,
    });
  }
  for (const v of analise.roteiros ?? []) {
    const r = fb.videos[v.id]?.resultado;
    if (!r) continue;
    const numeros = numerosDe({ alcance: r.alcance, curtidas: r.curtidas, comentarios: r.comentarios, salvamentos: r.salvamentos, compartilhamentos: r.compartilhamentos });
    lista.push({
      analise_id: analise.id, post_id: v.id, gancho: v.titulo, formato: null, padrao_id: null, rede: null, publicado_em: null,
      link: linkDe(r.link), miniatura: null, fonte: "manual", janela: null, numeros, taxa_guardar: taxaGuardar(numeros), sinais: 0,
    });
  }
  return ordenarPosts(lista);
}

const JANELA: Record<NonNullable<PostResultado["janela"]>, string> = { "24h": "1 dia depois", "72h": "3 dias depois", "7d": "7 dias depois" };

/**
 * Quando os números do post chegam: a primeira leitura da rede é 1 dia depois de publicar ("Os números chegam
 * amanhã, 30/09"). Passado esse dia sem leitura, diz que ainda não vieram.
 */
function quandoChegam(publicadoEm: string | null, agora = Date.now()): string {
  const t = publicadoEm ? Date.parse(publicadoEm) : NaN;
  if (!Number.isFinite(t)) return "Os números chegam 1 dia depois de publicar.";
  const chegada = new Date(t + 86_400_000);
  if (chegada.getTime() <= agora) return "Os números ainda não chegaram da rede. Chegam na próxima leitura.";
  const dia = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  const hoje = new Date(agora);
  const amanha = new Date(agora + 86_400_000);
  const quandoTxt = dia(chegada) === dia(hoje) ? "hoje" : dia(chegada) === dia(amanha) ? `amanhã, ${dia(chegada)}` : dia(chegada);
  return `Os números chegam ${quandoTxt}.`;
}

/** "12 set". */
function quando(iso: string | null): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  return t.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");
}

/**
 * "Seus resultados": os posts publicados na ordem do que mais salvaram e compartilharam por alcance, o que funcionou
 * em português simples, o que chegou por causa dos posts, o que está salvando no nicho agora e, no fim, como o founder
 * avalia os posts. Com a conta (`conta`), vale tudo o que foi publicado em todas as pautas (números lidos da rede ou
 * informados); sem conta, os números informados neste navegador para esta pauta.
 */
export function SeusResultados({
  analise,
  fb,
  onAbrir,
  decisoes = null,
  conta = false,
  aprovacao = null,
  placar = true,
}: {
  analise: Analise;
  fb: Feedback;
  /** Leva a um post no Calendário (âncora `post-<id>`, ou "posts" para a lista). */
  onAbrir?: (ancora: string) => void;
  /** Com a conta: avaliados e aprovados do mesmo recorte do número principal (todas as pautas do período). */
  decisoes?: SemEdicao | null;
  /** Conta ligada e a pessoa dentro: resultados de todas as pautas, "Chegou algo" e a linha do tempo. */
  conta?: boolean;
  /** Rodada 8: o placar de 4 números (some na semana de empurrão, sem post publicado). */
  placar?: boolean;
  /** O número principal de aprovação (Aprovados sem edição), mostrado em "Como você avalia os posts". */
  aprovacao?: ReactNode;
}) {
  const r = useResultadosConta();
  useEffect(() => {
    if (conta) void recarregarResultados(analise.id);
  }, [conta, analise.id]);
  const [folha, setFolha] = useState<{ post?: { analise_id: string; post_id: string } } | null>(null);

  const locais = useMemo(() => (conta ? [] : postsLocais(analise, fb)), [conta, analise, fb]);
  const dados = conta ? r.dados : null;
  const posts = conta ? (dados?.posts ?? []) : locais;
  const sinais = dados?.sinais ?? [];
  const funcionou = useMemo(
    () => (conta ? { frases: dados?.o_que_funcionou ?? [], falta: dados?.falta_para_aprender ?? null } : oQueFuncionou(locais)),
    [conta, dados, locais],
  );
  const carregando = conta && !dados && r.fase !== "erro";
  const erro = conta && !dados && r.fase === "erro" ? r.erro : "";
  const ajuste = analise.aprendizados?.ajuste?.trim() || null;

  return (
    <section aria-labelledby="titulo-seus-resultados" className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="max-w-2xl">
          <h2 id="titulo-seus-resultados" className="font-display text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">
            Seus resultados
          </h2>
          <p className="mt-2 text-tinta-2">
            {conta
              ? "Os posts que você publicou, do que mais salvaram e mandaram para alguém ao que menos. É daqui que a próxima pauta aprende."
              : "Os posts desta pauta que você marcou como postados, do que mais salvaram e mandaram para alguém ao que menos."}
          </p>
        </div>
        {conta && (
          <button type="button" onClick={() => setFolha({})} className={BOTAO_ESCURO}>
            Chegou algo por causa de um post?
          </button>
        )}
      </header>

      {carregando ? (
        <div role="status" aria-live="polite" className="space-y-4">
          <p className="text-sm text-tinta-3">Juntando os números dos seus posts…</p>
          <div className="h-28 animate-pulse rounded-[2rem] bg-white" aria-hidden="true" />
          <div className="h-56 animate-pulse rounded-[2rem] bg-white" aria-hidden="true" />
        </div>
      ) : erro ? (
        <div className="rounded-3xl border border-pauta/30 bg-pauta/5 px-5 py-4">
          <p role="alert" className="text-tinta-2">
            {erro}
          </p>
          <button type="button" onClick={() => void recarregarResultados()} className={`mt-1 ${LINK}`}>
            Tentar de novo
          </button>
        </div>
      ) : (
        <>
          {/* Rodada 8: os quatro números da semana (gancho, ressonância, conversas e negócio), sem curtida. */}
          {conta && placar && <PlacarDaSemana sinais={sinais} />}
          <OQueFuncionou frases={funcionou.frases} falta={posts.length ? funcionou.falta : null} ajuste={ajuste} />
          <ListaPosts posts={posts} sinais={sinais} conta={conta} onAbrir={onAbrir} onChegou={(p) => setFolha({ post: p })} />
          {conta && <LinhaDoTempo sinais={sinais} posts={posts} onRegistrar={() => setFolha({})} />}
        </>
      )}

      {/* Sem nicho de verdade (sem_nicho), nada do nicho aparece. */}
      {!nichoDaAnalise(analise) ? null : conta ? dados?.nicho ? <NichoAgora nicho={dados.nicho.nicho as Analise["nicho"]} dados={dados.nicho} /> : null : <NichoAgora nicho={analise.nicho} />}

      <ComoAvalia fb={fb} decisoes={decisoes} aprovacao={aprovacao} postados={conta && dados ? posts.length : null} />

      {folha && (
        <FolhaChegouAlgo postInicial={folha.post} onFechar={() => setFolha(null)} />
      )}
    </section>
  );
}

function OQueFuncionou({ frases, falta, ajuste }: { frases: string[]; falta: string | null; ajuste: string | null }) {
  if (!frases.length && !falta && !ajuste) return null;
  return (
    <section aria-labelledby="titulo-funcionou" className="rounded-[2rem] bg-white px-5 py-6 sm:px-8 sm:py-8">
      <h3 id="titulo-funcionou" className="text-sm font-semibold text-tinta-2">
        O que funcionou
      </h3>
      {frases.length > 0 ? (
        <ul className="mt-2 divide-y divide-tinta/10">
          {frases.map((f) => (
            <li key={f} className="py-3.5 first:pt-1.5 last:pb-0">
              <p className="max-w-3xl text-pretty font-display text-xl font-semibold leading-snug tracking-[-0.01em] text-tinta sm:text-2xl">{f}</p>
            </li>
          ))}
        </ul>
      ) : (
        falta && <p className="mt-2 max-w-2xl text-pretty text-lg leading-snug text-tinta">{falta}</p>
      )}
      {ajuste && (
        <p className="mt-5 max-w-3xl border-t border-tinta/10 pt-4 text-sm leading-relaxed text-tinta-2">
          <span className="font-semibold text-tinta">Nesta pauta:</span> {ajuste}
        </p>
      )}
    </section>
  );
}

function ListaPosts({
  posts,
  sinais,
  conta,
  onAbrir,
  onChegou,
}: {
  posts: PostResultado[];
  sinais: SinalNegocio[];
  conta: boolean;
  onAbrir?: (ancora: string) => void;
  onChegou: (p: { analise_id: string; post_id: string }) => void;
}) {
  const [todos, setTodos] = useState(false);
  const tiposPorPost = useMemo(() => {
    const m = new Map<string, TipoSinal[]>();
    for (const s of sinais) {
      if (!s.post_id) continue;
      const k = `${s.analise_id}|${s.post_id}`;
      m.set(k, [...(m.get(k) ?? []), s.tipo]);
    }
    return m;
  }, [sinais]);
  const maior = Math.max(0.0001, ...posts.map((p) => p.taxa_guardar ?? 0));

  if (!posts.length) {
    return (
      <section aria-labelledby="titulo-posts-resultado">
        <h3 id="titulo-posts-resultado" className={TITULO}>
          Seus posts
        </h3>
        <div className="mt-4 max-w-2xl rounded-3xl border border-dashed border-tinta/20 px-5 py-6 sm:px-7">
          <p className="font-semibold text-tinta">Ainda não há post publicado com número.</p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-tinta-2">
            {conta ? (
              <>
                <li>Conecte o Instagram ou o LinkedIn em Sobre você e publique um post aprovado por aqui.</li>
                <li>Os números chegam sozinhos: 1 dia, 3 dias e 7 dias depois.</li>
                <li>Postou por fora? No Calendário, use &quot;Já postei&quot; e coloque os números.</li>
              </>
            ) : (
              <>
                <li>Poste um dos posts aprovados na sua rede.</li>
                <li>No Calendário, clique em &quot;Já postei&quot; nesse post.</li>
                <li>Coloque os números (alcance, salvos, compartilhamentos). A próxima pauta aprende com eles.</li>
              </>
            )}
          </ol>
          {onAbrir && (
            <button type="button" onClick={() => onAbrir("posts")} className={`mt-5 ${BOTAO_ESCURO}`}>
              Ir para o Calendário
            </button>
          )}
        </div>
      </section>
    );
  }

  const visiveis = todos ? posts : posts.slice(0, VISIVEIS);
  // Sem nenhum post medido, a lista não é um ranking: sem numeração e com o título do que ela é.
  const medidos = posts.some((p) => p.taxa_guardar !== null);
  return (
    <section aria-labelledby="titulo-posts-resultado">
      <h3 id="titulo-posts-resultado" className={TITULO}>
        {medidos ? "Seus posts, do mais salvo ao menos salvo" : "Seus posts publicados"}
      </h3>
      <p className="mt-2 max-w-2xl text-sm text-tinta-3">
        {medidos
          ? "A conta é simples: de cada 100 pessoas que viram o post, quantas salvaram ou mandaram para alguém. É o sinal de que o post valeu a pena."
          : "Quando os números chegarem, a lista passa a ir do post mais salvo e compartilhado ao menos."}
      </p>
      <ol className="mt-5 divide-y divide-tinta/10 border-y border-tinta/10">
        {visiveis.map((p, i) => (
          <LinhaPost
            key={`${p.analise_id}|${p.post_id}`}
            p={p}
            posicao={p.taxa_guardar !== null ? i + 1 : null}
            ranking={medidos}
            maior={maior}
            tipos={tiposPorPost.get(`${p.analise_id}|${p.post_id}`) ?? []}
            conta={conta}
            onAbrir={onAbrir}
            onChegou={onChegou}
          />
        ))}
      </ol>
      {posts.length > VISIVEIS && (
        <button type="button" onClick={() => setTodos((v) => !v)} aria-expanded={todos} className={`mt-2 ${LINK}`}>
          {todos ? "Mostrar menos" : `Ver todos os ${posts.length} posts`}
        </button>
      )}
    </section>
  );
}

function LinhaPost({
  p,
  posicao,
  ranking,
  maior,
  tipos,
  conta,
  onAbrir,
  onChegou,
}: {
  p: PostResultado;
  /** Lugar no ranking; null quando o post ainda não tem número (não entra no ranking). */
  posicao: number | null;
  /** A lista é um ranking (há posts medidos): reserva a coluna do número. */
  ranking: boolean;
  maior: number;
  tipos: TipoSinal[];
  conta: boolean;
  onAbrir?: (ancora: string) => void;
  onChegou: (p: { analise_id: string; post_id: string }) => void;
}) {
  const n = p.numeros;
  const rede = p.formato === null ? "Vídeo" : p.rede ? (NOMES_REDE[p.rede] ?? null) : null;
  const origem = p.fonte === "zernio" ? (p.janela ? `números da rede, ${JANELA[p.janela]}` : "números da rede") : p.fonte === "manual" ? "números que você informou" : null;
  const meta = [rede, quando(p.publicado_em), origem].filter(Boolean).join(" · ");
  const detalhes = [
    n.salvamentos != null && `${formatarNumero(n.salvamentos)} ${n.salvamentos === 1 ? "salvo" : "salvos"}`,
    n.compartilhamentos != null && `${formatarNumero(n.compartilhamentos)} ${n.compartilhamentos === 1 ? "envio" : "envios"}`,
    n.alcance != null && `${formatarNumero(n.alcance)} de alcance`,
    n.curtidas != null && `${formatarNumero(n.curtidas)} curtidas`,
    n.comentarios != null && `${formatarNumero(n.comentarios)} comentários`,
  ].filter(Boolean) as string[];
  const primeiro = posicao === 1 && p.taxa_guardar !== null && p.taxa_guardar > 0;

  return (
    <li
      className={`grid gap-x-3 py-4 sm:gap-x-5 ${ranking ? "grid-cols-[1.25rem_3.5rem_minmax(0,1fr)] sm:grid-cols-[1.5rem_4rem_minmax(0,1fr)_12rem]" : "grid-cols-[3.5rem_minmax(0,1fr)] sm:grid-cols-[4rem_minmax(0,1fr)_12rem]"}`}
    >
      {ranking && (
        <span aria-hidden="true" className={`pt-0.5 text-sm font-semibold tabular-nums ${primeiro ? "text-pauta-escura" : "text-tinta-3"}`}>
          {posicao ?? ""}
        </span>
      )}
      <span className="relative block aspect-[4/5] self-start overflow-hidden rounded-lg shadow-[0_0_0_1px_rgba(22,19,15,.1)]">
        <CapaPost post={p} />
      </span>
      <div className="min-w-0">
        <p className="line-clamp-2 font-medium leading-snug text-tinta">
          {posicao !== null && <span className="sr-only">{posicao}º. </span>}
          {p.gancho}
        </p>
        {meta && <p className="mt-0.5 text-xs text-tinta-3">{meta}</p>}
        {/* No celular o número fica aqui, embaixo do título; no computador, na coluna da direita. */}
        <div className="mt-2.5 sm:hidden">
          <Taxa p={p} maior={maior} primeiro={primeiro} conta={conta} />
        </div>
        {detalhes.length > 0 && <p className="mt-2 text-xs tabular-nums text-tinta-2">{detalhes.join(" · ")}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-4">
          {tipos.length > 0 && (
            <span className="my-1.5 inline-flex items-center gap-1.5 rounded-full bg-aprovado/10 px-2.5 py-1 text-xs font-semibold text-tinta">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-aprovado" />
              Trouxe {descreverSinais(tipos)}
            </span>
          )}
          {p.link && (
            <a href={p.link} target="_blank" rel="noopener noreferrer" className={`${LINK} text-xs`}>
              Ver na rede <span aria-hidden="true">↗</span>
            </a>
          )}
          {!p.link && onAbrir && p.formato !== null && (
            <button type="button" onClick={() => onAbrir(`post-${p.post_id}`)} className={`${LINK} text-xs`}>
              {p.fonte === "sem_numeros" && !conta ? "Colocar os números" : "Abrir o post"}
            </button>
          )}
          {conta && (
            <button type="button" onClick={() => onChegou({ analise_id: p.analise_id, post_id: p.post_id })} className={`${LINK} text-xs`}>
              Chegou algo por este post?
            </button>
          )}
        </div>
      </div>
      <div className="hidden pt-0.5 sm:block">
        <Taxa p={p} maior={maior} primeiro={primeiro} conta={conta} />
      </div>
    </li>
  );
}

/** O número que ordena a lista: "4,2 a cada 100 salvaram ou mandaram", com a barra comparada ao melhor. */
function Taxa({ p, maior, primeiro, conta }: { p: PostResultado; maior: number; primeiro: boolean; conta: boolean }) {
  if (p.taxa_guardar === null) {
    return (
      <p className="text-xs leading-snug text-tinta-3">
        {p.fonte === "sem_numeros" ? (conta ? quandoChegam(p.publicado_em) : "Sem números ainda.") : "Sem salvamentos e envios nos números."}
      </p>
    );
  }
  return (
    <div>
      <p className="flex items-baseline gap-1.5">
        <span className={`font-display text-2xl font-semibold tabular-nums leading-none ${primeiro ? "text-pauta-escura" : "text-tinta"}`}>{aCada100(p.taxa_guardar)}</span>
        <span className="text-xs leading-tight text-tinta-2">a cada 100 salvaram ou mandaram</span>
      </p>
      <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-papel-2">
        <span className={`block h-full rounded-full ${primeiro ? "bg-pauta" : "bg-tinta/60"}`} style={{ width: `${Math.max(3, (p.taxa_guardar / maior) * 100)}%` }} />
      </span>
    </div>
  );
}

function LinhaDoTempo({ sinais, posts, onRegistrar }: { sinais: SinalNegocio[]; posts: PostResultado[]; onRegistrar: () => void }) {
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const gancho = (s: SinalNegocio) => posts.find((p) => p.analise_id === s.analise_id && p.post_id === s.post_id)?.gancho ?? null;

  async function apagar(id: string) {
    setApagando(id);
    setErro("");
    try {
      await apagarSinal(id);
      tirarSinal(id);
      setConfirmar(null);
      void recarregarResultados();
    } catch (e) {
      setErro(mensagemDeResultados(e, "apagar"));
    } finally {
      setApagando(null);
    }
  }

  return (
    <section aria-labelledby="titulo-chegou" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="max-w-2xl">
          <h3 id="titulo-chegou" className={TITULO}>
            O que chegou por causa dos posts
          </h3>
          <p className="mt-2 text-sm text-tinta-3">Mensagens, leads, convites e clientes. É o sinal que mais ensina a próxima pauta.</p>
        </div>
        {sinais.length > 0 && (
          <button type="button" onClick={onRegistrar} className={BOTAO_CLARO}>
            Registrar outro
          </button>
        )}
      </div>

      {sinais.length === 0 ? (
        <div className="mt-5 max-w-2xl rounded-3xl border border-dashed border-tinta/20 px-5 py-6 sm:px-7">
          <p className="text-tinta-2">Nada registrado ainda. Quando uma mensagem, um lead ou um convite chegar por causa de um post, conte aqui. Um lead vale mais que mil curtidas.</p>
          <button type="button" onClick={onRegistrar} className={`mt-4 ${BOTAO_ESCURO}`}>
            Registrar o que chegou
          </button>
        </div>
      ) : (
        <ol className="mt-6 max-w-3xl">
          {sinais.map((s) => {
            const g = gancho(s);
            return (
              <li key={s.id} className="group grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[4.5rem_minmax(0,1fr)]">
                <time dateTime={s.criado_em} className="pt-0.5 text-right text-sm tabular-nums text-tinta-3">
                  {quando(s.criado_em)}
                </time>
                {/* A linha vertical liga os registros; o ponto laranja marca o que mais pesa (lead e cliente). */}
                <div className="relative border-l border-tinta/15 pb-6 pl-5 group-last:border-transparent group-last:pb-0">
                  <span aria-hidden="true" className={`absolute -left-[5px] top-1.5 h-[9px] w-[9px] rounded-full ${PESO_SINAL[s.tipo] >= 3 ? "bg-pauta" : "bg-tinta"}`} />
                  <p className="font-semibold text-tinta">{ROTULO_SINAL[s.tipo].frase}</p>
                  {s.texto && <p className="mt-0.5 text-pretty leading-snug text-tinta-2">“{s.texto}”</p>}
                  {g && <p className="mt-1 text-xs text-tinta-3">por causa de “{g.trim()}”</p>}
                  {confirmar === s.id ? (
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-tinta-2">
                      Apagar este registro?
                      <button type="button" disabled={apagando === s.id} onClick={() => void apagar(s.id)} className={`${LINK} text-pauta-escura disabled:opacity-60`}>
                        {apagando === s.id ? "Apagando…" : "Apagar"}
                      </button>
                      <button type="button" onClick={() => setConfirmar(null)} className={LINK}>
                        Manter
                      </button>
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmar(s.id)}
                      className="inline-flex min-h-11 items-center text-xs text-tinta-3 underline decoration-tinta/20 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                    >
                      Registrei errado
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {erro && (
        <p role="alert" className="mt-3 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </section>
  );
}

/** Como o founder avalia os posts: o número principal, avaliados, aprovados, postados e a aprovação por formato. */
function ComoAvalia({
  fb,
  decisoes,
  aprovacao,
  postados = null,
}: {
  fb: Feedback;
  decisoes: SemEdicao | null;
  aprovacao: ReactNode;
  /** Com a conta: os mesmos posts de "Seus posts publicados" (pelo app e "Já postei", de todas as pautas desta marca). */
  postados?: number | null;
}) {
  const { resumo } = fb;
  const totalPostados = postados ?? resumo.formatos.reduce((n, f) => n + f.publicados, 0) + Object.values(fb.videos).filter((v) => v.resultado).length;
  const avaliados = decisoes ? decisoes.total_decididos : resumo.total;
  const aprovados = decisoes ? (decisoes.aprovados ?? resumo.aprovados) : resumo.aprovados;
  if (!aprovacao && avaliados === 0 && totalPostados === 0) return null;
  return (
    <section aria-labelledby="titulo-como-avalia" className="border-t border-tinta/10 pt-10">
      <h3 id="titulo-como-avalia" className={TITULO}>
        Como você avalia os posts
      </h3>
      {aprovacao && <div className="mt-5">{aprovacao}</div>}
      <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <dl className="grid grid-cols-3 gap-4 border-y border-tinta/10 py-5">
            <div>
              <dt className="text-sm text-tinta-3">Avaliados</dt>
              <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{avaliados}</dd>
            </div>
            <div>
              <dt className="text-sm text-tinta-3">Aprovados</dt>
              <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{aprovados}</dd>
            </div>
            <div>
              <dt className="text-sm text-tinta-3">Postados</dt>
              <dd className="mt-1 font-display text-3xl font-semibold tabular-nums">{totalPostados}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-tinta-3">
            {decisoes
              ? `Avaliados e aprovados: em todas as suas pautas, ${decisoes.periodo_dias ? `últimos ${decisoes.periodo_dias} dias` : "no período"}. Postados: todas as pautas desta marca.`
              : "Somando todas as suas pautas desta marca."}
          </p>
        </div>
        {decisoes?.por_formato?.length ? (
          <BarrasAprovacao
            titulo={`Aprovação por formato, em todas as suas pautas${decisoes.periodo_dias ? ` (últimos ${decisoes.periodo_dias} dias)` : ""}`}
            linhas={decisoes.por_formato.map((f) => ({
              rotulo: NOMES_FORMATO[f.formato as keyof typeof NOMES_FORMATO] ?? f.formato,
              valor: f.taxa,
              detalhe: `${f.aprovados} de ${f.avaliados} aprovados`,
            }))}
          />
        ) : !decisoes && resumo.formatos.some((f) => f.aprovados + f.pulados > 0) ? (
          <BarrasAprovacao
            titulo="Aprovação por formato, somando todas as suas pautas desta marca"
            linhas={resumo.formatos
              .filter((f) => f.aprovados + f.pulados > 0)
              .map((f) => ({ rotulo: NOMES_FORMATO[f.formato] ?? f.formato, valor: f.taxa, detalhe: `${f.aprovados} de ${f.aprovados + f.pulados} aprovados` }))}
          />
        ) : null}
      </div>
    </section>
  );
}
