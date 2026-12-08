"use client";

import { useEffect, useState, type FormEvent } from "react";
import { lerFicha, salvarFicha } from "@/lib/client/ficha";
import type { FichaFounder } from "@/lib/memoria/ficha";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";
const CAMPO =
  "h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const LIMITE_ORIGEM = 600;

type Campos = { nome: string; ano: string; origem: string };
const daFicha = (f: FichaFounder | null): Campos => ({ nome: f?.nome ?? "", ano: f?.ano_inicio ? String(f.ano_inicio) : "", origem: f?.origem ?? "" });
const iguais = (a: Campos, b: Campos) => a.nome.trim() === b.nome.trim() && a.ano.trim() === b.ano.trim() && a.origem.trim() === b.origem.trim();

/** Ano vazio vale (apaga); fora de 1900 até o ano de hoje, não. */
function anoValido(ano: string): number | null | false {
  const t = ano.trim();
  if (!t) return null;
  const n = Number(t);
  return /^\d{4}$/.test(t) && n >= 1900 && n <= new Date().getFullYear() ? n : false;
}

/**
 * "Sua história", em Sobre você (Rodada 10, #ficha): a ficha fixa do founder (nome, ano em que começou e como
 * começou). Os posts contam a origem sempre desta versão. O motor preenche o que estiver vazio a partir do que o
 * founder contou; depois que ele salva aqui, o motor não muda mais. Sem conta (rota ausente), não aparece.
 */
export function SuaHistoria() {
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora">("carregando");
  const [campos, setCampos] = useState<Campos>({ nome: "", ano: "", origem: "" });
  const [salvos, setSalvos] = useState<Campos>({ nome: "", ano: "", origem: "" });
  const [daMemoria, setDaMemoria] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    lerFicha().then(
      (f) => {
        if (!vivo) return;
        setCampos(daFicha(f));
        setSalvos(daFicha(f));
        setDaMemoria(f?.fonte === "memoria" && !!(f.nome || f.ano_inicio || f.origem));
        setFase("pronta");
        // Veio do "Preencher agora" de uma peça ou de um link (#ficha): rola até aqui.
        if (window.location.hash === "#ficha") requestAnimationFrame(() => document.getElementById("ficha")?.scrollIntoView?.({ block: "start" }));
      },
      () => vivo && setFase("fora"),
    );
    return () => {
      vivo = false;
    };
  }, []);

  const mudar = (campo: keyof Campos) => (e: { target: { value: string } }) => {
    setCampos((c) => ({ ...c, [campo]: e.target.value }));
    setAviso(null);
  };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando || iguais(campos, salvos)) return;
    const ano = anoValido(campos.ano);
    if (ano === false) {
      setAviso({ tipo: "erro", texto: "O ano vai de 1900 até hoje." });
      return;
    }
    setSalvando(true);
    setAviso(null);
    try {
      const f = await salvarFicha({ nome: campos.nome.trim(), ano_inicio: ano, origem: campos.origem.trim() });
      setCampos(daFicha(f));
      setSalvos(daFicha(f));
      setDaMemoria(false);
      setAviso({ tipo: "ok", texto: "Pronto. Os próximos posts contam a sua história assim." });
    } catch {
      setAviso({ tipo: "erro", texto: "Não deu para salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (fase === "fora") return null;

  return (
    <section id="ficha" aria-labelledby="titulo-ficha" className="mt-14 scroll-mt-24">
      <h3 id="titulo-ficha" className={TITULO}>
        Sua história
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        Os posts contam o seu começo sempre do mesmo jeito: com este nome, este ano e esta história.
      </p>
      {fase === "carregando" ? (
        <div className="mt-5 h-40 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando a sua história" />
      ) : (
        <form onSubmit={salvar} className="mt-5 max-w-xl rounded-3xl border border-tinta/10 bg-white p-5 sm:p-6">
          {daMemoria && <p className="mb-4 text-sm leading-relaxed text-tinta-2">Tiramos do que você contou. Confira e ajuste se precisar.</p>}
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <label className="min-w-0 text-sm font-medium text-tinta-2">
              Seu nome
              <input value={campos.nome} onChange={mudar("nome")} maxLength={120} autoComplete="name" className={`${CAMPO} mt-1`} />
            </label>
            <label className="min-w-0 text-sm font-medium text-tinta-2">
              Ano em que começou
              <input value={campos.ano} onChange={mudar("ano")} inputMode="numeric" maxLength={4} placeholder="2019" autoComplete="off" className={`${CAMPO} mt-1 tabular-nums`} />
            </label>
          </div>
          <label className="mt-4 block text-sm font-medium text-tinta-2">
            Como começou
            <textarea
              value={campos.origem}
              onChange={mudar("origem")}
              maxLength={LIMITE_ORIGEM}
              rows={4}
              placeholder="Abri a oficina com o meu pai, numa garagem emprestada."
              className="mt-1 block w-full resize-y rounded-3xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            />
          </label>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs tabular-nums text-tinta-3" aria-live="polite">{`${campos.origem.length} de ${LIMITE_ORIGEM}`}</span>
            <button
              type="submit"
              disabled={salvando || iguais(campos, salvos)}
              aria-busy={salvando}
              className="tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30"
            >
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </form>
      )}
      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
