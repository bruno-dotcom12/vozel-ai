// Rodada 22, Onda 4: a música de fundo. Biblioteca FIXA de 15 faixas da Pixabay aprovadas pelo Bruno (catalogo/sons/manifesto.json), curada à mão: nada de coleta automática do
// site (Termos da Pixabay, seção 8). Os MP3 não ficam no repositório. A faixa só é usada misturada à voz de um vídeo novo (nunca tocada ou servida sozinha).
// Como nos virais: energia baixa, volume de fundo, e a música abaixa quando a voz fala (ducking: argumentosRender, sidechaincompress).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

export interface FaixaDeMusica {
  id: string;
  slug: string;
  titulo: string;
  autor: string;
  pagina: string;
  arquivo: string;
  duracao_s: number;
  lufs_integrado: number;
  downloads: number | null;
  ia_gerada: boolean;
  licenca: string;
  licenca_url: string;
  content_id: "nao_registrado";
  conferido_em: string;
  prova: string;
  clima: string;
  energia: "baixa" | "media" | "alta";
  uso: string;
}
export interface ManifestoDeMusica {
  aviso: string;
  licenca_texto: string;
  faixas: FaixaDeMusica[];
}

export function carregarManifesto(arquivo = path.join(process.cwd(), "catalogo/sons/manifesto.json")): ManifestoDeMusica {
  return JSON.parse(readFileSync(arquivo, "utf8")) as ManifestoDeMusica;
}

/** O nível de fundo, em LUFS integrados da faixa sozinha: bem abaixo da voz, que sai a -14 LUFS depois do loudnorm (a música abaixa ainda mais quando a voz fala). */
export const VOLUME_DE_FUNDO_LUFS = -32;

/** O ganho (dB) que leva a faixa ao nível de fundo, qualquer que seja o volume original dela (as 15 vão de -8 a -15 LUFS). */
export const volumeDaFaixa = (f: Pick<FaixaDeMusica, "lufs_integrado">, alvo = VOLUME_DE_FUNDO_LUFS): number => Math.round((alvo - f.lufs_integrado) * 10) / 10;

/**
 * A faixa do vídeo: por padrão de energia baixa (o fundo dos virais), escolhida de forma determinística pela semente (o id do vídeo). Energia alta nunca serve de fundo: cai em média.
 */
export function escolherFaixa(m: ManifestoDeMusica, op: { semente: string; energia?: "baixa" | "media" | "alta" }): FaixaDeMusica {
  const alvo = op.energia === "alta" ? "media" : (op.energia ?? "baixa");
  const lista = m.faixas.filter((f) => f.energia === alvo);
  const pool = lista.length ? lista : m.faixas.filter((f) => f.energia !== "alta");
  const n = parseInt(createHash("sha256").update(op.semente).digest("hex").slice(0, 8), 16);
  return pool[n % pool.length];
}

/** Banca 14 (Bruno): a música pelo TOM do vídeo (suspense, relato, energia...), não só pela energia. Cada tom prefere certos climas do banco de 15; energia alta nunca serve de fundo. */
export type TomDoVideo = "suspense" | "relato" | "energia" | "elegante" | "leve" | "calmo";
const CLIMAS_DO_TOM: Record<TomDoVideo, { climas: string[]; energia: "baixa" | "media" }> = {
  suspense: { climas: ["calma", "elegante"], energia: "baixa" },
  relato: { climas: ["calma", "leve"], energia: "baixa" },
  energia: { climas: ["moderna", "animada"], energia: "media" },
  elegante: { climas: ["elegante", "calma"], energia: "baixa" },
  leve: { climas: ["leve", "animada"], energia: "baixa" },
  calmo: { climas: ["calma", "leve"], energia: "baixa" },
};
/** O tom que o contexto de legenda do vídeo (o conteúdo, lido pelo motor) sugere. */
export const TOM_DO_CONTEXTO: Record<string, TomDoVideo> = {
  "relato pessoal / bastidor / saúde": "relato", "finanças / dados / notícia": "energia", "tutorial técnico / IA / ferramenta": "leve", "marca premium / estética": "elegante",
  "narrativa, filme de marca": "suspense", "podcast / executivo": "calmo", "muito elemento ou B-roll": "leve", "gancho e momentos de virada": "energia",
};
export function escolherFaixaPorTom(m: ManifestoDeMusica, op: { semente: string; tom: TomDoVideo }): FaixaDeMusica & { porque: string } {
  const { climas, energia } = CLIMAS_DO_TOM[op.tom];
  const pool = m.faixas.filter((f) => !f.ia_gerada && f.energia !== "alta" && climas.includes(f.clima) && (f.energia === energia || f.energia === "baixa"));
  if (!pool.length) return { ...escolherFaixa(m, { semente: op.semente, energia }), porque: `sem faixa de clima ${climas.join("/")}: caiu na energia ${energia}` };
  const n = parseInt(createHash("sha256").update(`${op.semente}|${op.tom}`).digest("hex").slice(0, 8), 16);
  const f = pool[n % pool.length];
  return { ...f, porque: `tom ${op.tom}: clima ${f.clima}, energia ${f.energia}` };
}

/** Banca 14 (aprendizado dos 30 virais): 3 candidatas por tom (a 1ª é a recomendada), cada uma com o motivo; o founder troca. Determinístico pela semente. */
export function candidatasPorTom(m: ManifestoDeMusica, op: { semente: string; tom: TomDoVideo; quantas?: number }): (FaixaDeMusica & { porque: string })[] {
  const n = op.quantas ?? 3;
  const { climas, energia } = CLIMAS_DO_TOM[op.tom];
  const pool = m.faixas.filter((f) => !f.ia_gerada && f.energia !== "alta" && climas.includes(f.clima));
  const resto = m.faixas.filter((f) => !f.ia_gerada && f.energia !== "alta" && !pool.includes(f) && (f.energia === energia || f.energia === "baixa"));
  const ordem = (l: FaixaDeMusica[]) => [...l].sort((a, b) => parseInt(createHash("sha256").update(`${op.semente}|${a.id}`).digest("hex").slice(0, 8), 16) - parseInt(createHash("sha256").update(`${op.semente}|${b.id}`).digest("hex").slice(0, 8), 16));
  const vistos = new Set<string>();
  const out: (FaixaDeMusica & { porque: string })[] = [];
  for (const f of [...ordem(pool), ...ordem(resto)]) {
    const chave = `${f.titulo}|${f.clima}`; // as duas versões da mesma faixa não ocupam duas vagas
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ ...f, porque: climas.includes(f.clima) ? `tom ${op.tom}: clima ${f.clima}, energia ${f.energia}` : `complemento do tom ${op.tom}: clima ${f.clima} (poucas faixas do clima ideal)` });
    if (out.length >= n) break;
  }
  return out;
}

// ---------- Fechamento da R22: a escolha do founder (edicao.musica = { ativa, faixa }, gravada pela tela de edição) ----------
export interface EscolhaDeMusicaDoFounder { /** Ausente = ligada (padrão). */ ativa?: boolean; /** id da faixa em catalogo/sons/manifesto.json; null/ausente = a recomendada pelo tom. */ faixa?: string | null }
export interface DecisaoDaTrilha {
  ativa: boolean;
  /** A faixa que toca; null quando desligada. */
  faixa: (FaixaDeMusica & { porque: string }) | null;
  origem: "desligada" | "founder" | "automatica";
  /** Se o founder pediu uma faixa que não vale (inexistente, de IA, de energia alta), a recomendada entra e o motivo fica aqui. */
  aviso?: string;
}
/** A trilha do vídeo: desligada pelo founder = SEM trilha; faixa dele só se licenciada, sem IA e de energia baixa/média; senão a recomendada pelo tom (a de sempre). */
export function decidirTrilha(m: ManifestoDeMusica, escolha: EscolhaDeMusicaDoFounder | null | undefined, op: { semente: string; tom: TomDoVideo }): DecisaoDaTrilha {
  if (escolha?.ativa === false) return { ativa: false, faixa: null, origem: "desligada" };
  const pedida = escolha?.faixa ? m.faixas.find((f) => f.id === escolha.faixa) : undefined;
  if (pedida && !pedida.ia_gerada && pedida.energia !== "alta") return { ativa: true, faixa: { ...pedida, porque: "escolhida pelo founder" }, origem: "founder" };
  const auto = candidatasPorTom(m, { semente: op.semente, tom: op.tom, quantas: 1 })[0];
  return { ativa: true, faixa: auto ?? null, origem: "automatica", ...(escolha?.faixa ? { aviso: `faixa "${escolha.faixa}" não vale (inexistente, de IA ou de energia alta): entrou a recomendada` } : {}) };
}
/** O tique de teclado é uma camada à parte: só some se o founder o desligar separadamente (edicao.tique_teclado === false), com ou sem música. */
export const tiqueLigado = (edicao: { tique_teclado?: boolean }): boolean => edicao.tique_teclado !== false;
