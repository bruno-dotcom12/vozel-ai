"use client";

import { useId, useState } from "react";
import { hexSchema } from "@/lib/contexto/contrato";

const BOTAO_SIM =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-tinta px-6 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const BOTAO_TROCAR =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 px-6 text-sm font-semibold text-tinta transition hover:border-tinta/40 hover:bg-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** "0055aa", "#0055AA" ou "#05a" não: só as 6 letras. Devolve a cor com "#" ou null. */
export function hexValido(texto: string): string | null {
  const t = texto.trim();
  const comHash = t.startsWith("#") ? t : `#${t}`;
  return hexSchema.safeParse(comHash).success ? comHash : null;
}

/**
 * Cor estimada (palpite do site ou da logo): mostra a amostra e pergunta se é essa. Enquanto a pessoa não responde, a
 * cor vale para os posts, só que provisória.
 */
export function CartaoDaCor({
  paleta,
  de,
  aberto,
  onSim,
  onTrocar,
}: {
  paleta: { primaria: string; secundaria: string; destaque: string };
  de: "logo" | "site";
  aberto: boolean;
  onSim: () => void;
  onTrocar: () => void;
}) {
  return (
    <div className="rounded-2xl bg-papel px-4 py-4">
      <p className="text-sm font-semibold text-tinta">É essa a cor da sua marca?</p>
      <p className="mt-0.5 text-sm text-tinta-3">
        {de === "logo" ? "Tiramos da sua logo." : "Tiramos do seu site."} Enquanto você não confirma, usamos essa cor e marcamos como provisória.
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span aria-hidden="true" className="h-14 w-14 shrink-0 rounded-2xl shadow-[0_0_0_1px_rgba(22,19,15,.12)]" style={{ background: paleta.primaria }} />
        <span aria-hidden="true" className="flex">
          {[paleta.secundaria, paleta.destaque].map((c, i) => (
            <span key={i} className="-ml-1.5 h-7 w-7 rounded-full border-2 border-papel shadow-[0_0_0_1px_rgba(22,19,15,.08)] first:ml-0" style={{ background: c }} />
          ))}
        </span>
        <span className="font-mono text-xs uppercase tabular-nums text-tinta-2">{paleta.primaria}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
        <button type="button" onClick={onSim} className={BOTAO_SIM}>
          Sim
        </button>
        <button type="button" aria-expanded={aberto} onClick={onTrocar} className={BOTAO_TROCAR}>
          {aberto ? "Fechar" : "Trocar"}
        </button>
      </div>
    </div>
  );
}

/** Digitar a cor principal à mão (as 6 letras, com ou sem #). */
export function CampoHex({ onUsar }: { onUsar: (hex: string) => void }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const usar = () => {
    const hex = hexValido(texto);
    if (!hex) return setErro("Use uma cor hexadecimal, como #0055AA.");
    setErro("");
    onUsar(hex.toLowerCase());
    setTexto("");
  };
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-tinta-2">
        Cor da marca em hexadecimal
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id={id}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), usar())}
          placeholder="#0055AA"
          maxLength={7}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          aria-invalid={!!erro}
          className="min-h-11 w-32 rounded-xl border border-tinta/20 bg-white px-3 font-mono text-base uppercase"
        />
        <button type="button" onClick={usar} className={BOTAO_TROCAR}>
          Usar esta cor
        </button>
      </div>
      {erro && (
        <p role="alert" className="mt-1.5 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </div>
  );
}
