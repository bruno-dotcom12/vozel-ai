"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "@/components/admin/useAdmin";

type Conta = {
  workspace_id: string;
  email: string | null;
  saldo: number;
  mensal: number;
  consumo: number;
  renova_em: string;
  ciclo_desde: string;
  criado_em: string;
  acabando: boolean;
};
type Preco = { acao: string; nome: string; creditos: number };
type Painel = { contas: Conta[]; precos: Preco[]; mensal_padrao: number | null };

const CHAVE_QUEM = "vozel_convites_quem";

const BOTAO =
  "tocavel inline-flex min-h-12 items-center justify-center rounded-full bg-pauta-escura px-6 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_2 =
  "tocavel inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-4 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const CAMPO = "mt-1 h-11 w-full rounded-full border border-tinta/25 bg-white px-4 text-base outline-none focus:border-pauta";

const dia = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};
const inteiro = (v: string) => (v.trim() === "" ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);

function lerQuem(): string {
  try {
    return localStorage.getItem(CHAVE_QUEM) || "Bruno";
  } catch {
    return "Bruno";
  }
}

export function CreditosAdmin() {
  const { adminFetch } = useAdmin();
  const [painel, setPainel] = useState<Painel | null>(null);
  const [msg, setMsg] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aberta, setAberta] = useState<{ id: string; modo: "extra" | "editar" } | null>(null);
  const [campos, setCampos] = useState({ extra: "", motivo: "", saldo: "", mensal: "" });
  const [precos, setPrecos] = useState<Record<string, string>>({});
  const [padrao, setPadrao] = useState("");
  const quem = typeof window === "undefined" ? "Bruno" : lerQuem();

  const carregar = useCallback(async () => {
    try {
      const r = await adminFetch("/api/admin/creditos");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMsg(d.erro ?? "Não deu para carregar agora.");
        return;
      }
      const p = d as Painel;
      setPainel(p);
      setPrecos(Object.fromEntries(p.precos.map((x) => [x.acao, String(x.creditos)])));
      setPadrao(p.mensal_padrao === null ? "" : String(p.mensal_padrao));
      setMsg("");
    } catch {
      setMsg("Sem conexão. Tente de novo em instantes.");
    }
  }, [adminFetch]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  async function enviar(corpo: object, chave: string): Promise<boolean> {
    setOcupado(chave);
    setAviso("");
    try {
      const r = await adminFetch("/api/admin/creditos", { method: "POST", body: JSON.stringify({ ...corpo, quem }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setAviso(d.erro ?? "Não deu certo agora. Tente de novo.");
        return false;
      }
      return true;
    } catch {
      setAviso("Sem conexão. Tente de novo em instantes.");
      return false;
    } finally {
      setOcupado(null);
    }
  }

  function abrir(c: Conta, modo: "extra" | "editar") {
    setAberta(aberta?.id === c.workspace_id && aberta.modo === modo ? null : { id: c.workspace_id, modo });
    setCampos({ extra: "", motivo: "", saldo: String(c.saldo), mensal: String(c.mensal) });
    setAviso("");
  }

  async function confirmar(c: Conta, e: React.FormEvent) {
    e.preventDefault();
    if (!aberta) return;
    if (aberta.modo === "extra") {
      const n = inteiro(campos.extra);
      if (!n || n < 1 || !campos.motivo.trim()) {
        setAviso("Diga quantos créditos (a partir de 1) e o motivo.");
        return;
      }
      if (!(await enviar({ acao: "extra", workspace_id: c.workspace_id, creditos: n, motivo: campos.motivo.trim() }, c.workspace_id))) return;
      setAviso(`${n} créditos extras para ${c.email ?? "a conta"}.`);
    } else {
      const saldo = inteiro(campos.saldo);
      const mensal = inteiro(campos.mensal);
      if (Number.isNaN(saldo) || Number.isNaN(mensal) || (saldo ?? 0) < 0 || (mensal ?? 0) < 0) {
        setAviso("Saldo e mensal são números inteiros, a partir de 0.");
        return;
      }
      const corpo = { acao: "ajustar", workspace_id: c.workspace_id, motivo: campos.motivo.trim() || undefined, ...(saldo !== c.saldo ? { saldo } : {}), ...(mensal !== c.mensal ? { mensal } : {}) };
      if (!("saldo" in corpo) && !("mensal" in corpo)) {
        setAberta(null);
        return;
      }
      if (!(await enviar(corpo, c.workspace_id))) return;
      setAviso(`Créditos de ${c.email ?? "a conta"} atualizados.`);
    }
    setAberta(null);
    await carregar();
  }

  async function salvarPrecos() {
    if (!painel) return;
    const mudados = painel.precos.filter((p) => precos[p.acao] !== String(p.creditos));
    for (const p of mudados) {
      const n = inteiro(precos[p.acao] ?? "");
      if (n === null || Number.isNaN(n) || n < 0) {
        setAviso(`O preço de ${p.nome} precisa ser um número inteiro, a partir de 0.`);
        return;
      }
    }
    for (const p of mudados) if (!(await enviar({ acao: "preco", acao_preco: p.acao, creditos: Number(precos[p.acao]) }, "precos"))) return;
    setAviso(mudados.length ? "Preços salvos. Valem a partir da próxima ação." : "Nada mudou nos preços.");
    await carregar();
  }

  async function salvarPadrao(e: React.FormEvent) {
    e.preventDefault();
    const n = inteiro(padrao);
    if (n === null || Number.isNaN(n) || n < 0) {
      setAviso("O mensal padrão é um número inteiro, a partir de 0.");
      return;
    }
    if (await enviar({ acao: "padrao", mensal: n }, "padrao")) {
      setAviso(`Contas novas começam com ${n} créditos por mês.`);
      await carregar();
    }
  }

  const contas = painel?.contas ?? [];
  const acabando = contas.filter((c) => c.acabando).length;

  return (
    <div className="space-y-12">
      {msg && <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">{msg}</p>}
      {aviso && (
        <p role="status" className="border border-tinta/15 bg-white px-3 py-2 text-sm">
          {aviso}
        </p>
      )}

      <section aria-labelledby="contas-titulo">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="contas-titulo" className="font-serif text-2xl">
            Contas
          </h2>
          <p className="text-sm text-tinta-2">
            {painel ? `${contas.length} contas${acabando ? `, ${acabando} acabando` : ""}` : msg ? "" : "Carregando..."}
          </p>
        </div>
        {painel && contas.length === 0 && <p className="mt-4 border-y border-tinta/10 py-6 text-tinta-2">Nenhuma conta ainda.</p>}
        {contas.length > 0 && (
          <ul className="mt-4 divide-y divide-tinta/10 border-y border-tinta/10">
            {contas.map((c) => {
              const id = `conta-${c.workspace_id}`;
              const aqui = aberta?.id === c.workspace_id ? aberta.modo : null;
              return (
                <li key={c.workspace_id} aria-labelledby={id} className="py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p id={id} className="break-all font-mono text-sm">
                        {c.email ?? "conta sem e-mail"}
                      </p>
                      <p className="text-sm text-tinta-2">
                        <span className="font-semibold text-tinta">
                          {c.saldo} de {c.mensal}
                        </span>{" "}
                        créditos · usou {c.consumo} neste mês · renova em {dia(c.renova_em)}
                        {c.acabando && <span className="ml-2 rounded-full bg-pauta/10 px-2 py-0.5 text-xs font-semibold text-pauta-escura">acabando</span>}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className={BOTAO_2} disabled={ocupado !== null} onClick={() => abrir(c, "extra")} aria-expanded={aqui === "extra"}>
                        Dar extra
                      </button>
                      <button type="button" className={BOTAO_2} disabled={ocupado !== null} onClick={() => abrir(c, "editar")} aria-expanded={aqui === "editar"}>
                        Editar
                      </button>
                    </div>
                  </div>
                  {aqui && (
                    <form onSubmit={(e) => void confirmar(c, e)} className="mt-3 grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end">
                      {aqui === "extra" ? (
                        <label className="block text-sm font-semibold">
                          Créditos extras
                          <input inputMode="numeric" value={campos.extra} onChange={(e) => setCampos({ ...campos, extra: e.target.value })} className={CAMPO} />
                        </label>
                      ) : (
                        <>
                          <label className="block text-sm font-semibold">
                            Saldo agora
                            <input inputMode="numeric" value={campos.saldo} onChange={(e) => setCampos({ ...campos, saldo: e.target.value })} className={CAMPO} />
                          </label>
                          <label className="block text-sm font-semibold">
                            Créditos por mês
                            <input inputMode="numeric" value={campos.mensal} onChange={(e) => setCampos({ ...campos, mensal: e.target.value })} className={CAMPO} />
                          </label>
                        </>
                      )}
                      <label className={`block text-sm font-semibold ${aqui === "extra" ? "sm:col-span-2" : ""}`}>
                        Motivo{aqui === "editar" ? " (opcional)" : ""}
                        <input value={campos.motivo} maxLength={300} onChange={(e) => setCampos({ ...campos, motivo: e.target.value })} className={CAMPO} />
                      </label>
                      <button type="submit" className={BOTAO} disabled={ocupado !== null}>
                        {ocupado === c.workspace_id ? "Salvando..." : aqui === "extra" ? (inteiro(campos.extra) ? `Dar ${inteiro(campos.extra)} créditos` : "Dar créditos") : "Confirmar"}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="precos-titulo">
        <h2 id="precos-titulo" className="font-serif text-2xl">
          Preço de cada ação
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-tinta-2">Em créditos. 1 crédito equivale a uns US$ 0,04 de custo de IA. Vale a partir da próxima ação.</p>
        {painel && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {painel.precos.map((p) => (
                <label key={p.acao} className="block text-sm font-semibold">
                  {p.nome}
                  <input inputMode="numeric" value={precos[p.acao] ?? ""} onChange={(e) => setPrecos({ ...precos, [p.acao]: e.target.value })} className={CAMPO} />
                </label>
              ))}
            </div>
            <button type="button" className={BOTAO} disabled={ocupado !== null} onClick={() => void salvarPrecos()}>
              {ocupado === "precos" ? "Salvando..." : "Salvar preços"}
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="padrao-titulo">
        <h2 id="padrao-titulo" className="font-serif text-2xl">
          Contas novas
        </h2>
        <form onSubmit={(e) => void salvarPadrao(e)} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block text-sm font-semibold sm:w-72">
            Créditos por mês para contas novas
            <input inputMode="numeric" value={padrao} onChange={(e) => setPadrao(e.target.value)} className={CAMPO} />
          </label>
          <button type="submit" className={BOTAO} disabled={ocupado !== null || !painel}>
            {ocupado === "padrao" ? "Salvando..." : "Salvar padrão"}
          </button>
        </form>
        <p className="mt-2 max-w-2xl text-sm text-tinta-2">
          Vale para quem ainda não usou o app. O convite também pode trazer um valor próprio. Todo mês, no dia do convite, o saldo volta para o valor mensal da conta.
        </p>
      </section>
    </div>
  );
}
