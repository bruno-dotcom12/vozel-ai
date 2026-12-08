"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { RENDER, duracaoFinalMs, trechosFinais, type EdicaoVideo, type EstiloLegenda, type Transcricao } from "@/lib/video/contrato";
import { TINTA, VISUAL_CAPA, VISUAL_GANCHO, VISUAL_LEGENDA, corDaFaixa, corDaFalada, layoutDaCapa, visualDoGancho, type VisualDoGancho } from "@/lib/video/estilos-legenda";
import { ESCALAS_LEGENDA } from "@/lib/video/estilos-edicao";
import { planoDeMovimento, escalaNoInstante } from "@/lib/video/movimento";
import { semCortesDeEnquadre } from "@/lib/video/ritmo";
import { montserratCapa } from "./fonte-capa";
import { classesFontesGancho, familiaDoGancho } from "./fontes-gancho";
import { emPorFontsize } from "./metricas-fontes";
import { blocosDaLegenda, escalaDaReceita, palavrasChave, palavrasDoGancho, palavrasFinais } from "@/lib/video/legenda";
import { receitaDeLegenda } from "@/lib/video/legenda-catalogo";
import { LegendaDaReceitaNaTela } from "./LegendaDaReceitaNaTela";
import { tempoLegivel } from "@/lib/client/video";
import { blocoNoInstante, instanteTocavel, paraFinal, paraOriginal } from "./linha-do-tempo";

/** Área segura do Reels em % do quadro (o render usa os mesmos números em px de 1080x1920). */
const SEGURA = {
  topo: (RENDER.area_segura.topo / RENDER.altura) * 100,
  base: (RENDER.area_segura.base / RENDER.altura) * 100,
  esquerda: (RENDER.area_segura.esquerda / RENDER.largura) * 100,
  direita: (RENDER.area_segura.direita / RENDER.largura) * 100,
};

const familia = (fonte: string) => `"${fonte}", var(--font-display), ui-sans-serif, system-ui, sans-serif`;

/**
 * O libass faz a altura OS/2 win da fonte igual ao Fontsize; o CSS faz o em. Para a prévia ter o tamanho do MP4, o
 * font-size do CSS é o tamanho da tabela vezes em / Fontsize da fonte do render (metricas-fontes.ts, dos arquivos).
 */
const fatorDoRender = (fonte: string) => emPorFontsize(fonte);

/** "#RRGGBB" com opacidade para o CSS. */
function comOpacidade(hex: string, opacidade: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${opacidade})`;
}

/**
 * Uma legenda na tela, no estilo escolhido, lida da tabela única (estilos-legenda.ts) que o render também usa:
 * tamanhos em cqw (largura do quadro), caixa reta, palavra falada na cor da marca ajustada para ler bem.
 * `escala` aumenta tudo nas miniaturas dos estilos.
 */
export function LegendaNaTela({
  palavras,
  falada,
  estilo,
  cor,
  fonte,
  escala = 1,
  chave,
}: {
  palavras: { indice: number; texto: string }[];
  falada: number;
  estilo: EstiloLegenda;
  cor: string;
  fonte: string;
  escala?: number;
  /** Palavras-chave do estilo de edição (número, palavra grifada do gancho): 12% maiores, como no render. */
  chave?: Set<number>;
}) {
  const v = VISUAL_LEGENDA[estilo];
  const cq = (n: number) => `${n * escala}cqw`;
  const fator = fatorDoRender(fonte);
  const destaque = v.destaque === "cor" ? corDaFalada(cor, estilo) : null;
  const letra: CSSProperties = {
    color: v.cor,
    ...(v.contorno ? { WebkitTextStroke: `${cq(v.contorno)} ${TINTA}`, paintOrder: "stroke fill" } : null),
    ...(v.sombra ? { textShadow: `0 ${cq(0.35)} ${cq(1.6)} rgb(0 0 0 / 0.55)` } : null),
  };
  const texto = palavras.map((p, k) => {
    const agora = k === falada;
    const futura = falada >= 0 && k > falada;
    const ehChave = chave?.has(p.indice) ?? false;
    const crescer = agora ? Math.max(v.escala_falada, ehChave ? 1.12 : 1) : ehChave ? 1.12 : 1;
    return (
      <span key={p.indice}>
        {k > 0 && " "}
        <span
          style={{
            display: "inline-block",
            ...(agora && destaque ? { color: destaque } : ehChave && !v.destaque ? { color: corDaFalada(cor, estilo) } : null),
            opacity: futura ? v.opacidade_futuras : 1,
            transform: crescer !== 1 ? `scale(${crescer})${agora ? " translateY(-4%)" : ""}` : "scale(1)",
            transition: v.escala_falada !== 1 ? "transform 160ms cubic-bezier(0.16, 1, 0.3, 1), color 120ms" : undefined,
          }}
        >
          {p.texto}
        </span>
      </span>
    );
  });
  return (
    <p
      style={{
        fontFamily: familia(fonte),
        fontSize: cq(v.tamanho * fator),
        fontWeight: v.negrito ? 800 : 500,
        lineHeight: v.caixa ? 1.5 : 1.14,
        textAlign: "center",
        overflowWrap: "anywhere",
        // Com caixa, a base da caixa (não a da letra) fica na altura da tabela, como no render.
        paddingBottom: v.caixa ? cq(v.caixa.folga) : undefined,
        ...letra,
      }}
    >
      {v.caixa ? (
        <span
          style={{
            background: comOpacidade(v.caixa.cor, v.caixa.opacidade),
            padding: `${cq(v.caixa.folga)} ${cq(v.caixa.folga * 1.6)}`,
            boxDecorationBreak: "clone",
            WebkitBoxDecorationBreak: "clone",
          }}
        >
          {texto}
        </span>
      ) : (
        texto
      )}
    </p>
  );
}

/** Texto do gancho (e da capa) escrito na tela: caixa branca reta, como o render. */
export function TextoNaTela({ texto, fonte, escala = 1, className = "" }: { texto: string; fonte: string; escala?: number; className?: string }) {
  const cq = (n: number) => `${n * escala}cqw`;
  const fator = fatorDoRender(fonte);
  const g = VISUAL_GANCHO;
  return (
    <p
      className={className}
      style={{
        fontFamily: familia(fonte),
        fontSize: cq(g.tamanho * fator),
        fontWeight: g.negrito ? 800 : 500,
        lineHeight: 1.08,
        letterSpacing: "-0.01em",
        color: g.cor,
        background: comOpacidade(g.caixa.cor, g.caixa.opacidade),
        padding: `${cq(g.caixa.folga * 0.8)} ${cq(g.caixa.folga * 1.3)}`,
        textAlign: "center",
        overflowWrap: "anywhere",
      }}
    >
      {texto}
    </p>
  );
}

/**
 * O gancho com o estilo de edição (Rodada 15): a letra, o tamanho, a caixa ou o contorno, a caixa alta e o grifo do
 * viral (visualDoGancho, a mesma conta do .ass do render). Sem estilo, o gancho de antes (TextoNaTela).
 */
export function GanchoNaTela({ texto, visual, fonteLegenda, className = "" }: { texto: string; visual: VisualDoGancho; fonteLegenda: string; className?: string }) {
  const fonte = visual.fonte ?? fonteLegenda;
  const { palavras, grifo } = palavrasDoGancho(texto, visual);
  const fator = fatorDoRender(fonte);
  const cq = (n: number) => `${n}cqw`;
  const letra: CSSProperties = {
    color: visual.cor,
    ...(visual.contorno ? { WebkitTextStroke: `${cq(visual.contorno)} ${TINTA}`, paintOrder: "stroke fill" } : null),
    ...(visual.sombra ? { textShadow: `0 ${cq(0.35)} ${cq(1.6)} rgb(0 0 0 / 0.55)` } : null),
  };
  return (
    <p
      data-testid="gancho-na-tela"
      className={className}
      style={{
        fontFamily: familiaDoGancho(fonte),
        fontSize: cq(visual.tamanho * fator),
        // O .ass pede negrito e o libass pega o arquivo de 700 (assets/fonts); 800 sairia mais grosso que o MP4.
        fontWeight: 700,
        lineHeight: 1.08,
        letterSpacing: "-0.01em",
        textAlign: "center",
        overflowWrap: "anywhere",
        ...(visual.caixa ? { background: comOpacidade(visual.caixa.cor, visual.caixa.opacidade), padding: `${cq(visual.caixa.folga * 0.8)} ${cq(visual.caixa.folga * 1.3)}` } : null),
        ...letra,
      }}
    >
      {palavras.map((p, k) => (
        <span key={`${k}-${p}`}>
          {k > 0 && " "}
          {k === grifo && visual.grifo ? (
            <span style={{ color: visual.grifo.cor, ...(visual.grifo.caixa ? { background: visual.grifo.caixa, padding: `0 ${cq(0.6)}`, WebkitTextStroke: "0", textShadow: "none" } : null) }}>{p}</span>
          ) : (
            p
          )}
        </span>
      ))}
    </p>
  );
}

/** Quadro de câmera do vídeo de exemplo (sem arquivo): luz de janela e a silhueta de quem fala. */
export function CameraDeExemplo({ respirando = false }: { respirando?: boolean }) {
  return (
    <div aria-hidden="true" className="absolute inset-0" style={{ background: "radial-gradient(120% 70% at 30% 18%, #c9a57e 0%, #7a5f45 34%, #3a2f25 68%, #1d1813 100%)" }}>
      <div className="absolute inset-y-0 left-0 w-[38%] opacity-40" style={{ background: "linear-gradient(90deg, #f3dcb8, transparent)" }} />
      <svg
        viewBox="0 0 90 160"
        className="absolute inset-x-0 bottom-0 h-[78%] w-full"
        style={respirando ? { animation: "respira-camera 4.2s ease-in-out infinite", transformOrigin: "50% 100%" } : undefined}
        preserveAspectRatio="xMidYMax meet"
      >
        <defs>
          <linearGradient id="pele-exemplo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8a6a50" />
            <stop offset="1" stopColor="#4a3a2d" />
          </linearGradient>
        </defs>
        <path d="M8 160 C10 128 24 112 45 110 C66 112 80 128 82 160 Z" fill="#241d17" />
        <rect x="38" y="92" width="14" height="22" rx="6" fill="#5a4636" />
        <ellipse cx="45" cy="72" rx="19" ry="23" fill="url(#pele-exemplo)" />
        <path d="M26 66 C26 46 38 40 47 40 C60 40 66 50 64 64 C58 56 46 54 34 58 Z" fill="#1f1812" />
      </svg>
      <EstilosDaPrevia />
    </div>
  );
}

/** Animações da prévia (o React junta as cópias pelo href). */
function EstilosDaPrevia() {
  return (
    <style href="vozel-previa" precedence="default">
      {`.faixa-previa{-webkit-appearance:none;appearance:none;background:transparent}.faixa-previa::-webkit-slider-runnable-track{height:4px;border-radius:9999px;background:linear-gradient(to right,var(--color-pauta) var(--cheio,0%),color-mix(in srgb,var(--color-tinta) 15%,transparent) var(--cheio,0%))}.faixa-previa::-moz-range-track{height:4px;border-radius:9999px;background:color-mix(in srgb,var(--color-tinta) 15%,transparent)}.faixa-previa::-moz-range-progress{height:4px;border-radius:9999px;background:var(--color-pauta)}.faixa-previa::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;margin-top:-6px;border-radius:9999px;background:var(--color-tinta);border:2px solid var(--color-papel)}.faixa-previa::-moz-range-thumb{width:14px;height:14px;border-radius:9999px;background:var(--color-tinta);border:2px solid var(--color-papel)}.faixa-previa:focus-visible{outline:none}.faixa-previa:focus-visible::-webkit-slider-thumb{outline:2px solid var(--color-pauta);outline-offset:2px}@keyframes gancho-entra{from{transform:scale(0.94) rotate(-1.5deg)}to{transform:none}}@keyframes respira-camera{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-0.6%) scale(1.006)}}@media (prefers-reduced-motion: reduce){[style*="respira-camera"]{animation:none!important}}`}
    </style>
  );
}

/** Os botões do Reels por cima do vídeo, para ver que nada importante fica embaixo deles. */
function BotoesDoReels() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div
        className="absolute rounded-[3cqw] border border-dashed border-white/55"
        style={{ top: `${SEGURA.topo}%`, bottom: `${SEGURA.base}%`, left: `${SEGURA.esquerda}%`, right: `${SEGURA.direita}%` }}
      />
      <div className="absolute flex flex-col items-center gap-[5cqw]" style={{ right: "3.5%", bottom: "13%" }}>
        {["M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z", "M5 5h14v10H9l-4 4Z", "M4 12 20 4l-6 16-3-7Z", "M6 12h.01M12 12h.01M18 12h.01"].map((d) => (
          <svg key={d} viewBox="0 0 24 24" className="h-[7.5cqw] w-[7.5cqw] fill-none stroke-white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d={d} />
          </svg>
        ))}
      </div>
      <div className="absolute space-y-[1.6cqw]" style={{ left: "4.5%", bottom: "4.5%", width: "62%" }}>
        <div className="flex items-center gap-[2cqw]">
          <span className="h-[6.5cqw] w-[6.5cqw] rounded-full bg-white/80" />
          <span className="h-[2.4cqw] w-[30%] rounded-full bg-white/80" />
        </div>
        <span className="block h-[2cqw] w-full rounded-full bg-white/55" />
        <span className="block h-[2cqw] w-[70%] rounded-full bg-white/55" />
      </div>
    </div>
  );
}

export interface ControlePrevia {
  /** Vai para um instante do original e pausa. */
  irPara: (ms: number) => void;
  /** Instante atual, no tempo do original. */
  agora: () => number;
}

/**
 * Prévia do vídeo final sem gerar arquivo: toca o original pulando os cortes e o aparar, com o gancho nos 3 primeiros
 * segundos e a legenda no estilo escolhido por cima. Sem arquivo (ou num formato que o navegador não abre, como HEVC
 * no Chrome do computador), toca pelo relógio sobre um quadro de câmera.
 */
export function Previa({
  src,
  edicao: edicaoDaTela,
  transcricao,
  ref,
  className = "",
  classeQuadro = "",
  onDuracao,
  semGancho = false,
}: {
  src: string | null;
  edicao: EdicaoVideo;
  transcricao: Transcricao;
  ref?: Ref<ControlePrevia>;
  className?: string;
  /** Largura do quadro 9:16 (os controles ficam na largura toda). */
  classeQuadro?: string;
  /** Duração do arquivo, quando o navegador lê (a prévia provisória, antes da edição chegar, usa). */
  onDuracao?: (ms: number) => void;
  /** Gancho da IA ainda vindo: não desenha o provisório. */
  semGancho?: boolean;
}) {
  // Sem movimento, o render junta os cortes curtos que só valem com a troca de enquadre (tarefas.ts edicaoParaRender):
  // a prévia toca o mesmo.
  const edicao = useMemo(
    () => (edicaoDaTela.estilo_edicao?.movimento === "nenhum" ? { ...edicaoDaTela, trechos: semCortesDeEnquadre(edicaoDaTela.trechos, transcricao.palavras) } : edicaoDaTela),
    [edicaoDaTela, transcricao],
  );
  const trechos = useMemo(() => trechosFinais(edicao), [edicao]);
  // O estilo de edição (Rodada 14B/15): a prévia mostra o que o render faz com ele. O gancho com a letra e o grifo do
  // viral, o tamanho e a janela da legenda, as palavras-chave maiores e o zoom (punch-in e o enquadre que troca no corte).
  const ee = edicao.estilo_edicao;
  const visualGancho = useMemo(() => (ee ? visualDoGancho(ee, edicao.legenda.cor_destaque) : null), [ee, edicao.legenda.cor_destaque]);
  // Banca 14: com receita escolhida, o corpo da letra é o da receita × o tamanho do founder (o mesmo cálculo do render).
  const receita = edicao.legenda.receita ? receitaDeLegenda(edicao.legenda.receita) : undefined;
  const escalaLegenda = receita ? escalaDaReceita(receita, edicao.legenda.tamanho_pct) : ee ? ESCALAS_LEGENDA[ee.legenda_tamanho] : 1;
  // Os mesmos blocos do render, no tempo do vídeo final.
  const finais = useMemo(() => palavrasFinais(edicao, transcricao), [transcricao, edicao]);
  const blocos = useMemo(
    () => blocosDaLegenda(finais, edicao.legenda.estilo, edicao.legenda.palavras_por_bloco, ee ? { janelaMs: ee.legenda_janela_ms, escala: escalaLegenda } : {}),
    [finais, edicao.legenda.estilo, edicao.legenda.palavras_por_bloco, ee, escalaLegenda],
  );
  const grifadas = useMemo(() => {
    if (!visualGancho) return [];
    const g = palavrasDoGancho(edicao.gancho_tela.texto, visualGancho);
    return g.grifo >= 0 ? [g.palavras[g.grifo]] : [];
  }, [visualGancho, edicao.gancho_tela.texto]);
  const chave = useMemo(() => (ee?.palavra_chave ? palavrasChave(finais, grifadas) : undefined), [ee, finais, grifadas]);
  const zooms = useMemo(() => (ee && ee.movimento !== "nenhum" ? planoDeMovimento(edicao, transcricao, { grifadas }).zooms : []), [ee, edicao, transcricao, grifadas]);
  const totalMs = duracaoFinalMs(edicao);
  const video = useRef<HTMLVideoElement>(null);
  const [semImagem, setSemImagem] = useState(!src);
  const [tocando, setTocando] = useState(false);
  const [t, setT] = useState(() => trechos[0]?.ini_ms ?? 0);
  const [reels, setReels] = useState(false);
  const relogio = useRef({ t, ultimo: 0 });
  useEffect(() => {
    relogio.current.t = t;
  }, [t]);
  const comVideo = !!src && !semImagem;

  const ir = useCallback(
    (ms: number) => {
      const alvo = instanteTocavel(trechos, ms) ?? trechos[0]?.ini_ms ?? 0;
      relogio.current.t = alvo;
      setT(alvo);
      if (comVideo && video.current) video.current.currentTime = alvo / 1000;
    },
    [trechos, comVideo],
  );

  useImperativeHandle(ref, () => ({
    irPara: (ms) => {
      setTocando(false);
      video.current?.pause();
      ir(ms);
    },
    agora: () => relogio.current.t,
  }));

  // O aparar ou os cortes mudaram: o instante atual pode ter saído do vídeo.
  useEffect(() => {
    if (instanteTocavel(trechos, relogio.current.t) !== relogio.current.t) ir(relogio.current.t);
  }, [trechos, ir]);

  useEffect(() => {
    if (!tocando) return;
    let quadro = 0;
    relogio.current.ultimo = performance.now();
    const passo = (agora: number) => {
      const dt = agora - relogio.current.ultimo;
      relogio.current.ultimo = agora;
      const v = video.current;
      const bruto = comVideo && v ? v.currentTime * 1000 : relogio.current.t + dt;
      const alvo = instanteTocavel(trechos, bruto);
      if (alvo == null) {
        setTocando(false);
        v?.pause();
        ir(trechos[0]?.ini_ms ?? 0);
        return;
      }
      if (comVideo && v && alvo - bruto > 40) v.currentTime = alvo / 1000;
      relogio.current.t = alvo;
      setT(alvo);
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [tocando, trechos, comVideo, ir]);

  function alternar() {
    if (tocando) {
      setTocando(false);
      video.current?.pause();
      return;
    }
    if (comVideo && video.current) {
      video.current.play().catch(() => setSemImagem(true));
    }
    setTocando(true);
  }

  const final = paraFinal(trechos, t);
  // Gancho com lacuna ("[quem]") ainda não é frase: não aparece.
  const noGancho = !semGancho && edicao.gancho_tela.texto.trim() && !/\[[^\]]*\]/.test(edicao.gancho_tela.texto) && final < edicao.gancho_tela.fim_ms;
  const naTela = blocoNoInstante(blocos, final);
  const visual = VISUAL_LEGENDA[edicao.legenda.estilo];
  // Zoom do plano no instante (o render amplia em volta do meio da largura e de 35% da altura; a legenda não amplia).
  const zoom = escalaNoInstante(zooms, final);
  const camera: CSSProperties | undefined = zoom > 1.001 ? { transform: `scale(${zoom})`, transformOrigin: "50% 35%" } : undefined;

  return (
    <div className={className}>
      <div
        className={`relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-[1.6rem] bg-tinta shadow-[0_18px_40px_-18px_rgb(22_19_15/0.55)] [container-type:inline-size] ${classesFontesGancho} ${classeQuadro}`}
      >
        <div data-testid="camera-da-previa" className="absolute inset-0" style={camera}>
        {src && !semImagem ? (
          <video
            ref={video}
            src={src}
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-cover"
            onLoadedMetadata={(e) => {
              e.currentTarget.currentTime = t / 1000;
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) onDuracao?.(Math.round(e.currentTarget.duration * 1000));
            }}
            onError={() => setSemImagem(true)}
            onPause={() => setTocando(false)}
          />
        ) : (
          <CameraDeExemplo respirando={tocando} />
        )}
        </div>

        {noGancho && visualGancho && (
          <div
            className="absolute flex justify-center"
            style={
              visualGancho.posicao === "centro"
                ? { top: "40%", transform: "translateY(-50%)", left: `${SEGURA.esquerda}%`, right: `${SEGURA.direita}%` }
                : { top: `${SEGURA.topo + visualGancho.abaixo_do_topo}%`, left: `${SEGURA.esquerda}%`, right: `${SEGURA.direita}%` }
            }
          >
            <GanchoNaTela texto={edicao.gancho_tela.texto} visual={visualGancho} fonteLegenda={edicao.legenda.fonte} className="max-w-full [animation:gancho-entra_.35s_cubic-bezier(0.16,1,0.3,1)_both]" />
          </div>
        )}
        {noGancho && !visualGancho && (
          <div className="absolute flex justify-center" style={{ top: `${SEGURA.topo + VISUAL_GANCHO.abaixo_do_topo}%`, left: `${SEGURA.esquerda}%`, right: `${SEGURA.direita}%` }}>
            <TextoNaTela texto={edicao.gancho_tela.texto} fonte={edicao.legenda.fonte} className="max-w-full [animation:gancho-entra_.35s_cubic-bezier(0.16,1,0.3,1)_both]" />
          </div>
        )}

        {naTela && (
          <div
            data-testid="legenda-na-tela"
            className="absolute flex justify-center"
            style={{ bottom: `${SEGURA.base + visual.acima_da_base}%`, left: `${SEGURA.esquerda}%`, right: `${SEGURA.direita}%` }}
          >
            {receita ? (
              <LegendaDaReceitaNaTela receita={receita.id} palavras={naTela.bloco.palavras} falada={naTela.falada} acento={edicao.legenda.cor_destaque} tamanhoPct={edicao.legenda.tamanho_pct} />
            ) : (
              <LegendaNaTela palavras={naTela.bloco.palavras} falada={naTela.falada} estilo={edicao.legenda.estilo} cor={edicao.legenda.cor_destaque} fonte={edicao.legenda.fonte} escala={escalaLegenda} chave={chave} />
            )}
          </div>
        )}

        {reels && <BotoesDoReels />}
        <EstilosDaPrevia />

        <button
          type="button"
          onClick={alternar}
          aria-label={tocando ? "Pausar a prévia" : "Tocar a prévia"}
          className="absolute inset-0 flex items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-limao"
        >
          {!tocando && (
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-tinta shadow-lg backdrop-blur-sm">
              <svg viewBox="0 0 24 24" className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
              </svg>
            </span>
          )}
        </button>
      </div>

      <div className="mt-2 flex items-center gap-2.5">
        <input
          type="range"
          aria-label="Ponto do vídeo final"
          aria-valuetext={tempoLegivel(Math.min(final, totalMs))}
          min={0}
          max={Math.max(1, totalMs)}
          step={100}
          value={Math.min(final, totalMs)}
          onChange={(e) => ir(paraOriginal(trechos, Number(e.target.value)))}
          className="faixa-previa h-11 min-w-0 flex-1 cursor-pointer"
          style={{ ["--cheio" as string]: `${totalMs ? (Math.min(final, totalMs) / totalMs) * 100 : 0}%` }}
        />
        <span className="shrink-0 font-mono text-xs tabular-nums text-tinta-2">
          {tempoLegivel(final)} / {tempoLegivel(totalMs)}
        </span>
        <button
          type="button"
          aria-pressed={reels}
          onClick={() => setReels((r) => !r)}
          title="Mostra os botões do Reels por cima, para ver que nada fica embaixo deles"
          className={`inline-flex h-11 shrink-0 items-center rounded-full border px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${reels ? "border-tinta bg-tinta text-papel" : "border-tinta/20 text-tinta-2 hover:border-tinta/40"}`}
        >
          Botões do Reels
        </button>
      </div>
      {src && semImagem && <p className="mt-1 text-xs text-tinta-3">Este navegador não mostra o seu vídeo; o arquivo final sai normal.</p>}
    </div>
  );
}

/**
 * Capa do Reels no estilo P2, igual ao render (tabela VISUAL_CAPA da Lente): o quadro escolhido ampliado em torno do
 * topo (o rosto cresce, o topo quase não mexe), contraste, cor e vinheta; o título em faixas na cor da marca, acima da
 * cabeça, em Montserrat 900, com as mesmas quebras de linha do render (linhasDaCapa).
 */
export function CapaPrevia({
  src,
  imagem = null,
  quadroMs,
  texto,
  cor,
  rosto = null,
}: {
  src: string | null;
  imagem?: string | null;
  quadroMs: number;
  texto: string;
  cor: string;
  /** Rosto medido pelo servidor NESTE quadro: o título foge dele. Sem medida (ou outro quadro), a posição padrão. */
  rosto?: EdicaoVideo["capa"]["rosto"] | null;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [semImagem, setSemImagem] = useState(!src);
  useEffect(() => {
    if (video.current && video.current.readyState >= 1) video.current.currentTime = quadroMs / 1000;
  }, [quadroMs]);
  const c = VISUAL_CAPA;
  // As linhas, o tamanho e a altura do título como o render (layoutDaCapa da Lente: acima da cabeça, na testa ou abaixo).
  const { linhas, tamanho, centro_pct } = layoutDaCapa(texto, rosto && rosto.quadro_ms === quadroMs ? rosto : null);
  const familiaCapa = `var(--font-montserrat-capa), "${c.fonte}", ui-sans-serif, system-ui, sans-serif`;
  const fator = fatorDoRender(c.fonte);
  const faixa = corDaFaixa(cor);
  // Centros das linhas a `entrelinha` tamanhos de distância; cada faixa tem a letra + folga em cima e embaixo.
  const passo = c.entrelinha * tamanho;
  const alturaFaixa = tamanho + 2 * c.faixa.folga;
  const quadro = {
    transform: `scale(${c.recorte.zoom})`,
    transformOrigin: `${c.recorte.origem_x_pct}% ${c.recorte.origem_y_pct}%`,
    filter: `contrast(${c.ajuste.contraste}) saturate(${c.ajuste.saturacao}) brightness(${1 + c.ajuste.brilho})`,
  };
  return (
    <div className={`relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-tinta [container-type:inline-size] ${montserratCapa.variable}`}>
      <div className="absolute inset-0" style={quadro}>
        {imagem ? (
          // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2 (1 h), sem otimização do Next
          <img src={imagem} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : src && !semImagem ? (
          <video
            ref={video}
            src={src}
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-cover"
            onLoadedMetadata={(e) => (e.currentTarget.currentTime = quadroMs / 1000)}
            onError={() => setSemImagem(true)}
          />
        ) : (
          <CameraDeExemplo />
        )}
      </div>
      {/* Vinheta: as bordas escurecem como o vignette do ffmpeg. */}
      <div aria-hidden="true" className="absolute inset-0" style={{ background: "radial-gradient(ellipse 75% 65% at 50% 50%, transparent 55%, rgb(0 0 0 / 0.42) 100%)" }} />
      {linhas.length > 0 && (
        <div
          data-testid="titulo-da-capa"
          className="absolute flex flex-col items-center"
          style={{ top: `${centro_pct}%`, left: `${SEGURA.esquerda}%`, right: `${SEGURA.direita}%`, transform: "translateY(-50%)" }}
        >
          {linhas.map((l, k) => (
            <span
              key={`${k}-${l}`}
              style={{
                fontFamily: familiaCapa,
                fontWeight: c.peso,
                // A letra no tamanho do render; a linha (e a faixa em volta) na altura que o libass usa.
                fontSize: `${tamanho * fator}cqw`,
                lineHeight: `${tamanho}cqw`,
                color: faixa.texto,
                background: faixa.faixa,
                padding: `${c.faixa.folga}cqw`,
                marginTop: k ? `${passo - alturaFaixa}cqw` : undefined,
                whiteSpace: "nowrap",
              }}
            >
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
