// Onde a análise dos virais lê e grava no Supabase (service role, sem sessão: o radar é dado do nicho, não de
// cliente). Fila pela RPC virais_para_analisar (0054: inclui reanálise de versão antiga), mais os vídeos pela capa
// (0150) e os carrosséis com as lâminas relidas (202610020190), escrita pela RPC
// gravar_analise_viral e miniatura no bucket "radar" (migrações 202609300051 e 0054).
// Rodada 14: com RADAR_DNA=1, o viral que vira modelo ganha, num passo próprio DEPOIS de gravar a análise (gravarDna,
// chamado por analise.ts só com tempo de sobra), as imagens no bucket (pasta midia/), o vídeo dos Reels no R2 e o DNA
// visual (e a leitura do vídeo): dnaDoViral. Sem a variável, nada muda; sem a migração 202610030200 (coluna
// dna_visual), não gasta nada.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { fetchLimited } from "@/lib/brand/fetch";
import { medirCusto } from "@/lib/llm/medidor";
import type { PostPendente, RepositorioAnalise } from "./analise";
import { BUCKET_RADAR } from "./analise-contrato";
import { linkVencido } from "./analise-lote";
import { analisarDna, dnaLigado, ehReels, fonteDna, chaveDoVideoNoR2, guardarMidiaNoBucket, guardarReelsLigado, guardarVideoNoR2, lerMidiaDoBucket, lerVideoDoR2, MAX_LAMINAS_DNA, pastaMidia, tetoVideoRadar, type FonteDna } from "./dna";
import { r2, type ClienteR2 } from "@/lib/video/r2";

export class RadarIndisponivel extends Error {}

/** Cliente da service role para o radar. Lança RadarIndisponivel sem Supabase configurado. */
export function clienteRadar(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new RadarIndisponivel("Supabase não configurado");
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const textoOuNull = (v: unknown) => (typeof v === "string" && v ? v : null);

function postDaLinha(r: Record<string, unknown>): PostPendente {
  return {
    // Para a evidência da análise (Artur Castro, PR #31).
    fonte: ["meta-business-discovery", "curadoria", "simulada"].includes(String(r.fonte)) ? (r.fonte as PostPendente["fonte"]) : undefined,
    publicado_em: textoOuNull(r.publicado_em),
    lido_em: textoOuNull(r.lido_em),
    id: String(r.id),
    nicho: r.nicho as PostPendente["nicho"],
    usuario: textoOuNull(r.usuario),
    media_type: textoOuNull(r.media_type),
    media_product_type: textoOuNull(r.media_product_type),
    legenda: textoOuNull(r.legenda),
    media_url: textoOuNull(r.media_url),
    thumbnail_url: textoOuNull(r.thumbnail_url),
    filhos_urls: Array.isArray(r.filhos_urls) ? r.filhos_urls.filter((u): u is string => typeof u === "string") : [],
    curtidas: numero(r.curtidas),
    comentarios: numero(r.comentarios),
    visualizacoes: numero(r.visualizacoes),
    multiplo: numero(r.multiplo),
    seguidores_na_leitura: numero(r.seguidores_na_leitura),
  };
}

// ---------- Rodada 14: o DNA como passo próprio, depois de gravar a análise ----------
//
// Auditoria independente (achados 2 e 12): o DNA não roda mais dentro da gravação da análise (o Gemini de até 90 s
// antes da RPC podia derrubar a análise já paga quando a função chegava aos 300 s). A análise grava primeiro; o DNA é
// um passo depois (analise.ts), só com tempo de sobra, gravado pela RPC gravar_dna_viral. As imagens vão para o bucket
// `radar` (webp); o vídeo dos Reels, para o R2 (nunca para o Supabase).

let colunaDna: { existe: boolean; ate: number } | null = null;
/** A coluna dna_visual existe (migração 202610030200 aplicada)? Sem ela, o DNA nem é lido (nada se gasta). */
async function temColunaDna(c: SupabaseClient): Promise<boolean> {
  if (colunaDna && Date.now() < colunaDna.ate) return colunaDna.existe;
  const { error } = await c.from("nicho_analises").select("dna_visual").limit(1);
  // Sem a coluna, pergunta de novo em 10 minutos (a migração pode entrar no meio do dia).
  colunaDna = { existe: !error, ate: error ? Date.now() + 10 * 60_000 : Number.POSITIVE_INFINITY };
  return !error;
}

/** Só para os testes. */
export function esquecerColunaDna(): void {
  colunaDna = null;
}

export interface OpDnaNoRadar {
  fonte?: FonteDna | null;
  baixarImagem?: (url: string) => Promise<Buffer>;
  baixarVideo?: (url: string) => Promise<Buffer>;
  fetchGemini?: typeof fetch;
  /** Prazo da chamada ao Gemini (quem chama passa o tempo que sobra da função). */
  prazoMs?: number;
  /** O R2 dos vídeos (padrão: o das variáveis; null: sem R2, o vídeo não é guardado). */
  r2?: ClienteR2 | null;
}

const baixarImagemDaMeta = async (url: string) => (await fetchLimited(url, { accept: "image/*", maxBytes: 8_000_000, timeoutMs: 12_000 })).body;
const baixarVideoDaMeta = async (url: string, maxBytes: number = tetoVideoRadar()) => (await fetchLimited(url, { accept: "video/*", maxBytes, timeoutMs: 45_000 })).body;

/** As URLs da mídia do viral, na ordem (Reels: a capa; carrossel: todas as lâminas, até 20), sem as vencidas. */
type PostComMidia = Pick<PostPendente, "id" | "nicho" | "media_type" | "media_product_type" | "media_url" | "thumbnail_url" | "filhos_urls">;

function urlsDaMidia(p: PostComMidia): string[] {
  const ok = (u: string | null | undefined): u is string => !!u && /^https:\/\//.test(u) && !linkVencido(u);
  if (ehReels(p)) return [p.thumbnail_url].filter(ok);
  if (p.media_type === "CAROUSEL_ALBUM") return [...new Set((p.filhos_urls ?? []).filter(ok))].slice(0, MAX_LAMINAS_DNA);
  return [p.media_url].filter(ok);
}

/** Os campos para a RPC gravar_dna_viral e o custo da leitura. */
export interface DnaParaGravar {
  campos: Record<string, unknown>;
  dolares: number;
}

/**
 * O DNA de um modelo cuja análise já foi gravada: as imagens (do bucket, se a coleta já guardou; senão dos links da
 * Meta, guardadas no bucket), o vídeo do Reels (do R2, se já está lá; senão da Meta, guardado no R2) e a leitura do
 * Gemini. Devolve os campos de gravar_dna_viral (dna_visual, video_lido, midia, custo_usd); sem imagem, só a mídia
 * vazia (marca que tentou, para não voltar à fila a cada hora). Sem post, sem chave ou sem a coluna: null. Nunca lança.
 */
export async function dnaDoViral(c: SupabaseClient, p: PostPendente | undefined, op: OpDnaNoRadar = {}): Promise<DnaParaGravar | null> {
  if (!p) return null;
  const fonte = op.fonte === undefined ? fonteDna() : op.fonte;
  if (!fonte) return null;
  let dolares = 0;
  try {
    if (!(await temColunaDna(c))) return null;
    const reels = ehReels(p);
    const nuvem = op.r2 === undefined ? r2() : op.r2;
    const guardada = await lerMidiaDoBucket(c, p.nicho, p.id);
    let laminas = guardada?.laminas ?? [];
    if (!laminas.length) {
      const baixar = op.baixarImagem ?? baixarImagemDaMeta;
      laminas = (await Promise.all(urlsDaMidia(p).map((u) => baixar(u).catch(() => null)))).filter((b): b is Buffer => !!b);
    }
    if (!laminas.length) return { campos: { midia: { laminas: [], video: null } }, dolares: 0 };
    let video: Buffer | null = null;
    let caminhoVideo: string | null = null;
    if (reels) {
      const noR2 = await lerVideoDoR2(p.nicho, p.id, nuvem);
      if (noR2) ({ video, caminho: caminhoVideo } = noR2);
      else if (p.media_url && !linkVencido(p.media_url)) {
        video = await (op.baixarVideo ?? baixarVideoDaMeta)(p.media_url).catch(() => null);
        caminhoVideo = await guardarVideoNoR2(p.nicho, p.id, video, nuvem);
      }
    }
    const midia = await guardarMidiaNoBucket(c, p.nicho, p.id, { laminas, reels, video: caminhoVideo });
    const medido = await medirCusto(() => analisarDna({ post: p, imagens: laminas, video, fonte, fetch: op.fetchGemini, prazoMs: op.prazoMs ?? 90_000 }));
    dolares = medido.dolares;
    const r = medido.valor;
    return {
      campos: { ...(r?.dna ? { dna_visual: r.dna } : {}), ...(r?.video ? { video_lido: r.video } : {}), midia, custo_usd: Math.round(dolares * 1e6) / 1e6 },
      dolares,
    };
  } catch (e) {
    console.error("[radar-dna]", p.id, e instanceof Error ? e.message.slice(0, 160) : "erro");
    return dolares ? { campos: { custo_usd: Math.round(dolares * 1e6) / 1e6 }, dolares } : null;
  }
}

/** Uma imagem de lâmina baixa em até 12 s: menos que isto até o fim, a coleta para de guardar mídia. */
const MIN_PARA_IMAGENS_MS = 15_000;
/** Um Reels baixa em até 45 s: menos que isto até o fim, o vídeo fica para o DNA (que lê do R2 ou da Meta). */
const MIN_PARA_VIDEO_MS = 50_000;

/**
 * Rodada 14 (coleta com RADAR_DNA=1): guarda a mídia dos VIRAIS desta leitura (não de todo post), enquanto os links da
 * Meta valem: as imagens no bucket `radar` (webp de até 500 KB) e, com tempo de sobra, o mp4 dos Reels no R2. Confere o
 * prazo antes de cada post (e antes de cada vídeo). Pula quem já tem pasta em midia/. Nunca lança; devolve quantos
 * guardou.
 */
export async function guardarMidiaDaColeta(
  posts: PostComMidia[],
  op: {
    ate: number; cliente?: SupabaseClient; r2?: ClienteR2 | null; baixarImagem?: (url: string) => Promise<Buffer>; baixarVideo?: (url: string) => Promise<Buffer>;
    /** R22: só o MP4 dos Reels no R2 (sem imagens no Supabase). Padrão: RADAR_GUARDAR_REELS=1 com o DNA desligado. */
    soVideo?: boolean;
    /** R22: retenta o vídeo do Reels cuja pasta de imagens já existe ou cuja capa falhou. Padrão: RADAR_GUARDAR_REELS=1. */
    retentarVideo?: boolean;
    /** R22: teto do mp4 em bytes. Padrão: RADAR_VIDEO_MAX_MB (50 MB sem a variável). */
    maxBytesVideo?: number;
  },
): Promise<number> {
  const retentar = op.retentarVideo ?? guardarReelsLigado();
  const soVideo = op.soVideo ?? (!dnaLigado() && guardarReelsLigado());
  const maxBytes = op.maxBytesVideo ?? tetoVideoRadar();
  const baixarVideo = op.baixarVideo ?? ((u: string) => baixarVideoDaMeta(u, maxBytes));
  const nuvem = op.r2 === undefined ? r2() : op.r2;
  if (soVideo) return guardarSoVideos(posts, { ate: op.ate, nuvem, baixarVideo, maxBytes });
  let guardados = 0;
  let c: SupabaseClient;
  try {
    c = op.cliente ?? clienteRadar();
  } catch {
    return 0;
  }
  const vistos = new Set<string>();
  for (const p of posts) {
    if (op.ate - Date.now() < MIN_PARA_IMAGENS_MS) break;
    if (vistos.has(p.id)) continue;
    vistos.add(p.id);
    try {
      const reels = ehReels(p);
      const { data } = await c.storage.from(BUCKET_RADAR).list(pastaMidia(p.nicho, p.id), { limit: 1 });
      if (data?.length) {
        // Já tem as imagens. Antes da R22 o vídeo nunca era retentado; com a chave, sim.
        if (retentar && reels) await guardarVideoDoReels(p, { ate: op.ate, nuvem, baixarVideo, maxBytes });
        continue;
      }
      const laminas = (await Promise.all(urlsDaMidia(p).map((u) => (op.baixarImagem ?? baixarImagemDaMeta)(u).catch(() => null)))).filter((b): b is Buffer => !!b);
      if (!laminas.length) {
        // Capa que não baixou não impede o vídeo, com a chave.
        if (retentar && reels) await guardarVideoDoReels(p, { ate: op.ate, nuvem, baixarVideo, maxBytes });
        continue;
      }
      const m = await guardarMidiaNoBucket(c, p.nicho, p.id, { laminas, reels });
      if (m.laminas.length) guardados++;
      if (reels && nuvem && p.media_url && !linkVencido(p.media_url) && op.ate - Date.now() >= MIN_PARA_VIDEO_MS) {
        const video = await baixarVideo(p.media_url).catch(() => null);
        await guardarVideoNoR2(p.nicho, p.id, video, nuvem, maxBytes);
      }
    } catch (e) {
      console.error("[radar-midia]", p.id, e instanceof Error ? e.message.slice(0, 120) : "erro");
    }
  }
  return guardados;
}

/** R22: o MP4 de um Reels no R2, sem baixar de novo o que já está lá. true se guardou agora. Nunca lança. */
async function guardarVideoDoReels(
  p: PostComMidia,
  op: { ate: number; nuvem: ClienteR2 | null; baixarVideo: (url: string) => Promise<Buffer>; maxBytes: number },
): Promise<boolean> {
  if (!op.nuvem || !p.media_url || linkVencido(p.media_url) || op.ate - Date.now() < MIN_PARA_VIDEO_MS) return false;
  try {
    if ((await op.nuvem.tamanho(chaveDoVideoNoR2(p.nicho, p.id))) !== null) return false;
    const video = await op.baixarVideo(p.media_url).catch(() => null);
    return (await guardarVideoNoR2(p.nicho, p.id, video, op.nuvem, op.maxBytes)) !== null;
  } catch (e) {
    console.error("[radar-midia] vídeo", p.id, e instanceof Error ? e.message.slice(0, 120) : "erro");
    return false;
  }
}

/** R22 (RADAR_GUARDAR_REELS=1 com o DNA desligado): só o MP4 dos Reels virais, no R2. Devolve quantos guardou. */
async function guardarSoVideos(
  posts: PostComMidia[],
  op: { ate: number; nuvem: ClienteR2 | null; baixarVideo: (url: string) => Promise<Buffer>; maxBytes: number },
): Promise<number> {
  if (!op.nuvem) return 0;
  let guardados = 0;
  const vistos = new Set<string>();
  for (const p of posts) {
    if (op.ate - Date.now() < MIN_PARA_VIDEO_MS) break;
    if (vistos.has(p.id) || !ehReels(p)) continue;
    vistos.add(p.id);
    if (await guardarVideoDoReels(p, op)) guardados++;
  }
  return guardados;
}

export function repositorioAnaliseSupabase(cliente: () => SupabaseClient = clienteRadar, opDna: OpDnaNoRadar = {}): RepositorioAnalise {
  // Rodada 14: os posts que a fila entregou, para o DNA na gravação (a RPC só recebe o id).
  const vistos = new Map<string, PostPendente>();
  const guardar = (posts: PostPendente[]) => {
    for (const p of posts) vistos.set(p.id, p);
    return posts;
  };
  return {
    async pendentes({ nicho, limite, maxTentativas, lidosDesde, versao }) {
      const { data, error } = await cliente().rpc("virais_para_analisar", {
        p_nicho: nicho, p_limite: limite, p_max_tentativas: maxTentativas, p_lidos_desde: lidosDesde, p_versao: versao,
      });
      if (error) throw new Error(`virais_para_analisar: ${error.code ?? "erro"}`);
      return guardar(((data ?? []) as Record<string, unknown>[]).map(postDaLinha));
    },
    // Rodada 11: modelos de vídeo que ficaram só na capa, de volta pelo vídeo (migração 202610020150). Sem a migração
    // aplicada, a função não existe: devolve vazio e a fila segue como antes.
    async videosPelaCapa({ lidosDesde, limite }) {
      const { data, error } = await cliente().rpc("videos_pela_capa_para_analisar", { p_lidos_desde: lidosDesde, p_limite: limite });
      if (error) {
        console.warn(`[radar-analise] vídeos pela capa indisponíveis (${error.code ?? "erro"})`);
        return [];
      }
      return guardar(((data ?? []) as Record<string, unknown>[]).map(postDaLinha));
    },
    // Rodada 13: carrosséis relidos com todas as lâminas, de volta uma vez (migração 202610020190). Sem a migração
    // aplicada, a função não existe: devolve vazio e a fila segue como antes.
    async laminasRelidas({ lidosDesde, limite, nicho }) {
      const { data, error } = await cliente().rpc("carrosseis_relidos_para_analisar", { p_lidos_desde: lidosDesde, p_limite: limite, p_nicho: nicho });
      if (error) {
        console.warn(`[radar-analise] lâminas relidas indisponíveis (${error.code ?? "erro"})`);
        return [];
      }
      return guardar(((data ?? []) as Record<string, unknown>[]).map(postDaLinha));
    },
    // custo_usd soma as tentativas do post: uma falha de ontem refeita hoje entra inteira (conta a favor do teto).
    async custoDesde(iso) {
      const { data, error } = await cliente().from("nicho_analises").select("custo_usd").gte("atualizado_em", iso).limit(10000);
      if (error) throw new Error(`custo das análises: ${error.code ?? "erro"}`);
      return ((data ?? []) as { custo_usd: unknown }[]).reduce((s, r) => s + (numero(r.custo_usd) ?? 0), 0);
    },
    async gravar(postId, campos) {
      // Rodada 14 (auditoria, achado 12): a análise grava sozinha; o DNA é o passo seguinte (gravarDna).
      let { data, error } = await cliente().rpc("gravar_analise_viral", { p_post_id: postId, p_campos: campos });
      // Rodada 13: antes da migração 202610020180 a RPC recusa "receita" (22023); receita fora do tamanho da coluna
      // (23514) também. Grava a análise sem ela, avisando no log: a análise nunca se perde por causa da receita.
      if ((error?.code === "22023" || error?.code === "23514") && "receita" in campos) {
        console.warn("[radar-analise] receita não gravada: falta a migração 202610020180 (ou passou do tamanho)", postId);
        const { receita: _receita, ...semReceita } = campos;
        void _receita;
        campos = semReceita;
        ({ data, error } = await cliente().rpc("gravar_analise_viral", { p_post_id: postId, p_campos: campos }));
      }
      // Antes das migrações 202610010062 ("video") e 202610010100 ("capa_sem_texto") a RPC recusa a chave nova
      // (22023): grava a análise sem as chaves novas.
      if (error?.code === "22023" && ("video" in campos || "capa_sem_texto" in campos)) {
        const { video: _video, capa_sem_texto: _capa, ...semNovas } = campos;
        void _video;
        void _capa;
        ({ data, error } = await cliente().rpc("gravar_analise_viral", { p_post_id: postId, p_campos: semNovas }));
      }
      // A regra da miniatura (0051: ^[a-z-]+/) recusa nicho com dígito (saas-b2b), e a análise inteira se perdia (23514):
      // grava sem a miniatura até a migração 202610020101 aceitar dígito.
      if (error?.code === "23514" && typeof campos.miniatura === "string") {
        ({ data, error } = await cliente().rpc("gravar_analise_viral", { p_post_id: postId, p_campos: { ...campos, miniatura: null } }));
      }
      // Antes da migração 202610020102 a RPC recusa "evidencia" (22023): grava a análise sem ela, avisando no log (a
      // análise nunca se perde; a cobertura volta a ser gravada assim que a migração entrar).
      if (error?.code === "22023" && "evidencia" in campos) {
        console.warn("[radar-analise] evidência não gravada: falta a migração 202610020102", postId);
        const { evidencia: _evidencia, ...semEvidencia } = campos;
        void _evidencia;
        ({ data, error } = await cliente().rpc("gravar_analise_viral", { p_post_id: postId, p_campos: semEvidencia }));
      }
      if (error) throw new Error(`gravar_analise_viral: ${error.code ?? "erro"}`);
      if ((data as { status?: string } | null)?.status !== "ok") throw new Error("gravar_analise_viral: post não existe");
    },
    // Rodada 14: o DNA de um modelo já gravado (só com RADAR_DNA=1), pela RPC gravar_dna_viral. Sem a migração 0200, a
    // RPC não existe: avisa no log e devolve o custo (já foi para o livro).
    async gravarDna(postId, op) {
      if (!dnaLigado()) return null;
      const c = cliente();
      const d = await dnaDoViral(c, vistos.get(postId), { ...opDna, prazoMs: op.prazoMs });
      if (!d) return null;
      const { error } = await c.rpc("gravar_dna_viral", { p_post_id: postId, p_campos: d.campos });
      if (error) console.warn(`[radar-dna] DNA não gravado (${error.code ?? "erro"}; falta a migração 202610030200?)`, postId);
      return { dolares: d.dolares, gravou: !error && "dna_visual" in d.campos };
    },
    // Rodada 14: os modelos que ainda não passaram pelo DNA (midia nula: nunca tentado), com os dados do post, para o
    // passo do DNA depois das análises (a fila seguinte). Sem a coluna, vazio.
    async dnaPendentes({ limite }) {
      if (!dnaLigado()) return [];
      const c = cliente();
      const { data, error } = await c.from("nicho_analises").select("post_id").eq("status", "ok").eq("serve_de_modelo", true).is("midia", null).not("receita", "is", null).order("atualizado_em", { ascending: false }).limit(limite);
      if (error || !data?.length) return [];
      const ids = (data as { post_id: string }[]).map((r) => r.post_id);
      const { data: posts, error: e2 } = await c.from("nicho_posts").select("id, fonte, publicado_em, lido_em, nicho, usuario, media_type, media_product_type, legenda, media_url, thumbnail_url, filhos_urls, curtidas, comentarios, visualizacoes, multiplo, seguidores_na_leitura").in("id", ids);
      if (e2) return [];
      return guardar(((posts ?? []) as Record<string, unknown>[]).map(postDaLinha));
    },
    async guardarMiniatura(caminho, webp) {
      const { error } = await cliente().storage.from(BUCKET_RADAR).upload(caminho, webp, { contentType: "image/webp", upsert: true, cacheControl: "86400" });
      if (error) throw new Error(`miniatura: ${error.message.slice(0, 120)}`);
    },
  };
}
