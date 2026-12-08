"use client";

import { createPortal } from "react-dom";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { comLacunas } from "./Partes";
import { cenasParaMostrar } from "./roteiro-exibicao";
import { focoEmControle, useFocoPreso } from "./tela-cheia";

type Roteiro = Pick<RoteiroVideo, "titulo" | "gancho" | "cenas" | "chamada_final" | "gancho_tela">;

/** O roteiro em texto limpo para colar no bloco de notas do celular: uma fala por parágrafo, na ordem de gravar. */
export function textoDoRoteiro(r: Roteiro): string {
  // O gancho vai uma vez: a cena 1 que o repete sai e as cenas contam a partir da seguinte.
  // O texto escrito no vídeo e a instrução de gravação vão separados, cada um com o seu nome.
  const { cenas, telaDoGancho, comoGravarDoGancho } = cenasParaMostrar(r);
  const extras = (tela?: string, como?: string) => [tela?.trim() ? `(Escrito no vídeo: ${tela.trim()})` : "", como?.trim() ? `(Como gravar: ${como.trim()})` : ""];
  const partes = [r.titulo.trim(), [`PRIMEIROS 3 SEGUNDOS`, r.gancho.trim(), ...extras(telaDoGancho, comoGravarDoGancho)].filter(Boolean).join("\n")];
  cenas.forEach((c, k) => {
    if (!c.fala.trim() && !c.tela?.trim() && !c.como_gravar?.trim()) return;
    partes.push([`CENA ${k + 1}`, c.fala.trim(), ...extras(c.tela, c.como_gravar)].filter(Boolean).join("\n"));
  });
  if (r.chamada_final?.trim()) partes.push(`PARA FECHAR\n${r.chamada_final.trim()}`);
  return partes.join("\n\n");
}

const TAMANHOS = ["text-[1.6rem] sm:text-[2rem]", "text-[2rem] sm:text-[2.5rem]", "text-[2.5rem] sm:text-[3.1rem]"] as const;
const BOTAO =
  "inline-flex h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-limao disabled:opacity-40";

/**
 * O roteiro para ensaiar e gravar: tela cheia escura, letra grande, uma parte por vez (gancho, cenas, fechamento),
 * sem câmera. A tela fica acesa enquanto está aberta (Wake Lock, quando o navegador deixa). Setas, espaço e Esc.
 */
export function LerRoteiro({ roteiro, onFechar }: { roteiro: Roteiro; onFechar: () => void }) {
  const { cenas, telaDoGancho, comoGravarDoGancho } = cenasParaMostrar(roteiro);
  const partes: { rotulo: string; fala: string; tela?: string; como?: string }[] = [
    { rotulo: "Primeiros 3 segundos, olhando para a câmera", fala: roteiro.gancho, tela: telaDoGancho, como: comoGravarDoGancho },
    ...cenas.filter((c) => c.fala.trim()).map((c, k) => ({ rotulo: `Cena ${k + 1}`, fala: c.fala, tela: c.tela, como: c.como_gravar })),
    ...(roteiro.chamada_final?.trim() ? [{ rotulo: "Para fechar", fala: roteiro.chamada_final }] : []),
  ];
  const [atual, setAtual] = useState(0);
  const [tamanho, setTamanho] = useState(1);
  const [acesa, setAcesa] = useState(false);
  const secoes = useRef<(HTMLElement | null)[]>([]);
  const rolagem = useRef<HTMLDivElement>(null);
  const fechar = useEffectEvent(onFechar);
  const raiz = useRef<HTMLDivElement>(null);
  useFocoPreso(raiz);

  function ir(k: number) {
    const alvo = Math.max(0, Math.min(partes.length - 1, k));
    secoes.current[alvo]?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    setAtual(alvo);
  }
  const irEvento = useEffectEvent(ir);
  const atualEvento = useEffectEvent(() => atual);

  // Tela cheia de verdade: sem rolar a página de trás, teclado e tela acesa.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rolagem.current?.focus();
    let trava: WakeLockSentinel | null = null;
    let vivo = true;
    const acender = async () => {
      try {
        const w = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
        if (!w || document.visibilityState !== "visible") return;
        trava = await w.request("screen");
        if (!vivo) return void trava.release();
        setAcesa(true);
        trava.addEventListener("release", () => vivo && setAcesa(false));
      } catch {
        /* navegador sem Wake Lock ou bateria fraca: a tela segue a regra do celular */
      }
    };
    void acender();
    const visivel = () => document.visibilityState === "visible" && void acender();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") return fechar();
      // Com o foco num botão ou campo, Espaço e setas são dele (Espaço em "Fechar" fecha, não avança).
      if (focoEmControle(e.target)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        irEvento(atualEvento() + 1);
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        irEvento(atualEvento() - 1);
      }
    };
    document.addEventListener("visibilitychange", visivel);
    window.addEventListener("keydown", tecla);
    return () => {
      vivo = false;
      void trava?.release().catch(() => undefined);
      document.body.style.overflow = overflow;
      document.removeEventListener("visibilitychange", visivel);
      window.removeEventListener("keydown", tecla);
      antes?.focus?.();
    };
  }, []);

  // A parte na tela acompanha a rolagem com o dedo.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (vistas) => {
        const v = vistas.filter((x) => x.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (v) setAtual(Number((v.target as HTMLElement).dataset.parte));
      },
      { root: rolagem.current, threshold: [0.55] },
    );
    secoes.current.forEach((s) => s && obs.observe(s));
    return () => obs.disconnect();
  }, [partes.length]);

  // Portal no body: o cartão tem animação com transform, que prenderia o `fixed` dentro dele.
  return createPortal(
    <div ref={raiz} role="dialog" aria-modal="true" aria-label={`Roteiro: ${roteiro.titulo}`} className="fixed inset-0 z-50 flex flex-col bg-tinta text-papel">
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-3 sm:px-8">
        <p className="min-w-0 truncate font-mono text-xs tabular-nums text-papel/60" aria-live="polite">
          {atual + 1} de {partes.length}
          {acesa && <span className="ml-2 hidden sm:inline">· tela acesa</span>}
        </p>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Letra menor" disabled={tamanho === 0} onClick={() => setTamanho((t) => t - 1)} className={`${BOTAO} w-11 px-0 text-papel/80 hover:bg-white/10`}>
            A−
          </button>
          <button type="button" aria-label="Letra maior" disabled={tamanho === TAMANHOS.length - 1} onClick={() => setTamanho((t) => t + 1)} className={`${BOTAO} w-11 px-0 text-lg text-papel/80 hover:bg-white/10`}>
            A+
          </button>
          <button type="button" onClick={onFechar} className={`${BOTAO} ml-1 border border-white/25 text-papel hover:bg-white/10`}>
            Fechar
          </button>
        </div>
      </header>

      <div ref={rolagem} tabIndex={-1} className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain focus:outline-none">
        {partes.map((p, k) => (
          <section
            key={k}
            data-parte={k}
            ref={(el) => {
              secoes.current[k] = el;
            }}
            className="flex min-h-full snap-start flex-col justify-center px-6 py-10 sm:px-16"
          >
            <p className={`text-xs font-semibold uppercase tracking-[0.08em] ${k === 0 ? "text-limao" : "text-papel/55"}`}>{p.rotulo}</p>
            <p className={`mt-3 max-w-[28ch] text-balance font-display font-semibold leading-[1.18] tracking-[-0.01em] ${TAMANHOS[tamanho]}`}>{comLacunas(p.fala)}</p>
            {p.tela?.trim() && <p className="mt-4 max-w-[40ch] text-base leading-snug text-papel/60">Escrito no vídeo: {p.tela}</p>}
            {p.como?.trim() && <p className="mt-2 max-w-[40ch] text-base leading-snug text-papel/60">Como gravar: {p.como}</p>}
          </section>
        ))}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-3 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2 sm:px-8">
        <button type="button" onClick={() => ir(atual - 1)} disabled={atual === 0} className={`${BOTAO} border border-white/25 text-papel hover:bg-white/10`}>
          Anterior
        </button>
        <p className="hidden text-xs text-papel/50 sm:block">Grave com a câmera do seu celular. Uma parte de cada vez está ótimo.</p>
        <button type="button" onClick={() => ir(atual + 1)} disabled={atual === partes.length - 1} className={`${BOTAO} bg-papel text-tinta hover:bg-white`}>
          Próxima
        </button>
      </footer>
    </div>,
    document.body,
  );
}
