"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FONTES_EDITOR, type Camada, type CamadaTexto, type Cena, type Fundo } from "@/lib/editor/cena";
import type { Ordem } from "./cena-ops";
import { familiaDaCamada, pedirFontes } from "./fontes";

/** Botão quadrado da barra (ícone ou texto curto), com estado ligado. */
const BOTAO =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-sm font-medium text-tinta transition-colors md:h-9 md:min-w-9 hover:bg-tinta/[0.06] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta disabled:opacity-40 aria-pressed:bg-tinta aria-pressed:text-papel";
const SEPARADOR = <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-tinta/10" />;

export interface AcoesContexto {
  mudar: (patch: Partial<Camada>, grupo?: string) => void;
  ordenar: (o: Ordem) => void;
  duplicar: () => void;
  apagar: () => void;
  travar: () => void;
  /** Imagem: abre o painel Fotos para trocar. */
  trocarImagem: () => void;
  /** Imagem vira o fundo da lâmina. */
  virarFundo: () => void;
  mudarFundo: (f: Fundo) => void;
  /** Entra no modo Recortar da imagem selecionada ou do fundo ("fundo"). */
  recortar: (alvo: string) => void;
  sairRecorte: () => void;
  /** Aproximação da foto em recorte (1 a 3). */
  aproximar: (zoom: number) => void;
}

/**
 * Barra em cima do palco que muda com a seleção, como a do Canva: texto (fonte, tamanho, cor, estilo, alinhamento,
 * espaçamentos, destaque), imagem (trocar, recorte, cantos, virar fundo), forma (cor, borda, cantos) e, para todas,
 * transparência, ordem, travar, duplicar e apagar. Sem seleção, mostra a cor do fundo da lâmina.
 * No celular rola na horizontal.
 */
export function BarraContexto({
  cena,
  camada,
  fundo,
  paleta,
  acoes,
  recorte = null,
}: {
  cena: Cena;
  camada: Camada | null;
  fundo: Fundo;
  paleta: string[];
  acoes: AcoesContexto;
  /** Modo Recortar ligado (a imagem ou "fundo"). */
  recorte?: string | null;
}) {
  if (recorte) {
    const zoom = (recorte === "fundo" ? (fundo.tipo === "imagem" ? fundo.zoom : 1) : camada?.tipo === "imagem" ? camada.zoom : 1) ?? 1;
    return (
      <Rolavel rotulo="Recortar a foto" className="gap-2 px-3">
        <span className="shrink-0 text-sm font-semibold text-tinta">Recortar</span>
        <Faixa rotulo="Aproximar" min={1} max={3} passo={0.05} valor={zoom} onValor={acoes.aproximar} vezes />
        <span className="hidden shrink-0 text-xs text-tinta-3 sm:inline">Arraste a foto para escolher o que aparece</span>
        <span className="flex-1" />
        <button type="button" onClick={acoes.sairRecorte} className="h-11 shrink-0 rounded-full bg-tinta px-4 md:h-9 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
          Pronto
        </button>
      </Rolavel>
    );
  }
  return (
    <Rolavel rotulo={camada ? "Editar a camada selecionada" : "Editar a lâmina"} className="gap-0.5 px-2">
      {!camada && (
        <>
          <span className="shrink-0 px-2 text-sm text-tinta-3">Fundo</span>
          {fundo.tipo === "cor" ? (
            <SeletorCor rotulo="Cor do fundo" cor={fundo.cor} paleta={paleta} onCor={(cor) => acoes.mudarFundo({ tipo: "cor", cor })} />
          ) : (
            <>
              <label className="flex shrink-0 items-center gap-2 px-2 text-sm text-tinta-2">
                Véu
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={fundo.veu}
                  onChange={(e) => acoes.mudarFundo({ ...fundo, veu: Number(e.target.value) })}
                  className="w-24 accent-[#ff4a1c]"
                  aria-label="Véu escuro sobre a foto"
                />
              </label>
              <button type="button" className={BOTAO} onClick={() => acoes.recortar("fundo")} title="Aproximar e escolher o que aparece da foto">
                Recortar
              </button>
              <button type="button" className={BOTAO} onClick={() => acoes.mudarFundo({ tipo: "cor", cor: paleta[0] ?? "#ffffff" })}>
                Tirar a foto do fundo
              </button>
            </>
          )}
          <span className="ml-2 shrink-0 text-xs text-tinta-3">Selecione uma camada para editar</span>
        </>
      )}

      {camada?.tipo === "texto" && <Texto cena={cena} c={camada} paleta={paleta} mudar={acoes.mudar} />}

      {camada?.tipo === "imagem" && (
        <>
          <button type="button" className={BOTAO} onClick={acoes.trocarImagem} disabled={camada.travada}>
            Trocar imagem
          </button>
          {SEPARADOR}
          <button type="button" className={BOTAO} aria-pressed={camada.recorte === "cobrir"} onClick={() => acoes.mudar({ recorte: "cobrir" })} title="A imagem cobre a caixa inteira">
            Cobrir
          </button>
          <button type="button" className={BOTAO} aria-pressed={camada.recorte === "conter"} onClick={() => acoes.mudar({ recorte: "conter" })} title="A imagem inteira aparece">
            Conter
          </button>
          <button type="button" className={BOTAO} onClick={() => acoes.recortar(camada.id)} disabled={camada.travada} title="Aproximar e escolher o que aparece (ou dois cliques na imagem)">
            Recortar
          </button>
          {SEPARADOR}
          <Faixa rotulo="Cantos" min={0} max={0.5} passo={0.01} valor={camada.raio} onValor={(v) => acoes.mudar({ raio: v }, "raio")} />
          <Foco valor={camada.foco} onValor={(foco) => acoes.mudar({ foco }, "foco")} />
          {SEPARADOR}
          <button type="button" className={BOTAO} onClick={acoes.virarFundo} disabled={camada.travada}>
            Usar como fundo
          </button>
        </>
      )}

      {camada?.tipo === "forma" && (
        <>
          <SeletorCor rotulo="Cor da forma" cor={camada.cor} paleta={paleta} onCor={(cor) => acoes.mudar({ cor })} />
          {SEPARADOR}
          <Pop rotulo="Borda" titulo="Borda">
            <div className="space-y-3">
              <Faixa
                rotulo="Espessura"
                min={0}
                max={40}
                passo={1}
                valor={camada.borda?.largura ?? 0}
                onValor={(v) => acoes.mudar({ borda: v ? { cor: camada.borda?.cor ?? "#16130f", largura: v } : null }, "borda")}
              />
              {camada.borda && <SeletorCor rotulo="Cor da borda" cor={camada.borda.cor} paleta={paleta} onCor={(cor) => acoes.mudar({ borda: { ...camada.borda!, cor } })} embutido />}
            </div>
          </Pop>
          <Pop rotulo="Sombra" titulo="Sombra">
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm text-tinta-2">
                <input
                  type="checkbox"
                  checked={!!camada.sombra}
                  onChange={(e) => acoes.mudar({ sombra: e.target.checked ? { cor: "#000000", opacidade: 0.25, x: 0, y: 12, desfoque: 32 } : null })}
                  className="h-4 w-4 accent-[#ff4a1c]"
                />
                Com sombra
              </label>
              {camada.sombra && (
                <>
                  <Faixa rotulo="Desfoque" min={0} max={120} passo={1} valor={camada.sombra.desfoque} onValor={(v) => acoes.mudar({ sombra: { ...camada.sombra!, desfoque: v } }, "sombra")} />
                  <Faixa rotulo="Distância" min={-60} max={60} passo={1} valor={camada.sombra.y} onValor={(v) => acoes.mudar({ sombra: { ...camada.sombra!, y: v } }, "sombra")} />
                  <Faixa rotulo="Força" min={0} max={1} passo={0.05} valor={camada.sombra.opacidade} onValor={(v) => acoes.mudar({ sombra: { ...camada.sombra!, opacidade: v } }, "sombra")} porcento />
                  <SeletorCor rotulo="Cor da sombra" cor={camada.sombra.cor} paleta={paleta} onCor={(cor) => acoes.mudar({ sombra: { ...camada.sombra!, cor } })} embutido />
                </>
              )}
            </div>
          </Pop>
          {camada.forma === "retangulo" && <Faixa rotulo="Cantos" min={0} max={0.5} passo={0.01} valor={camada.raio} onValor={(v) => acoes.mudar({ raio: v }, "raio")} />}
        </>
      )}

      {camada?.tipo === "bloco" && (
        <>
          <SeletorCor rotulo="Cor" cor={camada.cor} paleta={paleta} onCor={(cor) => acoes.mudar({ cor })} />
          <span className="shrink-0 px-2 text-xs text-tinta-3">Bloco do modelo: dá para mover e mudar o tamanho</span>
        </>
      )}

      {camada && (
        <>
          <span className="flex-1" />
          {SEPARADOR}
          <Pop rotulo="Transparência" titulo="Transparência" icone={<IconeTransparencia />}>
            <Faixa rotulo="Opacidade" min={0.05} max={1} passo={0.05} valor={camada.opacidade} onValor={(v) => acoes.mudar({ opacidade: v }, "opacidade")} porcento />
          </Pop>
          <Pop rotulo="Posição" titulo="Ordem das camadas" icone={<IconeCamadas />}>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["frente", "Para frente"],
                  ["tras", "Para trás"],
                  ["topo", "Na frente de tudo"],
                  ["fundo", "Atrás de tudo"],
                ] as [Ordem, string][]
              ).map(([o, nome]) => (
                <button key={o} type="button" className={`${BOTAO} justify-start border border-tinta/10`} onClick={() => acoes.ordenar(o)}>
                  {nome}
                </button>
              ))}
            </div>
          </Pop>
          <button type="button" className={BOTAO} aria-pressed={camada.travada} onClick={acoes.travar} title={camada.travada ? "Destravar" : "Travar no lugar"} aria-label={camada.travada ? "Destravar" : "Travar"}>
            <IconeCadeado aberto={!camada.travada} />
          </button>
          <button type="button" className={BOTAO} onClick={acoes.duplicar} title="Duplicar (Ctrl+D)" aria-label="Duplicar">
            <IconeDuplicar />
          </button>
          <button type="button" className={BOTAO} onClick={acoes.apagar} disabled={camada.travada} title="Apagar (Delete)" aria-label="Apagar">
            <IconeLixo />
          </button>
        </>
      )}
    </Rolavel>
  );
}

/**
 * A faixa da barra. No celular ela rola de lado: um degradê na borda mostra que tem mais botões para lá.
 */
function Rolavel({ rotulo, className, children }: { rotulo: string; className: string; children: ReactNode }) {
  const faixa = useRef<HTMLDivElement>(null);
  const [mais, setMais] = useState({ esquerda: false, direita: false });
  useEffect(() => {
    const el = faixa.current;
    if (!el) return;
    const medir = () => {
      const esquerda = el.scrollLeft > 4;
      const direita = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMais((m) => (m.esquerda === esquerda && m.direita === direita ? m : { esquerda, direita }));
    };
    medir();
    el.addEventListener("scroll", medir, { passive: true });
    const obs = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    obs?.observe(el);
    return () => {
      el.removeEventListener("scroll", medir);
      obs?.disconnect();
    };
  });
  return (
    <div className="relative">
      <div ref={faixa} role="toolbar" aria-label={rotulo} className={`flex h-14 items-center overflow-x-auto [scrollbar-width:none] md:h-12 ${className}`}>
        {children}
      </div>
      {mais.esquerda && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-white to-white/0" />}
      {mais.direita && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-white/0" />}
    </div>
  );
}

function Texto({ cena, c, paleta, mudar }: { cena: Cena; c: CamadaTexto; paleta: string[]; mudar: AcoesContexto["mudar"] }) {
  const familia = familiaDaCamada(cena, c.fonte);
  const opcoes: { valor: string; nome: string; familia: string }[] = [
    { valor: "titulo", nome: `${cena.fontes.titulo} (título da marca)`, familia: cena.fontes.titulo },
    { valor: "corpo", nome: `${cena.fontes.corpo} (texto da marca)`, familia: cena.fontes.corpo },
    ...FONTES_EDITOR.filter((f) => f !== cena.fontes.titulo && f !== cena.fontes.corpo).map((f) => ({ valor: f, nome: f, familia: f })),
  ];
  return (
    <>
      <Pop rotulo={familia} titulo="Fonte" largo onAbrir={() => pedirFontes(opcoes.map((o) => o.familia))}>
        {(fechar) => (
          <ul className="max-h-72 space-y-0.5 overflow-y-auto" role="listbox" aria-label="Fonte">
            {opcoes.map((o) => (
              <li key={o.valor}>
                <button
                  type="button"
                  role="option"
                  aria-selected={c.fonte === o.valor}
                  onClick={() => {
                    mudar({ fonte: o.valor });
                    fechar();
                  }}
                  className="w-full rounded-lg px-3 py-2 text-left text-base hover:bg-tinta/[0.06] aria-selected:bg-tinta/[0.08]"
                  style={{ fontFamily: `"${o.familia}", system-ui` }}
                >
                  {o.nome}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Pop>
      <div className="flex shrink-0 items-center rounded-lg border border-tinta/15">
        <button type="button" className={`${BOTAO} rounded-r-none`} aria-label="Diminuir o tamanho" onClick={() => mudar({ tamanho: Math.max(8, c.tamanho - 2) }, "tamanho")}>
          −
        </button>
        <input
          aria-label="Tamanho da letra"
          inputMode="numeric"
          value={Math.round(c.tamanho)}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, ""));
            if (n >= 8 && n <= 400) mudar({ tamanho: n }, "tamanho");
          }}
          className="h-9 w-11 border-x border-tinta/15 bg-transparent text-center text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-pauta"
        />
        <button type="button" className={`${BOTAO} rounded-l-none`} aria-label="Aumentar o tamanho" onClick={() => mudar({ tamanho: Math.min(400, c.tamanho + 2) }, "tamanho")}>
          +
        </button>
      </div>
      <SeletorCor rotulo="Cor do texto" cor={c.cor} paleta={paleta} onCor={(cor) => mudar({ cor })} letra />
      {SEPARADOR}
      <button type="button" className={`${BOTAO} font-bold`} aria-pressed={c.peso >= 700} aria-label="Negrito" onClick={() => mudar({ peso: c.peso >= 700 ? 400 : 800 })}>
        N
      </button>
      <button type="button" className={`${BOTAO} italic`} aria-pressed={c.italico} aria-label="Itálico" onClick={() => mudar({ italico: !c.italico })}>
        I
      </button>
      <button type="button" className={`${BOTAO} line-through`} aria-pressed={c.riscado} aria-label="Riscado" onClick={() => mudar({ riscado: !c.riscado })}>
        S
      </button>
      <button type="button" className={`${BOTAO} text-xs tracking-wide`} aria-pressed={c.maiusculas} aria-label="Maiúsculas" onClick={() => mudar({ maiusculas: !c.maiusculas })}>
        aA
      </button>
      <button
        type="button"
        className={BOTAO}
        aria-label={`Alinhamento: ${c.alinhamento}`}
        title="Alinhamento"
        onClick={() => mudar({ alinhamento: c.alinhamento === "esquerda" ? "centro" : c.alinhamento === "centro" ? "direita" : "esquerda" })}
      >
        <IconeAlinhar alinhamento={c.alinhamento} />
      </button>
      <Pop rotulo="Espaçamento" titulo="Espaçamento" icone={<IconeEspaco />}>
        <div className="space-y-3">
          <Faixa rotulo="Entre as letras" min={-0.1} max={0.5} passo={0.01} valor={c.espacamento} onValor={(v) => mudar({ espacamento: v }, "espacamento")} />
          <Faixa rotulo="Entre as linhas" min={0.7} max={2.5} passo={0.05} valor={c.entrelinha} onValor={(v) => mudar({ entrelinha: v }, "entrelinha")} />
        </div>
      </Pop>
      <Pop rotulo="Destaque" titulo="Destaque" largo>
        <div className="space-y-3">
          <p className="text-xs text-tinta-3">Um trecho do texto em outra cor, como nos modelos.</p>
          <label className="block text-xs font-medium text-tinta-3">
            Trecho
            <input
              value={c.destaque?.trecho ?? ""}
              maxLength={160}
              placeholder="Copie as palavras do texto"
              onChange={(e) => mudar({ destaque: e.target.value ? { trecho: e.target.value, cor: c.destaque?.cor ?? paleta[2] ?? "#ff4a1c" } : null }, "destaque")}
              className="mt-1 h-9 w-full rounded-lg border border-tinta/15 px-2 text-sm"
            />
          </label>
          {c.destaque && !c.texto.includes(c.destaque.trecho) && <p className="text-xs text-pauta-escura">Esse trecho não está no texto.</p>}
          {c.destaque && <SeletorCor rotulo="Cor do destaque" cor={c.destaque.cor} paleta={paleta} onCor={(cor) => mudar({ destaque: { ...c.destaque!, cor } })} embutido />}
        </div>
      </Pop>
    </>
  );
}

/** Botão que abre um painel pequeno abaixo dele. Fecha com Esc ou clicando fora. */
function Pop({
  rotulo,
  titulo,
  icone,
  largo = false,
  onAbrir,
  children,
}: {
  rotulo: string;
  titulo: string;
  icone?: ReactNode;
  largo?: boolean;
  onAbrir?: () => void;
  children: ReactNode | ((fechar: () => void) => ReactNode);
}) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const [lugar, setLugar] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener("pointerdown", fora, true);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);
  const fechar = () => setAberto(false);
  return (
    <div ref={raiz} className="shrink-0">
      <button
        ref={botao}
        type="button"
        aria-expanded={aberto}
        aria-haspopup="dialog"
        title={titulo}
        aria-label={icone ? titulo : undefined}
        onClick={() => {
          // A barra rola na horizontal (overflow): o painel se posiciona fixo, pelo botão.
          const r = botao.current?.getBoundingClientRect();
          if (r) setLugar({ left: Math.max(8, Math.min(r.left, window.innerWidth - (largo ? 300 : 248))), top: r.bottom + 6 });
          if (!aberto) onAbrir?.();
          setAberto((a) => !a);
        }}
        className={`${BOTAO} ${icone ? "" : "max-w-44 border border-tinta/15"}`}
      >
        {icone ?? <span className="truncate">{rotulo}</span>}
        {!icone && (
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        )}
      </button>
      {aberto && lugar && (
        <div
          role="dialog"
          aria-label={titulo}
          className={`fixed z-[80] rounded-2xl border border-tinta/10 bg-white p-3 shadow-[0_20px_50px_-20px_rgba(22,19,15,.35)] ${largo ? "w-[18rem]" : "w-[15rem]"}`}
          style={lugar}
        >
          {typeof children === "function" ? children(fechar) : children}
        </div>
      )}
    </div>
  );
}

/** Cores da marca e um seletor livre. `letra` mostra um "A" com a cor embaixo, como a cor do texto no Canva. */
function SeletorCor({ rotulo, cor, paleta, onCor, letra = false, embutido = false }: { rotulo: string; cor: string; paleta: string[]; onCor: (c: string) => void; letra?: boolean; embutido?: boolean }) {
  const cores = [...new Set([...paleta, "#ffffff", "#16130f"].map((c) => c.toLowerCase()))];
  const grade = (
    <div>
      <p className="text-xs font-medium text-tinta-3">Cores da marca</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {cores.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Usar ${c}`}
            aria-pressed={c === cor.toLowerCase()}
            onClick={() => onCor(c)}
            className="h-8 w-8 rounded-full border border-tinta/15 aria-pressed:ring-2 aria-pressed:ring-tinta aria-pressed:ring-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            style={{ background: c }}
          />
        ))}
        <label className="relative h-8 w-8 cursor-pointer overflow-hidden rounded-full border border-dashed border-tinta/40" title="Outra cor">
          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-sm text-tinta-2">
            +
          </span>
          <input type="color" value={cor} onChange={(e) => onCor(e.target.value)} aria-label="Escolher outra cor" className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
  if (embutido) return grade;
  return (
    <Pop
      rotulo={rotulo}
      titulo={rotulo}
      icone={
        letra ? (
          <span className="flex flex-col items-center leading-none">
            <span className="text-base font-semibold">A</span>
            <span className="mt-0.5 h-1 w-5 rounded-full border border-tinta/15" style={{ background: cor }} />
          </span>
        ) : (
          <span className="h-6 w-6 rounded-md border border-tinta/15" style={{ background: cor }} />
        )
      }
    >
      {grade}
    </Pop>
  );
}

function Faixa({
  rotulo,
  min,
  max,
  passo,
  valor,
  onValor,
  porcento = false,
  vezes = false,
}: {
  rotulo: string;
  min: number;
  max: number;
  passo: number;
  valor: number;
  onValor: (v: number) => void;
  porcento?: boolean;
  /** Mostra como aumento ("2×"). */
  vezes?: boolean;
}) {
  const texto = porcento ? `${Math.round(valor * 100)}%` : vezes ? `${(Math.round(valor * 10) / 10).toLocaleString("pt-BR")}×` : String(Math.round(valor * 100) / 100);
  return (
    <label className="flex shrink-0 items-center gap-2 px-1 text-xs font-medium text-tinta-3">
      <span className="min-w-20 shrink-0">{rotulo}</span>
      {/* 44 px de altura de toque; o trilho visível segue fino. */}
      <input
        type="range"
        min={min}
        max={max}
        step={passo}
        value={valor}
        onChange={(e) => onValor(Number(e.target.value))}
        aria-label={`${rotulo}: ${texto}`}
        aria-valuetext={texto}
        className="h-11 w-28 cursor-pointer accent-[#ff4a1c]"
      />
      <span className="w-10 text-right tabular-nums text-tinta-2">{texto}</span>
    </label>
  );
}

/** Ponto de foco da imagem: onde o recorte se apoia (o rosto, o assunto). */
function Foco({ valor, onValor }: { valor: { x: number; y: number }; onValor: (v: { x: number; y: number }) => void }) {
  return (
    <Pop rotulo="Foco" titulo="Foco do recorte">
      <p className="text-xs text-tinta-3">Escolha o ponto que não pode ser cortado.</p>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Foco do recorte"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(valor.x * 100)}
        aria-valuetext={`${Math.round(valor.x * 100)}% da esquerda, ${Math.round(valor.y * 100)}% do topo`}
        onKeyDown={(e) => {
          const d = e.shiftKey ? 0.1 : 0.02;
          const k = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
          if (!k) return;
          e.preventDefault();
          onValor({ x: Math.min(1, Math.max(0, valor.x + k[0])), y: Math.min(1, Math.max(0, valor.y + k[1])) });
        }}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onValor({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
        }}
        className="relative mt-2 aspect-square w-full cursor-crosshair rounded-xl bg-papel-2 focus-visible:outline-2 focus-visible:outline-pauta"
      >
        <span className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#ff4a1c] shadow" style={{ left: `${valor.x * 100}%`, top: `${valor.y * 100}%` }} />
      </div>
    </Pop>
  );
}

// ---------- Ícones (traço de 1,8 px, como os das abas) ----------

const traco = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

function IconeAlinhar({ alinhamento }: { alinhamento: CamadaTexto["alinhamento"] }) {
  const linhas = alinhamento === "centro" ? ["M4 6h16", "M7 10h10", "M4 14h16", "M7 18h10"] : alinhamento === "direita" ? ["M4 6h16", "M10 10h10", "M4 14h16", "M10 18h10"] : ["M4 6h16", "M4 10h10", "M4 14h16", "M4 18h10"];
  return (
    <svg {...traco}>
      {linhas.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
function IconeEspaco() {
  return (
    <svg {...traco}>
      <path d="M4 7h16M4 12h16M4 17h16M2 4v16M22 4v16" />
    </svg>
  );
}
function IconeTransparencia() {
  return (
    <svg {...traco}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 12h16M12 4v16" strokeDasharray="2 2" />
    </svg>
  );
}
function IconeCamadas() {
  return (
    <svg {...traco}>
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 13l9 5 9-5" />
    </svg>
  );
}
function IconeCadeado({ aberto }: { aberto: boolean }) {
  return (
    <svg {...traco}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d={aberto ? "M8 11V7a4 4 0 0 1 7.5-2" : "M8 11V7a4 4 0 0 1 8 0v4"} />
    </svg>
  );
}
function IconeDuplicar() {
  return (
    <svg {...traco}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  );
}
function IconeLixo() {
  return (
    <svg {...traco}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}
