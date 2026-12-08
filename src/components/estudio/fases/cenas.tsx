"use client";

/* eslint-disable @next/next/no-img-element */
import { useLayoutEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { NICHOS, type BrandProfile } from "@/lib/types";
import { coresDaMarca, tintaSobre } from "./util";

gsap.registerPlugin(useGSAP);

/** Miniatura opcional de um post já escrito, para a fase de redação e a de artes. */
export interface PostPrevia {
  gancho?: string;
  imagem?: string | null;
}

interface Base {
  ativo: boolean;
  reduz: boolean;
  acento: string;
}

/**
 * Monta a coreografia de uma cena quando ela entra na tela e congela quando sai.
 * O HTML já vem no estado final: sem movimento (prefers-reduced-motion), nada é animado e a cena aparece pronta.
 */
function useCena(
  ref: RefObject<HTMLDivElement | null>,
  ativo: boolean,
  reduz: boolean,
  montar: (tl: gsap.core.Timeline, q: (sel: string) => HTMLElement[]) => void,
  deps: unknown[] = [],
) {
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  useGSAP(
    () => {
      if (!ativo) {
        tlRef.current?.pause();
        return;
      }
      // revert (e não só kill): se a preferência de movimento mudar no meio, a cena volta ao estado final escrito no HTML.
      tlRef.current?.revert();
      tlRef.current = null;
      if (reduz || !ref.current) return;
      const q = gsap.utils.selector(ref) as (sel: string) => HTMLElement[];
      const tl = gsap.timeline({ defaults: { duration: 0.55, ease: "power3.out" } });
      montar(tl, q);
      tlRef.current = tl;
    },
    { scope: ref, dependencies: [ativo, reduz, ...deps] },
  );
}

const Rotulo = ({ children }: { children: string }) => <p className="retranca absolute left-4 top-3.5 text-tinta-3 sm:left-5 sm:top-4">{children}</p>;

/* ---------- 1. Abrir: o site sendo lido ---------- */

export function CenaAbrir({ ativo, reduz, acento, dominio }: Base & { dominio: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const temSite = dominio.includes(".");
  useCena(ref, ativo, reduz, (tl) => {
    const letras = Math.max(4, dominio.length);
    tl.fromTo(".janela", { y: 18, autoAlpha: 0, scale: 0.97 }, { y: 0, autoAlpha: 1, scale: 1 })
      .fromTo(".url", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: Math.min(0.8, 0.035 * letras + 0.15), ease: `steps(${letras})` }, 0.12)
      .fromTo(".carga", { scaleX: 0, autoAlpha: 1 }, { scaleX: 1, duration: 1.1, ease: "power2.inOut" }, 0.3)
      .to(".carga", { autoAlpha: 0, duration: 0.25 }, ">")
      .fromTo(".linha", { scaleX: 0 }, { scaleX: 1, duration: 0.45, stagger: 0.06, transformOrigin: "0% 50%" }, 0.4)
      .fromTo(".bloco", { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, stagger: 0.07 }, 0.6)
      .fromTo(".varredura", { yPercent: -100, autoAlpha: 1 }, { yPercent: 400, duration: 1.7, ease: "sine.inOut", repeat: 40, repeatDelay: 0.2 }, 0.5);
  });

  return (
    <div ref={ref} className="flex h-full w-full items-center justify-center">
      <Rotulo>{temSite ? "Lendo o site" : "Montando a marca"}</Rotulo>
      <div className="janela w-full max-w-[21rem] overflow-hidden rounded-xl border border-tinta/10 bg-white shadow-[0_18px_40px_-28px_rgba(22,19,15,.45)]">
        <div className="relative flex items-center gap-1.5 border-b border-tinta/10 px-3 py-2">
          <span className="h-2 w-2 rounded-full bg-papel-3" />
          <span className="h-2 w-2 rounded-full bg-papel-3" />
          <span className="h-2 w-2 rounded-full bg-papel-3" />
          <div className="ml-1.5 flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-papel px-3 py-1 font-mono text-[11px] text-tinta-2">
            <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 shrink-0 text-tinta-3" aria-hidden="true">
              <rect x="2" y="5.5" width="8" height="5.5" rx="1" fill="currentColor" />
              <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" stroke="currentColor" strokeWidth="1.3" fill="none" />
            </svg>
            <span className="url block min-w-0 truncate">{dominio}</span>
          </div>
          <span className="carga absolute inset-x-0 bottom-0 h-0.5 origin-left" style={{ background: acento }} />
        </div>
        <div className="relative space-y-2 overflow-hidden p-3 sm:space-y-2.5 sm:p-4">
          <div className="flex items-center gap-2">
            <span className="bloco h-5 w-5 rounded-md" style={{ background: acento }} />
            <span className="linha block h-2 w-16 rounded bg-tinta/70" />
          </div>
          <span className="linha block h-3.5 w-11/12 rounded bg-tinta/85" />
          <span className="linha block h-3.5 w-3/5 rounded bg-tinta/85" />
          <span className="linha block h-1.5 w-full rounded bg-tinta/15" />
          <span className="linha block h-1.5 w-10/12 rounded bg-tinta/15" />
          <span className="linha block h-1.5 w-2/3 rounded bg-tinta/15" />
          <div className="grid grid-cols-3 gap-2 pt-1">
            <span className="bloco h-6 rounded-md bg-papel-2 sm:h-9" />
            <span className="bloco h-6 rounded-md bg-papel-2 sm:h-9" />
            <span className="bloco h-6 rounded-md bg-papel-2 sm:h-9" />
          </div>
          <div
            className="varredura pointer-events-none invisible absolute inset-x-0 top-0 h-1/4"
            style={{ background: `linear-gradient(to bottom, transparent, ${acento}24 55%, transparent)` }}
          />
        </div>
      </div>
    </div>
  );
}

/* ---------- 2. Paleta: as cores caindo nas amostras ---------- */

const HEX = "0123456789ABCDEF";

export function CenaPaleta({ ativo, reduz, brand, fonte }: Base & { brand: BrandProfile | null; fonte?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cores = brand ? coresDaMarca(brand).slice(0, 5) : [];
  const vagas = brand ? Math.max(1, cores.length) : 5;
  const temMarca = !!brand;

  // O HEX é escrito fora do React para poder ser "decifrado" letra a letra sem brigar com a renderização.
  useLayoutEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>(".hex[data-hex]").forEach((el) => (el.textContent = el.dataset.hex ?? ""));
  }, [brand]);

  useCena(
    ref,
    ativo,
    reduz,
    (tl, q) => {
      tl.set(".moldura", { opacity: 1 }, 0);
      if (!temMarca) {
        tl.fromTo(".amostra", { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.06 }, 0).fromTo(
          ".moldura",
          { opacity: 1 },
          { opacity: 0.45, duration: 0.6, ease: "sine.inOut", stagger: { each: 0.1, repeat: 40, yoyo: true } },
          0.4,
        );
        return;
      }
      tl.fromTo(".amostra", { y: -6 }, { y: 0, stagger: 0.09, duration: 0.6 }, 0)
        .fromTo(".tinta", { yPercent: -105 }, { yPercent: 0, stagger: 0.09, duration: 0.6 }, 0)
        .fromTo(".fonte", { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, 0.45);
      q(".hex[data-hex]").forEach((el, i) => {
        const alvo = (el.dataset.hex ?? "").toUpperCase();
        const p = { v: 0 };
        tl.to(
          p,
          {
            v: 1,
            duration: 0.55,
            ease: "none",
            onUpdate: () => {
              const n = Math.floor(p.v * alvo.length);
              const giro = Math.floor(p.v * 30);
              el.textContent = alvo.slice(0, n) + Array.from(alvo.slice(n), (c, j) => (c === "#" ? "#" : HEX[(j * 7 + giro * 5 + i * 3) % 16])).join("");
            },
            onComplete: () => {
              el.textContent = alvo;
            },
          },
          0.15 + i * 0.09,
        );
      });
    },
    [temMarca],
  );

  return (
    <div ref={ref} className="flex h-full w-full flex-col items-center justify-center gap-5">
      <Rotulo>Identidade visual</Rotulo>
      <div className="flex items-end justify-center gap-2 sm:gap-3.5">
        {Array.from({ length: vagas }, (_, i) => {
          const cor = cores[i];
          return (
            <div key={i} className="amostra flex flex-col items-center gap-1.5">
              <div className="moldura relative h-14 w-11 overflow-hidden rounded-xl border border-tinta/10 bg-papel-2 sm:h-20 sm:w-14">
                {cor && <div className="tinta absolute inset-0" style={{ background: cor }} />}
              </div>
              {cor ? (
                <span className="hex font-mono text-[10px] uppercase tracking-wide text-tinta-2" data-hex={cor} />
              ) : (
                <span className="font-mono text-[10px] tracking-wide text-tinta-3">······</span>
              )}
            </div>
          );
        })}
      </div>
      {brand ? (
        <div className="fonte flex items-center gap-3">
          {brand.logo ? (
            <img src={brand.logo} alt="" referrerPolicy="no-referrer" className="h-8 max-w-[5.5rem] object-contain" onError={(e) => (e.currentTarget.style.display = "none")} />
          ) : null}
          <span className="text-4xl font-bold leading-none tracking-[-0.02em] text-tinta" style={{ fontFamily: fonte }}>
            Aa
          </span>
          <div className="text-xs leading-snug text-tinta-2">
            <p className="font-medium text-tinta">{brand.fontes.titulo}</p>
            <p>{brand.fontes.corpo !== brand.fontes.titulo ? `e ${brand.fontes.corpo} no texto` : "títulos e texto"}</p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 text-tinta-3">
          <span className="text-4xl font-bold leading-none">Aa</span>
          <p className="text-xs">Procurando as fontes no código</p>
        </div>
      )}
    </div>
  );
}

/* ---------- 3. Nicho: o chip se encaixando ---------- */

export function CenaNicho({ ativo, reduz, acento, nicho, publico }: Base & { nicho?: string; publico?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const nomes = NICHOS.map((n) => n.nome);
  const final = nicho?.trim() || undefined;
  // Com o nicho conhecido, o giro para nele. Sem ele, o giro dá voltas (o último igual ao primeiro fecha o laço).
  const lista = final ? [...nomes.filter((n) => n !== final), final] : [...nomes, nomes[0]];
  const L = lista.length;
  const cor = tintaSobre(acento);

  useCena(
    ref,
    ativo,
    reduz,
    (tl) => {
      tl.fromTo(".slot", { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, 0).fromTo(".campo", { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.08 }, 0.15);
      if (final) {
        tl.set(".coluna", { y: 0, yPercent: 0 }, 0).set(".preenche", { scaleX: 0 }, 0).set(".final", { color: "#16130f" }, 0);
        for (let i = 1; i < L; i++) {
          const f = i / (L - 1);
          tl.to(".coluna", { yPercent: (-100 * i) / L, duration: 0.04 + 0.14 * f ** 3, ease: i === L - 1 ? "power3.out" : "power1.inOut" }, i === 1 ? 0.15 : ">");
        }
        tl.to(".preenche", { scaleX: 1, duration: 0.45, ease: "power3.out" }, ">-0.05")
          .to(".final", { color: cor, duration: 0.3 }, "<0.1")
          .fromTo(".slot", { scale: 1 }, { scale: 1.04, duration: 0.14, ease: "power2.out", yoyo: true, repeat: 1 }, "<")
          .fromTo(".barra", { scaleX: 0 }, { scaleX: 1, stagger: 0.12, duration: 0.6, transformOrigin: "0% 50%" }, 0.3);
      } else {
        const giro = gsap.timeline({ repeat: 30 });
        giro.set(".coluna", { y: 0, yPercent: 0 });
        for (let i = 1; i < L; i++) giro.to(".coluna", { yPercent: (-100 * i) / L, duration: 0.22, ease: "power2.inOut" }, `+=${0.35}`);
        tl.add(giro, 0.3).fromTo(".barra", { scaleX: 0 }, { scaleX: 1, stagger: 0.1, duration: 0.6, transformOrigin: "0% 50%" }, 0.4);
      }
    },
    [final, L, cor],
  );

  return (
    <div ref={ref} className="flex h-full w-full flex-col items-center justify-center gap-5">
      <Rotulo>Posicionamento</Rotulo>
      <div className="w-full max-w-[17rem]">
        <p className="mb-1.5 text-center text-xs text-tinta-3">Nicho</p>
        <div className="slot relative h-11 overflow-hidden rounded-full border border-dashed border-tinta/25 bg-white">
          <span className="preenche absolute inset-0 origin-left rounded-full" style={{ background: acento, transform: final ? undefined : "scaleX(0)" }} />
          <div className="coluna relative" style={{ transform: final ? `translateY(${(-100 * (L - 1)) / L}%)` : undefined }}>
            {lista.map((n, i) => (
              <p
                key={n + i}
                className={`flex h-11 items-center justify-center px-4 text-center font-display text-base font-semibold tracking-[-0.01em] ${i === L - 1 && final ? "final" : "text-tinta"}`}
                style={i === L - 1 && final ? { color: cor } : undefined}
              >
                <span className="truncate">{n}</span>
              </p>
            ))}
          </div>
        </div>
      </div>
      <dl className="grid w-full max-w-[17rem] gap-2.5 text-xs">
        <div className="campo grid grid-cols-[5.5rem_1fr] items-center gap-2">
          <dt className="text-tinta-3">Público</dt>
          <dd className="min-w-0">
            {publico ? <span className="line-clamp-1 font-medium text-tinta">{publico}</span> : <span className="barra block h-2 w-11/12 rounded bg-tinta/20" />}
          </dd>
        </div>
        <div className="campo grid grid-cols-[5.5rem_1fr] items-center gap-2">
          <dt className="text-tinta-3">Tom de voz</dt>
          <dd>
            <span className="barra block h-2 w-3/4 rounded bg-tinta/20" />
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 4. Virais: contador e cartões de padrão ---------- */

const PADROES = ["Lista numerada", "Antes e depois", "Erro comum", "Bastidores"];
const VAGA = [
  { y: 0, scale: 1, rotation: 0 },
  { y: -8, scale: 0.95, rotation: -4 },
  { y: -16, scale: 0.9, rotation: 3 },
  { y: -24, scale: 0.85, rotation: -2 },
];

export function CenaVirais({ ativo, reduz, acento, total, brand }: Base & { total?: number; brand: BrandProfile | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const alvo = total ?? 0;
  const cores = brand ? coresDaMarca(brand) : [];
  const fmt = (n: number) => Math.round(n).toLocaleString("pt-BR");

  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(".contador");
    if (el) el.textContent = alvo ? fmt(alvo) : "";
  }, [alvo]);

  useCena(
    ref,
    ativo,
    reduz,
    (tl, q) => {
      const cartoes = q(".cartao");
      const contador = q(".contador")[0];
      const p = { v: 0 };
      tl.fromTo(".numero", { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, 0);
      if (alvo && contador)
        tl.to(p, { v: alvo, duration: 1.2, ease: "power2.out", onUpdate: () => (contador.textContent = fmt(p.v)), onComplete: () => (contador.textContent = fmt(alvo)) }, 0.1);
      cartoes.forEach((c, i) => {
        tl.set(c, { zIndex: 4 - i }, 0).fromTo(c, { ...VAGA[i], y: VAGA[i].y + 30, x: 0, autoAlpha: 0 }, { ...VAGA[i], x: 0, autoAlpha: 1, duration: 0.5 }, 0.1 + i * 0.06);
      });
      // Embaralha: o cartão da frente sai para o lado e volta para o fundo; os outros sobem uma vaga. Depois de 4 passos, tudo volta ao início.
      const giro = gsap.timeline({ repeat: 25 });
      for (let s = 0; s < 4; s++) {
        const t = s * 0.85;
        giro
          .to(cartoes[s], { x: 22, y: -38, rotation: 7, duration: 0.28, ease: "power2.out" }, t)
          .set(cartoes[s], { zIndex: 0 }, t + 0.28)
          .to(cartoes[s], { x: 0, ...VAGA[3], duration: 0.4, ease: "power3.out" }, t + 0.28);
        cartoes.forEach((c, i) => {
          if (i === s) return;
          const depois = ((i - s + 4) % 4) - 1;
          giro.set(c, { zIndex: 4 - depois }, t + 0.18).to(c, { ...VAGA[depois], duration: 0.4 }, t + 0.18);
        });
      }
      tl.add(giro, 0.9);
    },
    [alvo],
  );

  return (
    <div ref={ref} className="flex h-full w-full items-center justify-center gap-6 sm:gap-10">
      <Rotulo>Biblioteca de virais</Rotulo>
      <div className="numero min-w-0">
        <span className="contador block font-display text-5xl font-semibold tabular-nums leading-none tracking-[-0.04em] sm:text-6xl" style={{ color: acento }} />
        <p className="mt-2 max-w-[8.5rem] text-xs leading-snug text-tinta-2">{alvo ? "posts virais comparados com a sua marca" : "posts virais sendo comparados"}</p>
      </div>
      <div className="relative mt-4 h-36 w-[6.5rem] shrink-0 sm:h-40 sm:w-32">
        {PADROES.map((nome, i) => (
          <div
            key={nome}
            className="cartao absolute inset-0 flex flex-col overflow-hidden rounded-xl border border-tinta/10 bg-white shadow-[0_14px_30px_-20px_rgba(22,19,15,.5)]"
            style={{ transform: `translateY(${VAGA[i].y}px) scale(${VAGA[i].scale}) rotate(${VAGA[i].rotation}deg)`, zIndex: 4 - i }}
          >
            <span className="h-1.5 w-full" style={{ background: cores[i % Math.max(1, cores.length)] ?? acento }} />
            <div className="flex flex-1 flex-col justify-between p-2.5">
              <div>
                <p className="retranca !text-[0.55rem] text-tinta-3">Padrão</p>
                <p className="mt-1 font-display text-sm font-semibold leading-tight text-tinta">{nome}</p>
              </div>
              <div className="flex h-8 items-end gap-1" aria-hidden="true">
                {[0.45, 0.7, 0.55, 1].map((h, j) => (
                  <span key={j} className="flex-1 rounded-sm" style={{ height: `${h * 100}%`, background: j === 3 ? acento : "rgba(22,19,15,.12)" }} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 5. Escrever: o texto sendo digitado ---------- */

const LINHAS = [
  { w: "92%", h: "h-3.5", c: "bg-tinta/85" },
  { w: "64%", h: "h-3.5", c: "bg-tinta/85" },
  { w: "100%", h: "h-1.5", c: "bg-tinta/20" },
  { w: "86%", h: "h-1.5", c: "bg-tinta/20" },
  { w: "58%", h: "h-1.5", c: "bg-tinta/20" },
];

export function CenaEscrever({ ativo, reduz, acento, ganchos, fonte }: Base & { ganchos: string[]; fonte?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const textos = ganchos.filter(Boolean).slice(0, 3);
  const chave = textos.join("|");

  useCena(
    ref,
    ativo,
    reduz,
    (tl, q) => {
      tl.fromTo(".rascunho", { y: 16, autoAlpha: 0 }, { y: 0, autoAlpha: 1 }, 0);
      const abas = q(".aba");
      const acender = (t: gsap.core.Timeline, i: number, pos: number | string) =>
        abas.forEach((a, j) => t.to(a, { backgroundColor: j === i ? acento : "rgba(22,19,15,0.06)", color: j === i ? tintaSobre(acento) : "#6f675b", duration: 0.2 }, pos));

      const ciclo = gsap.timeline({ repeat: 20, repeatDelay: 0.5 });
      if (textos.length) {
        q(".gancho").forEach((g, gi) => {
          const letras = g.querySelectorAll(".letra");
          const t0 = ciclo.duration();
          acender(ciclo, gi % abas.length, t0);
          ciclo
            .set(g, { autoAlpha: 1 }, t0)
            .fromTo(letras, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01, stagger: Math.min(0.03, 1.4 / letras.length), ease: "none" }, t0)
            .to(g, { autoAlpha: 0, y: -6, duration: 0.3, ease: "power2.in" }, "+=1.3")
            .set(g, { y: 0 });
        });
      } else {
        LINHAS.forEach((_, i) => {
          const t0 = i * 0.5;
          if (i === 0) acender(ciclo, 0, 0);
          if (i === 2) acender(ciclo, 1, t0);
          ciclo
            .fromTo(q(".barra-texto")[i], { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.45, ease: "steps(12)" }, t0)
            .fromTo(q(".ponteiro")[i], { xPercent: -100, autoAlpha: 1 }, { xPercent: 0, duration: 0.45, ease: "steps(12)", immediateRender: false }, t0)
            .set(q(".ponteiro")[i], { autoAlpha: i === LINHAS.length - 1 ? 1 : 0 }, t0 + 0.47);
        });
        acender(ciclo, 2, 2.5);
        ciclo.fromTo(".tag", { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, stagger: 0.08, duration: 0.35 }, 2.5);
        ciclo.set(q(".barra-texto"), { autoAlpha: 1 }, 0).set(q(".ponteiro"), { autoAlpha: 0 }, 0);
        ciclo.to([...q(".barra-texto"), ...q(".tag"), ...q(".ponteiro")], { autoAlpha: 0, duration: 0.3 }, "+=1.2");
      }
      tl.add(ciclo, 0.3);
    },
    [chave, acento],
  );

  return (
    <div ref={ref} className="flex h-full w-full items-center justify-center">
      <Rotulo>Redação</Rotulo>
      <div className="rascunho mt-4 w-full max-w-[22rem] rounded-xl border border-tinta/10 bg-white p-4 shadow-[0_18px_40px_-28px_rgba(22,19,15,.45)]">
        <div className="flex gap-1.5 text-[10px] font-semibold">
          {["Gancho", "Legenda", "Hashtags"].map((a) => (
            <span key={a} className="aba rounded-full bg-tinta/[0.06] px-2.5 py-1 text-tinta-3">
              {a}
            </span>
          ))}
        </div>
        {textos.length ? (
          <div className="mt-3 grid min-h-[6.5rem] items-start">
            {textos.map((t, gi) => (
              <p
                key={gi}
                className="gancho text-lg font-semibold leading-snug tracking-[-0.01em] text-tinta [grid-area:1/1]"
                style={{ fontFamily: fonte, visibility: gi === 0 || reduz ? undefined : "hidden" }}
              >
                {t.split(" ").map((palavra, k) => (
                  <span key={k} className="inline-block whitespace-nowrap">
                    {Array.from(palavra).map((c, j) => (
                      <span key={j} className="letra">
                        {c}
                      </span>
                    ))}
                    &nbsp;
                  </span>
                ))}
              </p>
            ))}
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {LINHAS.map((l, i) => (
              <div key={i} className={`relative ${l.h} ${i === 2 ? "!mt-4" : ""}`} style={{ width: l.w }}>
                <span className={`barra-texto absolute inset-0 rounded ${l.c}`} />
                <span className="ponteiro invisible absolute inset-y-[-3px] left-0 w-full">
                  <span className="absolute inset-y-0 right-0 w-0.5 translate-x-1 rounded-full" style={{ background: acento }} />
                </span>
              </div>
            ))}
            <div className="flex gap-1.5 pt-2">
              {[12, 16, 10].map((w, i) => (
                <span key={i} className="tag rounded-full bg-papel-2 px-2 py-0.5 font-mono text-[10px] text-tinta-3" style={{ width: `${w * 0.4}rem` }}>
                  #
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- 6. Artes: miniaturas 4:5 na cor da marca ---------- */

export function CenaArtes({
  ativo,
  reduz,
  brand,
  fonte,
  quantidade,
  posts,
}: Base & { brand: BrandProfile | null; fonte?: string; quantidade: number; posts: PostPrevia[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const n = Math.max(3, Math.min(6, quantidade));
  const fundos = brand ? coresDaMarca(brand).slice(0, 3) : ["#16130f", "#ebe4d6", "#ff4a1c"];
  const inicial = (brand?.nome ?? "").trim().charAt(0).toUpperCase();

  useCena(
    ref,
    ativo,
    reduz,
    (tl) => {
      tl.fromTo(".arte", { autoAlpha: 0, y: 18, scale: 0.9 }, { autoAlpha: 1, y: 0, scale: 1, stagger: 0.07, duration: 0.6 }, 0)
        .fromTo(".texto-arte", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", stagger: 0.07, duration: 0.5, ease: "power2.out" }, 0.3)
        .fromTo(".brilho", { x: 0, xPercent: -120, skewX: -12 }, { x: 0, xPercent: 320, skewX: -12, duration: 0.9, ease: "power2.inOut", stagger: { each: 0.12, repeat: 12, repeatDelay: 1.4 } }, 0.7);
    },
    [n, fundos.join()],
  );

  return (
    <div ref={ref} className="flex h-full w-full items-center justify-center">
      <Rotulo>Diagramação</Rotulo>
      <div className="mt-5 grid w-full max-w-[14rem] grid-cols-3 gap-2 sm:max-w-[16.5rem]">
        {Array.from({ length: n }, (_, i) => {
          const bg = fundos[i % fundos.length] ?? "#16130f";
          const fg = tintaSobre(bg);
          const p = posts[i];
          return (
            <div key={i} className="arte relative aspect-[4/5] overflow-hidden rounded-lg shadow-[0_10px_24px_-16px_rgba(22,19,15,.6)]" style={{ background: bg, color: fg }}>
              {p?.imagem ? <img src={p.imagem} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
              {!p?.imagem && (
                <div className="absolute inset-0 flex flex-col justify-between p-1.5 sm:p-2">
                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full text-[7px] font-bold" style={{ background: fg, color: bg }}>
                    {inicial}
                  </span>
                  {p?.gancho ? (
                    <p className="texto-arte line-clamp-4 text-[8.5px] font-bold leading-[1.15] sm:text-[9.5px]" style={{ fontFamily: fonte }}>
                      {p.gancho}
                    </p>
                  ) : (
                    <div className="texto-arte space-y-1">
                      <span className="block h-1.5 w-11/12 rounded-sm" style={{ background: fg, opacity: 0.9 }} />
                      <span className="block h-1.5 w-3/4 rounded-sm" style={{ background: fg, opacity: 0.9 }} />
                      <span className="block h-1 w-1/2 rounded-sm" style={{ background: fg, opacity: 0.45 }} />
                    </div>
                  )}
                </div>
              )}
              <span className="brilho pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent" style={{ transform: "translateX(-120%) skewX(-12deg)" }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
