"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BrandProfile } from "@/lib/types";

export type EstadoEtapa = "pendente" | "andando" | "feito";

/** Quanto tempo mínimo cada fase fica na tela, para dar tempo de ler quando a resposta vem do cache. */
const PERMANENCIA_MS: Record<string, number> = { abrir: 650, paleta: 900, nicho: 1200, virais: 900, escrever: 650, artes: 600 };
/** Depois que a marca chega, a paleta fica pelo menos isto na tela. */
const SEGURA_PALETA_MS = 1400;

const CONSULTA_REDUZ = "(prefers-reduced-motion: reduce)";

function assinarReduz(avisar: () => void) {
  const mq = window.matchMedia(CONSULTA_REDUZ);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
}

/** true quando a pessoa pediu menos movimento no sistema. */
export function useReduzMovimento() {
  return useSyncExternalStore(
    assinarReduz,
    () => window.matchMedia(CONSULTA_REDUZ).matches,
    () => false,
  );
}

/**
 * A fase que aparece na tela acompanha a fase real, mas avança uma de cada vez e
 * fica um mínimo em cada uma. Quando o motor pula três etapas de uma vez, a tela
 * mostra as três em sequência rápida em vez de saltar.
 */
export function useFaseExibida(etapas: { id: string; estado: EstadoEtapa }[], marcaLida = false) {
  const total = etapas.length;
  const andando = etapas.findIndex((e) => e.estado === "andando");
  const tudoFeito = total > 0 && etapas.every((e) => e.estado === "feito");
  const real = andando >= 0 ? andando : tudoFeito ? total - 1 : Math.max(0, etapas.findIndex((e) => e.estado === "pendente"));

  const [mostrada, setMostrada] = useState(0);
  const desde = useRef(0);
  const marcaDesde = useRef(0);
  const exibida = Math.min(mostrada, real);

  // A marca chega junto com o fim da etapa da paleta: segura a paleta um pouco para as cores aparecerem.
  useEffect(() => {
    if (marcaLida && !marcaDesde.current) marcaDesde.current = performance.now();
  }, [marcaLida]);

  useEffect(() => {
    if (!desde.current) desde.current = performance.now();
    if (mostrada >= real) return;
    const id = etapas[mostrada]?.id ?? "";
    const agora = performance.now();
    let falta = Math.max(0, (PERMANENCIA_MS[id] ?? 700) - (agora - desde.current));
    if (id === "paleta" && marcaDesde.current) falta = Math.max(falta, SEGURA_PALETA_MS - (agora - marcaDesde.current));
    const t = window.setTimeout(() => {
      desde.current = performance.now();
      setMostrada((m) => m + 1);
    }, falta);
    return () => window.clearTimeout(t);
  }, [mostrada, real, etapas, marcaLida]);

  const estados: EstadoEtapa[] = etapas.map((e, i) => {
    if (i < exibida) return "feito";
    if (i > exibida) return "pendente";
    return real > exibida ? "andando" : e.estado;
  });
  return { exibida, estados };
}

/* ---------- Cor ---------- */

function rgb(hex: string): [number, number, number] | null {
  const h = hex.trim().replace("#", "");
  const cheio = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (!/^[0-9a-f]{6}$/i.test(cheio)) return null;
  return [0, 2, 4].map((i) => parseInt(cheio.slice(i, i + 2), 16)) as [number, number, number];
}

export function luminancia(hex: string) {
  const c = rgb(hex);
  if (!c) return 1;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Texto legível por cima de uma cor. */
export const tintaSobre = (hex: string) => (luminancia(hex) > 0.45 ? "#16130f" : "#ffffff");

const PAUTA = "#ff4a1c";

/** Cor de destaque da tela: a primária da marca quando ela aparece bem no papel claro, senão o laranja do site. */
export function corDeDestaque(brand: BrandProfile | null) {
  if (!brand) return PAUTA;
  const candidatas = [brand.paleta.primaria, brand.paleta.destaque, brand.paleta.secundaria];
  return candidatas.find((c) => rgb(c) && luminancia(c) < 0.4) ?? PAUTA;
}

/** Cores da marca sem repetição, na ordem em que fazem sentido mostrar. */
export function coresDaMarca(brand: BrandProfile) {
  const p = brand.paleta;
  const vistas = new Set<string>();
  return [p.primaria, p.secundaria, p.destaque, p.texto, p.fundo].filter((c) => {
    const k = c?.toLowerCase();
    if (!k || !rgb(k) || vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

/* ---------- Fonte da marca ---------- */

const GENERICAS = /^(system-ui|sans-serif|serif|monospace|inherit|arial|helvetica|georgia|times|ui-)/i;

/** Carrega a fonte de título da marca do Google Fonts (se existir lá) só para esta tela. */
export function useFonteDaMarca(familia: string | undefined) {
  useEffect(() => {
    if (!familia || GENERICAS.test(familia) || !/^[\w\s-]{2,40}$/.test(familia)) return;
    const id = `fonte-marca-${familia.replace(/\s+/g, "-").toLowerCase()}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(familia).replace(/%20/g, "+")}:wght@400;600;700&display=swap`;
    document.head.appendChild(link);
  }, [familia]);
}

export const pilhaDaFonte = (familia: string | undefined) => (familia ? `"${familia}", var(--font-display), ui-sans-serif, system-ui, sans-serif` : undefined);

/** Número dentro do rótulo da etapa ("Comparando com 312 posts"), para quando a tela não recebe o total. */
export function numeroNoTexto(texto: string | undefined, depoisDe: RegExp) {
  const m = texto?.match(depoisDe);
  return m ? Number(m[1].replace(/\./g, "")) : undefined;
}
