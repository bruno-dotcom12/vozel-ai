"use client";

/* eslint-disable @next/next/no-img-element */
import { useContext, useState, type ReactNode } from "react";
import { postEditado, urlArte, type Personalizacao } from "@/lib/client/artes";
import { urlPngDaCena } from "@/lib/client/cenas";
import { CenasContexto } from "@/components/editor/cenas-contexto";
import { NOMES_FORMATO } from "@/lib/feedback";
import type { Analise } from "@/lib/types";
import { NOMES_REDE, NOMES_REDE_VIDEO, SELO_FOUNDER, ddmm, diaCurto, duracaoVideo, rotuloFonte, type FonteHorario } from "./rotulos";
import type { PecaTriada } from "./triagem";
import type { Escolha } from "./useFeedback";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Chave de uma peça: "p:" para post e "v:" para vídeo, porque os ids dos dois podem coincidir. */
export type Chave = `p:${string}` | `v:${string}`;

/** Um compromisso da semana: postar um post pronto ou gravar um vídeo. */
export interface Slot {
  tipo: "postar" | "gravar";
  id: string;
  chave: Chave;
  /** Posição do post (ou do roteiro) na pauta: o mesmo número do cartão ("Post 2"). */
  indice: number;
  href: string;
  /** Vazio: a peça não tem dia marcado. */
  data: string;
  horario: string;
  rede: string;
  texto: string;
  /** Primeira linha da legenda da rede do dia (só post). */
  primeiraLinha?: string;
  fonte: FonteHorario;
  founder: boolean;
  duracao?: string;
  /** "Carrossel", "Citação", "Vídeo". */
  formato?: string;
  /** Já foi para a rede (publicado pelo app ou marcado em "Já postei"). */
  feito: boolean;
}

/** Ids do que já foi para a rede: posts (fb.resultados) e vídeos (fb.videos com resultado). */
export interface JaFeitos {
  /** `pelo_app.em`: quando o app publicou; o post vai para esse dia e hora em vez do planejado. */
  posts?: Record<string, { pelo_app?: { em: string | null } } | undefined>;
  videos?: Record<string, { resultado?: unknown } | undefined>;
}

function dataLocal(iso: string) {
  return new Date(iso + "T12:00:00");
}
function chaveDia(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Dia (AAAA-MM-DD) e hora (HH:MM) locais de um instante ISO; inválido, null. */
function quandoLocal(iso: string | null | undefined): { data: string; horario: string } | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const dois = (n: number) => String(n).padStart(2, "0");
  return { data: `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`, horario: `${dois(d.getHours())}:${dois(d.getMinutes())}` };
}

/** A primeira linha da legenda que não é hashtag. */
function primeiraLinhaDe(legenda: string | undefined): string | undefined {
  return (legenda ?? "").split("\n").map((x) => x.trim()).find((x) => x && !x.startsWith("#")) || undefined;
}

/**
 * Posts do calendário e roteiros com agenda, em ordem de dia e hora. A semana são os sete dias a partir do primeiro
 * compromisso (o calendário começa amanhã); o resto vai para "Depois desta semana", e o que não tem dia, para `semDia`.
 */
export function montarSemana(analise: Analise, feitos: JaFeitos = {}) {
  const posts = new Map(analise.posts.map((p, i) => [p.id, { p, i }]));
  const noCalendario = new Set(analise.calendario.map((c) => c.post_id));
  const roteiros = analise.roteiros ?? [];
  const slotDoPost = (id: string, c?: Analise["calendario"][number]): Slot => {
    const x = posts.get(id);
    const p = x?.p;
    // Publicado pelo app: aparece no dia em que saiu, não no planejado.
    const saiu = quandoLocal(feitos.posts?.[id]?.pelo_app?.em);
    const rede = c?.rede ?? p?.rede_principal;
    return {
      tipo: "postar",
      id,
      chave: `p:${id}`,
      indice: x?.i ?? 0,
      href: `#post-${id}`,
      data: saiu?.data ?? c?.data ?? "",
      horario: saiu?.horario ?? c?.horario ?? "",
      rede: rede ? (NOMES_REDE[rede] ?? rede) : "",
      texto: p?.gancho ?? "Post da pauta",
      primeiraLinha: p && rede ? primeiraLinhaDe(p.legendas?.[rede]) : undefined,
      formato: p ? NOMES_FORMATO[p.formato] : undefined,
      fonte: rotuloFonte(c?.fonte),
      founder: p?.origem_tema === "founder",
      feito: !!feitos.posts?.[id],
    };
  };
  const slotDoRoteiro = (r: (typeof roteiros)[number], i: number): Slot => ({
    tipo: "gravar",
    id: r.id,
    chave: `v:${r.id}`,
    indice: i,
    href: `#video-${r.id}`,
    data: r.agenda?.data ?? "",
    horario: r.agenda?.horario ?? "",
    rede: NOMES_REDE_VIDEO[r.rede] ?? r.rede,
    texto: r.titulo,
    fonte: rotuloFonte(r.agenda?.fonte),
    founder: r.origem_tema === "founder",
    duracao: duracaoVideo(r.duracao_seg),
    formato: "Vídeo",
    feito: !!feitos.videos?.[r.id]?.resultado,
  });
  const slots: Slot[] = [
    ...analise.calendario.filter((c) => posts.has(c.post_id)).map((c) => slotDoPost(c.post_id, c)),
    ...roteiros.map(slotDoRoteiro).filter((s) => s.data),
  ].sort((a, b) => (a.data + a.horario).localeCompare(b.data + b.horario));
  const semDia: Slot[] = [...analise.posts.filter((p) => !noCalendario.has(p.id)).map((p) => slotDoPost(p.id)), ...roteiros.map(slotDoRoteiro).filter((s) => !s.data)];
  if (slots.length === 0) return { dias: [], depois: [], slots, semDia };

  const inicio = dataLocal(slots[0].data);
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(inicio);
    d.setDate(inicio.getDate() + i);
    const chave = chaveDia(d);
    return { chave, rotulo: `${DIAS[d.getDay()]} ${ddmm(chave)}`, itens: slots.filter((c) => c.data === chave) };
  });
  const fimDaSemana = dias[6].chave;
  const depois = slots.filter((c) => c.data > fimDaSemana);
  return { dias, depois, slots, semDia };
}

/** Uma frase só sobre os horários, no lugar do selo "teste" em cada item (que ninguém entendia). */
export function fraseDosHorarios(slots: Pick<Slot, "fonte">[]): string {
  if (slots.some((s) => s.fonte === "teste")) return "Horários em teste: a gente ajusta com os seus números.";
  if (slots.length && slots.every((s) => s.fonte === "sua audiência")) return "Horários de quando o seu público mais aparece.";
  return "Horários sugeridos para o seu mercado. A gente ajusta com os seus números.";
}

/** O estado de uma peça na lista: a decisão e o que ela ainda pede. */
export interface EstadoDaPeca {
  decisao?: Escolha;
  triada?: PecaTriada;
  /** Para onde a peça vai ("@poddclipsss", "você publica"), quando dá para agendar daqui. */
  conta?: string;
  /** Aprovada há pouco nesta tela: "Desfazer" na própria linha, ao alcance do polegar. */
  onDesfazer?: () => void;
}

function Selo({ children, classe }: { children: ReactNode; classe: string }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold leading-none ${classe}`}>{children}</span>;
}

function Acao({ tipo, feito }: { tipo: Slot["tipo"]; feito: boolean }) {
  if (feito) return <Selo classe="bg-aprovado text-white">{tipo === "gravar" ? "Postado" : "Publicado"}</Selo>;
  return tipo === "gravar" ? <Selo classe="bg-pauta-escura text-white">Gravar</Selo> : <Selo classe="bg-tinta text-papel">Postar</Selo>;
}

function IconeVideo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="6" width="13" height="12" rx="2.5" />
      <path d="M16 10.5l5-3v9l-5-3" />
    </svg>
  );
}

/** A capa em miniatura: a do editor (na conta) quando existe, senão a do modelo com a personalização. */
function Miniatura({ analise, slot, pers, pequena = false }: { analise: Analise; slot: Slot; pers?: Personalizacao; pequena?: boolean }) {
  const largura = pequena ? "w-11" : "w-14";
  const cenas = useContext(CenasContexto);
  const [falhou, setFalhou] = useState(false);
  if (slot.tipo === "gravar")
    return (
      <span className={`flex aspect-[4/5] ${largura} shrink-0 flex-col items-center justify-center gap-1 rounded-lg bg-pauta/10 text-pauta-escura`}>
        <IconeVideo />
        {slot.duracao && !pequena && <span className="text-xs font-semibold tabular-nums">{slot.duracao}</span>}
      </span>
    );
  const post = analise.posts.find((p) => p.id === slot.id);
  const cena = cenas.cenas[slot.id];
  const src = !post ? "" : cena && "versao" in cena ? urlPngDaCena(analise.id, slot.id, cena.versao, 0, 160) : urlArte(analise, post, { ...(pers ?? {}), slide: 0, tamanho: "feed" });
  return (
    <span className={`relative block aspect-[4/5] ${largura} shrink-0 overflow-hidden rounded-lg bg-papel-2`}>
      {src && !falhou && <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFalhou(true)} className="h-full w-full object-cover" />}
    </span>
  );
}

/** A linha de baixo do item: o dado que falta, o que revisar, pronta, ou a decisão. */
function Situacao({ slot, estado }: { slot: Slot; estado: EstadoDaPeca }) {
  // Até 2 linhas, com o motivo inteiro: cortar em 15 letras escondia o que fazer.
  const base = "mt-1 line-clamp-2 text-xs leading-snug";
  if (slot.feito) return null;
  if (estado.decisao === "aprovado") return <span className={`${base} block font-semibold text-aprovado`}>Aprovado</span>;
  if (estado.decisao === "pulado") return <span className={`${base} block text-tinta-3`}>Recusado</span>;
  const t = estado.triada;
  if (!t) return null;
  if (t.lacunas.length)
    return (
      <span className={`${base} block text-pauta-escura`}>
        <span className="font-semibold">Falta um dado:</span> {t.lacunas.join(", ")}
      </span>
    );
  if (t.pontos.length)
    return (
      <span className={`${base} block text-pauta-escura`}>
        <span className="font-semibold">Antes de aprovar:</span> {t.pontos.join(" · ")}
      </span>
    );
  if (t.sugestoes.length)
    return (
      <span className={`${base} block text-tinta-2`}>
        <span className="font-semibold text-salvia">Pronta.</span> Dá para melhorar, se quiser: {t.sugestoes.join(" · ")}
      </span>
    );
  return <span className={`${base} block font-medium text-salvia`}>Pronta para aprovar</span>;
}

/** A primeira linha da legenda que só repete o gancho não entra (a linha ficava "Duvidar do… / Duvidar do…"). */
function repeteOGancho(linha: string, gancho: string): boolean {
  const n = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 24);
  return !!n(linha) && n(linha) === n(gancho);
}

/** A situação da peça em palavras, para o nome falado da linha. */
function situacaoFalada(slot: Slot, e: EstadoDaPeca): string {
  if (slot.feito) return slot.tipo === "gravar" ? "Postado" : "Publicado";
  if (e.decisao === "aprovado") return "Aprovado";
  if (e.decisao === "pulado") return "Recusado";
  const t = e.triada;
  if (!t) return "";
  if (t.lacunas.length) return `Falta um dado: ${t.lacunas.join(", ")}`;
  if (t.pontos.length) return `Antes de aprovar: ${t.pontos.join("; ")}`;
  if (t.sugestoes.length) return "Pronta. Tem sugestões opcionais";
  return "Pronta para aprovar";
}

/**
 * Depois de decidir uma peça, o foco (e a tela) vai para a próxima linha que ainda pede uma ação, na ordem da semana;
 * sem nenhuma, para o título "Aprovar a semana". Nunca para o topo da página.
 */
export function focarProximaPendente(depoisDe: Chave | null) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const linhas = [...document.querySelectorAll<HTMLElement>("li[data-chave]")];
      const i = depoisDe ? linhas.findIndex((l) => l.dataset.chave === depoisDe) : -1;
      const ordem = [...linhas.slice(i + 1), ...linhas.slice(0, Math.max(i, 0))];
      const alvo = ordem.map((l) => l.querySelector<HTMLElement>("[data-acao-linha]")).find((x): x is HTMLElement => !!x);
      const destino = alvo ?? document.getElementById("aprovar-semana");
      if (!destino) return;
      destino.focus({ preventScroll: true });
      const suave = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      (alvo?.closest("li") ?? destino).scrollIntoView?.({ block: "center", behavior: suave ? "smooth" : "auto" });
    }),
  );
}

/** Fechou o cartão: o foco volta para a linha dele. */
function focarLinha(chave: Chave) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`li[data-chave="${chave}"] [data-linha]`)?.focus());
}

const BOTAO_LINHA =
  "inline-flex h-11 min-w-[5.5rem] shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * "Sua semana": uma linha por peça (capa pequena, hora, rede, a primeira linha e o que ela ainda pede), agrupada por
 * dia. Tocar na linha abre o cartão inteiro logo abaixo; a peça pronta se aprova ali mesmo, sem abrir.
 */
export function SuaSemana({
  analise,
  feitos,
  pers = {},
  estado = () => ({}),
  aberto = null,
  onAbrir,
  onAprovar,
  detalhe,
}: {
  analise: Analise;
  feitos?: JaFeitos;
  pers?: Record<string, Personalizacao>;
  estado?: (s: Slot) => EstadoDaPeca;
  /** A peça com o cartão aberto. */
  aberto?: Chave | null;
  onAbrir?: (chave: Chave | null) => void;
  onAprovar?: (s: Slot) => void;
  /** O cartão inteiro da peça aberta. */
  detalhe?: (s: Slot) => ReactNode;
}) {
  const { dias, depois, slots, semDia } = montarSemana(analise, feitos);
  if (slots.length === 0 && semDia.length === 0) return null;

  /** O texto da linha com a edição do founder (gancho e legenda), como o cartão mostra. */
  function comEdicao(c: Slot): Slot {
    const ed = pers[c.id]?.edicao;
    const post = c.tipo === "postar" && ed ? analise.posts.find((p) => p.id === c.id) : undefined;
    if (!post) return c;
    const p = postEditado(post, pers[c.id]);
    const rede = (Object.keys(p.legendas) as (keyof typeof p.legendas)[]).find((r) => NOMES_REDE[r] === c.rede) ?? p.rede_principal;
    return { ...c, texto: p.gancho, primeiraLinha: primeiraLinhaDe(p.legendas[rede]) };
  }

  function fechar(chave: Chave) {
    onAbrir?.(null);
    focarLinha(chave);
  }

  function item(slot: Slot, comDia = false) {
    const c = comEdicao(slot);
    const e = estado(c);
    const abertoAqui = aberto === c.chave;
    const pendente = !c.feito && !e.decisao;
    const idDetalhe = `detalhe-${c.chave.replace(":", "-")}`;
    const nome = `${c.tipo === "gravar" ? "Vídeo" : "Post"} ${c.indice + 1}`;
    // Rodada 8.2: a peça pronta (e a já aprovada) fica compacta: gancho em 1 linha, formato, rede e conta; as sugestões
    // recolhidas. A que pede algo segue com o motivo à vista.
    const compacta = !c.feito && ((pendente && !!e.triada?.pronta) || e.decisao === "aprovado");
    const sugestoes = compacta && pendente ? (e.triada?.sugestoes ?? []) : [];
    const meta = [c.formato, c.tipo === "gravar" && c.duracao ? c.duracao : "", e.conta].filter(Boolean).join(" · ");
    return (
      <li key={c.chave} id={c.href.slice(1)} data-chave={c.chave} className="scroll-mt-24 md:scroll-mt-28">
        <div
          className={`rounded-2xl border bg-white transition-colors ${
            abertoAqui ? "border-tinta/40" : c.tipo === "gravar" ? "border-pauta/25" : "border-tinta/10"
          } ${e.decisao === "pulado" || c.feito ? "opacity-70" : ""}`}
        >
          <div className={`flex items-center gap-2 ${compacta ? "p-1.5 pr-2" : "p-2 pr-2.5"}`}>
          <button
            type="button"
            aria-label={[
              `${nome}, ${c.tipo === "gravar" ? "gravar, publica" : "postar"}${c.data && comDia ? ` ${diaCurto(c.data)}` : ""}${c.horario ? ` às ${c.horario}` : ""}${c.rede ? ` no ${c.rede}` : ""}: ${c.texto}`,
              meta,
              situacaoFalada(c, e),
            ]
              .filter(Boolean)
              .join(". ")}
            data-linha
            aria-expanded={abertoAqui}
            aria-controls={abertoAqui ? idDetalhe : undefined}
            onClick={() => (abertoAqui ? fechar(c.chave) : onAbrir?.(c.chave))}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            <Miniatura analise={analise} slot={c} pers={pers[c.id]} pequena={compacta} />
            <span className="min-w-0 flex-1 py-0.5">
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-tinta-3">
                <Acao tipo={c.tipo} feito={c.feito} />
                {c.horario && (
                  <span className="font-semibold tabular-nums text-tinta">
                    {c.tipo === "gravar" && <span className="font-normal text-tinta-3">publica </span>}
                    {comDia && c.data ? `${diaCurto(c.data)}, ` : ""}
                    {c.horario}
                  </span>
                )}
                <span>
                  {c.rede}
                  {c.fonte === "sua audiência" && <span className="text-salvia"> · do seu público</span>}
                </span>
                {c.founder && !compacta && <Selo classe="bg-salvia text-papel">{SELO_FOUNDER}</Selo>}
              </span>
              <span className={`mt-0.5 text-sm font-medium leading-snug text-tinta ${compacta ? "line-clamp-1" : "line-clamp-2"}`}>{c.texto}</span>
              {compacta ? (
                <span className="mt-0.5 line-clamp-1 text-xs leading-snug text-tinta-3">
                  {e.decisao === "aprovado" ? <span className="font-semibold text-aprovado">Aprovado</span> : <span className="font-medium text-salvia">Pronta</span>}
                  {meta && <> · {meta}</>}
                </span>
              ) : (
                <>
                  {c.primeiraLinha && !repeteOGancho(c.primeiraLinha, c.texto) && <span className="mt-0.5 line-clamp-1 text-xs leading-snug text-tinta-2">{c.primeiraLinha}</span>}
                  <Situacao slot={c} estado={e} />
                </>
              )}
            </span>
          </button>
          {pendente && onAprovar && e.triada?.pronta ? (
            <button
              type="button"
              data-acao-linha
              onClick={() => {
                onAprovar(c);
                focarProximaPendente(c.chave);
              }}
              aria-label={`Aprovar o ${nome}`}
              className={`${BOTAO_LINHA} tocavel bg-tinta text-papel hover:bg-tinta-2`}
            >
              Aprovar
            </button>
          ) : pendente && onAbrir ? (
            <button
              type="button"
              data-acao-linha
              onClick={() => (abertoAqui ? fechar(c.chave) : onAbrir(c.chave))}
              aria-label={`${abertoAqui ? "Fechar" : "Revisar"} o ${nome}`}
              className={`${BOTAO_LINHA} border border-tinta/20 text-tinta hover:border-tinta/40 hover:bg-papel`}
            >
              {abertoAqui ? "Fechar" : "Revisar"}
            </button>
          ) : e.decisao === "aprovado" && e.onDesfazer ? (
            <button
              type="button"
              onClick={e.onDesfazer}
              aria-label={`Desfazer a aprovação do ${nome}`}
              className={`${BOTAO_LINHA} border border-tinta/20 text-tinta hover:border-tinta/40 hover:bg-papel`}
            >
              Desfazer
            </button>
          ) : null}
          </div>
          {sugestoes.length > 0 && (
            <details className="group/sug border-t border-tinta/10 px-3 text-xs text-tinta-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-tinta-2 [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                Dá para melhorar ({sugestoes.length})
                <span aria-hidden="true" className="inline-block transition group-open/sug:rotate-90">›</span>
              </summary>
              <ul className="space-y-0.5 pb-2.5 leading-relaxed">
                {sugestoes.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
        {abertoAqui && detalhe && (
          <div id={idDetalhe} tabIndex={-1} aria-label={`${nome}, cartão inteiro`} className="mx-auto mb-6 mt-3 max-w-lg rounded-3xl focus:outline-none">
            {detalhe(c)}
            <button
              type="button"
              onClick={() => fechar(c.chave)}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full text-sm font-semibold text-tinta-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              ↑ Voltar para a semana
            </button>
          </div>
        )}
      </li>
    );
  }

  const comItens = dias.filter((d) => d.itens.length);
  const folgas = dias.filter((d) => !d.itens.length).map((d) => d.rotulo);

  return (
    <div id="semana" className="scroll-mt-28">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-display text-2xl font-semibold tracking-[-0.02em]">Sua semana</h3>
        {slots.length > 0 && <p className="text-sm text-tinta-3">{fraseDosHorarios(slots)}</p>}
      </div>
      <ol className="mt-4 space-y-5">
        {comItens.map((d) => (
          <li key={d.chave}>
            <p className="mb-2 text-sm font-semibold tabular-nums text-tinta">{d.rotulo}</p>
            <ul className="space-y-2">{d.itens.map((c) => item(c))}</ul>
          </li>
        ))}
      </ol>
      {folgas.length > 0 && <p className="mt-3 text-xs text-tinta-3">Sem nada para fazer: {folgas.join(", ")}</p>}
      {depois.length > 0 && (
        <div className="mt-8">
          <p className="mb-2 text-sm font-semibold text-tinta-3">Depois desta semana</p>
          <ul className="space-y-2">{depois.map((c) => item(c, true))}</ul>
        </div>
      )}
      {semDia.length > 0 && (
        <div className="mt-8">
          <p className="mb-2 text-sm font-semibold text-tinta-3">Sem dia marcado</p>
          <ul className="space-y-2">{semDia.map((c) => item(c))}</ul>
        </div>
      )}
    </div>
  );
}
