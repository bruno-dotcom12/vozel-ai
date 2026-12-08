"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAdmin } from "@/components/admin/useAdmin";

type Convite = { email: string; convidado_por: string; convidado_em: string; revogado_em: string | null; tem_conta: boolean };
type ContaSemConvite = { user_id: string; email: string; criado_em: string; ultimo_acesso: string | null; confirmado: boolean };
type Dados = { convites: Convite[]; semConvite: ContaSemConvite[]; ativos: number; mensal_padrao?: number | null };

const BOTAO =
  "tocavel inline-flex min-h-12 items-center justify-center rounded-full bg-pauta-escura px-6 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_2 =
  "tocavel inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-4 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";

const quando = (iso: string | null) => {
  if (!iso) return "nunca";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

export function ConvitesAdmin() {
  const { adminFetch } = useAdmin();
  const [dados, setDados] = useState<Dados | null>(null);
  const [msg, setMsg] = useState("");
  const [aviso, setAviso] = useState("");
  const [texto, setTexto] = useState("");
  // Rodada 11: créditos por mês dos convidados (vazio: o padrão de /admin/creditos).
  const [creditos, setCreditos] = useState("");
  // Sempre começa em Bruno: guardar o último nome no navegador trazia o de quem testou antes (auditoria da noite, P3).
  const [quem, setQuem] = useState("Bruno");
  const [ocupado, setOcupado] = useState<string | null>(null);
  // Revogar pede confirmação na própria linha: a janela do navegador (window.confirm) travou o portal na auditoria.
  const [revogando, setRevogando] = useState<string | null>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (revogando) cancelarRef.current?.focus();
  }, [revogando]);

  const carregar = useCallback(async () => {
    try {
      const r = await adminFetch("/api/admin/convites");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMsg(d.erro ?? "Não deu para carregar agora.");
        return;
      }
      setDados(d as Dados);
      setMsg("");
    } catch {
      setMsg("Sem conexão. Tente de novo em instantes.");
    }
  }, [adminFetch]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  async function enviar(corpo: object, chave: string): Promise<Record<string, unknown> | null> {
    setOcupado(chave);
    setAviso("");
    try {
      const r = await adminFetch("/api/admin/convites", { method: "POST", body: JSON.stringify({ ...corpo, quem: quem.trim() || "Bruno" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setAviso(d.erro ?? "Não deu certo agora. Tente de novo.");
        return null;
      }
      await carregar();
      return d;
    } catch {
      setAviso("Sem conexão. Tente de novo em instantes.");
      return null;
    } finally {
      setOcupado(null);
    }
  }

  async function convidarColados(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    const mensal = creditos.trim() === "" ? null : Number(creditos);
    if (mensal !== null && (!Number.isInteger(mensal) || mensal < 0)) {
      setAviso("Créditos por mês: um número inteiro, a partir de 0, ou vazio para o padrão.");
      return;
    }
    const d = await enviar({ acao: "convidar", texto, ...(mensal !== null ? { creditos_mensais: mensal } : {}) }, "colar");
    if (!d) return;
    const invalidos = (d.invalidos as string[] | undefined) ?? [];
    const novos = Number(d.novos ?? 0);
    const recebidos = Number(d.recebidos ?? 0);
    const jaEstavam = recebidos - novos;
    setAviso(
      [
        novos === 1 ? "1 convite novo." : `${novos} convites novos.`,
        jaEstavam > 0 ? `${jaEstavam} já estava${jaEstavam > 1 ? "m" : ""} convidado${jaEstavam > 1 ? "s" : ""}.` : "",
        invalidos.length ? `Ficaram de fora (não parecem e-mail): ${invalidos.join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
    setTexto(invalidos.join("\n"));
  }

  const convites = dados?.convites ?? [];
  const semConvite = dados?.semConvite ?? [];

  return (
    <div className="space-y-12">
      {msg && <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">{msg}</p>}

      <section aria-labelledby="convidar-titulo">
        <h2 id="convidar-titulo" className="font-serif text-2xl">
          Convidar
        </h2>
        <form onSubmit={convidarColados} className="mt-4 space-y-4">
          <label htmlFor="convites-emails" className="block text-sm font-semibold">
            E-mails, um por linha
          </label>
          <textarea
            id="convites-emails"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={6}
            placeholder={"ana@empresa.com.br\njoao@outra.com"}
            className="w-full rounded-2xl border border-tinta/25 bg-white p-4 font-mono text-base outline-none focus:border-pauta"
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="sm:w-56">
              <label htmlFor="convites-quem" className="block text-sm font-semibold">
                Quem está convidando
              </label>
              <input
                id="convites-quem"
                value={quem}
                maxLength={60}
                onChange={(e) => setQuem(e.target.value)}
                className="mt-2 h-12 w-full rounded-full border border-tinta/25 bg-white px-4 text-base outline-none focus:border-pauta"
              />
            </div>
            <div className="sm:w-48">
              <label htmlFor="convites-creditos" className="block text-sm font-semibold">
                Créditos por mês
              </label>
              <input
                id="convites-creditos"
                inputMode="numeric"
                value={creditos}
                onChange={(e) => setCreditos(e.target.value)}
                placeholder={dados?.mensal_padrao != null ? `padrão: ${dados.mensal_padrao}` : "padrão"}
                className="mt-2 h-12 w-full rounded-full border border-tinta/25 bg-white px-4 text-base outline-none focus:border-pauta"
              />
            </div>
            <button type="submit" disabled={ocupado !== null || !texto.trim()} className={BOTAO}>
              {ocupado === "colar" ? "Convidando..." : "Convidar"}
            </button>
          </div>
        </form>
        {aviso && (
          <p role="status" className="mt-4 border border-tinta/15 bg-white px-3 py-2 text-sm">
            {aviso}
          </p>
        )}
      </section>

      <section aria-labelledby="lista-titulo">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="lista-titulo" className="font-serif text-2xl">
            Convidados
          </h2>
          <p className="text-sm text-tinta-2">{dados ? `${dados.ativos} ativos` : msg ? "" : "Carregando..."}</p>
        </div>
        {dados && convites.length === 0 && <p className="mt-4 border-y border-tinta/10 py-6 text-tinta-2">Ninguém foi convidado ainda.</p>}
        {convites.length > 0 && (
          <ul className="mt-4 divide-y divide-tinta/10 border-y border-tinta/10">
            {convites.map((c) => (
              <li key={c.email} className="flex flex-col gap-2 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className={`break-all font-mono text-sm ${c.revogado_em ? "text-tinta-3 line-through" : ""}`}>{c.email}</p>
                  <p className="text-sm text-tinta-3">
                    {c.revogado_em ? `Revogado em ${quando(c.revogado_em)}` : `Convidado por ${c.convidado_por} em ${quando(c.convidado_em)}`}
                    {c.tem_conta ? " · já tem conta" : " · ainda sem conta"}
                  </p>
                </div>
                {c.revogado_em ? (
                  <button
                    type="button"
                    disabled={ocupado !== null}
                    onClick={() => void enviar({ acao: "convidar", texto: c.email }, c.email)}
                    className={BOTAO_2}
                  >
                    {ocupado === c.email ? "Convidando..." : "Convidar de novo"}
                  </button>
                ) : revogando === c.email ? (
                  <div role="group" aria-label={`Revogar o convite de ${c.email}`} className="w-full rounded-2xl border border-pauta/30 bg-pauta/5 p-3 sm:w-auto sm:max-w-sm">
                    <p className="text-sm text-tinta">Revogar o convite de {c.email}? A pessoa perde o acesso ao app na próxima vez que abrir.</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRevogando(null);
                          void enviar({ acao: "revogar", email: c.email }, c.email);
                        }}
                        className={`${BOTAO_2} border-pauta-escura text-pauta-escura`}
                      >
                        Sim, revogar
                      </button>
                      <button ref={cancelarRef} type="button" onClick={() => setRevogando(null)} className={BOTAO_2}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" disabled={ocupado !== null} onClick={() => setRevogando(c.email)} className={BOTAO_2}>
                    {ocupado === c.email ? "Revogando..." : "Revogar"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sem-convite-titulo">
        <h2 id="sem-convite-titulo" className="font-serif text-2xl">
          Contas sem convite
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-tinta-2">
          Quem já criou conta antes do convite (ou teve o convite revogado). Sem convite, a pessoa não abre o app.
        </p>
        {dados && semConvite.length === 0 && <p className="mt-4 border-y border-tinta/10 py-6 text-tinta-2">Todas as contas têm convite.</p>}
        {semConvite.length > 0 && (
          <ul className="mt-4 divide-y divide-tinta/10 border-y border-tinta/10">
            {semConvite.map((c) => (
              <li key={c.user_id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="break-all font-mono text-sm">{c.email}</p>
                  <p className="text-sm text-tinta-3">
                    Conta criada em {quando(c.criado_em)} · último acesso {quando(c.ultimo_acesso)}
                    {c.confirmado ? "" : " · e-mail não confirmado"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={ocupado !== null}
                  onClick={() => void enviar({ acao: "convidar", texto: c.email }, c.user_id)}
                  className={BOTAO_2}
                >
                  {ocupado === c.user_id ? "Convidando..." : "Convidar"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
