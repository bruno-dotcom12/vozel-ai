// Fonte oficial do radar: Business Discovery da Instagram Graph API. Lê perfis profissionais públicos em nome de uma
// conta profissional nossa (META_IG_USER_ID, ex.: @vozel.radar), com um token de longa duração (META_GRAPH_TOKEN).
// Nunca usa a conta de um cliente. Uma chamada por perfil devolve o perfil e os últimos posts com os números.
// O token só vai na query da chamada à Meta e nunca aparece em log nem em erro. O fetch é injetável (testes).
import { ErroFonte, type CotaMeta, type DetalhePost, type FonteRadar, type LeituraPerfil, type PostLido } from "../contrato";

export const META_GRAPH_URL = "https://graph.facebook.com";
export const META_VERSAO_PADRAO = "v23.0";
const PRAZO_MS = 20_000;
/** Janela do normal do perfil: os 30 posts mais recentes que já estão no banco (acumulam a cada leitura). */
export const POSTS_POR_PERFIL = 30;
/**
 * Posts pedidos em toda leitura, a primeira inclusive: media.limit(30) pesava ~5% do total_time do app por consulta.
 * O normal de cada tipo se forma com os posts guardados, dia a dia; sem 5 do tipo, o post fica sem múltiplo.
 */
export const POSTS_RELEITURA = 12;

type Fetch = typeof fetch;
let fetchMeta: Fetch = (...a) => fetch(...a);
/** Troca o fetch (testes com a API simulada). */
export function definirFetchMeta(f: Fetch | null): void {
  fetchMeta = f ?? ((...a) => fetch(...a));
}

const CAMPOS_POST = "id,caption,like_count,comments_count,view_count,media_type,media_product_type,permalink,timestamp,media_url,thumbnail_url";

/** Campos pedidos à Business Discovery. Sem children quando a API recusa o campo aninhado. */
export function camposBusinessDiscovery(usuario: string, limitePosts: number, comFilhos = true): string {
  const post = comFilhos ? `${CAMPOS_POST},children{media_url,media_type,thumbnail_url}` : CAMPOS_POST;
  return `business_discovery.username(${usuario}){id,username,name,biography,followers_count,media_count,media.limit(${limitePosts}){${post}}}`;
}

/** Varredura leve: só números e o necessário para o múltiplo (sem legenda, mídias nem children). */
const CAMPOS_LEVES = "id,like_count,comments_count,view_count,media_type,media_product_type,timestamp,permalink";
/** Detalhe dos candidatos: legenda e mídias. */
const CAMPOS_DETALHE = "id,caption,media_url,thumbnail_url";

export function camposVarredura(usuario: string, limitePosts: number, comPerfil: boolean): string {
  const perfil = comPerfil ? "id,username,name,biography," : "";
  return `business_discovery.username(${usuario}){${perfil}followers_count,media_count,media.limit(${limitePosts}){${CAMPOS_LEVES}}}`;
}

/** R15: só a legenda (a consulta mais leve que traz texto). */
export function camposLegendas(usuario: string, limitePosts: number): string {
  return `business_discovery.username(${usuario}){media.limit(${limitePosts}){id,caption}}`;
}

/** Legenda por id, da resposta de camposLegendas (a real e a da fonte simulada). */
export function legendasDaResposta(json: unknown): Map<string, string> {
  const bd = (json as { business_discovery?: Record<string, unknown> } | null)?.business_discovery;
  const media = ((bd?.media as { data?: unknown[] } | undefined)?.data ?? []) as Record<string, unknown>[];
  const out = new Map<string, string>();
  for (const m of media) if (typeof m.id === "string" && m.id) out.set(m.id, typeof m.caption === "string" ? m.caption.slice(0, 2400) : "");
  return out;
}

export function camposDetalhe(usuario: string, limitePosts: number, comFilhos = true): string {
  const post = comFilhos ? `${CAMPOS_DETALHE},children{media_url,media_type,thumbnail_url}` : CAMPOS_DETALHE;
  return `business_discovery.username(${usuario}){media.limit(${limitePosts}){${post}}}`;
}

const inteiro = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const https = (v: unknown): string | null => {
  const t = texto(v);
  return t && /^https:\/\//i.test(t) ? t : null;
};

/** Lâminas guardadas por carrossel (o teto do Instagram; a coluna nicho_posts.filhos_urls aceita até 20 com a 0100). */
export const MAX_FILHOS = 20;

function postDaMeta(m: Record<string, unknown>): PostLido | null {
  const id = texto(m.id);
  const tipo = m.media_type;
  if (!id || (tipo !== "IMAGE" && tipo !== "VIDEO" && tipo !== "CAROUSEL_ALBUM")) return null;
  const filhos = ((m.children as { data?: unknown[] } | undefined)?.data ?? [])
    .map((c) => {
      const f = c as Record<string, unknown>;
      return https(f.media_type === "VIDEO" ? f.thumbnail_url : f.media_url) ?? https(f.media_url);
    })
    .filter((u): u is string => !!u)
    // Todas as lâminas (Rodada 9): a API manda todas na mesma resposta, sem gastar cota; o Instagram vai até 20.
    .slice(0, MAX_FILHOS);
  return {
    id,
    media_type: tipo,
    media_product_type: texto(m.media_product_type),
    legenda: (texto(m.caption) ?? "").slice(0, 2400),
    permalink: https(m.permalink),
    publicado_em: texto(m.timestamp) && Number.isFinite(Date.parse(m.timestamp as string)) ? new Date(m.timestamp as string).toISOString() : null,
    curtidas: inteiro(m.like_count),
    comentarios: inteiro(m.comments_count),
    visualizacoes: inteiro(m.view_count),
    media_url: https(m.media_url),
    thumbnail_url: https(m.thumbnail_url),
    filhos_urls: filhos,
  };
}

/** Lê a resposta da Business Discovery (a real e a da fonte simulada, que tem o mesmo formato). */
export function lerBusinessDiscovery(json: unknown, usuario: string, chamadas: number): LeituraPerfil {
  const bd = (json as { business_discovery?: Record<string, unknown> } | null)?.business_discovery;
  if (!bd || typeof bd !== "object") throw new ErroFonte("resposta_invalida", "resposta sem business_discovery");
  const media = ((bd.media as { data?: unknown[] } | undefined)?.data ?? []) as Record<string, unknown>[];
  return {
    usuario: (texto(bd.username) ?? usuario).toLowerCase(),
    ig_id: texto(bd.id),
    nome: texto(bd.name),
    seguidores: inteiro(bd.followers_count),
    bio: texto(bd.biography)?.slice(0, 400) ?? null,
    total_posts: inteiro(bd.media_count),
    posts: media.map(postDaMeta).filter((p): p is PostLido => !!p),
    chamadas,
  };
}

/**
 * Traduz o erro da Graph API. 190: token vencido ou inválido. 4, 17, 32, 613 e 80002: limite de chamadas. 110 ou
 * 100 com subcódigo 2207013 / mensagem de usuário: perfil não existe ou não é profissional. 10 e 200: permissão do app
 * (em 30/09/2026 a Meta respondeu "API access blocked", código 200, para todos os perfis): vale para o app inteiro.
 */
export function erroDaMeta(status: number, corpo: unknown): ErroFonte {
  const e = ((corpo as { error?: Record<string, unknown> } | null)?.error ?? {}) as Record<string, unknown>;
  const code = typeof e.code === "number" ? e.code : null;
  const sub = typeof e.error_subcode === "number" ? e.error_subcode : null;
  const msg = typeof e.message === "string" ? e.message : "";
  if (code === 190) return new ErroFonte("token_invalido", "O token da Meta venceu ou foi revogado.");
  if (code !== null && [4, 17, 32, 613, 80002].includes(code)) return new ErroFonte("limite", "Limite de chamadas da Meta atingido.");
  if (code === 10 || code === 200)
    return new ErroFonte("app_bloqueado", `A Meta bloqueou o acesso do app (código ${code}${msg ? `: ${msg.slice(0, 80)}` : ""}). Conferir o app em developers.facebook.com.`);
  if (sub === 2207013 || code === 110 || (code === 100 && /business|user|username|professional/i.test(msg)))
    return new ErroFonte("nao_profissional", "Conta não encontrada ou não é profissional (a Meta só lê contas comerciais e de criador).");
  if (status === 404) return new ErroFonte("perfil_nao_encontrado", "Conta não encontrada.");
  return new ErroFonte("rede", `Meta respondeu HTTP ${status}${code !== null ? ` (código ${code})` : ""}.`);
}

/** Uso da cota do app por medida (x-app-usage e afins), de 0 a 100; null sem cabeçalho. */
export function cotaDoCabecalho(h: Headers): CotaMeta | null {
  const c: CotaMeta = { call_count: 0, total_cputime: 0, total_time: 0 };
  let achou = false;
  for (const nome of ["x-app-usage", "x-business-use-case-usage", "x-ad-account-usage"]) {
    const bruto = h.get(nome);
    if (!bruto) continue;
    try {
      const coletar = (o: unknown): void => {
        if (Array.isArray(o)) o.forEach(coletar);
        else if (o && typeof o === "object")
          for (const [k, v] of Object.entries(o)) {
            if (typeof v === "number" && (k === "call_count" || k === "total_cputime" || k === "total_time")) {
              c[k] = Math.max(c[k], v);
              achou = true;
            } else coletar(v);
          }
      };
      coletar(JSON.parse(bruto));
    } catch {
      /* cabeçalho estranho: ignora */
    }
  }
  return achou ? c : null;
}

/** O MAIOR dos três usos da cota (a coleta para em 85% dele); null sem cabeçalho. */
export function usoDaCota(h: Headers): number | null {
  const c = cotaDoCabecalho(h);
  return c ? Math.max(c.call_count, c.total_cputime, c.total_time) : null;
}

/** Pico por medida entre duas leituras da cota. */
export function picoDe(a: CotaMeta | null, b: CotaMeta | null): CotaMeta | null {
  if (!a) return b;
  if (!b) return a;
  return { call_count: Math.max(a.call_count, b.call_count), total_cputime: Math.max(a.total_cputime, b.total_cputime), total_time: Math.max(a.total_time, b.total_time) };
}

export function fonteMeta(): FonteRadar & { ultimoUsoDaCota(): number | null } {
  let uso: number | null = null;
  let pico: CotaMeta | null = null;
  let primeira: CotaMeta | null = null;
  let ultima: CotaMeta | null = null;
  let consultas = 0;
  const token = () => process.env.META_GRAPH_TOKEN?.trim() ?? "";
  const conta = () => process.env.META_IG_USER_ID?.trim() ?? "";
  const versao = () => process.env.META_GRAPH_VERSION?.trim() || META_VERSAO_PADRAO;

  async function chamar(usuario: string, limitePosts: number, comFilhos: boolean, sinal?: AbortSignal, campos?: string) {
    const q = new URLSearchParams({ fields: campos ?? camposBusinessDiscovery(usuario, limitePosts, comFilhos), access_token: token() });
    const prazo = AbortSignal.timeout(PRAZO_MS);
    const r = await fetchMeta(`${META_GRAPH_URL}/${versao()}/${encodeURIComponent(conta())}?${q}`, {
      headers: { Accept: "application/json" },
      signal: sinal ? AbortSignal.any([sinal, prazo]) : prazo,
    }).catch(() => {
      throw new ErroFonte("rede", "A Meta não respondeu a tempo.");
    });
    uso = usoDaCota(r.headers) ?? uso;
    const lida = cotaDoCabecalho(r.headers);
    pico = picoDe(pico, lida);
    if (lida) {
      consultas++;
      primeira ??= lida;
      ultima = lida;
    }
    const corpo = await r.json().catch(() => null);
    return { r, corpo };
  }

  return {
    id: "meta-business-discovery",
    verificada: true,
    disponivel() {
      if (!token()) return { ok: false, motivo: "Radar desligado: falta o token da Meta (META_GRAPH_TOKEN)." };
      if (!/^\d{5,30}$/.test(conta())) return { ok: false, motivo: "Radar desligado: falta o id da conta profissional do vozel.ai (META_IG_USER_ID)." };
      return { ok: true };
    },
    ultimoUsoDaCota: () => uso,
    picoDaCota: () => pico,
    tempoPorConsulta: () => (primeira && ultima && consultas > 1 ? Math.max(0, Math.round(((ultima.total_time - primeira.total_time) / (consultas - 1)) * 100) / 100) : null),
    async varrer(usuario, op) {
      const u = usuario.trim().replace(/^@/, "").toLowerCase();
      if (!/^[a-z0-9._]{1,30}$/.test(u)) throw new ErroFonte("perfil_nao_encontrado", "Usuário do Instagram inválido.");
      if (!this.disponivel().ok) throw new ErroFonte("sem_token", "Radar desligado.");
      const limite = Math.min(Math.max(op.limitePosts, 1), 50);
      const { r, corpo } = await chamar(u, limite, false, op.sinal, camposVarredura(u, limite, op.comPerfil));
      if (!r.ok) throw erroDaMeta(r.status, corpo);
      return lerBusinessDiscovery(corpo, u, 1);
    },
    async detalhar(usuario, op) {
      const u = usuario.trim().replace(/^@/, "").toLowerCase();
      const limite = Math.min(Math.max(op.limitePosts, 1), 50);
      let { r, corpo } = await chamar(u, limite, true, op.sinal, camposDetalhe(u, limite, true));
      let chamadas = 1;
      if (!r.ok && /children/i.test(String((corpo as { error?: { message?: unknown } } | null)?.error?.message ?? ""))) {
        ({ r, corpo } = await chamar(u, limite, false, op.sinal, camposDetalhe(u, limite, false)));
        chamadas++;
      }
      if (!r.ok) throw erroDaMeta(r.status, corpo);
      return { detalhes: detalhesDaResposta(corpo), chamadas };
    },
    async legendas(usuario, op) {
      const u = usuario.trim().replace(/^@/, "").toLowerCase();
      const limite = Math.min(Math.max(op.limitePosts, 1), 50);
      const { r, corpo } = await chamar(u, limite, false, op.sinal, camposLegendas(u, limite));
      if (!r.ok) throw erroDaMeta(r.status, corpo);
      return { legendas: legendasDaResposta(corpo), chamadas: 1 };
    },
    async lerPerfil(usuario, op = {}) {
      const u = usuario.trim().replace(/^@/, "").toLowerCase();
      if (!/^[a-z0-9._]{1,30}$/.test(u)) throw new ErroFonte("perfil_nao_encontrado", "Usuário do Instagram inválido.");
      if (!this.disponivel().ok) throw new ErroFonte("sem_token", "Radar desligado.");
      const limite = Math.min(Math.max(op.limitePosts ?? POSTS_POR_PERFIL, 1), 50);
      let { r, corpo } = await chamar(u, limite, true, op.sinal);
      let chamadas = 1;
      // Algumas versões recusam children aninhado na Business Discovery: tenta de novo sem, uma vez.
      if (!r.ok && /children/i.test(String((corpo as { error?: { message?: unknown } } | null)?.error?.message ?? ""))) {
        ({ r, corpo } = await chamar(u, limite, false, op.sinal));
        chamadas++;
      }
      if (!r.ok) throw erroDaMeta(r.status, corpo);
      return lerBusinessDiscovery(corpo, u, chamadas);
    },
  };
}

/** Legenda e mídias por id, da resposta do detalhe (a real e a da fonte simulada). */
export function detalhesDaResposta(json: unknown): Map<string, DetalhePost> {
  const bd = (json as { business_discovery?: Record<string, unknown> } | null)?.business_discovery;
  const media = ((bd?.media as { data?: unknown[] } | undefined)?.data ?? []) as Record<string, unknown>[];
  const out = new Map<string, DetalhePost>();
  for (const m of media) {
    const p = postDaMeta({ ...m, media_type: m.media_type ?? "IMAGE" });
    if (p) out.set(p.id, { legenda: p.legenda, media_url: p.media_url, thumbnail_url: p.thumbnail_url, filhos_urls: p.filhos_urls });
  }
  return out;
}
