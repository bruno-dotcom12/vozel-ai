// Avisos por e-mail e perfis-alvo do LinkedIn no navegador (Rodada 8, ondas B e D). Rotas do Ocre:
// /api/conta/avisos e /api/conta/perfis-alvo. O comentário nos perfis-alvo é só rascunho: o founder copia, abre o post
// e publica à mão (comentar por automação no LinkedIn é proibido).
import { ErroConta, pedirConta } from "./conta";

export type ChaveAviso = "reuniao" | "primeira_hora" | "linkedin_comentarios" | "perfis_alvo";

export interface Avisos extends Record<ChaveAviso, boolean> {
  disponivel: boolean;
  motivo?: string;
}

export async function lerAvisos(): Promise<Avisos> {
  return pedirConta<Avisos>("/api/conta/avisos");
}

export async function gravarAvisos(mudanca: Partial<Record<ChaveAviso, boolean>>): Promise<Avisos> {
  return pedirConta<Avisos>("/api/conta/avisos", { method: "PATCH", body: JSON.stringify(mudanca) });
}

export interface PerfilAlvo {
  id: string;
  nome: string;
  url: string;
  motivo: string | null;
  ativo: boolean;
  ultimo_lembrete: string | null;
  criado_em: string;
}

export interface PerfisAlvo {
  perfis: PerfilAlvo[];
  rascunhos_hoje: number;
  limite_dia: number;
}

/** Máximo de perfis por conta (a rota devolve 409 limite_perfis acima disso). */
export const MAX_PERFIS_ALVO = 15;

export async function lerPerfisAlvo(): Promise<PerfisAlvo> {
  const r = await pedirConta<Partial<PerfisAlvo>>("/api/conta/perfis-alvo");
  return { perfis: Array.isArray(r.perfis) ? r.perfis : [], rascunhos_hoje: Number(r.rascunhos_hoje) || 0, limite_dia: Number(r.limite_dia) || 10 };
}

/** Salva (ou atualiza, pelo mesmo link) um perfil-alvo. */
export async function salvarPerfilAlvo(p: { nome: string; url: string; motivo?: string; ativo?: boolean }): Promise<PerfilAlvo> {
  return pedirConta<PerfilAlvo>("/api/conta/perfis-alvo", { method: "POST", body: JSON.stringify(p) });
}

export async function apagarPerfilAlvo(id: string): Promise<void> {
  await pedirConta("/api/conta/perfis-alvo", { method: "DELETE", body: JSON.stringify({ id }) });
}

/** Rascunho de comentário (150 caracteres ou mais) para o post colado. */
export async function rascunharComentario(p: { link: string; texto: string; perfil_id?: string; autor?: string }): Promise<{ comentario: string; rascunhos_hoje: number; limite_dia: number }> {
  return pedirConta("/api/conta/perfis-alvo/rascunho", { method: "POST", body: JSON.stringify(p) });
}

/** Link do LinkedIn (perfil ou post), com https. */
export function linkDoLinkedin(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  const comEsquema = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(comEsquema);
    return /(^|\.)linkedin\.com$/i.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function mensagemDosAvisos(e: unknown): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.status === 0) return e.message;
  if (e.codigo === "limite_perfis") return `Já são ${MAX_PERFIS_ALVO} perfis. Tire um para pôr outro.`;
  if (e.codigo === "limite_dia") return "Chegou ao limite de rascunhos de hoje. Amanhã libera de novo.";
  if (e.status === 400 && e.message) return e.message;
  return "Não deu certo agora. Tente de novo em instantes.";
}
