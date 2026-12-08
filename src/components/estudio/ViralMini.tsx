"use client";

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { ROTULO_FORMATO } from "@/lib/radar/analise-contrato";
import type { RespostaVirais, ViralParecido } from "@/lib/radar/contrato";
import { NICHOS, type Nicho } from "@/lib/types";
import { haQuanto, linkSeguro, multiploCurto, rotuloDoLink, textoDoNumero } from "@/lib/client/virais";

/**
 * Um viral real do nicho, pronto para a tela: a miniatura (ou o gancho desenhado num quadrinho), o número dito em
 * português ("6,2x o normal do perfil"), quem postou e o link para o post original. Nunca mostramos o post inteiro:
 * quem quiser ver vai até a rede.
 *
 * - "linha": a lista do cartão do post (miniatura pequena à esquerda, o texto ao lado).
 * - "grade": o quadro de Resultados, em grade de 4 a 6 (miniatura grande com o número por cima).
 */
export function ViralMini({ viral: v, variante = "linha" }: { viral: ViralParecido; variante?: "linha" | "grade" }) {
  const link = linkSeguro(v.link);
  const numero = textoDoNumero(v);
  const formato = ROTULO_FORMATO[v.formato] ?? null;
  const quando = haQuanto(v.data);
  const verNo = rotuloDoLink(v);
  // Item da base curada vem marcado: o número é o que o post tinha quando entrou, não uma leitura de agora.
  const detalhe = [perfilCurto(v.perfil), formato, v.origem === "curadoria" ? "da nossa base" : quando].filter(Boolean).join(" · ");
  if (!link) return null;

  if (variante === "grade") {
    return (
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="group/viral flex h-full flex-col overflow-hidden rounded-2xl border border-tinta/10 bg-white transition hover:border-tinta/25 hover:shadow-[0_18px_40px_-30px_rgba(22,19,15,.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        <span className="relative block aspect-[4/5] overflow-hidden bg-papel-2">
          <Miniatura viral={v} grande />
          {multiploCurto(v) && (
            <span aria-hidden="true" className="absolute left-2 top-2 rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-tinta shadow-[0_1px_4px_rgba(22,19,15,.25)]">{multiploCurto(v)}</span>
          )}
        </span>
        <span className="flex flex-1 flex-col gap-0.5 px-3 pb-3 pt-2.5">
          {numero && <span className="text-sm font-semibold leading-snug text-tinta tabular-nums">{numero}</span>}
          {detalhe && <span className="text-xs leading-snug text-tinta-3">{detalhe}</span>}
          <span className="sr-only">“{v.gancho.trim()}”</span>
          <span className="mt-auto inline-flex items-center gap-1 pt-1.5 text-xs font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 group-hover/viral:decoration-tinta">
            {verNo} <span aria-hidden="true">↗</span>
            <span className="sr-only"> (abre em outra aba)</span>
          </span>
        </span>
      </a>
    );
  }

  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className="group/viral -mx-2 flex gap-3 rounded-xl p-2 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta"
    >
      <span className="relative block aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-lg bg-papel-2 shadow-[0_0_0_1px_rgba(22,19,15,.08)]">
        <Miniatura viral={v} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {numero && <span className="text-sm font-semibold leading-snug text-tinta tabular-nums">{numero}</span>}
        {detalhe && <span className="text-xs leading-snug text-tinta-3">{detalhe}</span>}
        <span className="mt-1 line-clamp-2 text-xs leading-snug text-tinta-2">“{v.gancho.trim()}”</span>
        <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 group-hover/viral:decoration-tinta">
          {verNo} <span aria-hidden="true">↗</span>
            <span className="sr-only"> (abre em outra aba)</span>
        </span>
      </span>
    </a>
  );
}

/** A miniatura guardada pelo radar. Sem ela (base curada, viral ainda sem análise) ou se o link venceu, o gancho num quadrinho. */
function Miniatura({ viral: v, grande = false }: { viral: ViralParecido; grande?: boolean }) {
  const src = linkSeguro(v.miniatura);
  const [falhou, setFalhou] = useState<string | null>(null);
  if (src && falhou !== src) {
    return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(src)} className="h-full w-full object-cover" />;
  }
  return (
    <span aria-hidden="true" className={`flex h-full w-full flex-col justify-between bg-tinta text-papel ${grande ? "p-3" : "p-1.5"}`}>
      <span className={`font-display font-semibold leading-none text-pauta ${grande ? "text-3xl" : "text-lg"}`}>“</span>
      {grande ? (
        <span className="line-clamp-5 font-display text-[15px] font-semibold leading-snug">{v.gancho.trim()}</span>
      ) : (
        <span className="line-clamp-4 text-[7px] font-semibold leading-[1.2]">{v.gancho.trim()}</span>
      )}
    </span>
  );
}

/** "Calm (@calm)" vira "@calm": o @ é o que a pessoa procura na rede. Sem @, o nome como veio. */
export function perfilCurto(perfil: string | null): string | null {
  const m = perfil ? /\((@[\w.]+)\)\s*$/.exec(perfil) : null;
  return m ? m[1] : perfil;
}

/** "Healthtech", "E-commerce / DTC"; sem nicho, "o seu nicho". */
export function nomeDoNicho(nicho: Nicho | undefined): string {
  return NICHOS.find((n) => n.id === nicho)?.nome ?? "o seu nicho";
}

/**
 * De onde vieram os exemplos, dito item por item: todos do radar (posts reais do nicho, medidos contra o normal de
 * cada perfil), misturados, ou só da base que separamos. Vai em cima da lista, junto do título, para ninguém ler um
 * número sem saber de onde ele veio.
 * - `recorte`: "formato" no cartão (os virais seguem o formato do post); "nicho" em Resultados (o nicho todo).
 * - `origem` sem `virais`: telas antigas; vale o que a rota disse da lista inteira.
 */
export function NotaDaOrigem({
  virais,
  origem,
  radar_ligado,
  dias = 90,
  nicho,
  recorte = "formato",
}: {
  virais?: Pick<ViralParecido, "origem">[];
  origem?: RespostaVirais["origem"];
  radar_ligado: boolean;
  dias?: number;
  nicho?: Nicho;
  recorte?: "formato" | "nicho";
}) {
  const doRadar = virais ? virais.filter((v) => v.origem === "radar").length : origem === "radar" ? 1 : 0;
  const total = virais ? virais.length : 1;
  const nome = nomeDoNicho(nicho);
  const de = nicho ? `de ${nome}` : "do seu nicho";
  const texto =
    doRadar === total
      ? `Posts reais ${de} nos últimos ${dias} dias. O número compara cada post com o normal do próprio perfil.`
      : doRadar > 0
        ? `Os com “o normal do perfil” são posts reais ${de} dos últimos ${dias} dias; os “da nossa base” trazem o número de quando entraram.`
        : radar_ligado
          ? `O radar ainda não achou posts recentes ${de}${recorte === "formato" ? " neste formato" : ""}. Estes são da nossa base, com o número de quando entraram.`
          : `Posts fortes ${de} da nossa base, com o número de quando entraram.`;
  return <p className="text-[13px] leading-snug text-tinta-2">{texto}</p>;
}
