import type { DadosFormulario } from "@/components/estudio/Formulario";
import { ehSemSite, HOST_SEM_SITE } from "@/lib/brand/sem-site";
import { PERFIS_VALIDOS, REDES_ARROBA, type PerfilAlvo, type RedeArroba } from "@/lib/client/onboarding";

const REDES = ["instagram", "linkedin", "x", "facebook"] as const;
const QUANTIDADES = [3, 6, 9, 12];

/**
 * Monta o endereço da página do app com o site, as redes e as preferências do formulário.
 * `direto` pula a tela de ajustes e gera na hora (usado nos exemplos prontos).
 */
export function urlDoApp(d: Partial<DadosFormulario> & { url: string }, direto = false): string {
  // Sem site: a empresa é contada na tela seguinte, então a URL só marca o caminho.
  if (d.semSite) return "/app?semsite=1";
  const q = new URLSearchParams({ url: d.url.trim() });
  for (const r of REDES) {
    const v = d[r]?.trim();
    if (v) q.set(r, v);
  }
  if (d.quantidade && d.quantidade !== 6) q.set("n", String(d.quantidade));
  if (d.paletaInstagram?.length) q.set("cores", d.paletaInstagram.map((c) => c.replace("#", "")).join(","));
  if (d.perfil) q.set("para", d.perfil);
  if (d.founder?.trim()) {
    q.set("founder", d.founder.trim());
    if (d.redeFounder) q.set("frede", d.redeFounder);
  }
  if (d.banca) q.set("banca", d.banca);
  if (direto) q.set("ir", "1");
  return `/app?${q.toString()}`;
}

type Busca = Record<string, string | string[] | undefined>;
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 300) ?? "";

/** Endereço provisório do caminho sem site. A marca de verdade (com o slug) nasce na tela da empresa. */
export const URL_SEM_SITE = `https://${HOST_SEM_SITE}/`;

/** Lê os parâmetros da página do app. Sem url, devolve null e a página mostra o formulário. */
export function dadosDaBusca(b: Busca): DadosFormulario | null {
  // O perfil montado de quem não tem site (sem-site.social.ai/<slug>, nos links de "Suas pautas" e do e-mail de
  // domingo) é o caminho sem site, nunca um site para ler (auditoria da noite, B2).
  if (um(b.semsite) === "1" || ehSemSite(um(b.url))) {
    return { url: URL_SEM_SITE, semSite: true, instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };
  }
  const url = um(b.url).trim();
  if (!/\.[a-z]{2,}/i.test(url)) return null;
  const n = Number(um(b.n));
  const cores = um(b.cores)
    .split(",")
    .filter((c) => /^[0-9a-f]{6}$/i.test(c))
    .slice(0, 5)
    .map((c) => `#${c.toLowerCase()}`);
  const para = um(b.para) as PerfilAlvo;
  const frede = um(b.frede) as RedeArroba;
  return {
    url,
    instagram: um(b.instagram),
    linkedin: um(b.linkedin),
    x: um(b.x),
    facebook: um(b.facebook),
    quantidade: QUANTIDADES.includes(n) ? n : 6,
    paletaInstagram: cores,
    perfil: PERFIS_VALIDOS.includes(para) ? para : undefined,
    founder: um(b.founder).trim() || undefined,
    redeFounder: REDES_ARROBA.some((r) => r.id === frede) ? frede : undefined,
    banca: /^[a-z0-9-]{2,30}$/.test(um(b.banca)) ? um(b.banca) : undefined,
  };
}

/** Veio de um exemplo pronto: gera direto, sem a tela de ajustes. */
export const diretoDaBusca = (b: Busca) => um(b.ir) === "1" && um(b.semsite) !== "1";
