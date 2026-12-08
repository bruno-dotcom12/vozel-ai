// R22: sugestões de música dos apps. O founder que prefere pôr a música no próprio Instagram ou TikTok recebe de 5 a 8
// nomes (título e artista) de uma lista curada à mão (musicas-apps.json, vinda de docs/rodada-22-video/musicas-apps-semana-*.md).
// Nada de áudio, link ou download: o vozel.ai só cita o nome e diz onde achar. O casamento com o vídeo é por clima e energia
// (a Lente expõe os dois; sem eles, parte do estilo da edição). O tipo da conta (brand.tipo_conta) decide o que pode aparecer:
// conta de empresa, ou sem resposta, só vê as faixas que a fonte diz serem comerciais. Puro, sem servidor.
import lista from "./musicas-apps.json";
import type { IdEstiloEdicao, NivelRitmo } from "./contrato";
import type { TipoConta } from "@/lib/types";

export type AppDeMusica = "instagram" | "tiktok";
export type TipoContaRedes = { instagram?: TipoConta; tiktok?: TipoConta };
export type EnergiaDoVideo = "baixa" | "media" | "alta";

/** Os climas que a lista usa nas faixas. */
export const CLIMAS_DE_MUSICA = ["calmo", "aconchegante", "animado", "divertido", "inspirador", "emotivo", "elegante", "dramatico", "nostalgico", "sombrio", "confiante", "sonhador"] as const;

/** Os climas do vídeo (os da trilha própria) em climas de música. */
const CLIMA_DO_VIDEO: Record<string, string[]> = {
  calmo: ["calmo", "aconchegante"],
  "lo-fi": ["calmo", "aconchegante"],
  animado: ["animado", "divertido"],
  energetico: ["animado", "confiante"],
  energético: ["animado", "confiante"],
  inspirador: ["inspirador", "confiante"],
  corporativo: ["confiante", "inspirador"],
  emotivo: ["emotivo", "sonhador"],
  divertido: ["divertido", "animado"],
};

interface FaixaDaLista {
  id: string;
  titulo: string;
  artista: string;
  apps: string[];
  clima: string[];
  energia: number | null;
  uso_empresa: string;
  origem: string;
  /** Página OFICIAL do som em cada app (a Ocre preenche). Sem ela, a tela não mostra o botão: nunca link inventado. */
  url_som?: { instagram?: string; tiktok?: string };
}
const FAIXAS = lista.faixas as FaixaDaLista[];

export interface EntradaMusica {
  /** Clima do vídeo (da trilha própria ou do roteiro): "calmo", "animado", "lo-fi"... */
  clima?: string;
  energia?: EnergiaDoVideo;
}

const ENERGIA_NUM: Record<EnergiaDoVideo, number> = { baixa: 1, media: 3, alta: 5 };

/**
 * Sem clima e energia do vídeo, o que dá para dizer pelo estilo da edição (e pelo ritmo medido, que manda mais).
 * Vazio quando não há nem estilo nem ritmo.
 */
export function entradaDoEstilo(estilo?: IdEstiloEdicao, ritmo?: NivelRitmo): EntradaMusica {
  const doEstilo: Record<IdEstiloEdicao, EntradaMusica> = {
    "calmo-editorial": { energia: "baixa", clima: "calmo" },
    "mentor-firme": { energia: "media", clima: "inspirador" },
    bastidor: { energia: "media", clima: "aconchegante" },
    "conversa-rapida": { energia: "alta", clima: "animado" },
    impacto: { energia: "alta", clima: "energetico" },
  };
  const base: EntradaMusica = estilo ? { ...doEstilo[estilo] } : {};
  if (ritmo) base.energia = ritmo === "calmo" ? "baixa" : ritmo === "rapido" ? "alta" : "media";
  return base;
}

/** Só a página oficial do som: tiktok.com/music/... ou instagram.com/reels/audio/... em https. Qualquer outra coisa vira null. */
export function urlDoSomValida(app: AppDeMusica, url: unknown): string | null {
  if (typeof url !== "string") return null;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const caminho = app === "tiktok" ? "/music/" : "/reels/audio/";
  const dominio = app === "tiktok" ? "tiktok.com" : "instagram.com";
  if (u.protocol !== "https:" || host !== dominio || u.username || u.password || !u.pathname.startsWith(caminho) || u.pathname.length <= caminho.length) return null;
  return u.toString();
}

export interface SugestaoMusica {
  id: string;
  titulo: string;
  artista: string;
  /** Os apps onde a música pode ser usada por esta conta. */
  apps: AppDeMusica[];
  /** Sempre "a confirmar": ninguém conferiu faixa a faixa a biblioteca de cada app. */
  selo: "a confirmar";
  /** Uma linha por app: onde achar a música. */
  comoAchar: { app: AppDeMusica; texto: string; /** Página oficial do som, quando conhecida e válida (botão "Ouvir no ..."). */ url?: string }[];
}

export interface ResultadoMusicas {
  /** Dia da lista (AAAA-MM-DD). */
  listaDe: string;
  /** Passou da validade: a tela não mostra nada. */
  vencida: boolean;
  /** Nenhum app da conta libera as faixas não comerciais (empresa ou sem resposta): a tela explica o filtro. */
  apenasComerciais: boolean;
  sugestoes: SugestaoMusica[];
}

const DIA_MS = 86_400_000;

function appsPermitidos(f: FaixaDaLista, tipoConta: TipoContaRedes): AppDeMusica[] {
  return (f.apps as AppDeMusica[]).filter((app) => {
    const tipo = tipoConta[app];
    return tipo === "pessoal" || tipo === "criador" || f.uso_empresa === "comercial";
  });
}

function comoAchar(f: FaixaDaLista, app: AppDeMusica, tipo: TipoConta | undefined): string {
  const original = f.origem === "audio_original";
  const empresa = tipo !== "pessoal" && tipo !== "criador";
  if (app === "instagram") {
    if (original) return `No Instagram, ao escolher o áudio do Reels, busque "${f.titulo}". É um áudio original: confira o perfil que aparece embaixo do nome.`;
    return empresa
      ? `No Instagram, ao escolher o áudio do Reels, procure "${f.titulo}" na Sound Collection, a coleção para conta de empresa. Se não aparecer para você, escolha outra.`
      : `No Instagram, ao criar o Reels, toque em Áudio e busque "${f.titulo}".`;
  }
  return empresa
    ? `No TikTok, ao postar, toque em Adicionar som e procure "${f.titulo}" na biblioteca de músicas comerciais (Commercial Music Library). Se não aparecer para você, escolha outra.`
    : `No TikTok, ao postar, toque em Adicionar som e busque "${f.titulo}".`;
}

/** O quanto a faixa combina com o vídeo: energia mais perto vale mais; cada clima em comum soma. */
function pontos(f: FaixaDaLista, entrada: EntradaMusica): number {
  let p = 0;
  if (entrada.energia) p += f.energia == null ? 0.8 : 3 - Math.abs(f.energia - ENERGIA_NUM[entrada.energia]) * 0.75;
  const alvo = entrada.clima ? (CLIMA_DO_VIDEO[entrada.clima.toLowerCase()] ?? [entrada.clima.toLowerCase()]) : [];
  p += f.clima.filter((c) => alvo.includes(c)).length * 1.5;
  if (f.uso_empresa === "comercial") p += 0.3;
  return p;
}

export function sugerirMusicas(op: { tipoConta?: TipoContaRedes; entrada?: EntradaMusica; hoje?: Date; max?: number }): ResultadoMusicas {
  const tipoConta = op.tipoConta ?? {};
  const hoje = op.hoje ?? new Date();
  const max = Math.max(1, op.max ?? 8);
  const entrada = op.entrada ?? {};
  const vencida = (hoje.getTime() - new Date(`${lista.lista_de}T00:00:00Z`).getTime()) / DIA_MS > lista.validade_dias;
  const apenasComerciais = !(["instagram", "tiktok"] as const).some((a) => tipoConta[a] === "pessoal" || tipoConta[a] === "criador");
  if (vencida) return { listaDe: lista.lista_de, vencida, apenasComerciais, sugestoes: [] };

  const ordenadas = FAIXAS.map((f) => ({ f, apps: appsPermitidos(f, tipoConta) }))
    .filter((x) => x.apps.length > 0)
    .map((x) => ({ ...x, p: pontos(x.f, entrada) }))
    .sort((a, b) => b.p - a.p || a.f.id.localeCompare(b.f.id))
    .slice(0, max);

  return {
    listaDe: lista.lista_de,
    vencida,
    apenasComerciais,
    sugestoes: ordenadas.map(({ f, apps }) => ({
      id: f.id,
      titulo: f.titulo,
      artista: f.artista,
      apps,
      selo: "a confirmar" as const,
      comoAchar: apps.map((app) => {
        const url = urlDoSomValida(app, f.url_som?.[app]);
        return { app, texto: comoAchar(f, app, tipoConta[app]), ...(url ? { url } : {}) };
      }),
    })),
  };
}
