"use client";

import Link from "next/link";
import { useState } from "react";
import type { PerfilAlvo, RedeArroba } from "@/lib/client/onboarding";
import { urlDoApp } from "@/lib/client/parametros";
import { usuarioDoInstagram } from "@/lib/brand/instagram-url";

export interface DadosFormulario {
  url: string;
  instagram: string;
  linkedin: string;
  x: string;
  facebook: string;
  quantidade: number;
  paletaInstagram: string[];
  /** Tela 1: para quem é o conteúdo. Sem valor, a tela 2 assume "a empresa". */
  perfil?: PerfilAlvo;
  /** @ ou link do founder, com a rede detectada ou escolhida. */
  founder?: string;
  redeFounder?: RedeArroba;
  /** Caminho sem site: a marca é montada com o que a pessoa conta na tela da empresa. */
  semSite?: boolean;
  /** Demo de jurado (src/lib/banca): onboarding já respondido e posts pré-gerados, sem ler site nem chamar IA. */
  banca?: string;
}

/**
 * Tela 1 do onboarding: só o site. Redes, quem assina e o resto ficam na tela seguinte, já com o site lido.
 * `centrado` é para o topo da landing, que é centrado a partir do sm: rótulo e erro seguem o campo (à esquerda),
 * a linha do "Não tenho site" fica no meio. No celular tudo continua alinhado à esquerda.
 */
export function Formulario({
  onEnviar,
  ocupado,
  centrado = false,
  urlInicial = "",
  chamativo = false,
  soSite = false,
}: {
  onEnviar: (d: DadosFormulario) => void;
  ocupado: boolean;
  centrado?: boolean;
  /** Site já preenchido (demo dos jurados). */
  urlInicial?: string;
  /** Botão com um brilho que pulsa, para a ação principal não passar despercebida. */
  chamativo?: boolean;
  /** Só o campo do site e o botão (demo dos jurados): sem rótulo à vista e sem o "Não tenho site". */
  soSite?: boolean;
}) {
  const [d, setD] = useState<DadosFormulario>({ url: urlInicial, instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] });
  const [erroUrl, setErroUrl] = useState("");

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const u = d.url.trim();
    // Sem site, o perfil do Instagram entra no lugar: link ou @ viram instagram.com/usuario e já preenchem o @ da empresa.
    const ig = usuarioDoInstagram(u);
    if (ig) {
      setErroUrl("");
      onEnviar({ ...d, url: `instagram.com/${ig}`, instagram: d.instagram || `@${ig}` });
      return;
    }
    if (!/\.[a-z]{2,}/i.test(u)) {
      setErroUrl("Coloque o endereço do site ou o @ do Instagram, por exemplo suaempresa.com.br ou @suaempresa.");
      return;
    }
    setErroUrl("");
    onEnviar({ ...d, url: u });
  }

  return (
    <form onSubmit={enviar} className={`w-full ${centrado ? "sm:text-left" : ""}`}>
      <label htmlFor="url" className={soSite ? "sr-only" : "text-sm font-medium text-tinta-2"}>
        Site ou Instagram da empresa
      </label>
      <div className={`flex flex-col gap-3 sm:flex-row ${soSite ? "" : "mt-2"}`}>
        <input
          id="url"
          inputMode="text"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="suaempresa.com.br ou @suaempresa"
          value={d.url}
          onChange={(e) => setD({ ...d, url: e.target.value })}
          aria-invalid={!!erroUrl}
          aria-describedby={erroUrl ? "url-erro" : undefined}
          className="h-14 w-full min-w-0 rounded-full border border-tinta/25 bg-white px-6 text-lg sm:flex-1 text-tinta outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus:shadow-[inset_0_0_0_1px_var(--color-tinta)] focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={ocupado}
          className={`tocavel h-14 shrink-0 rounded-full bg-pauta-escura px-7 text-lg font-semibold text-white transition-colors hover:bg-pauta-funda disabled:opacity-60 ${
            chamativo && !ocupado ? "motion-safe:animate-chamar shadow-[0_0_0_6px_color-mix(in_srgb,var(--color-pauta)_18%,transparent)]" : ""
          }`}
        >
          {ocupado ? "Abrindo..." : usuarioDoInstagram(d.url) ? "Ler meu Instagram" : "Ler meu site"}
        </button>
      </div>
      {erroUrl && (
        <p id="url-erro" className="mt-2 text-sm text-pauta-escura">
          {erroUrl}
        </p>
      )}
      <div className={`mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 ${centrado ? "sm:justify-center" : ""} ${soSite ? "hidden" : ""}`}>
        <Link
          href={urlDoApp({ url: "", semSite: true })}
          className="tocavel inline-flex h-11 items-center rounded-full border border-tinta/25 bg-white px-5 text-base font-medium text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Não tenho site
        </Link>
        <span className="text-sm text-tinta-3">Só tem Instagram? Cole o @ no campo acima. Nem isso? Conte sobre a empresa.</span>
      </div>
    </form>
  );
}
