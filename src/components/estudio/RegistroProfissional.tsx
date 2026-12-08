"use client";

import { useEffect, useState, type FormEvent } from "react";
import { carregarContextoConta, mudarContextoConta } from "@/lib/client/conta";
import { registroDoNicho } from "@/lib/conhecimento/registro";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";
const CAMPO =
  "h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * "Registro profissional", em Sobre você (Rodada 9, #registro): nos nichos que o conselho exige em anúncio (CRO, CRM,
 * OAB...), o número pedido uma vez. O motor troca por ele o [PREENCHER] de registro nas peças novas e nas antigas ao
 * reabrir a pauta. Nicho que não pede: não aparece.
 */
export function RegistroProfissional({ nicho }: { nicho: string | null | undefined }) {
  const registro = registroDoNicho(nicho);
  const [valor, setValor] = useState("");
  const [salvo, setSalvo] = useState("");
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora">("carregando");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    if (!registro) return;
    let vivo = true;
    carregarContextoConta().then(
      (c) => {
        if (!vivo) return;
        const r = c.dados?.registro_profissional ?? "";
        setValor(r);
        setSalvo(r);
        setFase("pronta");
        // Veio do "Preencher agora" de uma peça ou de um link (#registro): rola até aqui e põe o foco no campo.
        if (window.location.hash === "#registro") requestAnimationFrame(() => document.getElementById("registro")?.scrollIntoView?.({ block: "start" }));
      },
      () => vivo && setFase("fora"),
    );
    return () => {
      vivo = false;
    };
    // O nicho decide se o bloco existe; a leitura é uma vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!registro]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const r = valor.trim().slice(0, 60);
    if (salvando || r === salvo) return;
    setSalvando(true);
    setAviso(null);
    try {
      await mudarContextoConta({ registro_profissional: r || undefined });
      setSalvo(r);
      setAviso({ tipo: "ok", texto: r ? "Pronto. Ao reabrir a pauta, os posts que pediam o registro já saem com ele." : "Registro apagado." });
    } catch {
      setAviso({ tipo: "erro", texto: "Não deu para salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (!registro || fase === "fora") return null;

  return (
    <section id="registro" aria-labelledby="titulo-registro" className="mt-14 scroll-mt-24">
      <h3 id="titulo-registro" className={TITULO}>
        Registro profissional
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        O seu conselho pede o registro nos posts. Escreva uma vez: ele entra sozinho em cada post que precisar.
      </p>
      {fase === "carregando" ? (
        <div className="mt-5 h-14 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando o registro" />
      ) : (
        <form onSubmit={salvar} className="mt-4 flex max-w-md flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-medium text-tinta-2">
            {registro.rotulo}
            <input value={valor} onChange={(e) => setValor(e.target.value)} maxLength={60} placeholder={registro.exemplo} autoComplete="off" className={`${CAMPO} mt-1`} />
          </label>
          <button
            type="submit"
            disabled={salvando || valor.trim() === salvo}
            aria-busy={salvando}
            className="tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30"
          >
            {salvando ? "Salvando…" : "Salvar"}
          </button>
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
