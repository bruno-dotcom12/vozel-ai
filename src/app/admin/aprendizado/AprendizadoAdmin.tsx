"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/useAdmin";
import {
  ganhoSobreControle,
  lerPainelAprendizado,
  somarWorkspaces,
  taxaDePrimeira,
  type MetricasAprovacao,
  type PainelAprendizado,
  type PrincipioAprendizado,
  type WorkspaceAprendizado,
} from "@/lib/client/aprendizado";
import { MOTIVOS } from "@/lib/aprendizado/motivos";

const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const dec = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const quando = (iso: string | null) => {
  if (!iso) return "–";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
const ganho = (g: number | null) => (g === null ? "–" : `${g > 0 ? "+" : ""}${dec(g)} p.p.`);
const pct1 = (x: number | null) => (x === null ? "–" : `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const motivo = (codigo: string | null) => (codigo ? (MOTIVOS.find((m) => m.codigo === codigo)?.rotulo ?? codigo) : "–");

export function AprendizadoAdmin() {
  const { adminFetch } = useAdmin();
  const [dados, setDados] = useState<PainelAprendizado | null>(null);
  const [msg, setMsg] = useState("");

  const buscar = useCallback(async () => {
    const r = await adminFetch("/api/admin/aprendizado");
    return { ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) };
  }, [adminFetch]);

  useEffect(() => {
    let vivo = true;
    const carregar = () =>
      buscar()
        .then(({ ok, status, d }) => {
          if (!vivo) return;
          if (ok) {
            setDados(lerPainelAprendizado(d));
            setMsg("");
          } else setMsg(status === 404 ? "A rota de métricas ainda não está no ar neste ambiente." : (d.erro ?? "Não deu para carregar agora."));
        })
        .catch(() => vivo && setMsg("Sem conexão. Tentando de novo em 60 segundos."));
    carregar();
    const t = setInterval(carregar, 60000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [buscar]);

  const ws = dados?.workspaces ?? [];
  const total = somarWorkspaces(ws);
  const g = ganhoSobreControle(total);

  return (
    <div className="space-y-10">
      <p className="text-sm text-tinta-2">
        {dados ? `${ws.length} ${ws.length === 1 ? "conta com decisões" : "contas com decisões"}` : msg ? "" : "Carregando..."}
        {dados && dados.periodo_dias > 0 && <span className="retranca ml-2 text-tinta-3">últimos {dados.periodo_dias} dias</span>}
      </p>
      {msg && <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">{msg}</p>}

      <section className="border-2 border-tinta bg-tinta p-5 text-papel sm:p-8">
        <p className="retranca text-limao">Todas as contas · normal contra controle</p>
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
          <Numero valor={pct(taxaDePrimeira(total.normal))} rotulo="aprovados de primeira (normal)" meta={`${total.normal.aprovados_de_primeira} de ${total.normal.total_decididos}`} />
          <Numero valor={pct(taxaDePrimeira(total.controle))} rotulo="aprovados de primeira (controle)" meta={`${total.controle.aprovados_de_primeira} de ${total.controle.total_decididos}`} />
          <Numero valor={ganho(g)} rotulo="a mais com a personalização" meta={total.controle.total_decididos < 10 ? "controle ainda pequeno para concluir" : ""} />
          <Numero valor={String(total.regras_ativas)} rotulo="regras ativas" />
          <Numero valor={pct(total.normal.total_decididos ? total.normal.taxa_edicao : null)} rotulo="posts editados (normal)" />
          <Numero valor={pct(total.controle.total_decididos ? total.controle.taxa_edicao : null)} rotulo="posts editados (controle)" />
          <Numero valor={total.normal.total_decididos ? dec(total.normal.regeneracoes_medias) : "–"} rotulo="gerações a mais até aprovar (normal)" />
          <Numero valor={total.controle.total_decididos ? dec(total.controle.regeneracoes_medias) : "–"} rotulo="gerações a mais até aprovar (controle)" />
        </div>
      </section>

      <section>
        <p className="retranca text-tinta-3">Por conta</p>
        {dados && !ws.length && <p className="mt-3 text-sm text-tinta-2">Nenhuma decisão registrada ainda.</p>}
        {ws.length > 0 && (
          <div className="mt-3 overflow-x-auto border-y border-tinta/10">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="retranca text-tinta-3">
                <tr className="border-b border-tinta/10">
                  <th scope="col" className="py-2 pr-3 font-normal">Conta</th>
                  <th scope="col" className="py-2 pr-3 font-normal">De primeira</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Controle</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Diferença</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Editados</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Gerações a mais</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Regras</th>
                  <th scope="col" className="py-2 font-normal">Última decisão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tinta/10">
                {ws.map((w) => (
                  <Linha key={w.workspace_id} w={w} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <p className="retranca text-tinta-3">Por princípio do cânone · todas as contas</p>
        <p className="mt-1 text-sm text-tinta-2">
          Só entra princípio com 4 decisões ou mais. Posts antigos, sem princípio, ficam de fora.
        </p>
        {dados && !dados.principios.length && <p className="mt-3 text-sm text-tinta-2">Ainda nenhum princípio com 4 decisões.</p>}
        {dados && dados.principios.length > 0 && <TabelaPrincipios lista={dados.principios} />}
      </section>

      {dados && dados.principios_por_nicho.length > 0 && (
        <section>
          <p className="retranca text-tinta-3">Por princípio e nicho · publicações</p>
          <p className="mt-1 text-sm text-tinta-2">Números da Zernio, com 4 publicações ou mais por par.</p>
          <div className="mt-3 overflow-x-auto border-y border-tinta/10">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="retranca text-tinta-3">
                <tr className="border-b border-tinta/10">
                  <th scope="col" className="py-2 pr-3 font-normal">Nicho</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Princípio</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Publicados</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Salvam e enviam</th>
                  <th scope="col" className="py-2 font-normal">Pulam no início</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tinta/10">
                {dados.principios_por_nicho.map((p) => (
                  <tr key={`${p.nicho}-${p.principio}`} className="tabular-nums">
                    <td className="py-2.5 pr-3">{p.nicho}</td>
                    <th scope="row" className="py-2.5 pr-3 font-mono text-xs font-normal">{p.principio}</th>
                    <td className="py-2.5 pr-3">{p.publicados}</td>
                    <td className="py-2.5 pr-3">{pct1(p.ressonancia_media)}</td>
                    <td className="py-2.5">{pct(p.skip_rate_medio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {ws.some((w) => w.por_principio.length > 0) && (
        <section>
          <p className="retranca text-tinta-3">Por princípio em cada conta</p>
          <div className="mt-3 space-y-3">
            {ws.filter((w) => w.por_principio.length > 0).map((w) => (
              <details key={w.workspace_id} className="border-y border-tinta/10 py-2">
                <summary className="cursor-pointer text-sm font-medium">
                  {w.nome ?? w.workspace_id.slice(0, 8)} <span className="text-tinta-3">· {w.por_principio.length} {w.por_principio.length === 1 ? "princípio" : "princípios"}</span>
                </summary>
                <TabelaPrincipios lista={w.por_principio} />
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function TabelaPrincipios({ lista }: { lista: PrincipioAprendizado[] }) {
  return (
    <div className="mt-3 overflow-x-auto border-y border-tinta/10">
      <table className="w-full min-w-[52rem] text-left text-sm">
        <thead className="retranca text-tinta-3">
          <tr className="border-b border-tinta/10">
            <th scope="col" className="py-2 pr-3 font-normal">Princípio</th>
            <th scope="col" className="py-2 pr-3 font-normal">Decisões</th>
            <th scope="col" className="py-2 pr-3 font-normal">Aprovados</th>
            <th scope="col" className="py-2 pr-3 font-normal">De primeira</th>
            <th scope="col" className="py-2 pr-3 font-normal">Motivo da recusa</th>
            <th scope="col" className="py-2 pr-3 font-normal">Publicados</th>
            <th scope="col" className="py-2 pr-3 font-normal">Salvam e enviam</th>
            <th scope="col" className="py-2 font-normal">Pulam no início</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-tinta/10">
          {lista.map((p) => (
            <tr key={p.principio} className="tabular-nums">
              <th scope="row" className="py-2.5 pr-3 font-mono text-xs font-normal">{p.principio}</th>
              <td className="py-2.5 pr-3">{p.decisoes}</td>
              <td className="py-2.5 pr-3">
                <span className="font-semibold">{pct(p.taxa_aprovacao)}</span>
                <span className="ml-1 text-tinta-3">{p.aprovados}/{p.decisoes}</span>
              </td>
              <td className="py-2.5 pr-3">{pct(p.taxa_de_primeira)}</td>
              <td className="py-2.5 pr-3">{motivo(p.motivo_mais_comum)}</td>
              <td className="py-2.5 pr-3">{p.publicados}</td>
              <td className="py-2.5 pr-3">{pct1(p.ressonancia_media)}</td>
              <td className="py-2.5">{pct(p.skip_rate_medio)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Taxa({ m }: { m: MetricasAprovacao }) {
  return (
    <>
      <span className="font-semibold">{pct(taxaDePrimeira(m))}</span>
      <span className="ml-1 text-tinta-3">
        {m.aprovados_de_primeira}/{m.total_decididos}
      </span>
    </>
  );
}

function Linha({ w }: { w: WorkspaceAprendizado }) {
  const g = ganhoSobreControle(w);
  return (
    <tr className="tabular-nums">
      <th scope="row" className="py-2.5 pr-3 font-medium">
        {w.nome ?? <span className="font-mono text-xs text-tinta-3">{w.workspace_id.slice(0, 8)}</span>}
      </th>
      <td className="py-2.5 pr-3">
        <Taxa m={w.normal} />
      </td>
      <td className="py-2.5 pr-3">
        <Taxa m={w.controle} />
      </td>
      <td className={`py-2.5 pr-3 ${g !== null && g > 0 ? "text-aprovado" : g !== null && g < 0 ? "text-pauta" : ""}`}>{ganho(g)}</td>
      <td className="py-2.5 pr-3">{pct(w.normal.total_decididos ? w.normal.taxa_edicao : null)}</td>
      <td className="py-2.5 pr-3">{w.normal.total_decididos ? dec(w.normal.regeneracoes_medias) : "–"}</td>
      <td className="py-2.5 pr-3">{w.regras_ativas}</td>
      <td className="py-2.5 text-tinta-2">{quando(w.atualizado_em)}</td>
    </tr>
  );
}

function Numero({ valor, rotulo, meta }: { valor: string; rotulo: string; meta?: string }) {
  return (
    <div>
      <p className="font-serif text-5xl leading-none sm:text-6xl">{valor}</p>
      <p className="mt-2 text-sm leading-snug text-papel/75">{rotulo}</p>
      {meta ? <p className="retranca mt-1 text-[0.6rem] text-papel/45">{meta}</p> : null}
    </div>
  );
}
