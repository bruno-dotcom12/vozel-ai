"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Chip } from "@/components/onboarding/ui";
import { MOTIVOS, MOTIVO_COM_TEXTO, type Motivo } from "@/lib/aprendizado/motivos";
import { LIMITE_MOTIVO_LIVRE, type EscolhaRecusa } from "@/lib/client/aprendizado";
import { BOTAO_SECUNDARIO } from "./Partes";

/** Os motivos que aparecem de cara; os outros ficam atrás de "outro motivo", com o campo de texto. */
const PRINCIPAIS: readonly Motivo[] = ["nao-soa-como-eu", "assunto-errado", "fato-errado", "visual"];

/**
 * Por que recusar: os chips de motivo na própria tela, sem janela do navegador. Pode marcar mais de um. Os quatro
 * mais comuns ficam à vista; "outro motivo" abre os demais e um campo para contar com as suas palavras. Recusar sem
 * marcar nada também vale, só ensina menos. Ao cancelar, o foco volta para o botão Recusar (`data-recusar`) de quem
 * abriu os chips.
 */
export function MotivosRecusa({
  onRecusar,
  onCancelar,
  className = "",
  solto = false,
}: {
  onRecusar: (r: EscolhaRecusa) => void;
  onCancelar: () => void;
  className?: string;
  /** Sem a caixa de fundo (na barra fixa da aba "Hoje", que já tem o seu fundo). */
  solto?: boolean;
}) {
  const titulo = useId();
  const [marcados, setMarcados] = useState<Motivo[]>([]);
  const [mais, setMais] = useState(false);
  const [livre, setLivre] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const grupo = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const outros = MOTIVOS.filter((m) => !PRINCIPAIS.includes(m.codigo) && m.codigo !== MOTIVO_COM_TEXTO);

  useEffect(() => {
    grupo.current?.querySelector("button")?.focus();
  }, []);
  useEffect(() => {
    if (mais) campo.current?.focus();
  }, [mais]);

  function alternar(m: Motivo) {
    setMarcados((l) => (l.includes(m) ? l.filter((x) => x !== m) : [...l, m]));
  }

  function cancelar() {
    const pai = raiz.current?.parentElement;
    onCancelar();
    // Os chips saem e o Recusar volta: o foco vai para ele, não se perde no fim da página.
    setTimeout(() => pai?.querySelector<HTMLElement>("[data-recusar]")?.focus(), 0);
  }

  function recusar() {
    const texto = mais ? livre.trim() : "";
    onRecusar({ motivos: texto ? [...marcados, MOTIVO_COM_TEXTO] : marcados, ...(texto ? { motivo_livre: texto } : {}) });
  }

  return (
    <div
      ref={raiz}
      role="group"
      aria-labelledby={titulo}
      className={`${solto ? "py-1" : "rounded-2xl bg-papel p-3"} ${className}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancelar();
      }}
    >
      <p id={titulo} className="text-sm font-semibold text-tinta">
        O que não funcionou?
      </p>
      <p className="mt-0.5 text-xs text-tinta-3">Marque um ou mais. Os próximos posts aprendem com isso.</p>
      <div ref={grupo} className="mt-2.5 flex flex-wrap gap-1.5">
        {MOTIVOS.filter((m) => PRINCIPAIS.includes(m.codigo)).map((m) => (
          <Chip key={m.codigo} ativo={marcados.includes(m.codigo)} onClick={() => alternar(m.codigo)}>
            {m.rotulo}
          </Chip>
        ))}
        <Chip ativo={mais} onClick={() => setMais((v) => !v)}>
          outro motivo
        </Chip>
      </div>
      {mais && (
        <>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {outros.map((m) => (
              <Chip key={m.codigo} ativo={marcados.includes(m.codigo)} onClick={() => alternar(m.codigo)}>
                {m.rotulo}
              </Chip>
            ))}
          </div>
          <label className="mt-2.5 block text-xs font-medium text-tinta-3">
            Conte em poucas palavras, se quiser
            <textarea
              ref={campo}
              rows={2}
              maxLength={LIMITE_MOTIVO_LIVRE}
              value={livre}
              onChange={(e) => setLivre(e.target.value)}
              placeholder="Ex.: esse cliente pediu para não ser citado"
              className="mt-1 w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta"
            />
          </label>
        </>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={cancelar} className={`${BOTAO_SECUNDARIO} h-11 bg-white`}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={recusar}
          className="h-11 rounded-full bg-tinta text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Recusar post
        </button>
      </div>
    </div>
  );
}
