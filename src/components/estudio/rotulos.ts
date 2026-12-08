import type { OrigemTema } from "@/lib/motor/contrato";
import { FORMATOS, GANCHOS } from "@/lib/virais/catalogo";
import { NICHOS, NOMES_GRUPO_NICHO, type Formato, type GrupoNicho, type Rede, type TipoGancho } from "@/lib/types";

export const NOMES_REDE: Record<Rede, string> = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" };

/** Selo dos posts que nasceram do que o founder contou. */
export const SELO_FOUNDER = "da sua cabeça";

const ORIGENS: Record<OrigemTema, string> = {
  founder: "o que você contou",
  site: "seu site",
  noticia: "notícia",
  nicho: "padrão do seu mercado",
};

/** "Veio de": demo e cache antigos não têm origem_tema, então contam como site. */
export function rotuloOrigem(origem: string | undefined): string {
  return ORIGENS[origem as OrigemTema] ?? ORIGENS.site;
}

export type FonteHorario = "hipótese do nicho" | "teste" | "sua audiência";

/** Fonte do horário normalizada. Sem dado real, nunca sai como "sua audiência". */
export function rotuloFonte(fonte: string | undefined): FonteHorario {
  const f = (fonte ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (f.includes("audiencia")) return "sua audiência";
  if (f.includes("teste")) return "teste";
  return "hipótese do nicho";
}

/** Como cada tipo de abertura se lê para o founder, sem a palavra "gancho". */
const ABERTURA: Record<TipoGancho, string> = {
  numero: "com números",
  contraintuitivo: "contra o senso comum",
  pergunta: "que abre com uma pergunta",
  "historia-pessoal": "com uma história pessoal",
  "erro-comum": "sobre um erro comum",
  promessa: "com uma promessa",
  polemica: "com uma opinião forte",
  "prova-social": "com um resultado de cliente",
  curiosidade: "com uma curiosidade",
};

/** Nome do formato para o founder, quando o da biblioteca é de especialista (o do motor não muda). */
const NOME_DO_FORMATO: Partial<Record<Formato, string>> = {
  "print-tweet": "Print de post",
  "bastidor-founder": "Bastidores",
};

/** "carrossel--erro-comum" vira "Carrossel sobre um erro comum". Id desconhecido: undefined. */
export function nomeDoPadrao(id: string | undefined): string | undefined {
  if (!id) return undefined;
  const [formato, tipo] = id.split("--") as [Formato, TipoGancho | undefined];
  const f = FORMATOS[formato];
  if (!f) return undefined;
  const nome = NOME_DO_FORMATO[formato] ?? f.nome;
  return tipo && ABERTURA[tipo] ? `${nome} ${ABERTURA[tipo]}` : nome;
}

/**
 * Nome de padrão já guardado na pauta ("Carrossel com gancho de erro comum") no mesmo português do `nomeDoPadrao`.
 * Nome que não segue o molde volta como veio.
 */
export function padraoLegivel(nome: string): string {
  const m = /^(.+?) com gancho de (.+)$/i.exec(nome.trim());
  if (!m) return nome;
  const tipo = (Object.keys(GANCHOS) as TipoGancho[]).find((t) => GANCHOS[t].nome.toLowerCase() === m[2].toLowerCase());
  return tipo ? `${m[1]} ${ABERTURA[tipo]}` : nome;
}

export function ehLink(url: string | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url);
}

/** Redes dos roteiros de vídeo (o contrato inclui TikTok e YouTube, que não têm post estático). */
export const NOMES_REDE_VIDEO: Record<"instagram" | "linkedin" | "tiktok" | "youtube", string> = {
  instagram: "Instagram",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
};

/** 45 vira "45s"; 90 vira "1min30s". */
export function duracaoVideo(seg: number | undefined): string {
  const s = Math.max(0, Math.round(Number(seg) || 0));
  if (!s) return "";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}min${String(r).padStart(2, "0")}s` : `${m}min`;
}

/** "2026-09-28" vira "28/09". */
export function ddmm(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "2026-09-28" vira "seg 28/09" (dia da semana calculado da data, não do texto do motor). */
export function diaCurto(iso: string): string {
  const d = new Date(iso + "T12:00:00");
  return Number.isNaN(d.getTime()) ? iso : `${DIAS_CURTOS[d.getDay()]} ${ddmm(iso)}`;
}

/**
 * Os nichos em grupos para os seletores (são 21): tecnologia e negócio digital primeiro, depois os grupos na ordem
 * da lista. Grupo vazio não aparece.
 */
export function nichosPorGrupo(): { id: GrupoNicho | "digital"; nome: string; nichos: typeof NICHOS }[] {
  const grupos: { id: GrupoNicho | "digital"; nome: string; nichos: typeof NICHOS }[] = [
    { id: "digital", nome: "Tecnologia e negócio digital", nichos: NICHOS.filter((n) => !n.grupo) },
    ...(Object.keys(NOMES_GRUPO_NICHO) as GrupoNicho[]).map((g) => ({ id: g, nome: NOMES_GRUPO_NICHO[g], nichos: NICHOS.filter((n) => n.grupo === g) })),
  ];
  return grupos.filter((g) => g.nichos.length);
}
