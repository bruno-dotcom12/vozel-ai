"use client";

import { useRef, useState } from "react";
import type { RedeArroba } from "@/lib/client/onboarding";
import { CampoArroba } from "./ui";

export interface Redes {
  empresa: { valor: string; rede: RedeArroba };
  facebook: string;
  quantidade: number;
  paletaInstagram: string[];
}

const QUANTIDADES = [3, 6, 9, 12];

/** Bloco da tela 2 com os @ da empresa e do founder e as opções extras (quantidade, Facebook, print do Instagram). */
export function AjustesRedes({
  redes,
  onChange,
  founder,
  onFounder,
  titulo,
  banca = null,
  soExtras = false,
}: {
  redes: Redes;
  onChange: (r: Redes) => void;
  founder: { valor: string; rede: RedeArroba };
  onFounder: (f: { valor: string; rede: RedeArroba }) => void;
  titulo: string;
  /**
   * Demo de jurado: sem as opções extras (ninguém vai escrever nada). Com `founder`, mostra nome e cargo
   * embaixo do @; sem ele (vínculo não público), o campo do founder nem aparece.
   */
  banca?: { founder: string | null } | null;
  /** Conta ligada: os @ ficam no bloco "Para quem é o post"; aqui só quantidade, Facebook e print, já abertos. */
  soExtras?: boolean;
}) {
  const [abrirMais, setAbrirMais] = useState(false);

  if (soExtras) {
    return (
      <fieldset>
        <legend className={titulo}>Quantidade e extras</legend>
        <div className="grid gap-4">
          <CampoQuantidade valor={redes.quantidade} onChange={(quantidade) => onChange({ ...redes, quantidade })} />
          <CampoFacebook valor={redes.facebook} onChange={(facebook) => onChange({ ...redes, facebook })} />
          <CampoPrint paleta={redes.paletaInstagram} onPaleta={(paletaInstagram) => onChange({ ...redes, paletaInstagram })} />
        </div>
      </fieldset>
    );
  }

  return (
    <fieldset>
      <legend className={titulo}>Suas redes</legend>
      <p className="mt-1 text-sm text-tinta-3">Quanto mais @ você colocar, mais a pauta se parece com você.</p>
      <div className={`mt-3 grid gap-3 ${banca && !banca.founder ? "" : "sm:grid-cols-2"}`}>
        <CampoArroba
          id="ajuste-empresa"
          rotulo="@ da empresa"
          valor={redes.empresa.valor}
          rede={redes.empresa.rede}
          onChange={(valor, rede) => onChange({ ...redes, empresa: { valor, rede } })}
        />
        {(!banca || banca.founder) && (
          <CampoArroba
            id="ajuste-founder"
            rotulo="Seu @"
            valor={founder.valor}
            rede={founder.rede}
            onChange={(valor, rede) => onFounder({ valor, rede })}
            placeholder="@voce ou link do perfil"
            detalhe={banca?.founder}
          />
        )}
      </div>

      {!banca && (
        <button
          type="button"
          onClick={() => setAbrirMais((v) => !v)}
          aria-expanded={abrirMais}
          className="mt-4 text-sm text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta"
        >
          {abrirMais ? "Menos opções" : "Mais opções (quantidade, Facebook, print do Instagram)"}
        </button>
      )}

      {abrirMais && !banca && (
        <div className="mt-4 grid gap-4 border-t border-tinta/10 pt-4">
          <CampoQuantidade valor={redes.quantidade} onChange={(quantidade) => onChange({ ...redes, quantidade })} />
          <CampoFacebook valor={redes.facebook} onChange={(facebook) => onChange({ ...redes, facebook })} />
          <CampoPrint paleta={redes.paletaInstagram} onPaleta={(paletaInstagram) => onChange({ ...redes, paletaInstagram })} />
        </div>
      )}
    </fieldset>
  );
}

function CampoFacebook({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-sm text-tinta-2">Facebook da empresa</span>
      <input
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder="facebook.com/..."
        autoCapitalize="none"
        spellCheck={false}
        className="mt-1 h-11 w-full rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors focus:border-tinta focus-visible:outline-none"
      />
    </label>
  );
}

/** Tira as cores de um print do grid do Instagram, no navegador. Falhou, volta vazio. */
async function paletaDoPrint(arquivo: File): Promise<string[]> {
  const url = URL.createObjectURL(arquivo);
  try {
    const { Vibrant } = await import("node-vibrant/browser");
    const p = await Vibrant.from(url).getPalette();
    return [p.Vibrant, p.DarkVibrant, p.Muted, p.LightVibrant, p.DarkMuted]
      .filter((s): s is NonNullable<typeof s> => !!s)
      .sort((a, b) => b.population - a.population)
      .map((s) => s.hex.toLowerCase())
      .slice(0, 5);
  } catch {
    return [];
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Botão do print do grid do Instagram. A imagem não sai do navegador; só as cores seguem. */
export function CampoPrint({ paleta, onPaleta }: { paleta: string[]; onPaleta: (cores: string[]) => void }) {
  const [lendo, setLendo] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);

  async function ler(arquivo: File) {
    setLendo(true);
    onPaleta(await paletaDoPrint(arquivo));
    setLendo(false);
  }

  return (
    <div>
      <input
        ref={inputArquivo}
        type="file"
        accept="image/*"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => e.target.files?.[0] && ler(e.target.files[0])}
      />
      <button
        type="button"
        onClick={() => inputArquivo.current?.click()}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-left text-sm transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        <span className="text-tinta-2">
          <span className="font-medium text-tinta">Captura do seu perfil no Instagram (opcional).</span> As cores são lidas no seu navegador, a imagem não sai
          daqui.
        </span>
        <span className="flex shrink-0 gap-1">
          {lendo ? (
            <span className="animate-pisca">lendo</span>
          ) : paleta.length ? (
            paleta.map((c) => <span key={c} className="h-6 w-6 rounded-full border border-tinta/20" style={{ background: c }} />)
          ) : (
            <span className="underline underline-offset-4">escolher</span>
          )}
        </span>
      </button>
    </div>
  );
}

/** Quantos posts sair na pauta. */
export function CampoQuantidade({ valor, onChange }: { valor: number; onChange: (q: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label="Quantidade de posts">
      <span className="mr-1.5 text-tinta-2">Posts</span>
      {QUANTIDADES.map((q) => (
        <button
          type="button"
          key={q}
          onClick={() => onChange(q)}
          aria-pressed={valor === q}
          className={`tocavel h-11 w-11 rounded-full border tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${valor === q ? "border-tinta bg-tinta text-papel" : "border-tinta/20 hover:border-tinta"}`}
        >
          {q}
        </button>
      ))}
    </div>
  );
}
