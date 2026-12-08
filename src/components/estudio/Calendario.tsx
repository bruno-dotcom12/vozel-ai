"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { EdicaoRoteiro } from "@/lib/client/ajuste";
import type { Personalizacao } from "@/lib/client/artes";
import { NAO_AGENDAR, agendarLote, agruparAvisos, contasDaPeca, contasParaPublicar, gravarDestino, lerDestinos, pecasParaAgendar, type Destinos, type Fora, type GrupoDeAvisos } from "@/lib/client/agendar-lote";
import { contaDeOutraMarca, papelDa, publicar, quandoCurto, rotuloDaConta, type ContaDeRede, type Publicacao } from "@/lib/client/publicar";
import type { Analise } from "@/lib/types";
import { tomarAncora } from "./abas";
import { BOTAO_SECUNDARIO } from "./Partes";
import { PostCard } from "./PostCard";
import { PublicacoesContexto } from "./publicacoes-contexto";
import { RoteiroCard } from "./RoteiroCard";
import { SuaSemana, focarProximaPendente, montarSemana, type Chave, type Slot } from "./SuaSemana";
import { useFotosForaDaConta } from "./fotos-fora-contexto";
import { fraseDaTriagem, triarPauta, type PecaTriada } from "./triagem";
import type { Feedback } from "./useFeedback";

const ORIGEM: Record<Analise["origem"], { rotulo: string; classe: string }> = {
  ia: { rotulo: "Escrito pela IA agora", classe: "bg-tinta text-papel" },
  cache: { rotulo: "Pauta salva desta marca", classe: "bg-tinta/85 text-papel" },
  demo: { rotulo: "Exemplo pronto", classe: "bg-pauta/10 text-pauta-escura" },
  local: { rotulo: "Feita sem IA", classe: "bg-papel-2 text-tinta" },
};

const CHIP = "inline-flex items-center rounded-full px-3 py-1 text-xs font-medium";
const PRIMARIO =
  "tocavel inline-flex h-11 items-center justify-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30";
const SECUNDARIO = `${BOTAO_SECUNDARIO} h-11 bg-white px-5`;
const LINK =
  "-my-3 inline-flex min-h-11 items-center px-1 font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

/** "5 posts e 2 vídeos", "1 post", "2 vídeos". */
function contagem(posts: number, videos: number) {
  return [posts ? plural(posts, "post", "posts") : "", videos ? plural(videos, "vídeo", "vídeos") : ""].filter(Boolean).join(" e ");
}

/** "post-<id>" ou "video-<id>" vira a chave da peça; outra coisa, null. */
export function chaveDaAncora(a: string | null): Chave | null {
  if (a?.startsWith("post-")) return `p:${a.slice(5)}`;
  if (a?.startsWith("video-")) return `v:${a.slice(6)}`;
  return null;
}

const idsPost = (l: PecaTriada[]) => l.filter((t) => t.tipo === "post").map((t) => t.id);
const idsVideo = (l: PecaTriada[]) => l.filter((t) => t.tipo === "video").map((t) => t.id);

/**
 * Aba "Calendário": a semana em linhas compactas (capa pequena, hora, rede, primeira linha e o que falta), aprovada em
 * dois toques: "Aprovar as prontas" e depois "Agendar os aprovados" nos horários da semana, cada post na conta
 * escolhida. O cartão inteiro de uma peça abre ao tocar nela.
 */
/**
 * Uma linha do aviso do lote: os posts (cada um abre o cartão), o motivo e, quando falta conectar, o Conectar. Cada post
 * é um alvo de 44 px (reauditoria: os números soltos tinham 14 a 17 px de largura).
 */
export function LinhaDeAviso({
  grupo,
  numero,
  onAbrir,
  onConectar,
  conta,
  saiuEm,
}: {
  grupo: GrupoDeAvisos;
  numero: (postId: string) => number;
  onAbrir: (postId: string) => void;
  onConectar?: () => void;
  /** A conta em que falhou, já escrita (@usuario ou nome). */
  conta?: string;
  /** A mesma peça foi agendada nesta outra conta. */
  saiuEm?: string;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-1">
      {/* O motivo primeiro e os posts depois: "Conecte uma conta... Posts 1 2 3 Conectar". */}
      <span className="mr-1">
        {conta && `No ${conta}: `}
        {grupo.motivo}
        {saiuEm && ` No ${saiuEm} ele foi agendado.`}
      </span>
      <span className="text-tinta-3">{grupo.postIds.length === 1 ? "Post" : "Posts"}</span>
      {grupo.postIds.map((postId) => (
        <button
          key={postId}
          type="button"
          onClick={() => onAbrir(postId)}
          aria-label={`Abrir o Post ${numero(postId)}`}
          className="group/post inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-tinta/20 bg-white px-2 font-semibold tabular-nums text-tinta transition-colors group-hover/post:border-tinta">{numero(postId)}</span>
        </button>
      ))}
      {grupo.conectar && onConectar && (
        <button type="button" onClick={onConectar} className={`inline-flex min-h-11 items-center px-1 font-semibold ${LINK}`}>
          Conectar
        </button>
      )}
    </li>
  );
}

export function Calendario({
  analise,
  fb,
  pers,
  onPers,
  onBaixar,
  onZip,
  zip,
  aviso,
  onNova,
  roteirosEditados = {},
  onEditarRoteiro,
  roteirosProvisorios = false,
}: {
  analise: Analise;
  fb: Feedback;
  pers: Record<string, Personalizacao>;
  onPers: (id: string, p: Personalizacao) => void;
  onBaixar: (url: string, nome: string) => void | Promise<void>;
  onZip: () => void;
  zip: { feito: number; total: number } | null;
  aviso: string;
  onNova?: () => void;
  /** Edições do founder nos roteiros, por id (o painel guarda, como a personalização dos posts). */
  roteirosEditados?: Record<string, EdicaoRoteiro | null>;
  onEditarRoteiro?: (id: string, e: EdicaoRoteiro | null) => void;
  /** Roteiros ainda provisórios (a geração termina depois): sem editar nem pedir ajuste até o final chegar. */
  roteirosProvisorios?: boolean;
}) {
  const publicacoes = useContext(PublicacoesContexto);
  // O cartão aberto: o pedido de outra aba ("ver no calendário") abre direto o da peça.
  const [aberto, setAberto] = useState<Chave | null>(() => chaveDaAncora(tomarAncora()));
  const [feito, setFeito] = useState<{ posts: string[]; videos: string[] } | null>(null);
  // "Aprovar todas" leva junto o que pede algo: pede um segundo toque dizendo o quê.
  const [confirmandoTodas, setConfirmandoTodas] = useState(false);
  // Aprovadas nesta visita: a linha mostra "Desfazer" ali mesmo (o desfazer do topo ficava fora da tela).
  const [recentes, setRecentes] = useState<ReadonlySet<Chave>>(new Set());
  const botaoTodas = useRef<HTMLButtonElement>(null);
  // O destino escolhido por post (lembrado neste navegador). A lista de agendar só aparece depois de ler as redes, no
  // navegador, então ler o armazenamento na primeira pintura não diverge do servidor.
  const [destinos, setDestinos] = useState<Destinos>(() => (typeof window === "undefined" ? {} : lerDestinos(analise.id)));
  const [agendando, setAgendando] = useState<{ feitas: number; total: number } | null>(null);
  const [agendado, setAgendado] = useState<{ feitas: Publicacao[]; falhas: Fora[] } | null>(null);

  // Abriu um cartão: a linha dele sobe para o topo, com o cartão logo abaixo.
  useEffect(() => {
    if (!aberto) return;
    const id = aberto.startsWith("p:") ? `post-${aberto.slice(2)}` : `video-${aberto.slice(2)}`;
    const quadro = requestAnimationFrame(() => {
      const suave = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(id)?.scrollIntoView?.({ behavior: suave ? "smooth" : "auto", block: "start" });
      // Revisar leva o foco para dentro do cartão (se o cartão já não focou um campo, como o do dado que falta).
      const detalhe = document.getElementById(`detalhe-${aberto.replace(":", "-")}`);
      if (detalhe && !detalhe.contains(document.activeElement)) detalhe.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(quadro);
  }, [aberto]);

  function escolherDestino(postId: string, conta: string) {
    setDestinos(gravarDestino(analise.id, postId, conta));
  }

  const b = analise.brand;
  const roteiros = analise.roteiros ?? [];
  const doFounder = analise.posts.filter((p) => p.origem_tema === "founder").length + roteiros.filter((r) => r.origem_tema === "founder").length;

  // O que já foi para a rede (publicado pelo app ou "Já postei") sai da conta do que falta fazer.
  const feitos = { posts: fb.resultados, videos: fb.videos };
  const { dias, depois } = montarSemana(analise, feitos);
  const naSemana = dias.flatMap((d) => d.itens);
  const faltam = naSemana.filter((s) => !s.feito);
  const faltamDepois = depois.filter((s) => !s.feito);
  const resumoSemana = naSemana.length
    ? (faltam.length
        ? `Esta semana: ${contagem(faltam.filter((s) => s.tipo === "postar").length, faltam.filter((s) => s.tipo === "gravar").length)} a fazer.`
        : "Esta semana: tudo publicado.") +
      (faltamDepois.length ? ` Depois, mais ${contagem(faltamDepois.filter((s) => s.tipo === "postar").length, faltamDepois.filter((s) => s.tipo === "gravar").length)}.` : "")
    : `Na pauta: ${contagem(analise.posts.length, roteiros.length)}.`;
  const totalItens = analise.posts.length + roteiros.length;

  const fotosFora = useFotosForaDaConta();
  const triagem = triarPauta(analise, {
    pers,
    roteirosEditados,
    fotosFora,
    postPendente: (id) => !fb.decisoes[id] && !fb.resultados[id],
    videoPendente: (id) => !fb.videos[id]?.decisao && !fb.videos[id]?.resultado,
  });
  const triadas = new Map([...triagem.prontas, ...triagem.pedemAlgo].map((t) => [`${t.tipo === "post" ? "p" : "v"}:${t.id}`, t]));
  const pendentes = triagem.prontas.length + triagem.pedemAlgo.length;

  function aprovar(postIds: string[], videoIds: string[]) {
    if (!postIds.length && !videoIds.length) return;
    fb.decidirVarios(
      analise.posts.filter((p) => postIds.includes(p.id)),
      roteiros.filter((r) => videoIds.includes(r.id)),
      "aprovado",
    );
    setFeito({ posts: postIds, videos: videoIds });
    setAgendado(null);
    setRecentes((r) => new Set([...r, ...postIds.map((id) => `p:${id}` as Chave), ...videoIds.map((id) => `v:${id}` as Chave)]));
  }

  /** "Desfazer" na própria linha: tira a aprovação só desta peça e devolve o foco à linha. */
  function desfazerUma(s: Slot) {
    fb.desfazerVarios(s.tipo === "postar" ? [s.id] : [], s.tipo === "gravar" ? [s.id] : []);
    setRecentes((r) => {
      const n = new Set(r);
      n.delete(s.chave);
      return n;
    });
    setFeito((f) => (f ? { posts: f.posts.filter((x) => x !== s.id), videos: f.videos.filter((x) => x !== s.id) } : f));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`li[data-chave="${s.chave}"] [data-acao-linha]`)?.focus());
  }

  // Segundo toque: os posts aprovados que dá para agendar daqui (conta conectada e horário pela frente).
  const contas = useMemo(() => contasParaPublicar(publicacoes.redes?.contas ?? []), [publicacoes.redes]);
  const podePublicar = publicacoes.ativo && !!publicacoes.redes?.disponivel;
  const lote = pecasParaAgendar(analise, {
    aprovado: (id) => fb.decisoes[id] === "aprovado" && !fb.resultados[id],
    publicacoes: publicacoes.lista,
    contas,
    destinos,
    revisado: (id) => !!pers[id]?.revisado,
  });
  // Instagram da empresa que não lembra a marca da pauta (o mesmo aviso de Suas redes), perto do toque de agendar.
  const deOutraMarca = (c: ContaDeRede) => papelDa(c) === "empresa" && contaDeOutraMarca(c, { nome: b.nome, dominio: b.dominio });
  /** Para onde vai o post na linha compacta: o @ da conta escolhida (ou a padrão), "você publica" ou nada. */
  function contaDaLinha(s: Slot): string | undefined {
    if (s.tipo !== "postar" || !podePublicar) return undefined;
    if (destinos[s.id] === NAO_AGENDAR) return "você publica";
    const rede = analise.calendario.find((c) => c.post_id === s.id)?.rede ?? analise.posts.find((p) => p.id === s.id)?.rede_principal ?? "";
    const nomes = contasDaPeca(contas, rede, destinos[s.id]).map((c) => (c.usuario ? `@${c.usuario.replace(/^@/, "")}` : c.nome));
    return nomes.length ? nomes.join(" e ") : undefined;
  }

  const ficamComVoce = analise.calendario.filter(
    (c) => fb.decisoes[c.post_id] === "aprovado" && destinos[c.post_id] === NAO_AGENDAR && !publicacoes.lista.some((p) => p.post_id === c.post_id),
  ).length;
  const avisos = [...(agendado?.falhas ?? []), ...lote.fora].filter((f, i, l) => l.findIndex((x) => x.postId === f.postId && x.conta?.id === f.conta?.id) === i);
  // Rodada 9: a mesma peça pode ir às duas contas do Instagram. A lista mostra um post por linha, com as contas dele.
  const postsDoLote = [...new Set(lote.agendar.map((x) => x.postId))].map((postId) => {
    const pecas = lote.agendar.filter((x) => x.postId === postId);
    return { postId, quando: pecas[0].quando, contas: pecas.map((x) => x.conta) };
  });
  const contasInstagram = contas.filter((c) => c.rede === "instagram");
  const umaSoConta = (c: ContaDeRede) => (c.usuario ? `@${c.usuario.replace(/^@/, "")}` : c.nome);

  async function agendarAprovados() {
    if (!lote.agendar.length || agendando) return;
    const total = lote.agendar.length;
    setAgendando({ feitas: 0, total });
    const r = await agendarLote(analise.id, lote.agendar, publicar, (n) => setAgendando({ feitas: n, total }));
    for (const p of r.feitas) publicacoes.trocar(p);
    publicacoes.recarregar();
    setAgendando(null);
    setAgendado({ feitas: r.feitas, falhas: r.falhas });
  }

  const numeroDoPost = (id: string) => analise.posts.findIndex((p) => p.id === id) + 1;
  const nFeito = feito ? feito.posts.length + feito.videos.length : 0;
  const aprovadosPct = totalItens ? Math.round((fb.aprovados / totalItens) * 100) : 0;

  function detalhe(s: Slot) {
    if (s.tipo === "postar") {
      const i = analise.posts.findIndex((p) => p.id === s.id);
      const p = analise.posts[i];
      if (!p) return null;
      return (
        <PostCard
          analise={analise}
          post={p}
          indice={i}
          // Peça com dado faltando abre direto no campo dele, com o marcador selecionado.
          abrirNoCampo={(triadas.get(s.chave)?.lacunas.length ?? 0) > 0}
          pers={pers[p.id] ?? {}}
          onPers={(x) => onPers(p.id, x)}
          onBaixar={onBaixar}
          agenda={analise.calendario.find((c) => c.post_id === p.id)}
          decisao={fb.decisoes[p.id]}
          onDecidir={(d, recusa) => {
            fb.decidir(p, d, recusa);
            // Decidiu no cartão aberto: ele fecha e a próxima peça pendente ganha o foco, sem voltar ao topo.
            if (d) {
              setAberto(null);
              focarProximaPendente(s.chave);
            }
          }}
          pedirMotivo={fb.aprender}
          podeAjustar={fb.aprender}
          onEdicao={(e) => fb.editar(p, e)}
          resultado={fb.resultados[p.id]}
          onResultado={(v) => fb.salvarResultado(p, v)}
        />
      );
    }
    const i = roteiros.findIndex((r) => r.id === s.id);
    const r = roteiros[i];
    if (!r) return null;
    return (
      <RoteiroCard
        roteiro={r}
        edicao={roteirosEditados[r.id] ?? null}
        onEdicao={
          onEditarRoteiro && !roteirosProvisorios
            ? (e) => {
                onEditarRoteiro(r.id, e);
                fb.editarRoteiro(r, e);
              }
            : undefined
        }
        analiseId={analise.id}
        podeAjustar={fb.aprender}
        tipoConta={analise.brand.tipo_conta}
        indice={i}
        decisao={fb.videos[r.id]?.decisao}
        onDecidir={(d) => {
          fb.decidirVideo(r, d);
          if (d) {
            setAberto(null);
            focarProximaPendente(s.chave);
          }
        }}
        resultado={fb.videos[r.id]?.resultado}
        onResultado={(v) => fb.salvarVideo(r, v)}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:pt-10">
      {/* Cabeçalho: de quem é a pauta e o que fazer nesta semana. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${CHIP} ${ORIGEM[analise.origem].classe}`}>{ORIGEM[analise.origem].rotulo}</span>
        {doFounder > 0 && <span className={`${CHIP} bg-salvia text-papel`}>{doFounder} do que você contou</span>}
        {onNova && (
          <button type="button" onClick={onNova} className={`${BOTAO_SECUNDARIO} ml-auto h-11 bg-white`}>
            Analisar outro site
          </button>
        )}
      </div>
      <div className="mt-5">
        <h2 className="text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[2.5rem]">
          <span className="font-normal text-tinta-3">Pauta de </span>
          {b.nome}
        </h2>
        <p className="mt-2 text-tinta-2 sm:text-lg">{resumoSemana}</p>
      </div>

      {/* Aprovar a semana: o que está pronto vai em um toque; o que pede algo fica à vista. */}
      <section aria-labelledby="aprovar-semana" className="mt-6 rounded-3xl border border-tinta/10 bg-white p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="aprovar-semana" tabIndex={-1} className="font-display text-xl font-semibold tracking-[-0.01em] focus:outline-none">
            Aprovar a semana
          </h3>
          <p className="text-sm tabular-nums text-tinta-2">
            {fb.aprovados} de {totalItens} aprovados
          </p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-papel-2" aria-hidden="true">
          <div className="h-full rounded-full bg-aprovado transition-[width] duration-300 ease-out" style={{ width: `${aprovadosPct}%` }} />
        </div>

        {pendentes > 0 ? (
          <>
            <p className="mt-3 text-sm leading-relaxed text-tinta">{fraseDaTriagem(triagem)}</p>
            {!confirmandoTodas && (
              <div className="mt-3 flex flex-wrap gap-2">
                {triagem.prontas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      aprovar(idsPost(triagem.prontas), idsVideo(triagem.prontas));
                      focarProximaPendente(null);
                    }}
                    className={PRIMARIO}
                  >
                    {triagem.pedemAlgo.length
                      ? `Aprovar as ${triagem.prontas.length} prontas`
                      : triagem.prontas.length === 1
                        ? "Aprovar"
                        : `Aprovar as ${triagem.prontas.length}`}
                  </button>
                )}
                {triagem.pedemAlgo.length > 0 && (
                  <button ref={botaoTodas} type="button" onClick={() => setConfirmandoTodas(true)} className={SECUNDARIO}>
                    Aprovar todas
                  </button>
                )}
              </div>
            )}
            {confirmandoTodas && triagem.pedemAlgo.length > 0 && (
              <div className="mt-3 rounded-2xl border border-pauta/30 bg-pauta/5 p-3" role="group" aria-label="Confirmar aprovação">
                <p className="text-sm text-tinta">
                  {triagem.pedemAlgo.length === 1 ? "1 peça ainda pede algo seu" : `${triagem.pedemAlgo.length} peças ainda pedem algo seu`}
                  {triagem.comLacuna.length > 0 &&
                    `, e ${triagem.comLacuna.length === 1 ? "1 sai" : `${triagem.comLacuna.length} saem`} com um dado faltando (${triagem.comLacuna.map((t) => t.nome).join(", ")})`}
                  . Aprovar mesmo assim?
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {triagem.prontas.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmandoTodas(false);
                        aprovar(idsPost(triagem.prontas), idsVideo(triagem.prontas));
                        focarProximaPendente(null);
                      }}
                      className={PRIMARIO}
                    >
                      Aprovar só as {triagem.prontas.length} prontas
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmandoTodas(false);
                      const todas = [...triagem.prontas, ...triagem.pedemAlgo];
                      aprovar(idsPost(todas), idsVideo(todas));
                      focarProximaPendente(null);
                    }}
                    className={SECUNDARIO}
                  >
                    Aprovar todas mesmo assim
                  </button>
                  {/* O foco abre no Cancelar: um Enter sem querer não aprova tudo. Cancelar devolve o foco ao "Aprovar todas". */}
                  <button
                    type="button"
                    autoFocus
                    onClick={() => {
                      setConfirmandoTodas(false);
                      requestAnimationFrame(() => botaoTodas.current?.focus());
                    }}
                    className={`${BOTAO_SECUNDARIO} h-11 border-transparent px-4`}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="mt-3 text-sm text-tinta-2">Nada esperando a sua decisão.</p>
        )}

        {feito && nFeito > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-tinta-2" role="status">
            <span className="font-semibold text-aprovado">{nFeito === 1 ? "1 aprovada." : `${nFeito} aprovadas.`}</span>
            <button
              type="button"
              onClick={() => {
                fb.desfazerVarios(feito.posts, feito.videos);
                setFeito(null);
              }}
              className={LINK}
            >
              desfazer
            </button>
          </p>
        )}

        {/* Segundo toque: agendar nos horários da semana, cada post na conta escolhida. */}
        {podePublicar && (lote.agendar.length > 0 || avisos.length > 0 || agendando || agendado) && (
          <div className="mt-4 border-t border-tinta/10 pt-4">
            {lote.agendar.length > 0 && !agendando && (
              <>
                <p className="text-sm font-semibold text-tinta">Para onde vai cada post</p>
                <ul className="mt-2 divide-y divide-tinta/10">
                  {postsDoLote.map((x) => {
                    const valor = x.contas.map((c) => c.id).join(",");
                    const duas = x.contas.length > 1;
                    return (
                      <li key={x.postId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5 text-sm">
                        <span className="min-w-0">
                          <span className="font-semibold text-tinta">Post {numeroDoPost(x.postId)}</span>
                          <span className="text-tinta-2"> · {quandoCurto(x.quando)}</span>
                        </span>
                        <select
                          aria-label={`Para onde vai o Post ${numeroDoPost(x.postId)}`}
                          value={valor}
                          onChange={(e) => escolherDestino(x.postId, e.target.value)}
                          className="h-11 max-w-full rounded-full border border-tinta/20 bg-white px-3 text-sm font-medium text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                        >
                          {contas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {rotuloDaConta(c)}
                            </option>
                          ))}
                          {contasInstagram.length > 1 && (
                            <option value={contasInstagram.map((c) => c.id).join(",")}>
                              Nas duas contas do Instagram ({contasInstagram.map(umaSoConta).join(" e ")})
                            </option>
                          )}
                          <option value={NAO_AGENDAR}>Eu mesmo publico</option>
                        </select>
                        {duas && (
                          <span className="basis-full text-xs text-tinta-2">
                            Sai um post em cada conta ({x.contas.map(umaSoConta).join(" e ")}). Se uma falhar, a outra sai mesmo assim, e você tenta de novo só a
                            que falhou.
                          </span>
                        )}
                        {x.contas.filter(deOutraMarca).map((c) => (
                          <span key={c.id} className="basis-full text-xs font-medium text-pauta-escura">
                            {c.nome} não parece ser a conta da {b.nome}. Confira antes de agendar.
                          </span>
                        ))}
                      </li>
                    );
                  })}
                </ul>
                {lote.agendar.some((x) => deOutraMarca(x.conta)) && (
                  <p className="mt-3 text-sm font-medium text-pauta-escura">Conta de outra marca no meio: confira antes de agendar.</p>
                )}
                <button type="button" onClick={agendarAprovados} className={`${PRIMARIO} mt-3 w-full sm:w-auto`}>
                  {postsDoLote.length === 1 ? "Agendar o aprovado no horário da semana" : `Agendar os ${postsDoLote.length} aprovados nos horários da semana`}
                  {lote.agendar.length > postsDoLote.length && ` (${lote.agendar.length} publicações)`}
                </button>
              </>
            )}
            {agendando && (
              <p className="text-sm text-tinta-2" role="status" aria-live="polite">
                Agendando {Math.min(agendando.feitas + 1, agendando.total)} de {agendando.total}…
              </p>
            )}
            {agendado && agendado.feitas.length > 0 && !agendando && (
              <p className="mt-2 text-sm text-tinta-2" role="status">
                <span className="font-semibold text-aprovado">
                  {agendado.feitas.length === 1 ? "1 publicação agendada." : `${agendado.feitas.length} publicações agendadas.`}
                </span>{" "}
                Saem sozinhas no horário. Para mudar ou cancelar, abra o post.
              </p>
            )}
            {avisos.length > 0 && !agendando && (
              <ul className="mt-2 space-y-1 text-sm text-tinta-2">
                {agruparAvisos(avisos).map((g) => {
                  // A mesma peça saiu na outra conta: diz isso, para ninguém agendar de novo onde já foi.
                  const saiuNaOutra = g.conta ? agendado?.feitas.find((p) => p.post_id === g.postIds[0] && p.conta?.id !== g.conta!.id) : undefined;
                  const outra = saiuNaOutra ? contas.find((c) => c.id === saiuNaOutra.conta?.id) : undefined;
                  return (
                    <LinhaDeAviso
                      key={`${g.postIds.join(",")}|${g.conta?.id ?? ""}`}
                      grupo={g}
                      numero={numeroDoPost}
                      onAbrir={(postId) => setAberto(`p:${postId}`)}
                      onConectar={publicacoes.irParaRedes}
                      conta={g.conta ? umaSoConta(g.conta) : undefined}
                      saiuEm={saiuNaOutra ? (outra ? umaSoConta(outra) : "outra conta") : undefined}
                    />
                  );
                })}
              </ul>
            )}
            {ficamComVoce > 0 && !agendando && (
              <p className="mt-2 text-xs text-tinta-3">{ficamComVoce === 1 ? "1 post fica para você publicar." : `${ficamComVoce} posts ficam para você publicar.`}</p>
            )}
          </div>
        )}
        {publicacoes.ativo && publicacoes.redes?.disponivel && !contas.length && fb.aprovados > 0 && (
          <p className="mt-4 border-t border-tinta/10 pt-4 text-sm text-tinta-2">
            Conecte o Instagram ou o LinkedIn para agendar a semana daqui.{" "}
            {publicacoes.irParaRedes && (
              <button type="button" onClick={publicacoes.irParaRedes} className={LINK}>
                Conectar
              </button>
            )}
          </p>
        )}
      </section>

      {aviso && (
        <p className="mt-4 rounded-2xl border border-pauta/25 bg-pauta/5 px-4 py-3 text-sm" role="alert">
          {aviso}
        </p>
      )}
      {analise.avisos.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-2xl border border-pauta/25 bg-pauta/5 px-4 py-3 text-sm text-tinta-2">
          {analise.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      <div className="mt-10">
        <SuaSemana
          analise={analise}
          feitos={feitos}
          pers={pers}
          estado={(s) => ({
            decisao: s.tipo === "postar" ? fb.decisoes[s.id] : fb.videos[s.id]?.decisao,
            triada: triadas.get(s.chave),
            conta: contaDaLinha(s),
            onDesfazer: recentes.has(s.chave) ? () => desfazerUma(s) : undefined,
          })}
          aberto={aberto}
          onAbrir={setAberto}
          onAprovar={(s) => (s.tipo === "postar" ? aprovar([s.id], []) : aprovar([], [s.id]))}
          detalhe={detalhe}
        />
      </div>

      <div className="mt-12 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-tinta/10 pt-6 text-sm text-tinta-2">
        <button type="button" onClick={onZip} disabled={!!zip} className={SECUNDARIO}>
          {zip ? `Montando o ZIP ${Math.round((zip.feito / Math.max(zip.total, 1)) * 100)}%` : "Baixar tudo em ZIP"}
        </button>
        <span className="flex items-center gap-2">
          <span className="text-tinta-3">Sua marca nas artes</span>
          <span className="flex gap-1">
            {[b.paleta.primaria, b.paleta.secundaria, b.paleta.destaque, b.paleta.fundo, b.paleta.texto].map((c, i) => (
              <span key={c + i} title={c} className="h-5 w-5 rounded-full border border-tinta/10" style={{ background: c }} />
            ))}
          </span>
        </span>
        <span>
          <span className="font-semibold text-tinta">{b.fontes.titulo}</span>
          {b.fontes.corpo !== b.fontes.titulo && <> e {b.fontes.corpo}</>}
        </span>
      </div>
    </div>
  );
}
