"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EVIDENCIAS_PARA_USAR,
  apagarRegra,
  carregarMetricas,
  carregarRegras,
  mensagemDoAprendizado,
  mudarRegra,
  ordenarRegras,
  resumoAprovacao,
  situacaoDaRegra,
  type MetricasConta,
  type PerfilRegra,
  type RegraAprendida,
} from "@/lib/client/aprendizado";
import { ErroConta } from "@/lib/client/conta";

const LINK = "underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const ACAO = "inline-flex min-h-9 items-center text-sm text-tinta-2 " + LINK;
const ACAO_ITEM = "inline-flex min-h-9 items-center text-[0.8125rem] text-tinta-3 " + LINK;

/** Rota que ainda não existe (servidor sem a Fase 3): o bloco some em vez de mostrar erro. */
const semRota = (e: unknown) => e instanceof ErroConta && e.status === 404;

/**
 * "O que aprendemos com você": as regras que saíram das recusas e edições, em linguagem simples, com quantas vezes
 * cada uma apareceu e as ações de desativar e apagar. Em cima, o resumo de quantos posts saíram aprovados de primeira.
 * Fica dentro da aba "Sobre você" e respeita o filtro de lá (Tudo, Você, Empresa).
 */
export function AprendidoComVoce({
  filtro = "tudo",
  onRegrasAtivas,
}: {
  filtro?: "tudo" | PerfilRegra;
  /** Quantas regras ativas existem (o topo da aba conta isso em linguagem simples). */
  onRegrasAtivas?: (n: number) => void;
}) {
  const [fase, setFase] = useState<"carregando" | "pronta" | "erro" | "fora">("carregando");
  const [erroCarga, setErroCarga] = useState("");
  const [regras, setRegras] = useState<RegraAprendida[]>([]);
  const [metricas, setMetricas] = useState<MetricasConta | null>(null);
  const vivo = useRef(true);

  const carregar = useCallback(
    () =>
      Promise.allSettled([carregarRegras(), carregarMetricas()]).then(([r, m]) => {
        if (!vivo.current) return;
        setMetricas(m.status === "fulfilled" ? m.value : null);
        if (r.status === "fulfilled") {
          setRegras(r.value);
          setFase("pronta");
        } else if (semRota(r.reason)) {
          setFase("fora");
        } else {
          setErroCarga(mensagemDoAprendizado(r.reason));
          setFase((f) => (f === "pronta" ? f : "erro"));
        }
      }),
    [],
  );

  useEffect(() => {
    vivo.current = true;
    void carregar();
    return () => {
      vivo.current = false;
    };
  }, [carregar]);

  useEffect(() => {
    onRegrasAtivas?.(regras.filter((r) => r.ativa).length);
  }, [regras, onRegrasAtivas]);

  if (fase === "fora") return null;

  const trocar = (regra: RegraAprendida) => setRegras((l) => l.map((x) => (x.id === regra.id ? regra : x)));
  const tirar = (id: string) => setRegras((l) => l.filter((x) => x.id !== id));
  const doFiltro = ordenarRegras(filtro === "tudo" ? regras : regras.filter((r) => r.perfil === filtro));
  const resumo = resumoAprovacao(metricas);

  return (
    <section aria-labelledby="titulo-aprendido" aria-busy={fase === "carregando"} className="mt-14">
      <h3 id="titulo-aprendido" className="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl">
        O que aprendemos com você
      </h3>
      <p className="mt-1.5 max-w-xl text-sm text-tinta-3">
        Sai do que você recusa e do que você muda nos posts. Uma preferência passa a valer depois de aparecer {EVIDENCIAS_PARA_USAR} vezes. Desative o que não
        quer que valha.
      </p>

      {resumo && (
        <p className="mt-5 rounded-2xl border border-tinta/10 bg-white px-4 py-3 text-sm font-medium tabular-nums text-tinta">{resumo}.</p>
      )}

      {fase === "carregando" && (
        <div className="mt-5 h-40 animate-pulse rounded-3xl bg-white" aria-hidden />
      )}

      {fase === "erro" && (
        <div className="mt-4 rounded-2xl border border-pauta/30 bg-pauta/5 px-4 py-4">
          <p role="alert" className="text-tinta-2">
            {erroCarga}
          </p>
          <button type="button" onClick={() => void carregar()} className={`mt-2 ${ACAO}`}>
            Tentar de novo
          </button>
        </div>
      )}

      {fase === "pronta" && !doFiltro.length && (
        <p className="mt-5 rounded-3xl border border-dashed border-tinta/20 px-5 py-5 text-sm leading-relaxed text-tinta-2">
          {regras.length
            ? filtro === "empresa"
              ? "Nada aprendido sobre os posts da empresa ainda."
              : "Nada aprendido sobre os seus posts ainda."
            : "Ainda não aprendemos nada. Quando você recusar um post dizendo o motivo ou mudar o texto de um, a gente anota o que mudou e mostra aqui."}
        </p>
      )}

      {fase === "pronta" && doFiltro.length > 0 && (
        <ul className="mt-5 divide-y divide-tinta/10 rounded-3xl border border-tinta/10 bg-white px-5 sm:px-6">
          {doFiltro.map((r) => (
            <LinhaRegra key={r.id} regra={r} onTrocar={trocar} onTirar={tirar} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Uma regra: o texto, quantas vezes apareceu, se já vale nos posts e as ações de desativar e apagar. */
function LinhaRegra({ regra, onTrocar, onTirar }: { regra: RegraAprendida; onTrocar: (r: RegraAprendida) => void; onTirar: (id: string) => void }) {
  const [apagando, setApagando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const { vezes, uso } = situacaoDaRegra(regra);

  async function rodar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDoAprendizado(e));
    } finally {
      setOcupado(false);
    }
  }

  const alternar = () => rodar(async () => onTrocar(await mudarRegra(regra, !regra.ativa)));
  const apagar = () =>
    rodar(async () => {
      await apagarRegra(regra.id);
      onTirar(regra.id);
    });

  return (
    <li className="py-4" aria-busy={ocupado}>
      <p className={`max-w-[65ch] text-base leading-relaxed [overflow-wrap:anywhere] ${regra.ativa ? "text-tinta" : "text-tinta-3 line-through decoration-tinta/30"}`}>{regra.regra}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tinta-3">
          <Evidencias n={regra.evidencias} ativa={regra.ativa} />
          <span className="tabular-nums">
            <span>{vezes}</span> <span aria-hidden>·</span> <span>{regra.perfil === "empresa" ? "posts da empresa" : "seus posts"}</span>
          </span>
          <span className={!regra.ativa ? "rounded-full bg-tinta/10 px-2 py-0.5 font-medium text-tinta-2" : regra.evidencias >= EVIDENCIAS_PARA_USAR ? "font-medium text-aprovado" : ""}>{uso}</span>
        </p>
        {!apagando && (
          <div className="-my-1 flex flex-wrap items-center gap-x-4">
            <button type="button" onClick={() => void alternar()} disabled={ocupado} className={ACAO_ITEM}>
              {regra.ativa ? "Desativar" : "Ativar"}
            </button>
            <button type="button" onClick={() => setApagando(true)} disabled={ocupado} className={ACAO_ITEM}>
              Apagar
            </button>
          </div>
        )}
      </div>

      {apagando && (
        <div role="group" aria-label="Confirmar apagar" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-pauta/5 px-3 py-2">
          <span className="text-sm text-tinta-2">Apagar de vez? Os próximos posts deixam de seguir isso.</span>
          <button
            type="button"
            onClick={() => void apagar()}
            disabled={ocupado}
            className="tocavel inline-flex h-9 items-center rounded-full bg-pauta-escura px-4 text-sm font-semibold text-white hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            {ocupado ? "Apagando…" : "Sim, apagar"}
          </button>
          <button type="button" onClick={() => setApagando(false)} className={ACAO}>
            Cancelar
          </button>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </li>
  );
}

/** Marcas de quantas vezes a regra apareceu, até o ponto em que ela passa a valer. Só visual: o texto ao lado diz o número. */
function Evidencias({ n, ativa }: { n: number; ativa: boolean }) {
  const total = Math.max(EVIDENCIAS_PARA_USAR, Math.min(n, 6));
  return (
    <span aria-hidden="true" className="inline-flex items-center gap-0.5">
      {Array.from({ length: total }).map((_, k) => (
        <span
          key={k}
          className={`h-1.5 w-3 rounded-full ${k < n ? (ativa ? (n >= EVIDENCIAS_PARA_USAR ? "bg-aprovado" : "bg-tinta-3") : "bg-tinta/25") : "bg-tinta/10"}`}
        />
      ))}
    </span>
  );
}
