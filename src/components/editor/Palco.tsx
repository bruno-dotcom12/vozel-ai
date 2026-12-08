"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as PE } from "react";
import type { Camada, Cena } from "@/lib/editor/cena";
import { acharCamada, atualizarCamada, mudarFundo } from "./cena-ops";
import { estiloDoTexto } from "./fontes";
import { ALCAS, ajustarAoMover, anguloDoPonteiro, aspecto, focoAoArrastar, redimensionar, type Alca, type Caixa, type Guia } from "./geometria";
import { LaminaCena, type LaminaCenaProps } from "@/lib/editor/LaminaCena";

/** Cor da seleção, das alças e das guias: o laranja da ação do app. */
const COR = "#ff4a1c";

type Gesto =
  | { tipo: "mover"; id: string; caixa: Caixa; px: number; py: number; moveu: boolean }
  | { tipo: "alca"; id: string; alca: Alca; caixa: Caixa; px: number; py: number; tamanho: number }
  | { tipo: "girar"; id: string; cx: number; cy: number }
  | { tipo: "pinca"; id: string; caixa: Caixa; dist: number; tamanho: number };

/**
 * A lâmina com a camada de interação por cima: clicar seleciona, arrastar move (grudando nas guias), alças
 * redimensionam, a alça de baixo gira, dois cliques num texto editam ali mesmo. No toque, dois dedos na camada
 * selecionada mudam o tamanho (pinça). Durante o gesto a cena muda só aqui (prévia); ao soltar, `onConfirmar`
 * manda a cena nova para o histórico.
 */
export function Palco({
  cena,
  lamina,
  largura,
  marca,
  resolverMidia,
  selecao,
  editando,
  onSelecionar,
  onEditar,
  onConfirmar,
  onAlturas,
  fontesProntas = true,
  recorte = null,
  onRecortar,
}: {
  cena: Cena;
  lamina: number;
  largura: number;
  marca: LaminaCenaProps["marca"];
  resolverMidia?: LaminaCenaProps["resolverMidia"];
  selecao: string | null;
  editando: string | null;
  onSelecionar: (id: string | null) => void;
  onEditar: (id: string | null) => void;
  onConfirmar: (cena: Cena, grupo?: string) => void;
  /** Altura medida de cada caixa de texto (fração da lâmina), para quem salva a cena guardar em `h`. */
  onAlturas?: (alturas: Record<string, number>) => void;
  /** Muda quando as fontes do Google terminam de carregar: as alturas do texto são medidas de novo. */
  fontesProntas?: boolean;
  /** Modo Recortar: a imagem (id da camada) ou o fundo da lâmina ("fundo") cuja foto se arrasta dentro da caixa. */
  recorte?: string | null;
  /** Dois cliques numa imagem entram no modo Recortar. */
  onRecortar?: (alvo: string) => void;
}) {
  const [previa, setPrevia] = useState<Cena | null>(null);
  const [guias, setGuias] = useState<Guia[]>([]);
  const [alturas, setAlturas] = useState<Record<string, number>>({});
  const desenho = useRef<HTMLDivElement>(null);
  const gesto = useRef<Gesto | null>(null);
  const toques = useRef(new Map<number, { x: number; y: number }>());
  const mostrar = previa ?? cena;
  const l = mostrar.laminas[lamina];
  const W = largura;
  const H = largura * aspecto(cena.tamanho);
  const escala = largura / 1080;

  // Mede a altura real de cada caixa de texto no desenho (largura fixa, altura automática).
  useLayoutEffect(() => {
    const raiz = desenho.current;
    if (!raiz || !H) return;
    const medidas: Record<string, number> = {};
    raiz.querySelectorAll<HTMLElement>("[data-camada]").forEach((el) => {
      const id = el.dataset.camada!;
      medidas[id] = el.offsetHeight / H;
    });
    setAlturas((a) => (JSON.stringify(a) === JSON.stringify(medidas) ? a : medidas));
  }, [mostrar, lamina, W, H, fontesProntas]);
  useEffect(() => {
    onAlturas?.(alturas);
  }, [alturas, onAlturas]);

  const caixaDe = (c: Camada): Caixa => ({ x: c.x, y: c.y, w: c.w, h: c.tipo === "texto" ? (alturas[c.id] ?? c.h) : c.h, rotacao: c.rotacao });

  function ponto(e: { clientX: number; clientY: number }) {
    return { x: e.clientX, y: e.clientY };
  }

  function comecar(e: PE, g: Gesto) {
    e.stopPropagation();
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* ponteiro que o navegador não conhece (evento sintético): segue sem capturar */
    }
    gesto.current = g;
  }

  function aoTocarCamada(e: PE, c: Camada) {
    if (editando === c.id) return;
    toques.current.set(e.pointerId, ponto(e));
    onSelecionar(c.id);
    // Dois dedos na camada: pinça para mudar o tamanho.
    if (toques.current.size === 2 && !c.travada) {
      const [a, b] = [...toques.current.values()];
      gesto.current = { tipo: "pinca", id: c.id, caixa: caixaDe(c), dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, tamanho: c.tipo === "texto" ? c.tamanho : 0 };
      return;
    }
    if (c.travada) return;
    comecar(e, { tipo: "mover", id: c.id, caixa: caixaDe(c), px: e.clientX, py: e.clientY, moveu: false });
  }

  function mover(e: PE) {
    if (toques.current.has(e.pointerId)) toques.current.set(e.pointerId, ponto(e));
    const g = gesto.current;
    if (!g) return;
    const c = acharCamada(cena, lamina, g.id);
    if (!c) return;

    if (g.tipo === "mover") {
      const dx = e.clientX - g.px;
      const dy = e.clientY - g.py;
      if (!g.moveu && Math.hypot(dx, dy) < 3) return; // clique parado não move
      g.moveu = true;
      const caixa = { ...g.caixa, x: g.caixa.x + dx / W, y: g.caixa.y + dy / H };
      const outras = (cena.laminas[lamina]?.camadas ?? []).filter((o) => o.id !== g.id).map(caixaDe);
      // Cmd/Ctrl segurado solta das guias, como no Canva.
      const ajuste = e.metaKey || e.ctrlKey ? { x: caixa.x, y: caixa.y, guias: [] } : ajustarAoMover(caixa, outras, W, H);
      setGuias(ajuste.guias);
      setPrevia(atualizarCamada(cena, lamina, g.id, { x: ajuste.x, y: ajuste.y }));
      return;
    }
    if (g.tipo === "alca") {
      const texto = c.tipo === "texto";
      const canto = g.alca.length === 2;
      // Texto: cantos mudam o tamanho da letra junto, laterais só a largura. Imagem e bloco mantêm a proporção nos
      // cantos (Shift solta); forma fica livre (Shift prende).
      const proporcao = texto ? canto : c.tipo === "forma" ? e.shiftKey : canto !== e.shiftKey;
      const nova = redimensionar(g.caixa, g.alca, e.clientX - g.px, e.clientY - g.py, W, H, { proporcao, soLargura: texto && !canto });
      const patch: Partial<Camada> = { x: nova.x, y: nova.y, w: nova.w, ...(texto ? {} : { h: nova.h }) };
      if (texto && canto) Object.assign(patch, { tamanho: Math.max(8, Math.min(400, Math.round(g.tamanho * (nova.w / g.caixa.w)))) });
      setPrevia(atualizarCamada(cena, lamina, g.id, patch));
      return;
    }
    if (g.tipo === "girar") {
      setPrevia(atualizarCamada(cena, lamina, g.id, { rotacao: anguloDoPonteiro({ x: g.cx, y: g.cy }, ponto(e), e.shiftKey) }));
      return;
    }
    if (g.tipo === "pinca" && toques.current.size >= 2) {
      const [a, b] = [...toques.current.values()];
      const f = Math.max(0.2, Math.min(5, Math.hypot(a.x - b.x, a.y - b.y) / g.dist));
      const w = g.caixa.w * f;
      const h = g.caixa.h * f;
      const cx = g.caixa.x + g.caixa.w / 2;
      const cy = g.caixa.y + g.caixa.h / 2;
      const patch: Partial<Camada> = {
        x: cx - w / 2,
        y: cy - h / 2,
        w,
        ...(c.tipo === "texto" ? { tamanho: Math.max(8, Math.min(400, Math.round(g.tamanho * f))) } : { h }),
      };
      setPrevia(atualizarCamada(cena, lamina, g.id, patch));
    }
  }

  function soltar(e: PE) {
    toques.current.delete(e.pointerId);
    const g = gesto.current;
    if (!g) return;
    if (g.tipo === "pinca" && toques.current.size > 0) return; // ainda tem dedo na tela
    gesto.current = null;
    setGuias([]);
    if (previa) onConfirmar(previa);
    setPrevia(null);
  }

  // ---------- Modo Recortar ----------
  // A caixa da foto (camada de imagem ou a lâmina inteira, no fundo), o foco e a aproximação atuais.
  const alvoRecorte = recorte && recorte !== "fundo" ? acharCamada(mostrar, lamina, recorte) : null;
  const imagemRecorte = alvoRecorte?.tipo === "imagem" ? alvoRecorte : null;
  const fundoRecorte = recorte === "fundo" && l?.fundo.tipo === "imagem" ? l.fundo : null;
  function areaDeRecorte() {
    if (!imagemRecorte && !fundoRecorte) return null;
    const caixa = imagemRecorte ? { x: imagemRecorte.x * W, y: imagemRecorte.y * H, w: imagemRecorte.w * W, h: imagemRecorte.h * H } : { x: 0, y: 0, w: W, h: H };
    return (
      <AreaRecorte
        caixa={caixa}
        rotacao={imagemRecorte?.rotacao ?? 0}
        foco={imagemRecorte ? imagemRecorte.foco : fundoRecorte!.foco}
        zoom={(imagemRecorte ? imagemRecorte.zoom : fundoRecorte!.zoom) ?? 1}
        tamanhoNatural={() => {
          const raiz = desenho.current;
          const img = recorte === "fundo" ? raiz?.querySelector<HTMLImageElement>("[data-lamina] > img") : raiz?.querySelector<HTMLImageElement>(`[data-camada="${recorte}"] img`);
          return img && img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null;
        }}
        onFoco={(foco) => setPrevia(imagemRecorte ? atualizarCamada(cena, lamina, imagemRecorte.id, { foco }) : mudarFundo(cena, lamina, { ...fundoRecorte!, foco }))}
        onSoltar={() => {
          if (previa) onConfirmar(previa);
          setPrevia(null);
        }}
      />
    );
  }

  const camadas = l?.camadas ?? [];
  const selecionada = camadas.find((c) => c.id === selecao) ?? null;

  return (
    <div
      data-palco
      className="relative touch-none select-none"
      style={{ width: W, height: H }}
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onPointerDown={(e) => {
        // Clique no vazio da lâmina tira a seleção.
        if (e.target === e.currentTarget) {
          onSelecionar(null);
          onEditar(null);
        }
      }}
    >
      <div ref={desenho} className="pointer-events-none absolute inset-0 shadow-[0_20px_60px_-30px_rgba(22,19,15,.45)]">
        <LaminaCena cena={mostrar} lamina={lamina} largura={W} marca={marca} resolverMidia={resolverMidia} ocultar={editando ? [editando] : []} />
      </div>

      {/* Uma caixa invisível por camada, na mesma ordem do desenho, para clicar e arrastar. */}
      {camadas.map((c) => {
        const cx = caixaDe(c);
        return (
          <div
            key={c.id}
            data-alvo={c.id}
            aria-hidden="true"
            onPointerDown={(e) => aoTocarCamada(e, c)}
            onDoubleClick={() => {
              if (c.travada) return;
              if (c.tipo === "texto") onEditar(c.id);
              else if (c.tipo === "imagem") onRecortar?.(c.id);
            }}
            className={`absolute ${c.travada ? "cursor-default" : "cursor-move"} ${selecao !== c.id ? "hover:outline hover:outline-1 hover:outline-[#ff4a1c]/70" : ""}`}
            style={{
              left: cx.x * W,
              top: cx.y * H,
              width: cx.w * W,
              height: Math.max(cx.h * H, 8),
              transform: cx.rotacao ? `rotate(${cx.rotacao}deg)` : undefined,
            }}
          />
        );
      })}

      {selecionada && editando !== selecionada.id && !recorte && <Selecao c={selecionada} caixa={caixaDe(selecionada)} W={W} H={H} comecar={comecar} />}

      {editando && (
        <EditorNoLugar
          cena={cena}
          lamina={lamina}
          id={editando}
          caixa={caixaDe(acharCamada(cena, lamina, editando)!)}
          W={W}
          H={H}
          escala={escala}
          onFim={(texto) => {
            const c = acharCamada(cena, lamina, editando);
            onEditar(null);
            if (c && c.tipo === "texto" && texto !== c.texto) onConfirmar(atualizarCamada(cena, lamina, c.id, { texto }));
          }}
        />
      )}

      {recorte && areaDeRecorte()}

      {guias.map((g, k) => (
        <div
          key={k}
          aria-hidden="true"
          className="pointer-events-none absolute"
          style={
            g.eixo === "x"
              ? { left: g.pos * W, top: 0, height: H, width: 1, background: COR }
              : { top: g.pos * H, left: 0, width: W, height: 1, background: COR }
          }
        />
      ))}
    </div>
  );
}

/** Contorno, alças e a alça de girar da camada selecionada. */
function Selecao({ c, caixa, W, H, comecar }: { c: Camada; caixa: Caixa; W: number; H: number; comecar: (e: PE, g: Gesto) => void }) {
  const w = caixa.w * W;
  const h = Math.max(caixa.h * H, 8);
  const texto = c.tipo === "texto";
  const alcas = c.travada ? [] : ALCAS.filter((a) => (texto ? a.alca !== "n" && a.alca !== "s" : true));
  const estilo: CSSProperties = {
    left: caixa.x * W,
    top: caixa.y * H,
    width: w,
    height: h,
    transform: caixa.rotacao ? `rotate(${caixa.rotacao}deg)` : undefined,
  };
  return (
    <div className="pointer-events-none absolute" style={estilo}>
      {/* Contorno duplo: o laranja com um fio branco dentro e um escuro fora, para aparecer em qualquer fundo. */}
      <div className="absolute -inset-px" style={{ outline: `2px solid ${COR}`, boxShadow: "inset 0 0 0 1px #fff, 0 0 0 3px #fff, 0 0 0 4px rgba(22,19,15,.55)" }} />
      {alcas.map((a) => {
        const lateral = a.alca.length === 1;
        const vertical = a.alca === "e" || a.alca === "o";
        return (
          <span
            key={a.alca}
            role="presentation"
            onPointerDown={(e) => comecar(e, { tipo: "alca", id: c.id, alca: a.alca, caixa, px: e.clientX, py: e.clientY, tamanho: texto ? c.tamanho : 0 })}
            // Área de toque de 24 px, marca visível menor.
            className="pointer-events-auto absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
            style={{
              left: `${((a.sx + 1) / 2) * 100}%`,
              top: `${((a.sy + 1) / 2) * 100}%`,
              cursor: `${a.alca === "o" || a.alca === "e" ? "ew" : a.alca === "n" || a.alca === "s" ? "ns" : a.alca === "no" || a.alca === "se" ? "nwse" : "nesw"}-resize`,
            }}
          >
            <span
              className="block rounded-full border border-[#ff4a1c] bg-white shadow-sm"
              style={lateral ? (vertical ? { width: 6, height: 18 } : { width: 18, height: 6 }) : { width: 11, height: 11 }}
            />
          </span>
        );
      })}
      {!c.travada && (
        <span
          role="presentation"
          title="Girar"
          onPointerDown={(e) => {
            const r = (e.currentTarget.closest("[data-palco]") as HTMLElement | null)?.getBoundingClientRect();
            if (!r) return;
            comecar(e, { tipo: "girar", id: c.id, cx: r.left + (caixa.x + caixa.w / 2) * W, cy: r.top + (caixa.y + Math.max(caixa.h, 8 / H) / 2) * H });
          }}
          className="pointer-events-auto absolute left-1/2 flex h-7 w-7 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-tinta/15 bg-white text-tinta shadow-sm"
          // Fora da caixa, 24 px abaixo (como no Canva); se a caixa encosta no pé da lâmina, vai para cima.
          style={caixa.y + Math.max(caixa.h, 8 / H) > 0.86 ? { bottom: "calc(100% + 24px)" } : { top: "calc(100% + 24px)" }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
          </svg>
        </span>
      )}
    </div>
  );
}

/** O texto editado ali mesmo: um campo com a mesma fonte, tamanho, cor e entrelinha do desenho. */
function EditorNoLugar({
  cena,
  lamina,
  id,
  caixa,
  W,
  H,
  escala,
  onFim,
}: {
  cena: Cena;
  lamina: number;
  id: string;
  caixa: Caixa;
  W: number;
  H: number;
  escala: number;
  onFim: (texto: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const c = acharCamada(cena, lamina, id);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    // Cursor no fim do texto, como no Canva ao entrar na caixa.
    const faixa = document.createRange();
    faixa.selectNodeContents(el);
    faixa.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(faixa);
  }, []);
  if (!c || c.tipo !== "texto") return null;
  return (
    <div
      ref={ref}
      role="textbox"
      aria-multiline="true"
      aria-label="Editar o texto"
      contentEditable
      suppressContentEditableWarning
      onBlur={(e) => onFim(e.currentTarget.innerText.replace(/\n$/, ""))}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") (e.currentTarget as HTMLElement).blur();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute cursor-text outline-2 outline-offset-2 outline-[#ff4a1c] [outline-style:dashed]"
      style={{
        ...estiloDoTexto(cena, c, escala),
        left: caixa.x * W,
        top: caixa.y * H,
        width: caixa.w * W,
        minHeight: caixa.h * H,
        transform: caixa.rotacao ? `rotate(${caixa.rotacao}deg)` : undefined,
      }}
    >
      {c.texto}
    </div>
  );
}

/** Modo Recortar: arrastar dentro da caixa move a foto (o foco), acompanhando o dedo. */
function AreaRecorte({
  caixa,
  rotacao,
  foco,
  zoom,
  tamanhoNatural,
  onFoco,
  onSoltar,
}: {
  caixa: { x: number; y: number; w: number; h: number };
  rotacao: number;
  foco: { x: number; y: number };
  zoom: number;
  tamanhoNatural: () => { w: number; h: number } | null;
  onFoco: (foco: { x: number; y: number }) => void;
  onSoltar: () => void;
}) {
  const arrasto = useRef<{ px: number; py: number; foco: { x: number; y: number }; natural: { w: number; h: number } | null } | null>(null);
  return (
    <div
      role="application"
      aria-label="Arraste a foto para escolher o que aparece"
      className="absolute cursor-grab touch-none active:cursor-grabbing"
      style={{ left: caixa.x, top: caixa.y, width: caixa.w, height: caixa.h, outline: `2px dashed ${COR}`, outlineOffset: 2, transform: rotacao ? `rotate(${rotacao}deg)` : undefined }}
      onPointerDown={(e) => {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          /* evento sintético */
        }
        arrasto.current = { px: e.clientX, py: e.clientY, foco, natural: tamanhoNatural() };
      }}
      onPointerMove={(e) => {
        const a = arrasto.current;
        if (!a) return;
        e.stopPropagation();
        onFoco(focoAoArrastar(a.foco, e.clientX - a.px, e.clientY - a.py, { w: caixa.w, h: caixa.h }, a.natural, zoom));
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        arrasto.current = null;
        onSoltar();
      }}
    />
  );
}
