/* eslint-disable @next/next/no-img-element */
// Rodada 14: pinta no Satori o diagrama de uma lâmina (pecas/lamina.ts). Só flexbox, posição absoluta e o subconjunto
// de CSS do Satori. Cada texto já vem medido; aqui ele vira palavras em flex-wrap, com o grifo no estilo do viral.
import type { CSSProperties, ReactNode } from "react";
import { palavrasMarcadas } from "../plano-capa";
import type { Diagrama, Elemento, GrifoDesenho, TextoDesenho, Traco } from "./diagrama";

const abs = (e: { x: number; y: number; w: number; h: number }): CSSProperties => ({ position: "absolute", left: e.x, top: e.y, width: e.w, height: e.h });

function Svg({ e }: { e: Extract<Elemento, { tipo: "svg" }> }) {
  const filho = (t: Traco, k: number): ReactNode => {
    const comum = { fill: t.fill ?? (t.stroke ? "none" : "currentColor"), stroke: t.stroke, strokeWidth: t.sw, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    if (t.el === "path") return <path key={k} d={t.d} {...comum} />;
    if (t.el === "circle") return <circle key={k} cx={t.cx} cy={t.cy} r={t.r} {...comum} />;
    return <rect key={k} x={t.x} y={t.y} width={t.width} height={t.height} rx={t.rx} {...comum} />;
  };
  return (
    <div style={{ display: "flex", ...abs(e) }}>
      <svg width={e.w} height={e.h} viewBox={e.viewBox}>
        {e.tracos.map(filho)}
      </svg>
    </div>
  );
}

/** Estilo de uma palavra (ou grupo) grifada. */
function estiloGrifo(g: GrifoDesenho, t: TextoDesenho, proxMarcada: boolean): CSSProperties {
  const fs = t.fs;
  const gap = fs * t.vao;
  const pad = fs * 0.06;
  const direita = pad + (proxMarcada ? gap : 0);
  // Faixa de cor atrás da palavra; `angulo` perto de 180 inclina a faixa de leve (o traço feito à mão, R15).
  const faixa = (de: number, ate: number, angulo = 180): CSSProperties => ({
    display: "flex",
    backgroundImage: `linear-gradient(${angulo}deg, rgba(0,0,0,0) ${de}%, ${g.cor} ${de}%, ${g.cor} ${ate}%, rgba(0,0,0,0) ${ate}%)`,
    padding: `0 ${direita}px 0 ${pad}px`,
    margin: `0 ${-direita}px 0 ${-pad}px`,
  });
  switch (g.estilo) {
    case "cor":
      return { display: "flex", color: g.cor };
    case "negrito":
      return { display: "flex", fontWeight: t.pesoForte };
    case "sublinhado":
      // R15: sublinhado grosso, contínuo de palavra a palavra (o inclinado por palavra saía em degraus).
      return { ...faixa(82, 94), color: g.naCor };
    case "caixa":
      return { ...faixa(4, 100), color: g.naCor };
    case "circulo":
      return { display: "flex", border: `${Math.max(3, fs * 0.07)}px solid ${g.cor}`, borderRadius: 9999, padding: `0 ${fs * 0.16}px`, margin: `${-fs * 0.04}px ${-fs * 0.16}px` };
    default:
      // Marca-texto: a faixa cobre a parte de baixo da letra, como caneta, contínua de palavra a palavra.
      return { ...faixa(40, 92), color: g.naCor };
  }
}

function Texto({ t }: { t: TextoDesenho }) {
  const justify = t.alinhamento === "centro" ? "center" : t.alinhamento === "direita" ? "flex-end" : "flex-start";
  const sombra = t.sombra ? { textShadow: `0 ${t.fs * 0.04}px ${t.fs * 0.22}px rgba(0,0,0,0.45)` } : {};
  return (
    <div style={{ display: "flex", flexDirection: "column", ...abs({ ...t, h: t.h + t.fs * 0.2 }) }}>
      {t.paragrafos.map((p, k) => {
        if (!p.trim()) return <div key={k} style={{ display: "flex", height: t.fs * t.lh * 0.5 }} />;
        const palavras = palavrasMarcadas(p, t.grifo?.trecho);
        // Título sem grifo neste parágrafo: texto corrido com quebra equilibrada (o Satori mede as linhas de verdade),
        // o que acaba com a palavra sozinha na última linha ("só / seus?") sem mudar o número de linhas (M8).
        // O equilíbrio do Satori não respeita o espaço que não quebra ("R$ 2.200" equilibrado como duas linhas saía
        // deslocado e cortado pela borda): parágrafo com palavras unidas ou de uma palavra só fica com a quebra comum,
        // que é a medida (a junção já tira a viúva).
        const equilibra = !/ /.test(p) && p.trim().split(/ +/).length > 1;
        if (t.campo === "titulo" && !palavras.some((w) => w.marcada)) {
          return (
            <div
              key={k}
              style={{
                display: "flex",
                width: t.w,
                justifyContent: justify,
                textAlign: t.alinhamento === "centro" ? "center" : t.alinhamento === "direita" ? "right" : "left",
                ...(equilibra ? { textWrap: "balance" as const } : {}),
                fontFamily: t.familia,
                fontWeight: t.peso,
                fontSize: t.fs,
                lineHeight: t.lh,
                color: t.cor,
                letterSpacing: t.espacamento,
                ...sombra,
              }}
            >
              {palavras.map((w) => w.palavra).join(" ")}
            </div>
          );
        }
        return (
          <div
            key={k}
            style={{
              display: "flex",
              flexWrap: "wrap",
              width: t.w,
              justifyContent: justify,
              columnGap: t.fs * t.vao,
              fontFamily: t.familia,
              fontWeight: t.peso,
              fontSize: t.fs,
              lineHeight: t.lh,
              color: t.cor,
              letterSpacing: t.espacamento,
              ...sombra,
            }}
          >
            {palavras.map((w, i) => (
              <div key={i} style={w.marcada && t.grifo ? estiloGrifo(t.grifo, t, !!palavras[i + 1]?.marcada) : { display: "flex" }}>
                {w.palavra}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Peca({ e, imagens }: { e: Elemento; imagens: Record<string, string | null | undefined> }) {
  switch (e.tipo) {
    case "caixa":
      return (
        <div
          style={{
            display: "flex",
            ...abs(e),
            ...(e.degrade ? { backgroundImage: e.degrade } : { background: e.cor }),
            ...(e.raio ? { borderRadius: e.raio } : {}),
            ...(e.borda ? { border: `${e.borda.largura}px solid ${e.borda.cor}` } : {}),
            ...(e.sombra ? { boxShadow: `0 ${e.h * 0.004 + 4}px ${e.h * 0.02 + 10}px rgba(0,0,0,0.16)` } : {}),
          }}
        />
      );
    case "imagem": {
      const src = imagens[e.chave];
      if (!src) return null;
      return <img src={src} alt="" style={{ ...abs(e), objectFit: e.ajuste, objectPosition: e.foco ?? "50% 50%", ...(e.raio ? { borderRadius: e.raio } : {}) }} />;
    }
    case "svg":
      return <Svg e={e} />;
    case "texto":
      return <Texto t={e} />;
  }
}

/** A lâmina pintada. `imagens`: data URIs por chave ("lamina:<i>", "autor", "logo"). */
export function Desenho({ d, imagens }: { d: Diagrama; imagens: Record<string, string | null | undefined> }) {
  return (
    <div style={{ display: "flex", position: "relative", width: d.w, height: d.h, overflow: "hidden", background: d.fundo }}>
      {d.elementos.map((e, k) => (
        <Peca key={k} e={e} imagens={imagens} />
      ))}
    </div>
  );
}
