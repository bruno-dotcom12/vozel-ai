"use client";

import { useEffect, useState } from "react";
import { emVoo } from "@/lib/client/em-voo";
import { frasePostsComCliente, lerClientes } from "@/lib/client/clientes";
import { lerMetricasPublicadas, lerReuniao, type MetricaPublicada } from "@/lib/client/semana";
import { placarSemanal, type NumerosPlacar, type Placar, type SinalParaPlacar } from "@/lib/reuniao/placar";
import { notaParcial } from "@/lib/reuniao/nota";
import type { ItemAprovar, ReuniaoSexta } from "@/lib/reuniao/sexta";
import { mudarContextoConta } from "@/lib/client/conta";
import { FREQUENCIAS, type Frequencia } from "@/lib/motor/constantes";
import { ddmm } from "./rotulos";

const numero = (x: number, casas = 0) => x.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 });
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Uma célula do placar: o nome, o número (ou "ainda sem leitura"), o que ele quer dizer e a comparação. */
export interface CelulaPlacar {
  nome: string;
  valor: string | null;
  explica: string;
  /** "+3 que na semana anterior", "igual à semana anterior"; null sem comparação. */
  compara: string | null;
  /** Subiu é bom (true), caiu é ruim (false); null sem comparação. */
  melhorou: boolean | null;
  semDado: string;
}

function comparar(atual: number | null, antes: number | null, formato: (d: number) => string, maiorMelhor = true): Pick<CelulaPlacar, "compara" | "melhorou"> {
  if (atual === null || antes === null) return { compara: null, melhorou: null };
  const d = atual - antes;
  if (Math.abs(d) < 1e-9) return { compara: "igual à semana anterior", melhorou: null };
  return { compara: `${d > 0 ? "+" : "−"}${formato(Math.abs(d))} que na semana anterior`, melhorou: d > 0 === maiorMelhor };
}

/**
 * Os quatro números da semana, em português simples. Gancho conta quem passou dos 3 primeiros segundos (o contrário do
 * skip rate), para o número que sobe ser o bom. Curtida não entra.
 */
export function celulasDoPlacar(p: Placar): CelulaPlacar[] {
  const ficou = (n: NumerosPlacar) => (n.gancho.skip_rate === null ? null : 1 - n.gancho.skip_rate);
  const g = ficou(p);
  const r = p.ressonancia.a_cada_100;
  const conversas = p.publicados ? p.conversas.total : null;
  return [
    {
      nome: "Gancho",
      valor: g === null ? null : pct(g),
      explica:
        g === null
          ? ""
          : `passaram dos 3 primeiros segundos${p.gancho.retencao !== null ? ` e viram ${pct(p.gancho.retencao)} do vídeo, em média` : ""}`,
      ...comparar(g, ficou(p.anterior), (d) => `${Math.round(d * 100)} pontos`),
      semDado: "Chega com o primeiro vídeo publicado pelo app.",
    },
    {
      nome: "Ressonância",
      valor: r === null ? null : numero(r, 1),
      explica: "a cada 100 pessoas que viram salvaram ou mandaram para alguém",
      ...comparar(r, p.anterior.ressonancia.a_cada_100, (d) => numero(d, 1)),
      semDado: "Chega com o alcance do primeiro post publicado.",
    },
    {
      nome: "Conversas",
      valor: conversas === null ? null : numero(conversas),
      explica: [
        `${numero(p.conversas.comentarios)} ${p.conversas.comentarios === 1 ? "comentário" : "comentários"}`,
        p.conversas.dms !== null ? `${numero(p.conversas.dms)} ${p.conversas.dms === 1 ? "mensagem" : "mensagens"}` : "",
        p.conversas.visitas_perfil !== null ? `${numero(p.conversas.visitas_perfil)} visitas ao perfil` : "",
      ]
        .filter(Boolean)
        .join(", "),
      ...comparar(conversas, p.anterior.publicados ? p.anterior.conversas.total : null, (d) => numero(d)),
      semDado: "Chega com o primeiro post publicado.",
    },
    {
      nome: "Negócio",
      valor: numero(p.negocio.total),
      explica: `${p.negocio.leads === 1 ? "1 contato" : `${numero(p.negocio.leads)} contatos`} e ${p.negocio.clientes === 1 ? "1 cliente" : `${numero(p.negocio.clientes)} clientes`} que você marcou em "Chegou algo?"`,
      ...comparar(p.negocio.total, p.anterior.negocio.total, (d) => numero(d)),
      semDado: "",
    },
  ];
}

/** Os quatro números num painel só, com a comparação da semana anterior. `sinais`: os do "Chegou algo?". */
export function PlacarDaSemana({ sinais, dms = null }: { sinais: SinalParaPlacar[]; dms?: number | null }) {
  const [metricas, setMetricas] = useState<MetricaPublicada[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  // Rodada 11, Onda C: quantos posts trouxeram cliente (a rota do Ocre); sem ela, a linha não aparece.
  const [comCliente, setComCliente] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    emVoo("metricas-publicadas", lerMetricasPublicadas).then(
      (m) => vivo && setMetricas(m),
      () => vivo && setFalhou(true),
    );
    emVoo("clientes", lerClientes).then(
      (r) => vivo && setComCliente(r.leads.length ? r.posts_com_cliente : null),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);
  if (falhou) return null;
  if (!metricas)
    return (
      <div className="h-56 animate-pulse rounded-[2rem] bg-white" aria-busy="true">
        <span className="sr-only">Juntando os números da semana…</span>
      </div>
    );
  return <QuadroDoPlacar placar={placarSemanal(metricas, { sinais, dms })} postsComCliente={comCliente} />;
}

export function QuadroDoPlacar({ placar, postsComCliente = null }: { placar: Placar; postsComCliente?: number | null }) {
  const celulas = celulasDoPlacar(placar);
  return (
    <section aria-labelledby="titulo-placar" className="rounded-[2rem] bg-white px-5 py-6 sm:px-8 sm:py-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id="titulo-placar" className="font-display text-xl font-semibold tracking-[-0.01em] sm:text-2xl">
          A semana em 4 números
        </h3>
        <p className="text-sm tabular-nums text-tinta-3">
          {ddmm(placar.de)} a {ddmm(placar.ate)} · {placar.publicados === 1 ? "1 post publicado" : `${placar.publicados} posts publicados`}
        </p>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-tinta/10 lg:grid-cols-4">
        {celulas.map((c) => (
          <div key={c.nome} className="flex flex-col bg-white p-3.5 sm:p-4">
            <dt className="text-sm font-semibold text-tinta-2">{c.nome}</dt>
            <dd className="mt-1 flex flex-1 flex-col">
              {c.valor !== null ? (
                <>
                  <span className="font-display text-[2rem] font-semibold leading-none tracking-[-0.02em] tabular-nums text-tinta">{c.valor}</span>
                  {c.explica && <span className="mt-1.5 text-xs leading-snug text-tinta-2">{c.explica}</span>}
                  {c.compara && (
                    <span className={`mt-auto pt-2 text-xs font-semibold ${c.melhorou === null ? "text-tinta-3" : c.melhorou ? "text-aprovado" : "text-pauta-escura"}`}>{c.compara}</span>
                  )}
                </>
              ) : (
                <>
                  <span className="mt-1 text-base font-semibold text-tinta-3">ainda sem leitura</span>
                  {c.semDado && <span className="mt-1 text-xs leading-snug text-tinta-3">{c.semDado}</span>}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {postsComCliente !== null && postsComCliente > 0 && (
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-tinta">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-aprovado" />
          {frasePostsComCliente(postsComCliente)}
        </p>
      )}
      {placar.parcial && <p className="mt-3 text-xs text-tinta-3">Os posts das últimas 24 horas ainda estão sendo medidos: os números sobem.</p>}
    </section>
  );
}

/**
 * A reunião de sexta da conta (GET /api/conta/reuniao): undefined enquanto lê, null quando não há nada para mostrar
 * (nem post publicado nem peça pronta) ou a rota falhou. O painel lê uma vez e decide o cartão e o placar.
 */
export function useReuniao(ativo: boolean): ReuniaoSexta | null | undefined {
  const [r, setR] = useState<ReuniaoSexta | null | undefined>(undefined);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    emVoo("reuniao", lerReuniao).then(
      (x) => vivo && setR(x.reuniao),
      () => vivo && setR(null),
    );
    return () => {
      vivo = false;
    };
  }, [ativo]);
  return ativo ? r : null;
}

/** Semana de empurrão: o placar não aparece (não há post publicado para medir). */
export const mostrarPlacar = (r: ReuniaoSexta | null | undefined) => r?.tipo !== "empurrao";

/** Para onde o item da reunião leva: a pauta, as conversas ou os ajustes ("Seu ritmo", em Sobre você). */
export type Destino = "calendario" | "conversas" | "ajustes";

const destinoDo = (a: ItemAprovar): Destino => (a.aba === "caixa" ? "conversas" : a.aba === "ajustes" ? "ajustes" : "calendario");

/**
 * O ajuste de 4 semanas (Rodada 9): o texto já diz o que fazer; com um degrau sugerido, "Mudar para …" grava a
 * frequência na conta ali mesmo. Trocar Reel e mudar a mistura não têm botão por ora (a pauta segue a frequência).
 */
function BotaoMudarRitmo({ para, escuro }: { para: Frequencia; escuro: boolean }) {
  const [estado, setEstado] = useState<"nada" | "indo" | "feito" | "erro">("nada");
  const nome = FREQUENCIAS.find((f) => f.id === para)?.nome ?? para;
  if (estado === "feito")
    return (
      <p role="status" className={`mt-1.5 text-sm ${escuro ? "text-papel/80" : "text-tinta-2"}`}>
        Pronto. A próxima pauta sai no {nome}.
      </p>
    );
  return (
    <>
      <button
        type="button"
        disabled={estado === "indo"}
        aria-busy={estado === "indo"}
        onClick={() => {
          setEstado("indo");
          mudarContextoConta({ frequencia_escolhida: para }).then(
            () => setEstado("feito"),
            () => setEstado("erro"),
          );
        }}
        className={`tocavel mt-1.5 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${
          escuro ? "bg-limao text-tinta hover:bg-limao/90 focus-visible:outline-limao" : "bg-tinta text-papel hover:bg-tinta-2 focus-visible:outline-pauta"
        }`}
      >
        {estado === "indo" ? "Mudando…" : `Mudar para ${nome}`}
      </button>
      {estado === "erro" && (
        <p role="alert" className={`mt-1 text-sm ${escuro ? "text-papel" : "text-pauta-escura"}`}>
          Não deu para mudar agora. Tente de novo.
        </p>
      )}
    </>
  );
}

/**
 * Semana sem post publicado e com peças prontas: um empurrão curto (a frase e "Ver os posts prontos"), sem as três
 * frases da reunião, sem números e sem cobrar o que não foi publicado.
 */
function CartaoEmpurrao({ reuniao: r, onIr }: { reuniao: ReuniaoSexta; onIr: (aba: Destino) => void }) {
  return (
    <section aria-labelledby="titulo-empurrao" className="rounded-[2rem] border border-tinta/10 bg-white px-5 py-5 sm:px-8 sm:py-6">
      <h3 id="titulo-empurrao" className="text-sm font-semibold text-tinta-2">
        Sua semana
      </h3>
      {r.funcionou?.trim() && <p className="mt-1 max-w-2xl text-pretty font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-tinta sm:text-xl">{r.funcionou}</p>}
      <button
        type="button"
        onClick={() => onIr("calendario")}
        className="tocavel mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        Ver os posts prontos
        <span aria-hidden="true">›</span>
      </button>
      {r.aprovar
        .filter((a) => a.aba === "ajustes")
        .map((a) => (
          <div key={a.texto} className="mt-4 border-t border-tinta/10 pt-3">
            <button
              type="button"
              onClick={() => onIr("ajustes")}
              className="inline-flex min-h-11 items-center gap-1 text-left text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              {a.ajuste?.texto || a.texto}
            </button>
            {a.ajuste?.para && <BotaoMudarRitmo para={a.ajuste.para} escuro={false} />}
          </div>
        ))}
    </section>
  );
}

export function QuadroDaReuniao({ reuniao: r, onIr }: { reuniao: ReuniaoSexta; onIr: (aba: Destino) => void }) {
  // Reunião guardada antes do tipo existir conta como reunião.
  if (r.tipo === "empurrao") return <CartaoEmpurrao reuniao={r} onIr={onIr} />;
  const frases = [
    { rotulo: "O que funcionou", texto: r.funcionou },
    { rotulo: "Por quê", texto: r.porque },
    { rotulo: "O que muda na próxima pauta", texto: r.muda },
  ].filter((f) => f.texto?.trim());
  return (
    <section aria-labelledby="titulo-reuniao" className="rounded-[2rem] bg-tinta px-5 py-6 text-papel sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id="titulo-reuniao" className="font-display text-xl font-semibold tracking-[-0.01em] sm:text-2xl">
          Reunião de sexta
        </h3>
        <p className="text-sm tabular-nums text-papel/70">semana de {ddmm(r.semana)}</p>
      </div>
      <dl className="mt-4 space-y-4">
        {frases.map((f) => (
          <div key={f.rotulo}>
            <dt className="text-sm font-semibold text-papel/70">{f.rotulo}</dt>
            <dd className="mt-1 max-w-3xl text-pretty text-lg leading-snug sm:text-xl">{f.texto}</dd>
          </div>
        ))}
      </dl>
      {notaParcial(r) && <p className="mt-3 text-xs text-papel/70">{notaParcial(r)}</p>}
      {r.aprovar.length > 0 && (
        <div className="mt-6 border-t border-papel/15 pt-4">
          <p className="text-sm font-semibold text-papel/70">Precisa de você</p>
          <ul className="mt-2 space-y-2">
            {r.aprovar.map((a) => (
              <li key={a.texto}>
                <button
                  type="button"
                  onClick={() => onIr(destinoDo(a))}
                  className="tocavel flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl bg-papel/10 px-4 py-2.5 text-left text-sm font-semibold text-papel hover:bg-papel/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-limao"
                >
                  <span>{a.aba === "ajustes" ? a.ajuste?.texto || a.texto : a.texto}</span>
                  <span aria-hidden="true">›</span>
                </button>
                {a.aba === "ajustes" && a.ajuste?.para && <BotaoMudarRitmo para={a.ajuste.para} escuro />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
