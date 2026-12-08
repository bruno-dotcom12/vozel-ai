"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AvisoTemporario } from "@/components/admin/AdminShell";
import { useAdmin } from "@/components/admin/useAdmin";
import { ESTADOS_REGRA, type EstadoRegra } from "@/lib/regras-motor/contrato";
import {
  ABAS,
  contarPorEstado,
  decidirRegra,
  ErroRegras,
  listarRegras,
  ordenarRegras,
  VAZIO_DA_ABA,
  type AcaoRegra,
  type AdminFetch,
  type ListaRegras,
  type PedidoDecisao,
  type RegraDaTela,
} from "@/lib/client/regras-motor";
import { CartaoRegra } from "./CartaoRegra";

const FEITO: Record<AcaoRegra, { texto: string; vaiPara: EstadoRegra }> = {
  aprovar: { texto: "Regra aprovada. Ela foi para Aprovadas e espera a prova curta.", vaiPara: "aprovada" },
  editar_e_aprovar: { texto: "Regra editada e aprovada. Ela foi para Aprovadas e espera a prova curta.", vaiPara: "aprovada" },
  recusar: { texto: "Regra recusada. Ela foi para Recusadas e o motor não usa.", vaiPara: "recusada" },
  desligar: { texto: "Regra desligada. O motor deixa de usá-la em até 1 minuto.", vaiPara: "desligada" },
};

interface Recado {
  tipo: "ok" | "erro";
  texto: string;
  /** A aba para onde a regra foi, quando a decisão deu certo. */
  verAba?: EstadoRegra;
}

/** Fora de produção, /admin/regras?exemplo=1 usa as regras de exemplo e um servidor de mentira (nada é salvo). */
function pedeExemplo(): boolean {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("exemplo") === "1";
}

/** A aba vai na URL (?aba=ligada): dá para mandar o link das Ligadas, e o botão Voltar do navegador não se perde. */
function abaDaUrl(): EstadoRegra | null {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("aba");
  return (ESTADOS_REGRA as readonly string[]).includes(v ?? "") ? (v as EstadoRegra) : null;
}
function gravarAbaNaUrl(estado: EstadoRegra) {
  const params = new URLSearchParams(window.location.search);
  params.set("aba", estado);
  window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
}

export function RegrasAdmin() {
  const { adminFetch } = useAdmin();
  const [dados, setDados] = useState<ListaRegras | null>(null);
  const [regras, setRegras] = useState<RegraDaTela[]>([]);
  const [aba, setAba] = useState<EstadoRegra>("proposta");
  const [msg, setMsg] = useState("");
  const [recado, setRecado] = useState<Recado | null>(null);
  const [exemplo, setExemplo] = useState(false);
  const exemploFetch = useRef<AdminFetch | null>(null);
  const recadoRef = useRef<HTMLDivElement>(null);
  const abasRef = useRef<Record<string, HTMLButtonElement | null>>({});

  const api = useCallback<AdminFetch>((url, init) => (exemploFetch.current ?? adminFetch)(url, init), [adminFetch]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (pedeExemplo() && !exemploFetch.current) {
        const { servidorDeExemplo } = await import("./exemplos");
        exemploFetch.current = servidorDeExemplo();
        if (vivo) setExemplo(true);
      }
      try {
        const lista = await listarRegras(api);
        if (!vivo) return;
        const daUrl = abaDaUrl();
        if (daUrl) setAba(daUrl);
        setDados(lista);
        setRegras(lista.regras);
        setMsg("");
      } catch (e) {
        if (vivo) setMsg(e instanceof Error ? e.message : "Não deu para carregar agora.");
      }
    })();
    return () => {
      vivo = false;
    };
  }, [api]);

  // Depois de uma decisão, o foco vai para o recado: quem usa leitor de tela ouve o que aconteceu.
  useEffect(() => {
    if (recado) recadoRef.current?.focus();
  }, [recado]);

  const contagem = useMemo(() => contarPorEstado(regras), [regras]);
  const daAba = useMemo(() => ordenarRegras(regras.filter((r) => r.estado === aba)), [regras, aba]);
  const abaAtual = ABAS.find((a) => a.estado === aba)!;

  const decidir = useCallback(
    async (pedido: PedidoDecisao): Promise<ErroRegras | null> => {
      try {
        const nova = await decidirRegra(api, pedido);
        if (nova) setRegras((rs) => rs.map((r) => (r.id === nova.id ? nova : r)));
        else setRegras((await listarRegras(api)).regras);
        setRecado({ tipo: "ok", texto: FEITO[pedido.acao].texto, verAba: FEITO[pedido.acao].vaiPara });
        return null;
      } catch (e) {
        const erro = e instanceof ErroRegras ? e : new ErroRegras("Não deu para salvar agora. Tente de novo.", 0);
        // 409: a regra já estava em outro estado (decidida em outra aba, por exemplo). A tela atualiza e avisa.
        if (erro.status === 409) {
          const atual = erro.regra;
          if (atual) setRegras((rs) => rs.map((r) => (r.id === atual.id ? atual : r)));
          setRecado({ tipo: "erro", texto: erro.message });
        }
        return erro;
      }
    },
    [api],
  );

  const escolherAba = useCallback((estado: EstadoRegra) => {
    setAba(estado);
    gravarAbaNaUrl(estado);
  }, []);

  // Setas trocam de aba, como em qualquer lista de abas.
  function teclaNaAba(e: React.KeyboardEvent) {
    const i = ABAS.findIndex((a) => a.estado === aba);
    const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const proxima = ABAS[(i + passo + ABAS.length) % ABAS.length].estado;
    escolherAba(proxima);
    abasRef.current[proxima]?.focus();
  }

  return (
    <div className="space-y-6">
      {exemplo && <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">Dados de exemplo: nada que você fizer aqui é salvo.</p>}
      {/* O aviso do servidor já explica o armazenamento local; sem ele, vale o aviso padrão do admin. */}
      {dados?.aviso ? <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">{dados.aviso}</p> : <AvisoTemporario armazenamento={dados?.armazenamento ?? ""} />}
      {dados && dados.ignoradas > 0 && (
        <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">
          {dados.ignoradas === 1 ? "1 regra veio num formato que a tela não entende e ficou de fora." : `${dados.ignoradas} regras vieram num formato que a tela não entende e ficaram de fora.`}
        </p>
      )}
      {msg && (
        <p role="alert" className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">
          {msg}
        </p>
      )}

      {!dados && !msg && (
        <div className="space-y-3" role="status">
          <p className="text-sm text-tinta-2">Carregando regras...</p>
          <div aria-hidden="true" className="h-40 animate-pisca border border-tinta/10 bg-tinta/5 motion-reduce:animate-none" />
        </div>
      )}

      {dados && (
        <>
          <div role="tablist" aria-label="Regras por estado" onKeyDown={teclaNaAba} className="-mx-4 flex gap-x-5 overflow-x-auto whitespace-nowrap border-b border-tinta/15 px-4 sm:mx-0 sm:px-0">
            {ABAS.map((a) => {
              const ativa = a.estado === aba;
              return (
                <button
                  key={a.estado}
                  ref={(el) => {
                    abasRef.current[a.estado] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`aba-${a.estado}`}
                  aria-selected={ativa}
                  aria-controls="painel-regras"
                  tabIndex={ativa ? 0 : -1}
                  onClick={() => escolherAba(a.estado)}
                  className={`-mb-px inline-flex min-h-11 touch-manipulation items-center gap-2 border-b-2 px-1 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${ativa ? "border-tinta text-tinta" : "border-transparent text-tinta-3 hover:text-tinta"}`}
                >
                  {a.rotulo} <span className="tabular-nums font-normal">{contagem[a.estado]}</span>
                </button>
              );
            })}
          </div>

          {recado && (
            <div
              ref={recadoRef}
              tabIndex={-1}
              role={recado.tipo === "erro" ? "alert" : "status"}
              className={`flex flex-wrap items-center gap-x-4 gap-y-1 border px-3 py-2 text-sm outline-none ${recado.tipo === "erro" ? "border-pauta/40 bg-pauta/5" : "border-aprovado/40 bg-aprovado/5"}`}
            >
              <span>{recado.texto}</span>
              {recado.verAba && recado.verAba !== aba && (
                <button
                  type="button"
                  onClick={() => {
                    escolherAba(recado.verAba!);
                    setRecado(null);
                  }}
                  className="min-h-11 font-semibold underline underline-offset-4 hover:text-pauta"
                >
                  Ver {ABAS.find((a) => a.estado === recado.verAba)!.rotulo.toLowerCase()}
                </button>
              )}
            </div>
          )}

          <div role="tabpanel" id="painel-regras" aria-labelledby={`aba-${aba}`} className="space-y-4">
            <p className="max-w-2xl text-sm text-tinta-2">{abaAtual.ajuda}</p>
            {daAba.length === 0 && <p className="border-y border-tinta/10 py-6 text-sm text-tinta-2">{VAZIO_DA_ABA[aba]}</p>}
            {daAba.map((r) => (
              <CartaoRegra key={r.id} regra={r} onDecidir={decidir} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
