// Confere se uma conta do Instagram existe e é profissional, só pelo caminho oficial: a Business Discovery da Meta
// (FonteRadar "meta-business-discovery"), lida em nome da conta profissional do vozel.ai. Nunca lemos a página pública
// do Instagram. Sem token, com limite da Meta ou falha de rede, o perfil fica "a conferir" (nunca "não existe"): a
// tela diz "vamos conferir este perfil". Serve para a curadoria (scripts/radar/conferir-perfis.ts) e para os perfis
// que o founder admira antes de entrarem no radar.
import { ErroFonte, type FonteRadar } from "./contrato";
import { fonteMeta } from "./fontes/meta";

export const USUARIO_INSTAGRAM = /^[a-z0-9._]{1,30}$/;

export type StatusConferencia = "conferido" | "a_conferir" | "nao_encontrado";

export type ResultadoConferencia =
  | {
      status: "conferido";
      usuario: string;
      ig_id: string | null;
      nome: string | null;
      seguidores: number | null;
      /** Bio e total de posts, como a Business Discovery devolve (para conferir o nicho e escrever o porquê). */
      bio: string | null;
      total_posts: number | null;
      conferido_em: string;
    }
  /** Não deu para conferir agora (sem token, limite da Meta, rede). Tente depois; não diz nada sobre a conta. */
  | { status: "a_conferir"; usuario: string; motivo: string }
  /** A Meta respondeu que a conta não existe ou não é profissional (comercial ou de criador): não entra no radar. */
  | { status: "nao_encontrado"; usuario: string; motivo: string };

/** "@NuBank " → "nubank"; null quando não é um @ possível do Instagram. */
export function normalizarUsuario(u: string): string | null {
  const t = u.trim().replace(/^@/, "").replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").toLowerCase();
  return USUARIO_INSTAGRAM.test(t) ? t : null;
}

/**
 * Confere o @ pela fonte oficial (padrão: a Business Discovery). Uma chamada, com um post só (o mínimo que a Meta
 * aceita). Nunca lança.
 */
export async function conferirPerfil(usuario: string, op: { fonte?: FonteRadar; agora?: Date } = {}): Promise<ResultadoConferencia> {
  const u = normalizarUsuario(usuario);
  if (!u) return { status: "nao_encontrado", usuario: usuario.trim().slice(0, 40), motivo: "Não é um @ válido do Instagram." };
  const fonte = op.fonte ?? fonteMeta();
  if (fonte.id === "meta-business-discovery" || fonte.verificada) {
    const d = fonte.disponivel();
    if (!d.ok) return { status: "a_conferir", usuario: u, motivo: d.motivo };
  } else {
    // Fonte simulada ou estática não confirma conta real.
    return { status: "a_conferir", usuario: u, motivo: "Só a fonte oficial confere perfis." };
  }
  try {
    const l = await fonte.lerPerfil(u, { limitePosts: 1 });
    return {
      status: "conferido", usuario: u, ig_id: l.ig_id, nome: l.nome, seguidores: l.seguidores, bio: l.bio ?? null, total_posts: l.total_posts ?? null,
      conferido_em: (op.agora ?? new Date()).toISOString().slice(0, 10),
    };
  } catch (e) {
    if (e instanceof ErroFonte && (e.tipo === "perfil_nao_encontrado" || e.tipo === "nao_profissional")) return { status: "nao_encontrado", usuario: u, motivo: e.message };
    return { status: "a_conferir", usuario: u, motivo: e instanceof ErroFonte ? e.message : "Não deu para conferir agora." };
  }
}
