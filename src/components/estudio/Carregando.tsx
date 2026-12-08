"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { NICHOS, type BrandProfile } from "@/lib/types";
import { CenaAbrir, CenaArtes, CenaEscrever, CenaNicho, CenaPaleta, CenaVirais, type PostPrevia } from "./fases/cenas";
import {
  coresDaMarca,
  corDeDestaque,
  numeroNoTexto,
  pilhaDaFonte,
  tintaSobre,
  useFaseExibida,
  useFonteDaMarca,
  useReduzMovimento,
  type EstadoEtapa,
} from "./fases/util";

gsap.registerPlugin(useGSAP);

export type { PostPrevia };

export interface Etapa {
  id: string;
  texto: string;
  estado: EstadoEtapa;
}

interface Props {
  etapas: Etapa[];
  brand: BrandProfile | null;
  dominio: string;
  /** Opcional: posts que já existem (gancho e/ou imagem), para a redação digitar ganchos reais e as artes mostrarem miniaturas. */
  posts?: PostPrevia[];
  /** Opcional: nome do nicho (ex.: "Fintech"). Sem ele, vale o nicho informado na marca; sem os dois, o giro não para. */
  nicho?: string;
  /** Opcional: público-alvo em uma linha. */
  publico?: string;
  /** Opcional: total de padrões virais. Sem ele, sai do rótulo da etapa. */
  totalVirais?: number;
  /** Opcional: quantas ideias estão sendo escritas (define as miniaturas). Sem ele, sai do rótulo da etapa. */
  quantidade?: number;
}

/** Tela de geração: uma cena por etapa real do motor, com a identidade da marca assim que ela é lida. */
export function Carregando({ etapas, brand, dominio, posts, nicho, publico, totalVirais, quantidade }: Props) {
  const reduz = useReduzMovimento();
  const { exibida, estados } = useFaseExibida(etapas, !!brand);
  const acento = corDeDestaque(brand);
  useFonteDaMarca(brand?.fontes.titulo);
  const fonte = pilhaDaFonte(brand?.fontes.titulo);

  const atual = etapas[exibida];
  const idAtual = atual?.id ?? "abrir";
  const total = etapas.length || 6;
  const virais = totalVirais ?? numeroNoTexto(etapas.find((e) => e.id === "virais")?.texto, /(\d[\d.]*)\s+posts/);
  const qtd = quantidade ?? numeroNoTexto(etapas.find((e) => e.id === "escrever")?.texto, /(\d+)\s+ideias/) ?? 6;
  const nomeNicho = nicho ?? NICHOS.find((n) => n.id === brand?.nicho_informado)?.nome;
  const lista = posts ?? [];

  const base = { reduz, acento };
  const cenas: Record<string, ReactNode> = {
    abrir: <CenaAbrir {...base} ativo={idAtual === "abrir"} dominio={dominio} />,
    paleta: <CenaPaleta {...base} ativo={idAtual === "paleta"} brand={brand} fonte={fonte} />,
    nicho: <CenaNicho {...base} ativo={idAtual === "nicho"} nicho={nomeNicho} publico={publico} />,
    virais: <CenaVirais {...base} ativo={idAtual === "virais"} total={virais} brand={brand} />,
    escrever: <CenaEscrever {...base} ativo={idAtual === "escrever"} ganchos={lista.map((p) => p.gancho ?? "")} fonte={fonte} />,
    artes: <CenaArtes {...base} ativo={idAtual === "artes"} brand={brand} fonte={fonte} quantidade={qtd} posts={lista} />,
  };

  const raiz = useRef<HTMLDivElement>(null);

  // Troca de cena: a que sai sobe e some, a que entra sobe do fundo. O título acompanha.
  useGSAP(
    () => {
      const palco = raiz.current?.querySelectorAll<HTMLElement>("[data-cena]") ?? [];
      palco.forEach((el) => {
        const entra = el.dataset.cena === idAtual;
        // Uma cena que ainda estava entrando precisa parar de entrar antes de sair.
        const visivel = Number(gsap.getProperty(el, "opacity")) > 0 && el.style.visibility !== "hidden" && el.style.visibility !== "";
        gsap.killTweensOf(el);
        if (reduz) gsap.set(el, { autoAlpha: entra ? 1 : 0, y: 0 });
        else if (entra) gsap.fromTo(el, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.55, ease: "power3.out", delay: 0.18 });
        else if (visivel) gsap.to(el, { autoAlpha: 0, y: -12, duration: 0.24, ease: "power2.in" });
        else gsap.set(el, { autoAlpha: 0 });
      });
      if (!reduz) gsap.fromTo(".titulo-fase", { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5, ease: "power3.out" });
    },
    { scope: raiz, dependencies: [idAtual, reduz] },
  );

  return (
    <div
      ref={raiz}
      className="animate-subir rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-7"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 truncate font-display text-lg font-semibold tracking-[-0.01em]">
          Na redação · <span className="text-tinta-2">{dominio}</span>
        </p>
        <span className="flex shrink-0 items-center gap-2 rounded-full bg-papel px-3 py-1 text-xs font-medium text-tinta-2">
          <span className="h-2 w-2 animate-pisca rounded-full bg-pauta motion-reduce:animate-none" /> ao vivo
        </span>
      </div>

      {/* Trilho no celular: um marco por etapa, ligados por uma linha que enche. */}
      <ol className="mt-5 flex items-center sm:hidden" aria-hidden="true">
        {etapas.map((e, i) => (
          <li key={e.id} className={`flex items-center ${i < etapas.length - 1 ? "flex-1" : ""}`}>
            <Marco estado={estados[i]} indice={i} acento={acento} reduz={reduz} />
            {i < etapas.length - 1 && <Ligacao cheia={estados[i] === "feito"} acento={acento} reduz={reduz} />}
          </li>
        ))}
      </ol>

      <div className="mt-4 sm:mt-6 sm:grid sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-7">
        {/* Lista no computador: o mesmo trilho, na vertical, com o texto de cada etapa. */}
        <ol className="hidden sm:block">
          {etapas.map((e, i) => (
            <li key={e.id} className="grid grid-cols-[1.5rem_1fr] gap-x-3">
              <div className="flex flex-col items-center">
                <Marco estado={estados[i]} indice={i} acento={acento} reduz={reduz} />
                {i < etapas.length - 1 && <Ligacao cheia={estados[i] === "feito"} acento={acento} reduz={reduz} vertical />}
              </div>
              <p
                className={`pb-4 pt-0.5 text-[0.9rem] leading-snug ${
                  estados[i] === "andando" ? "font-medium text-tinta" : estados[i] === "feito" ? "text-tinta-2" : "text-tinta-3/70"
                }`}
              >
                {e.texto}
              </p>
            </li>
          ))}
        </ol>

        <div className="min-w-0">
          <div className="titulo-fase">
            <p className="retranca text-tinta-3">
              Etapa {Math.min(exibida + 1, total)} de {total}
            </p>
            <p className="mt-1 font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-tinta sm:hidden">{atual?.texto}</p>
          </div>
          <div
            className="relative mt-3 h-[17rem] overflow-hidden rounded-2xl border border-tinta/10 bg-papel sm:h-[19.5rem]"
            style={{
              backgroundImage: "linear-gradient(rgba(22,19,15,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(22,19,15,.045) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
            aria-hidden="true"
          >
            {Object.entries(cenas)
              .filter(([id]) => etapas.length === 0 || etapas.some((e) => e.id === id))
              .map(([id, cena]) => (
                <div key={id} data-cena={id} className="invisible absolute inset-0 flex items-center justify-center px-4 pb-4 pt-9 sm:px-6 sm:pt-10">
                  {cena}
                </div>
              ))}
          </div>
        </div>
      </div>

      {brand && <FaixaDaMarca brand={brand} fonte={fonte} reduz={reduz} />}
    </div>
  );
}

/** Marco de uma etapa: número (pendente), ponto que pulsa (andando) ou check desenhado (feito). */
function Marco({ estado, indice, acento, reduz }: { estado: EstadoEtapa; indice: number; acento: string; reduz: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      if (reduz) return;
      if (estado === "feito") {
        gsap.fromTo(".check", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.4, ease: "power2.out", delay: 0.05 });
        gsap.fromTo(".fundo", { scale: 0.6 }, { scale: 1, duration: 0.45, ease: "power3.out" });
      } else if (estado === "andando") {
        gsap.fromTo(".fundo", { scale: 0 }, { scale: 1, duration: 0.45, ease: "power3.out" });
        gsap.fromTo(".pulso", { scale: 1, opacity: 0.4 }, { scale: 2, opacity: 0, duration: 1.4, ease: "power1.out", repeat: 60 });
      }
    },
    { scope: ref, dependencies: [estado, reduz], revertOnUpdate: true },
  );
  const cor = tintaSobre(acento);
  return (
    <span ref={ref} className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
      {estado === "andando" && <span className="pulso absolute inset-0 rounded-full opacity-0" style={{ background: acento }} />}
      <span
        className={`fundo absolute inset-0 rounded-full ${estado === "pendente" ? "border border-tinta/20 bg-white" : ""}`}
        style={estado === "pendente" ? undefined : { background: acento }}
      />
      {estado === "feito" ? (
        <svg viewBox="0 0 16 16" className="relative h-3.5 w-3.5" aria-hidden="true">
          <path className="check" d="M3.5 8.5l3 3 6-7" fill="none" stroke={cor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" />
        </svg>
      ) : estado === "andando" ? (
        <span className="relative h-2 w-2 rounded-full" style={{ background: cor }} />
      ) : (
        <span className="relative font-mono text-[10px] text-tinta-3">{indice + 1}</span>
      )}
    </span>
  );
}

/** Linha entre dois marcos, que enche quando a etapa anterior termina. */
function Ligacao({ cheia, acento, reduz, vertical }: { cheia: boolean; acento: string; reduz: boolean; vertical?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      const prop = vertical ? "scaleY" : "scaleX";
      gsap.to(".enche", { [prop]: cheia ? 1 : 0, duration: reduz ? 0 : 0.6, ease: "power3.inOut" });
    },
    { scope: ref, dependencies: [cheia, reduz, vertical] },
  );
  return (
    <span ref={ref} className={`relative block overflow-hidden rounded-full bg-tinta/10 ${vertical ? "my-1 w-0.5 flex-1" : "mx-1 h-0.5 flex-1"}`}>
      <span
        className={`enche absolute inset-0 rounded-full ${vertical ? "origin-top" : "origin-left"}`}
        style={{ background: acento, transform: vertical ? "scaleY(0)" : "scaleX(0)" }}
      />
    </span>
  );
}

/** A marca lida, que fica embaixo depois que aparece: logo, nome, fontes e cores. */
function FaixaDaMarca({ brand, fonte, reduz }: { brand: BrandProfile; fonte?: string; reduz: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const cores = coresDaMarca(brand);
  const primaria = cores[0] ?? "#16130f";
  useGSAP(
    () => {
      if (reduz) return;
      gsap.fromTo(ref.current, { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: "power3.out" });
      gsap.fromTo(".gota", { scale: 0, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.45, ease: "power3.out", stagger: 0.07, delay: 0.2 });
    },
    { scope: ref, dependencies: [reduz] },
  );
  return (
    <div ref={ref} className="mt-5 flex items-center gap-3 border-t border-tinta/10 pt-4">
      <span
        className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-base font-bold"
        style={{ background: primaria, color: tintaSobre(primaria), fontFamily: fonte }}
      >
        {brand.nome.trim().charAt(0).toUpperCase()}
        {brand.logo ? (
          <img
            src={brand.logo}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full bg-white object-contain p-1"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
        ) : null}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <p className="truncate font-semibold text-tinta" style={{ fontFamily: fonte }}>
          {brand.nome}
        </p>
        <p className="truncate text-xs text-tinta-2">
          {brand.fontes.titulo}
          {brand.fontes.corpo !== brand.fontes.titulo ? ` e ${brand.fontes.corpo}` : ""}
          {brand.fontes.sugeridas ? " (sugeridas)" : ""}
        </p>
      </div>
      <div className="flex shrink-0">
        {cores.slice(0, 5).map((c, i) => (
          <span key={c + i} title={c} className="gota -ml-2 h-7 w-7 rounded-full border-2 border-white shadow-sm ring-1 ring-tinta/10 first:ml-0" style={{ background: c }} />
        ))}
      </div>
    </div>
  );
}
