"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const reduzMovimento = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Quanto o dedo precisa andar na horizontal antes de o carrossel assumir o gesto (abaixo disso, pode ser rolagem). */
const LIMIAR_GESTO = 8;

const SETA =
  // Área de toque de 44 px, transparente; a marca visível é pequena e semitransparente, colada na borda, dentro da
  // margem de 8% das lâminas, para não cobrir o texto.
  "group/seta absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center rounded-full text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

function Chevron({ lado }: { lado: "esquerda" | "direita" }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-6 w-6 items-center justify-center rounded-full bg-white/80 shadow-[0_4px_14px_-6px_rgba(22,19,15,.5)] backdrop-blur-sm transition group-hover/seta:bg-white sm:h-8 sm:w-8"
    >
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 sm:h-4 sm:w-4">
        <path d={lado === "direita" ? "M7.5 4.5 13 10l-5.5 5.5" : "M12.5 4.5 7 10l5.5 5.5"} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/**
 * Seta de trocar a lâmina: a mesma do carrossel, para o cartão do post também (auditoria da noite, P1: a seta branca de
 * 44 px do cartão cobria uma palavra do título da capa). Some quando não há para onde ir.
 */
export function SetaLamina({ lado, rotulo, onClick, disabled = false, className = "" }: { lado: "esquerda" | "direita"; rotulo: string; onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      onClick={onClick}
      disabled={disabled}
      className={`${SETA} ${lado === "direita" ? "right-0 justify-end pr-1 sm:pr-1.5" : "left-0 justify-start pl-1 sm:pl-1.5"} disabled:invisible ${className}`}
    >
      <Chevron lado={lado} />
    </button>
  );
}

/**
 * Carrossel de artes prontas dentro do quadro 4:5 do post: setas, pontinhos, selo "1/6" e arrastar com o dedo
 * (ou o mouse). O gesto horizontal fica todo aqui dentro: não sobe para o cartão nem decide o post.
 * Na primeira lâmina, um aviso discreto ("deslize") e a seta da direita dando um toque mostram que tem mais.
 */
export function CarrosselArte({ imagens, alt }: { imagens: string[]; alt: string }) {
  const [atual, setAtual] = useState(0);
  const [arrasto, setArrasto] = useState(0);
  const [arrastando, setArrastando] = useState(false);
  const [mexeu, setMexeu] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const toque = useRef<{ id: number; x: number; y: number; horizontal: boolean | null } | null>(null);
  // Depois de arrastar, o clique que o navegador dispara ao soltar não vale.
  const soltouArrasto = useRef(false);
  const total = imagens.length;

  function ir(i: number) {
    setAtual(Math.max(0, Math.min(total - 1, i)));
    setMexeu(true);
  }

  function inicio(e: PointerEvent<HTMLDivElement>) {
    soltouArrasto.current = false;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    toque.current = { id: e.pointerId, x: e.clientX, y: e.clientY, horizontal: null };
  }

  function movimento(e: PointerEvent<HTMLDivElement>) {
    const t = toque.current;
    if (!t || t.id !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    if (t.horizontal === null) {
      if (Math.abs(dx) < LIMIAR_GESTO && Math.abs(dy) < LIMIAR_GESTO) return;
      t.horizontal = Math.abs(dx) > Math.abs(dy);
      if (!t.horizontal) {
        // Gesto vertical: é rolagem da página, o carrossel sai do caminho.
        toque.current = null;
        return;
      }
      caixa.current?.setPointerCapture(e.pointerId);
      setArrastando(true);
    }
    // Nas pontas, o arrasto resiste (a primeira não volta, a última não avança).
    const naPonta = (atual === 0 && dx > 0) || (atual === total - 1 && dx < 0);
    setArrasto(naPonta ? dx * 0.3 : dx);
  }

  function fim(e: PointerEvent<HTMLDivElement>) {
    const t = toque.current;
    if (!t || t.id !== e.pointerId) return;
    e.stopPropagation();
    toque.current = null;
    if (!t.horizontal) return;
    // No mouse, o clique chega logo depois de soltar; no toque, nem chega. De um jeito ou de outro, some já.
    soltouArrasto.current = true;
    setTimeout(() => (soltouArrasto.current = false), 60);
    const largura = caixa.current?.clientWidth ?? 300;
    const dx = e.clientX - t.x;
    if (Math.abs(dx) > Math.min(60, largura * 0.18)) ir(atual + (dx < 0 ? 1 : -1));
    setArrasto(0);
    setArrastando(false);
  }

  function teclado(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      ir(atual + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      ir(atual - 1);
    }
  }

  const suave = !arrastando && !reduzMovimento();

  return (
    <div
      ref={caixa}
      className="absolute inset-0 touch-pan-y select-none overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pauta"
      role="region"
      aria-roledescription="carrossel"
      aria-label={`Carrossel com ${total} lâminas`}
      tabIndex={0}
      onKeyDown={teclado}
      onPointerDown={inicio}
      onPointerMove={movimento}
      onPointerUp={fim}
      onPointerCancel={fim}
      onClickCapture={(e) => {
        if (soltouArrasto.current) {
          e.stopPropagation();
          e.preventDefault();
          soltouArrasto.current = false;
        }
      }}
    >
      <div
        className="flex h-full"
        style={{
          transform: `translateX(calc(${-atual * 100}% + ${arrasto}px))`,
          transition: suave ? "transform 420ms cubic-bezier(.2,.7,.1,1)" : "none",
        }}
      >
        {imagens.map((src, i) => (
          <img
            key={src}
            src={src}
            alt={i === 0 ? alt : `Lâmina ${i + 1} de ${total}`}
            aria-hidden={i !== atual}
            draggable={false}
            loading={i < 2 ? "eager" : "lazy"}
            className="h-full w-full shrink-0 object-cover"
          />
        ))}
      </div>

      {/* Canto de cima à direita: a dica (só na primeira lâmina, até mexer) e o selo "1/6". Fica longe da logo da arte. */}
      <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-1.5">
        {atual === 0 && !mexeu && (
          <span className="carrossel-dica flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-tinta shadow-sm">
            deslize
            <span aria-hidden="true">→</span>
          </span>
        )}
        <span className="rounded-full bg-tinta/75 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur-sm" aria-live="polite">
          {atual + 1}/{total}
        </span>
      </div>

      {atual > 0 && <SetaLamina lado="esquerda" rotulo="Lâmina anterior" onClick={() => ir(atual - 1)} />}
      {atual < total - 1 && <SetaLamina lado="direita" rotulo="Próxima lâmina" onClick={() => ir(atual + 1)} className={atual === 0 && !mexeu ? "carrossel-cutuca" : ""} />}

      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
        <div className="flex items-center gap-1.5 rounded-full bg-tinta/35 px-2 py-1.5 backdrop-blur-sm">
          {imagens.map((src, k) => (
            <span key={src} className={`h-1.5 rounded-full transition-all duration-300 ${k === atual ? "w-4 bg-white" : "w-1.5 bg-white/55"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}
