"use client";

import type { CSSProperties } from "react";
import { receitaDeLegenda, visualDaReceita, type IdDaReceitaDeLegenda } from "@/lib/video/legenda-catalogo";
import { classesFontesReceita, familiaDaReceita } from "./fontes-receita";
import { emPorFontsize } from "./metricas-fontes";

const BASE_EM_FONTSIZE: Record<string, string> = { "Inter ExtraBold": "Inter", "Inter Medium": "Inter", "Montserrat ExtraBold": "Montserrat", "Montserrat Black": "Montserrat", "Plus Jakarta Sans ExtraBold": "Plus Jakarta Sans" };
const pesoDoArquivo = (arquivo: string): number => Number(arquivo.split("-")[1]) || 700;
const MECANISMOS_COM_COR = new Set(["cor", "cor_escala", "peso_cor", "pilula"]);
const MECANISMOS_COM_PESO = new Set(["peso", "peso_cor", "escala_peso"]);

/**
 * A legenda de uma receita do catálogo na prévia (a mesma tabela de cores do render: `visualDaReceita`): fonte, tamanho (o da receita × `tamanhoPct`), caixa, caixa alta e o grifo da palavra falada pelo
 * mecanismo dela. É uma aproximação em CSS do que o libass desenha no MP4; o MP4 é a verdade.
 */
export function LegendaDaReceitaNaTela({
  receita,
  palavras,
  falada,
  acento,
  tamanhoPct = 100,
  escala = 1,
  className = "",
}: {
  receita: IdDaReceitaDeLegenda;
  palavras: { indice: number; texto: string }[];
  /** Posição da palavra falada no bloco (-1: nenhuma ainda). */
  falada: number;
  /** Cor de acento da marca (a receita corrige o contraste). */
  acento: string;
  tamanhoPct?: number;
  /** Para miniaturas: reduz tudo na mesma proporção. */
  escala?: number;
  className?: string;
}) {
  const r = receitaDeLegenda(receita);
  if (!r) return null;
  const v = visualDaReceita(r, acento);
  const g = r.grifo;
  const corpo = (r.linhaPx / 0.8) * (tamanhoPct / 100);
  const fator = emPorFontsize(BASE_EM_FONTSIZE[r.fonte.ass] ?? r.fonte.ass);
  const cq = (px: number) => `${((px / 1080) * 100 * escala).toFixed(3)}cqw`;
  const peso = pesoDoArquivo(r.fonte.arquivo);
  const caixa = v.caixa ? `rgb(${[1, 3, 5].map((i) => parseInt(v.caixa!.cor.slice(i, i + 2), 16)).join(" ")} / ${v.caixa.opacidade})` : undefined;
  const contorno = r.contornoPx > 0 && !v.caixa ? { WebkitTextStroke: `${cq(r.contornoPx)} #1A1A1A`, paintOrder: "stroke fill" as const } : null;
  const sombra = r.sombra && !v.caixa ? { textShadow: `0 ${cq(2)} ${cq(8)} rgb(0 0 0 / 0.55)` } : null;
  const doEstilo: CSSProperties = {
    fontFamily: familiaDaReceita(r.fonte.ass),
    fontWeight: peso,
    fontSize: cq(corpo * fator),
    lineHeight: caixa ? 1.45 : 1.14,
    textAlign: "center",
    color: r.corTexto,
    textTransform: r.caixaAlta ? "uppercase" : undefined,
    ...(caixa ? { background: caixa, padding: `${cq(corpo * 0.12)} ${cq(corpo * 0.3)}`, borderRadius: cq(corpo * 0.14) } : null),
    ...contorno,
    ...sombra,
  };
  return (
    <p data-testid="legenda-da-receita" data-receita={r.id} style={doEstilo} className={`${classesFontesReceita} max-w-full overflow-hidden [overflow-wrap:anywhere] ${className}`}>
      {palavras.map((p, k) => {
        const agora = k === falada;
        const futura = falada >= 0 && k > falada;
        const comCor = agora && MECANISMOS_COM_COR.has(g.mecanismo);
        const pilula = agora && g.mecanismo === "pilula" && v.pilula;
        const forte = agora && MECANISMOS_COM_PESO.has(g.mecanismo);
        return (
          <span key={p.indice}>
            {k > 0 && " "}
            <span
              style={{
                display: "inline-block",
                color: pilula ? v.pilula!.texto : comCor ? v.acento : undefined,
                ...(pilula ? { background: v.pilula!.fundo, borderRadius: cq(corpo * 0.12), padding: `0 ${cq(corpo * 0.14)}` } : null),
                fontWeight: forte ? 800 : undefined,
                opacity: futura ? g.opacidadeFuturas : 1,
                transform: agora && g.escalaFalada !== 1 ? `scale(${g.escalaFalada})` : undefined,
                transition: "transform 160ms cubic-bezier(0.16, 1, 0.3, 1), color 120ms, opacity 120ms",
              }}
            >
              {p.texto}
            </span>
          </span>
        );
      })}
    </p>
  );
}
