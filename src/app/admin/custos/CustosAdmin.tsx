"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/useAdmin";
import { dolar, lerResumoCustos, nomeDaConta, provasNoOrcamento, type ResumoCustos } from "@/lib/client/custos";

const PERIODOS = [7, 14, 30, 90];
const diaCurto = (d: string) => {
  const [a, m, dd] = d.split("-");
  return a && m && dd ? `${dd}/${m}` : d;
};

export function CustosAdmin() {
  const { adminFetch } = useAdmin();
  const [dias, setDias] = useState(14);
  const [dados, setDados] = useState<ResumoCustos | null>(null);
  const [msg, setMsg] = useState("");

  const buscar = useCallback(async (n: number) => {
    const r = await adminFetch(`/api/admin/custos?dias=${n}`);
    return { ok: r.ok, d: await r.json().catch(() => ({})) };
  }, [adminFetch]);

  useEffect(() => {
    let vivo = true;
    const carregar = () =>
      buscar(dias)
        .then(({ ok, d }) => {
          if (!vivo) return;
          if (ok) {
            setDados(lerResumoCustos(d, dias));
            setMsg("");
          } else setMsg(d.erro ?? "Não deu para carregar agora.");
        })
        .catch(() => vivo && setMsg("Sem conexão. Tentando de novo em 60 segundos."));
    carregar();
    const t = setInterval(carregar, 60000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [buscar, dias]);

  const total = dados?.por_dia.reduce((s, d) => s + d.total, 0) ?? 0;
  const pauta = dados?.por_dia.reduce((s, d) => s + d.pauta, 0) ?? 0;
  const chamadas = dados?.por_dia.reduce((s, d) => s + d.chamadas, 0) ?? 0;
  const hoje = dados?.por_dia[0];

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center gap-2">
        {PERIODOS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setDias(n)}
            className={`retranca min-h-11 border px-3 ${n === dias ? "border-tinta bg-tinta text-papel" : "border-tinta/20 text-tinta-2 hover:border-tinta"}`}
          >
            {n} dias
          </button>
        ))}
      </div>
      {msg && <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">{msg}</p>}
      {!dados && !msg && <p className="text-sm text-tinta-2">Carregando...</p>}

      {dados && (
        <>
          <section className="border-2 border-tinta bg-tinta p-5 text-papel sm:p-8">
            <p className="retranca text-limao">Últimos {dados.dias} dias</p>
            <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
              <Numero valor={dolar(total)} rotulo="total de IA" />
              <Numero valor={dolar(pauta)} rotulo="só pautas" />
              <Numero valor={hoje ? dolar(hoje.total) : "–"} rotulo={hoje ? `em ${diaCurto(hoje.dia)} (último dia com uso)` : "nenhum uso"} />
              <Numero valor={chamadas.toLocaleString("pt-BR")} rotulo="chamadas de IA" />
            </div>
          </section>

          {!!dados.acima_no_mes?.length && (
            <section className="border-2 border-pauta bg-pauta/10 p-4">
              <p className="retranca text-pauta">Acima de {dolar(dados.aviso_mes_usd ?? 15, 0)} neste mês</p>
              <p className="mt-1 text-sm text-tinta-2">Só um aviso: nada foi travado. Vale olhar o que a conta está fazendo e conversar se for o caso.</p>
              <ul className="mt-3 divide-y divide-tinta/10 text-sm">
                {dados.acima_no_mes.map((c) => (
                  <li key={c.chave} className="flex items-baseline justify-between gap-4 py-2 tabular-nums">
                    <span className="truncate font-medium">{nomeDaConta(c)}</span>
                    <span className="font-semibold">{dolar(c.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Provas dados={dados} />

          {dados.desconhecidos.length > 0 && (
            <section className="border border-pauta/40 bg-pauta/5 p-4">
              <p className="retranca text-pauta">Modelos sem preço na tabela</p>
              <p className="mt-1 text-sm text-tinta-2">O custo deles foi estimado por um preço padrão. Acrescente em src/lib/llm/custo.ts.</p>
              <ul className="mt-2 text-sm">
                {dados.desconhecidos.map((m) => (
                  <li key={m.modelo} className="font-mono">{m.modelo} · {m.chamadas} chamadas</li>
                ))}
              </ul>
            </section>
          )}

          <Tabela
            titulo="Por dia"
            cabecalho={["Dia", "Total", "Pauta", "Contas", "Chamadas"]}
            linhas={dados.por_dia.map((d) => [diaCurto(d.dia), dolar(d.total), dolar(d.pauta), String(d.contas), String(d.chamadas)])}
            vazio="Nenhuma chamada de IA registrada no período."
          />
          <Tabela
            titulo="Por conta (conta com login ou e-mail e site da análise avulsa)"
            cabecalho={["Conta", "Total", "Pauta", "Maior dia", "Dias com uso", "Chamadas"]}
            linhas={dados.por_conta.map((c) => [nomeDaConta(c), dolar(c.total), dolar(c.pauta), dolar(c.maior_dia), String(c.dias), String(c.chamadas)])}
            vazio="Nenhuma conta no período."
          />
          <Tabela
            titulo="Por ação"
            cabecalho={["Ação", "Total", "Chamadas", "Média por chamada"]}
            linhas={dados.por_tarefa.map((t) => [t.tarefa, dolar(t.total), String(t.chamadas), dolar(t.media, 4)])}
            vazio="Nenhuma ação no período."
          />
          <Tabela
            titulo="Por conta e dia"
            cabecalho={["Dia", "Conta", "Total", "Pauta", "Chamadas"]}
            linhas={dados.por_conta_dia.map((c) => [diaCurto(c.dia), nomeDaConta(c), dolar(c.total), dolar(c.pauta), String(c.chamadas)])}
            vazio="Nenhuma conta no período."
          />
        </>
      )}
    </div>
  );
}

/** Custo das provas do mês (bancas e scripts locais), à parte das contas, contra o orçamento; aviso a partir de 75%. */
function Provas({ dados }: { dados: ResumoCustos }) {
  const orcamento = dados.orcamento_provas_usd ?? 160;
  const { parte, aviso } = provasNoOrcamento(dados.provas_mes.total, orcamento);
  return (
    <section className={aviso ? "border-2 border-pauta bg-pauta/10 p-4" : "border border-tinta/20 p-4"}>
      <p className={`retranca ${aviso ? "text-pauta" : "text-tinta-3"}`}>Provas neste mês (bancas e testes, fora das contas)</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">
        {dolar(dados.provas_mes.total)} <span className="text-base font-normal text-tinta-2">de {dolar(orcamento, 0)} ({Math.round(parte * 100)}%)</span>
      </p>
      {aviso && <p className="mt-1 text-sm text-tinta-2">Passou de 75% do orçamento das provas. Vale conferir as bancas que ainda vão rodar este mês.</p>}
      {dados.provas_mes.por_tarefa.length > 0 ? (
        <ul className="mt-3 divide-y divide-tinta/10 text-sm">
          {dados.provas_mes.por_tarefa.map((t) => (
            <li key={t.tarefa} className="flex items-baseline justify-between gap-4 py-2 tabular-nums">
              <span className="truncate font-mono">{t.tarefa}</span>
              <span>{dolar(t.total)} · {t.chamadas} chamadas</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-tinta-2">Nenhuma prova registrada neste mês.</p>
      )}
    </section>
  );
}

function Tabela({ titulo, cabecalho, linhas, vazio }: { titulo: string; cabecalho: string[]; linhas: string[][]; vazio: string }) {
  return (
    <section>
      <p className="retranca text-tinta-3">{titulo}</p>
      {!linhas.length && <p className="mt-3 text-sm text-tinta-2">{vazio}</p>}
      {linhas.length > 0 && (
        <div className="mt-3 overflow-x-auto border-y border-tinta/10">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="retranca text-tinta-3">
              <tr className="border-b border-tinta/10">
                {cabecalho.map((c) => (
                  <th key={c} scope="col" className="py-2 pr-3 font-normal">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-tinta/10">
              {linhas.map((l, i) => (
                <tr key={i} className="tabular-nums">
                  {l.map((v, j) =>
                    j === 0 ? (
                      <th key={j} scope="row" className="max-w-[16rem] truncate py-2.5 pr-3 font-medium">{v}</th>
                    ) : (
                      <td key={j} className="py-2.5 pr-3">{v}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Numero({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div>
      <p className="font-serif text-4xl leading-none sm:text-5xl">{valor}</p>
      <p className="mt-2 text-sm leading-snug text-papel/75">{rotulo}</p>
    </div>
  );
}
