"use client";

import { useEffect, useState } from "react";
import { carregarContextoConta, pedirConta } from "@/lib/client/conta";
import { mensagemDeResultados } from "@/lib/client/resultados";

const semWww = (d: string) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];

/**
 * Em Sobre você, quando a pauta aberta é de um site diferente da empresa da conta (uma análise avulsa, feita por
 * "Outro site"): diz qual é a empresa da conta e deixa trocar para esta, com confirmação. Trocar não apaga o que o
 * founder contou sobre si; os posts passam a usar o que o vozel.ai sabe desta empresa. Mesma empresa (ou conta sem
 * empresa confirmada): não aparece.
 */
export function MinhaEmpresa({ pauta }: { pauta: { analiseId: string; dominio: string; nome: string } }) {
  const [empresaConta, setEmpresaConta] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const [feito, setFeito] = useState(false);
  const [erro, setErro] = useState("");
  const dominio = semWww(pauta.dominio);

  useEffect(() => {
    let vivo = true;
    carregarContextoConta().then(
      (c) => vivo && setEmpresaConta(c.dados?.contexto_empresa?.empresa ? semWww(c.dados.contexto_empresa.empresa) : null),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);

  async function trocar() {
    setTrocando(true);
    setErro("");
    try {
      await pedirConta<{ ok: true; empresa: string }>("/api/conta/marca", { method: "POST", body: JSON.stringify({ analise_id: pauta.analiseId }) });
      setFeito(true);
      setConfirmando(false);
      setEmpresaConta(dominio);
    } catch (e) {
      setErro(mensagemDeResultados(e, "trocar a empresa"));
    } finally {
      setTrocando(false);
    }
  }

  if (feito)
    return (
      <p role="status" className="mt-6 rounded-2xl bg-aprovado/10 px-4 py-3 text-sm text-tinta">
        Pronto: a sua empresa agora é <strong>{pauta.nome}</strong>. As próximas pautas usam o que o vozel.ai sabe dela.
      </p>
    );
  if (!empresaConta || empresaConta === dominio) return null;

  return (
    <section aria-labelledby="titulo-minha-empresa" className="mt-6 rounded-3xl border border-tinta/10 bg-white px-5 py-4 sm:px-6">
      <h3 id="titulo-minha-empresa" className="text-sm font-semibold text-tinta">
        Esta pauta é uma análise avulsa
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-tinta-2">
        Ela é de <strong className="font-semibold text-tinta">{dominio}</strong>, e a sua empresa na conta é <strong className="font-semibold text-tinta">{empresaConta}</strong>. O que
        está aqui em Sobre você é seu e vale para as duas.
      </p>
      {confirmando ? (
        <div className="mt-3 rounded-2xl bg-papel-2 px-4 py-3">
          <p className="text-sm leading-relaxed text-tinta">
            Trocar a sua empresa para {pauta.nome}? O que você contou sobre você e o seu jeito de postar continuam. Os fatos de {empresaConta} não vão junto: os posts passam a
            usar o que o vozel.ai sabe de {pauta.nome}.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => void trocar()}
              disabled={trocando}
              className="tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-wait disabled:opacity-70"
            >
              {trocando ? "Trocando…" : `Trocar para ${pauta.nome}`}
            </button>
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              disabled={trocando}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmando(true)}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Esta é a minha empresa
        </button>
      )}
      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </section>
  );
}
