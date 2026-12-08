"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/useAdmin";
import { NICHOS, type Nicho } from "@/lib/types";
import type { PainelRadar } from "@/lib/radar/admin";
import type { PerfilRadar } from "@/lib/radar/banco";

const nomeNicho = (n: string) => NICHOS.find((x) => x.id === n)?.nome ?? n;
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca");
const ORIGEM: Record<PerfilRadar["origem"], string> = {
  curadoria: "curadoria",
  concorrente: "concorrente",
  admirado: "sugerido por founder",
  autor_base: "autor da base",
  descoberto: "descoberto",
};
const campo = "border border-tinta/20 bg-papel px-3 py-2 text-sm outline-none transition focus:border-pauta focus:bg-white";

export function RadarAdmin() {
  const { adminFetch } = useAdmin();
  const [painel, setPainel] = useState<PainelRadar | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [novo, setNovo] = useState<{ nicho: Nicho; usuario: string }>({ nicho: "saas-b2b", usuario: "" });

  const carregar = useCallback(async () => {
    const r = await adminFetch("/api/admin/radar");
    const d = await r.json();
    if (!r.ok) setMsg({ tipo: "erro", texto: d.erro ?? "Erro ao carregar o radar." });
    else setPainel(d as PainelRadar);
  }, [adminFetch]);

  useEffect(() => {
    let vivo = true;
    adminFetch("/api/admin/radar")
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!vivo) return;
        if (ok) setPainel(d as PainelRadar);
        else setMsg({ tipo: "erro", texto: d.erro ?? "Erro ao carregar o radar." });
      });
    return () => {
      vivo = false;
    };
  }, [adminFetch]);

  async function agir(corpo: Record<string, unknown>, rotulo: string, sucesso: (d: Record<string, unknown>) => string) {
    setOcupado(rotulo);
    setMsg(null);
    try {
      const r = await adminFetch("/api/admin/radar", { method: "POST", body: JSON.stringify(corpo) });
      const d = await r.json();
      setMsg(r.ok ? { tipo: "ok", texto: sucesso(d) } : { tipo: "erro", texto: d.erro ?? "A ação não foi concluída." });
      if (r.ok) await carregar();
    } finally {
      setOcupado(null);
    }
  }

  if (!painel) return <p className="text-sm text-tinta-2">{msg?.texto ?? "Carregando o radar..."}</p>;

  return (
    <div className="space-y-10">
      <section className="flex flex-wrap items-start justify-between gap-4 border border-tinta/15 bg-papel-2 p-5">
        <div>
          <p className="retranca text-pauta">{painel.ligado ? `Radar ligado · ${painel.fonte === "simulada" ? "fonte simulada (exemplo)" : "API oficial da Meta"}` : "Radar desligado"}</p>
          <p className="mt-1 max-w-xl text-sm text-tinta-2">
            {painel.ligado
              ? "Cada perfil ativo é lido uma vez por dia, dentro do limite de chamadas da Meta. Os virais novos são analisados logo depois."
              : `${painel.motivo ?? "Sem fonte de coleta."} Enquanto isso, o motor e as telas usam a base curada.`}
          </p>
          {painel.custo_dia && (
            <p className="mt-2 font-mono text-xs text-tinta-3">
              Análise hoje: US$ {painel.custo_dia.gasto_usd.toFixed(2)} de US$ {painel.custo_dia.teto_usd.toFixed(2)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            disabled={!!ocupado}
            onClick={() => agir({ acao: "semear" }, "semear", (d) => `${d.salvos ?? 0} perfis da lista curada no radar${d.invalidos ? `, ${d.invalidos} inválidos na lista` : ""}.`)}
            className="min-h-11 border border-tinta/30 px-3 py-2 text-sm hover:border-pauta hover:text-pauta disabled:opacity-50"
          >
            {ocupado === "semear" ? "Semeando..." : "Semear lista curada"}
          </button>
          <button
            disabled={!!ocupado || !painel.ligado}
            onClick={() =>
              agir({ acao: "coletar" }, "coletar", (d) => {
                const r = d.resultado as Record<string, unknown>;
                return r?.desligado ? String(r.desligado) : `${r?.perfis_lidos ?? 0} perfis lidos, ${r?.virais_novos ?? 0} virais novos, ${r?.analisados ?? 0} analisados.`;
              })
            }
            className="min-h-11 bg-pauta-escura px-3 py-2 text-sm font-semibold text-papel hover:bg-pauta-funda disabled:opacity-50"
          >
            {ocupado === "coletar" ? "Coletando (até 5 min)..." : "Coletar agora"}
          </button>
        </div>
      </section>

      {msg && <p className={`border px-3 py-2 text-sm ${msg.tipo === "ok" ? "border-salvia/40 bg-salvia/5" : "border-pauta/40 bg-pauta/5"}`}>{msg.texto}</p>}

      <section>
        <h2 className="font-serif text-2xl">Por nicho</h2>
        <p className="mt-1 max-w-2xl text-sm text-tinta-2">
          Viral: passou do normal do perfil. Modelo: viral que um founder consegue repetir. Padrão comprovado: 3 modelos ou mais, de 2
          perfis ou mais, em 90 dias; só ele guia o motor. Os números mudam quando a análise é refeita ou quando um post sai dos 90 dias.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {painel.nichos.map((n) => (
            <div key={n.nicho} className="border border-tinta/15 p-4">
              <p className="retranca text-tinta-3">{nomeNicho(n.nicho)}</p>
              <p className="mt-2 font-serif text-3xl">{n.niveis.comprovados.length}</p>
              <p className="text-xs text-tinta-3">padrões comprovados (guiam o motor)</p>
              <p className="mt-2 font-mono text-xs text-tinta-2">
                90 dias: {n.niveis.virais} virais · {n.niveis.modelos} modelos · {n.virais_semana} publicados nos últimos 7 dias
              </p>
              <p className="mt-1 text-xs text-tinta-3">
                {n.ativos === 0
                  ? "Sem perfis ativos: semeie a lista curada."
                  : `Última leitura: ${data(n.ultima_coleta)}. ${n.na_fila ? `${n.na_fila} ${n.na_fila === 1 ? "perfil" : "perfis"} na fila da próxima coleta.` : "Todos lidos nas últimas 20 horas."}`}
              </p>
              {n.niveis.comprovados.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {n.niveis.comprovados.map((c) => (
                    <li key={c.padrao_id}>
                      {c.nome} <span className="text-tinta-3">({c.modelos} modelos, {c.perfis} perfis)</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-sm text-tinta-2">
                {n.ativos} ativos · {n.sugeridos} sugeridos · {n.pausados} pausados
              </p>
              {n.destaques.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {n.destaques.map((v) => (
                    <li key={v.id} className="text-xs leading-snug">
                      <a href={v.link} target="_blank" rel="noreferrer" className="hover:text-pauta hover:underline">
                        {v.gancho.slice(0, 90)}
                      </a>
                      <span className="block text-tinta-3">
                        {v.perfil}
                        {v.multiplo ? ` · ${String(v.multiplo).replace(".", ",")}x o normal` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-serif text-2xl">Para conferir</h2>
        <p className="mt-1 text-sm text-tinta-2">Sugeridos pelos founders e perfis pausados por erro. Confira no Instagram antes de aprovar: conta profissional, do nicho, com posts recentes.</p>
        {painel.para_conferir.length === 0 ? (
          <p className="mt-4 text-sm text-tinta-3">Nada para conferir agora.</p>
        ) : (
          <ul className="mt-4 divide-y divide-tinta/10 border-y border-tinta/10">
            {painel.para_conferir.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <a href={`https://www.instagram.com/${p.usuario}/`} target="_blank" rel="noreferrer" className="font-medium hover:text-pauta hover:underline">
                    @{p.usuario}
                  </a>
                  <p className="retranca text-tinta-3">
                    {nomeNicho(p.nicho)} · {ORIGEM[p.origem]} · {p.status}
                    {p.sugestoes > 1 ? ` · ${p.sugestoes} sugestões` : ""}
                  </p>
                  {p.ultimo_erro && <p className="mt-1 text-xs text-pauta">{p.ultimo_erro}</p>}
                </div>
                <div className="flex gap-2">
                  <button
                    disabled={!!ocupado}
                    onClick={() => agir({ acao: "status", id: p.id, status: "ativo" }, p.id, () => (p.status === "pausado" ? `@${p.usuario} volta na próxima coleta.` : `@${p.usuario} entrou no radar.`))}
                    className="min-h-11 bg-salvia px-3 py-1.5 text-sm text-papel disabled:opacity-50"
                  >
                    {p.status === "pausado" ? "Tentar de novo" : "Aprovar"}
                  </button>
                  <button
                    disabled={!!ocupado}
                    onClick={() => agir({ acao: "status", id: p.id, status: "recusado" }, p.id, () => `@${p.usuario} ficou fora do radar.`)}
                    className="min-h-11 border border-tinta/30 px-3 py-1.5 text-sm hover:border-pauta hover:text-pauta disabled:opacity-50"
                  >
                    Recusar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="font-serif text-2xl">Acrescentar perfil</h2>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            agir({ acao: "adicionar", ...novo }, "adicionar", () => `@${novo.usuario.replace(/^@/, "")} entrou no radar de ${nomeNicho(novo.nicho)}.`).then(() =>
              setNovo((x) => ({ ...x, usuario: "" })),
            );
          }}
        >
          <label className="text-sm">
            <span className="retranca block text-tinta-3">Nicho</span>
            <select className={campo} value={novo.nicho} onChange={(e) => setNovo((x) => ({ ...x, nicho: e.target.value as Nicho }))}>
              {NICHOS.map((n) => (
                <option key={n.id} value={n.id}>{n.nome}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="retranca block text-tinta-3">@ do Instagram</span>
            <input className={campo} value={novo.usuario} onChange={(e) => setNovo((x) => ({ ...x, usuario: e.target.value }))} placeholder="@perfil" required />
          </label>
          <button disabled={!!ocupado || !novo.usuario.trim()} className="bg-pauta-escura px-4 py-2 text-sm font-semibold text-papel hover:bg-pauta-funda disabled:opacity-50">
            Acrescentar
          </button>
        </form>
      </section>

      <section>
        <h2 className="font-serif text-2xl">Últimas coletas</h2>
        {painel.coletas.length === 0 ? (
          <p className="mt-4 text-sm text-tinta-3">Nenhuma coleta ainda.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
          <p className="text-xs text-tinta-3">
            Cota (pico): chamadas · CPU · tempo do app na Meta, de 0 a 100%. A coleta para em 85% do maior; a 100%, a Meta recusa
            consultas até a janela de 1 hora andar. Nada a fazer: a próxima coleta (de hora em hora) retoma de onde parou.
          </p>
          <table className="mt-2 w-full min-w-[720px] text-left text-sm">
            <thead className="retranca text-tinta-3">
              <tr>
                <th className="py-2 pr-3">Quando</th>
                <th className="py-2 pr-3">Perfis</th>
                <th className="py-2 pr-3">Chamadas</th>
                <th className="py-2 pr-3" title="Pico do uso da cota do app na Meta: chamadas, CPU e tempo (a coleta para em 85% do maior)">Cota (pico)</th>
                <th className="py-2 pr-3">Posts novos</th>
                <th className="py-2 pr-3">Virais</th>
                <th className="py-2 pr-3">Analisados</th>
                <th className="py-2 pr-3">Custo</th>
                <th className="py-2">Observação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tinta/10">
              {painel.coletas.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 pr-3">{data(c.iniciado_em)}</td>
                  <td className="py-2 pr-3">{c.perfis_lidos}</td>
                  <td className="py-2 pr-3">
                    {c.chamadas}
                    {c.detalhes ? <span className="text-tinta-3"> ({c.detalhes} detalhes)</span> : null}
                  </td>
                  <td className="py-2 pr-3 font-mono text-xs">
                    {c.cota ? (
                      <span className={Math.max(c.cota.call_count, c.cota.total_cputime, c.cota.total_time) >= 85 ? "text-pauta" : ""}>
                        {Math.round(c.cota.call_count)}% · {Math.round(c.cota.total_cputime)}% · {Math.round(c.cota.total_time)}%
                      </span>
                    ) : (
                      "sem dado"
                    )}
                    {c.tempo_por_consulta != null && (
                      <span className="block text-tinta-3">tempo: {String(c.tempo_por_consulta).replace(".", ",")}% por consulta</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">{c.posts_novos}</td>
                  <td className="py-2 pr-3">{c.virais_novos}</td>
                  <td className="py-2 pr-3">{c.analisados}</td>
                  <td className="py-2 pr-3 font-mono text-xs">US$ {c.custo_usd.toFixed(3)}</td>
                  <td className="py-2 text-xs text-tinta-3">{c.falhas ? `${c.falhas} ${c.falhas === 1 ? "falha" : "falhas"}. ` : ""}{c.erro ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </section>
    </div>
  );
}
