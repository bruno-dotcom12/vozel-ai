import { motivoModeloNaoDuravel } from "./modelos-duraveis";
// Onde o radar lê e grava no Supabase (service role, sem sessão: dado do nicho, nunca de cliente). Escrita só pelas
// RPCs da migração 202609300050; leitura direta das tabelas, com a análise da Lente (nicho_analises) e o perfil
// juntos. A interface é injetável: a coleta, as consultas e o admin são testados com um repositório em memória.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Nicho, Rede, TipoGancho } from "@/lib/types";
import { clienteRadar } from "./analise-banco";
import { receitaViralSchema, type ReceitaViral } from "./analise-contrato";
import {
  ehModelo,
  limitesDaFaixa,
  type Emocao,
  type FiltroRadar,
  type FormatoRadar,
  type GatilhoCompartilhar,
  type GatilhoSalvar,
  type Idioma,
  type OrigemPerfil,
  type PadraoVisual,
  type StatusPerfil,
  type TipoPerfil,
  type ViralRadar,
} from "./contrato";
import { ehPromocional, type LeituraCalculada } from "./coleta";

/**
 * Versão da análise a partir da qual serve_de_modelo vale (a 4 exige tema do nicho e nada de desinformação; a 7 vê
 * todas as lâminas). Análises antigas esperam a reanálise e, até lá, não aparecem como modelo. Fica na 7 e não segue
 * VERSAO_ANALISE: a 8 (Rodada 13) só acrescenta a receita, a regra do modelo é a mesma; os modelos da 7 continuam
 * modelo até a reanálise, e o motor escolhe como origem só o viral com receita.
 */
export const VERSAO_MINIMA_MODELO = 7;

/** A receita guardada, validada de novo pelo contrato; fora dele (ou ausente), null. */
export function receitaDaLinha(v: unknown): ReceitaViral | null {
  if (!v || typeof v !== "object") return null;
  const r = receitaViralSchema.safeParse(v);
  return r.success ? r.data : null;
}
import type { DetalhePost, PostLido } from "./contrato";
import type { AnaliseGuardada } from "./analise-lote";

export interface PerfilParaColetar {
  id: string;
  nicho: Nicho;
  usuario: string;
  /** Nunca lido: a primeira leitura pede 30 posts (para a mediana) e nome e bio. */
  primeira?: boolean;
  /** Última leitura (ISO), para juntar filas de nichos com intervalos diferentes. */
  ultima_coleta?: string | null;
  /** Rodada 13: posts deste perfil com as lâminas cortadas (laminasCortadas): a leitura pede o detalhe deles de novo. */
  relerLaminas?: string[];
}

/** Rodada 13: um carrossel modelo com as lâminas cortadas em 3 (coleta de antes da 0100), para a coleta reler. */
export interface CarrosselCortado {
  post_id: string;
  perfil_id: string;
  nicho: Nicho;
  usuario: string;
  multiplo: number | null;
}

export interface PerfilRadar {
  id: string;
  nicho: Nicho;
  rede: Rede;
  usuario: string;
  nome: string | null;
  origem: OrigemPerfil;
  status: StatusPerfil;
  pais: string | null;
  tipo: TipoPerfil | null;
  por_que: string | null;
  sugestoes: number;
  seguidores: number | null;
  mediana_engajamento: number | null;
  mediana_visualizacoes: number | null;
  posts_lidos: number;
  ultima_coleta: string | null;
  ultimo_erro: string | null;
  falhas_seguidas: number;
  criado_em: string;
}

export interface NovoPerfil {
  nicho: Nicho;
  usuario: string;
  origem: OrigemPerfil;
  status?: StatusPerfil;
  nome?: string | null;
  pais?: string | null;
  tipo?: TipoPerfil | null;
  por_que?: string | null;
}

export interface ColetaRegistro {
  /** Pico do uso da cota do app na Meta nesta execução (0 a 100 por medida); null em coletas antigas. */
  cota?: { call_count: number; total_cputime: number; total_time: number } | null;
  /** Consultas de detalhe (legenda e mídias dos candidatos). */
  detalhes?: number;
  /** total_time médio que cada consulta somou nesta execução (0 a 100); null sem dado. */
  tempo_por_consulta?: number | null;
  id: string;
  fonte: string;
  iniciado_em: string;
  terminado_em: string | null;
  nichos: string[];
  perfis_lidos: number;
  chamadas: number;
  posts_novos: number;
  virais_novos: number;
  falhas: number;
  analisados: number;
  custo_usd: number;
  erro: string | null;
}

export interface RepositorioRadar {
  abrirColeta(fonte: string): Promise<string>;
  fecharColeta(id: string, dados: Partial<Omit<ColetaRegistro, "id" | "fonte" | "iniciado_em" | "terminado_em">>): Promise<void>;
  /** nuncaLidos: só os perfis sem nenhum post lido com sucesso (posts_lidos 0), para a frente da rotação. */
  perfisParaColetar(op: { antesDe: string; limite: number; nicho?: string; nichos?: readonly string[]; nuncaLidos?: boolean }): Promise<PerfilParaColetar[]>;
  gravarLeitura(perfilId: string, l: LeituraCalculada): Promise<{ novos: number; virais_novos: number }>;
  /** definitiva: a API oficial disse que a conta não existe ou não é profissional (pausa na hora). */
  falhaPerfil(perfilId: string, erro: string, definitiva?: boolean): Promise<void>;
  salvarPerfil(p: NovoPerfil): Promise<PerfilRadar>;
  sugerirPerfil(nicho: Nicho, usuario: string): Promise<PerfilRadar>;
  statusPerfil(id: string, status: StatusPerfil): Promise<boolean>;
  listarPerfis(op?: { nicho?: Nicho; status?: StatusPerfil[] }): Promise<PerfilRadar[]>;
  /** Posts do radar (Meta e simulada) já com a análise e o perfil, filtrados no banco. */
  /** `enxuto`: só as colunas da análise que o viral de origem usa (revisão da R13: sem a evidência e o vídeo). */
  buscarPosts(f: FiltroRadar, agora?: number, op?: { enxuto?: boolean }): Promise<ViralRadar[]>;
  coletasRecentes(limite: number): Promise<ColetaRegistro[]>;
  /**
   * Rodada 13: quantos modelos cada nicho tem (análise ok, serve de modelo, versão da regra), para a coleta dar
   * prioridade aos nichos fracos. Opcional: sem ele, a fila é a de sempre.
   */
  modelosPorNicho?(): Promise<Partial<Record<Nicho, number>>>;
  /**
   * Rodada 13: os carrosséis modelo com as lâminas cortadas (laminasCortadas, em SQL na radar_carrosseis_cortados) de
   * perfis ativos, ainda não relidos, maior múltiplo primeiro. Opcional: sem ele (ou antes da migração 202610020190),
   * a coleta é a de sempre.
   */
  carrosseisCortados?(op: { limite: number; nicho?: string }): Promise<CarrosselCortado[]>;
  /**
   * Rodada 13: grava as mídias que o detalhe trouxe de novo (todas as lâminas) e marca cada post como relido, mesmo sem
   * detalhe (fora do alcance da consulta) ou com as mesmas 3 lâminas: o post não volta à fila da releitura.
   */
  gravarLaminasRelidas?(posts: { id: string; detalhe: DetalhePost | null }[]): Promise<void>;
  /** Virais que passaram a contar desde o instante (ISO), por nicho. */
  viraisDesde(iso: string): Promise<Partial<Record<Nicho, number>>>;
  /** Perfis com posts lidos (para o recálculo), com os seguidores. */
  perfisComPosts(op?: { nicho?: Nicho }): Promise<{ id: string; usuario: string; nicho: Nicho; seguidores: number | null; ig_id: string | null; nome: string | null }[]>;
  /** Os posts lidos de um perfil, mais recentes primeiro, com o que a fonte leu e se já é viral (para refazer as contas). */
  /** Com a análise guardada (a coleta pede mídia nova para o viral sem análise ok com o link vencido). */
  postsDoPerfil(perfilId: string, limite: number): Promise<(PostLido & { fonte: "meta-business-discovery" | "simulada"; viral?: boolean; multiplo?: number | null; analise?: AnaliseGuardada | null })[]>;
}

// ---------- Linhas do banco para o contrato ----------

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null;
const txt = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function perfilDaLinha(r: Record<string, unknown>): PerfilRadar {
  return {
    id: String(r.id),
    nicho: r.nicho as Nicho,
    rede: (txt(r.rede) ?? "instagram") as Rede,
    usuario: String(r.usuario),
    nome: txt(r.nome),
    origem: r.origem as OrigemPerfil,
    status: r.status as StatusPerfil,
    pais: txt(r.pais),
    tipo: txt(r.tipo) as TipoPerfil | null,
    por_que: txt(r.por_que),
    sugestoes: num(r.sugestoes) ?? 0,
    seguidores: num(r.seguidores),
    mediana_engajamento: num(r.mediana_engajamento),
    mediana_visualizacoes: num(r.mediana_visualizacoes),
    posts_lidos: num(r.posts_lidos) ?? 0,
    ultima_coleta: txt(r.ultima_coleta),
    ultimo_erro: txt(r.ultimo_erro),
    falhas_seguidas: num(r.falhas_seguidas) ?? 0,
    criado_em: String(r.criado_em ?? ""),
  };
}

const umOuPrimeiro = (v: unknown): Record<string, unknown> | null =>
  Array.isArray(v) ? ((v[0] as Record<string, unknown>) ?? null) : v && typeof v === "object" ? (v as Record<string, unknown>) : null;

/** Uma linha de nicho_posts com nicho_analises e nicho_perfis embutidos vira ViralRadar. */
export function viralDaLinha(r: Record<string, unknown>): ViralRadar {
  const v = linhaParaViral(r);
  return { ...v, modelo: ehModelo(v) };
}

function linhaParaViral(r: Record<string, unknown>): ViralRadar {
  const a = umOuPrimeiro(r.nicho_analises);
  const ok = a?.status === "ok";
  const p = umOuPrimeiro(r.nicho_perfis);
  const legenda = txt(r.legenda) ?? "";
  const primeiraLinha = legenda.split(/\n/).find((l) => l.trim())?.trim() ?? "";
  const pv = ok ? umOuPrimeiro(a?.padrao_visual) : null;
  return {
    id: String(r.id),
    fonte: r.fonte as ViralRadar["fonte"],
    nicho: r.nicho as Nicho,
    rede: (txt(r.rede) ?? "instagram") as Rede,
    perfil: {
      usuario: txt(r.usuario),
      nome: txt(p?.nome),
      seguidores: num(r.seguidores_na_leitura) ?? num(p?.seguidores),
      origem: (txt(p?.origem) as OrigemPerfil | null) ?? null,
      pais: txt(p?.pais),
    },
    formato: ok ? (txt(a?.formato) as FormatoRadar | null) : null,
    tipo_gancho: ok ? (txt(a?.tipo_gancho) as TipoGancho | null) : null,
    padrao_id: ok ? txt(a?.padrao_id) : null,
    texto_gancho: (ok ? txt(a?.texto_gancho) : null) ?? primeiraLinha.slice(0, 200),
    estrutura: ok && Array.isArray(a?.estrutura) ? (a.estrutura as unknown[]).filter((x): x is string => typeof x === "string") : [],
    padrao_visual: pv ? (pv as unknown as PadraoVisual) : null,
    gatilho_salvar: ok ? (txt(a?.gatilho_salvar) as GatilhoSalvar | null) : null,
    gatilho_compartilhar: ok ? (txt(a?.gatilho_compartilhar) as GatilhoCompartilhar | null) : null,
    emocao: ok ? (txt(a?.emocao) as Emocao | null) : null,
    porque: ok ? txt(a?.por_que) : null,
    // Só a análise confirma que dá para replicar, e só na versão com a regra do modelo (sem a coluna, é a versão 1);
    // sorteio e promoção nunca.
    serve_de_modelo: !ehPromocional(legenda) && ok && a?.serve_de_modelo === true && motivoModeloNaoDuravel({ receita: a?.receita, padrao_visual: pv, gatilho_salvar: a?.gatilho_salvar, gatilho_compartilhar: a?.gatilho_compartilhar }) === null && (num(a?.versao) ?? 1) >= VERSAO_MINIMA_MODELO,
    modelo: false,
    legenda_curta: legenda.slice(0, 280),
    link: txt(r.permalink),
    publicado_em: txt(r.publicado_em),
    lido_em: txt(r.lido_em),
    numeros: { curtidas: num(r.curtidas), comentarios: num(r.comentarios), visualizacoes: num(r.visualizacoes), compartilhamentos: null },
    multiplo: num(r.multiplo),
    viral: r.viral === true,
    verificado: r.fonte === "meta-business-discovery",
    idioma: ((ok ? txt(a?.idioma) : null) ?? txt(r.idioma)) as Idioma | null,
    miniatura_caminho: ok ? txt(a?.miniatura) : null,
    receita: ok ? receitaDaLinha(a?.receita) : null,
  };
}

// ---------- Supabase ----------

const PERFIL_COLUNAS = "id, nicho, rede, usuario, nome, origem, status, pais, tipo, por_que, sugestoes, seguidores, mediana_engajamento, mediana_visualizacoes, posts_lidos, ultima_coleta, ultimo_erro, falhas_seguidas, criado_em";
const POST_COLUNAS = "id, fonte, nicho, rede, usuario, legenda, permalink, publicado_em, curtidas, comentarios, visualizacoes, seguidores_na_leitura, multiplo, viral, idioma, lido_em";
/** As colunas da análise que viralDaLinha lê (a leitura enxuta do viral de origem; fica de fora a evidência, o vídeo, o custo). */
const ANALISE_COLUNAS_ENXUTAS = "status, formato, tipo_gancho, padrao_id, texto_gancho, estrutura, padrao_visual, gatilho_salvar, gatilho_compartilhar, emocao, por_que, serve_de_modelo, versao, idioma, miniatura, receita";

function falhou(onde: string, error: { code?: string } | null): never {
  throw new Error(`${onde}: ${error?.code ?? "erro"}`);
}

/** Campos do filtro que dependem da análise: com qualquer um, só entram posts com análise ok (inner join). */
function filtraAnalise(f: FiltroRadar): boolean {
  return !!(f.formato?.length || f.tipo_gancho?.length || f.gatilho_salvar?.length || f.gatilho_compartilhar?.length || f.emocao?.length || f.padrao_id);
}

export function repositorioRadarSupabase(cliente: () => SupabaseClient = clienteRadar): RepositorioRadar {
  return {
    async abrirColeta(fonte) {
      const { data, error } = await cliente().rpc("radar_registrar_coleta", { p_id: null, p_dados: { fonte } });
      if (error || typeof data !== "string") falhou("abrir coleta", error);
      return data;
    },
    async fecharColeta(id, dados) {
      const { error } = await cliente().rpc("radar_registrar_coleta", { p_id: id, p_dados: dados });
      if (error) falhou("fechar coleta", error);
    },
    async perfisParaColetar({ antesDe, limite, nicho, nichos, nuncaLidos }) {
      let q = cliente()
        .from("nicho_perfis")
        .select("id, nicho, usuario, posts_lidos, ultima_coleta")
        .eq("status", "ativo")
        .or(`ultima_coleta.is.null,ultima_coleta.lt.${antesDe}`)
        .order("ultima_coleta", { ascending: true, nullsFirst: true })
        .limit(limite);
      if (nicho) q = q.eq("nicho", nicho);
      if (nichos?.length) q = q.in("nicho", [...nichos]);
      if (nuncaLidos) q = q.or("posts_lidos.is.null,posts_lidos.eq.0");
      const { data, error } = await q;
      if (error) falhou("fila do radar", error);
      return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id), nicho: r.nicho as Nicho, usuario: String(r.usuario), primeira: !r.ultima_coleta || !num(r.posts_lidos),
        ultima_coleta: r.ultima_coleta ? String(r.ultima_coleta) : null,
      }));
    },
    async gravarLeitura(perfilId, l) {
      const posts = l.posts.map((p) => ({
        id: p.id, fonte: p.fonte, media_type: p.media_type, media_product_type: p.media_product_type, legenda: p.legenda,
        permalink: p.permalink, media_url: p.media_url, thumbnail_url: p.thumbnail_url, filhos_urls: p.filhos_urls,
        publicado_em: p.publicado_em, curtidas: p.curtidas, comentarios: p.comentarios, visualizacoes: p.visualizacoes,
        engajamento: p.engajamento, seguidores_na_leitura: p.seguidores_na_leitura, multiplo: p.multiplo, viral: p.viral, idioma: p.idioma,
      }));
      let { data, error } = await cliente().rpc("radar_gravar_leitura", { p_perfil_id: perfilId, p_perfil: l.perfil, p_posts: posts });
      // Antes da migração 202610010100, nicho_posts.filhos_urls aceita só 3 lâminas (23514): grava as 3 primeiras.
      if (error?.code === "23514" && posts.some((p) => p.filhos_urls.length > 3)) {
        const tres = posts.map((p) => ({ ...p, filhos_urls: p.filhos_urls.slice(0, 3) }));
        ({ data, error } = await cliente().rpc("radar_gravar_leitura", { p_perfil_id: perfilId, p_perfil: l.perfil, p_posts: tres }));
      }
      if (error) falhou("gravar leitura", error);
      const d = (data ?? {}) as { novos?: unknown; virais_novos?: unknown };
      return { novos: num(d.novos) ?? 0, virais_novos: num(d.virais_novos) ?? 0 };
    },
    async falhaPerfil(perfilId, erro, definitiva = false) {
      const { error } = await cliente().rpc("radar_falha_perfil", { p_perfil_id: perfilId, p_erro: erro, p_definitiva: definitiva });
      if (error) falhou("falha do perfil", error);
    },
    async salvarPerfil(p) {
      const { data, error } = await cliente().rpc("radar_salvar_perfil", { p_dados: p });
      if (error || !data) falhou("salvar perfil", error);
      return perfilDaLinha(data as Record<string, unknown>);
    },
    async sugerirPerfil(nicho, usuario) {
      const { data, error } = await cliente().rpc("radar_sugerir_perfil", { p_nicho: nicho, p_usuario: usuario });
      if (error || !data) falhou("sugerir perfil", error);
      return perfilDaLinha(data as Record<string, unknown>);
    },
    async statusPerfil(id, status) {
      const { data, error } = await cliente().rpc("radar_status_perfil", { p_id: id, p_status: status });
      if (error) falhou("status do perfil", error);
      return data === true;
    },
    async listarPerfis(op = {}) {
      let q = cliente().from("nicho_perfis").select(PERFIL_COLUNAS).order("nicho").order("usuario").limit(2000);
      if (op.nicho) q = q.eq("nicho", op.nicho);
      if (op.status?.length) q = q.in("status", op.status);
      const { data, error } = await q;
      if (error) falhou("perfis do radar", error);
      return ((data ?? []) as Record<string, unknown>[]).map(perfilDaLinha);
    },
    async buscarPosts(f, agora = Date.now(), op = {}) {
      // Análise inteira (*): funciona antes e depois das colunas novas da Lente (versao, depende_de). A leitura enxuta
      // (viral de origem, revisão da R13) pede só as colunas que viralDaLinha usa.
      const colunas = op.enxuto ? ANALISE_COLUNAS_ENXUTAS : "*";
      const analise = filtraAnalise(f) ? `nicho_analises!inner(${colunas})` : `nicho_analises(${colunas})`;
      const perfil = f.origem_perfil?.length || f.pais?.length ? "nicho_perfis!inner(nome, origem, pais, seguidores)" : "nicho_perfis(nome, origem, pais, seguidores)";
      const colunasDoPost: string = `${POST_COLUNAS}, ${analise}, ${perfil}`;
      let q = cliente().from("nicho_posts").select(colunasDoPost);
      if (f.nicho) q = q.eq("nicho", f.nicho);
      if (f.rede?.length) q = q.in("rede", f.rede);
      if (f.fontes?.length) q = q.in("fonte", f.fontes.filter((x) => x !== "curadoria"));
      if (f.so_virais) q = q.eq("viral", true);
      if (f.so_verificados) q = q.eq("fonte", "meta-business-discovery");
      if (f.ids?.length) q = q.in("id", f.ids);
      else q = q.gte("publicado_em", new Date(agora - f.periodo_dias * 86_400_000).toISOString());
      if (f.multiplo_min !== undefined) q = q.gte("multiplo", f.multiplo_min);
      if (f.idioma?.length) q = q.in("idioma", f.idioma);
      if (f.seguidores?.length) {
        q = q.or(
          f.seguidores
            .map((fx) => {
              const [min, max] = limitesDaFaixa(fx);
              return Number.isFinite(max) ? `and(seguidores_na_leitura.gte.${min},seguidores_na_leitura.lt.${max})` : `seguidores_na_leitura.gte.${min}`;
            })
            .join(","),
        );
      }
      if (f.formato?.length) q = q.in("nicho_analises.formato", f.formato);
      if (f.tipo_gancho?.length) q = q.in("nicho_analises.tipo_gancho", f.tipo_gancho);
      if (f.gatilho_salvar?.length) q = q.in("nicho_analises.gatilho_salvar", f.gatilho_salvar);
      if (f.gatilho_compartilhar?.length) q = q.in("nicho_analises.gatilho_compartilhar", f.gatilho_compartilhar);
      if (f.emocao?.length) q = q.in("nicho_analises.emocao", f.emocao);
      if (f.padrao_id) q = q.eq("nicho_analises.padrao_id", f.padrao_id);
      if (filtraAnalise(f)) q = q.eq("nicho_analises.status", "ok");
      if (f.origem_perfil?.length) q = q.in("nicho_perfis.origem", f.origem_perfil);
      if (f.pais?.length) q = q.in("nicho_perfis.pais", f.pais);
      q = f.ordem === "recentes"
        ? q.order("publicado_em", { ascending: false, nullsFirst: false })
        : q.order("multiplo", { ascending: false, nullsFirst: false });
      // Folga para o filtro em memória (o mesmo da curadoria) e para tirar os que não servem de modelo.
      const { data, error } = await q.limit(Math.min(1500, f.limite * 3));
      if (error) falhou("virais do radar", error);
      return ((data ?? []) as unknown as Record<string, unknown>[]).map(viralDaLinha);
    },
    async coletasRecentes(limite) {
      const { data, error } = await cliente().from("radar_coletas").select("*").order("iniciado_em", { ascending: false }).limit(limite);
      if (error) falhou("coletas do radar", error);
      return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id), fonte: String(r.fonte), iniciado_em: String(r.iniciado_em), terminado_em: txt(r.terminado_em),
        nichos: Array.isArray(r.nichos) ? (r.nichos as string[]) : [], perfis_lidos: num(r.perfis_lidos) ?? 0, chamadas: num(r.chamadas) ?? 0,
        posts_novos: num(r.posts_novos) ?? 0, virais_novos: num(r.virais_novos) ?? 0, falhas: num(r.falhas) ?? 0,
        analisados: num(r.analisados) ?? 0, custo_usd: num(r.custo_usd) ?? 0, erro: txt(r.erro),
        detalhes: num(r.detalhes) ?? 0,
        tempo_por_consulta: num(r.cota_tempo_por_consulta),
        cota: num(r.cota_total_time) !== null || num(r.cota_call_count) !== null
          ? { call_count: num(r.cota_call_count) ?? 0, total_cputime: num(r.cota_total_cputime) ?? 0, total_time: num(r.cota_total_time) ?? 0 }
          : null,
      }));
    },
    async viraisDesde(iso) {
      const { data, error } = await cliente().from("nicho_posts").select("nicho").eq("viral", true).gte("viral_desde", iso).limit(5000);
      if (error) falhou("virais da semana", error);
      const out: Partial<Record<Nicho, number>> = {};
      for (const r of (data ?? []) as { nicho: Nicho }[]) out[r.nicho] = (out[r.nicho] ?? 0) + 1;
      return out;
    },
    async modelosPorNicho() {
      const { data, error } = await cliente()
        .from("nicho_analises").select("nicho").eq("status", "ok").eq("serve_de_modelo", true).gte("versao", VERSAO_MINIMA_MODELO).limit(10000);
      if (error) falhou("modelos por nicho", error);
      const out: Partial<Record<Nicho, number>> = {};
      for (const r of (data ?? []) as { nicho: Nicho }[]) out[r.nicho] = (out[r.nicho] ?? 0) + 1;
      return out;
    },
    async carrosseisCortados({ limite, nicho }) {
      const { data, error } = await cliente().rpc("radar_carrosseis_cortados", { p_limite: limite, p_nicho: nicho ?? null });
      if (error) falhou("carrosséis cortados", error);
      return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        post_id: String(r.post_id), perfil_id: String(r.perfil_id), nicho: r.nicho as Nicho, usuario: String(r.usuario), multiplo: num(r.multiplo),
      }));
    },
    async gravarLaminasRelidas(posts) {
      if (!posts.length) return;
      const itens = posts.map(({ id, detalhe: d }) => (d ? { id, legenda: d.legenda, media_url: d.media_url, thumbnail_url: d.thumbnail_url, filhos_urls: d.filhos_urls } : { id }));
      const { error } = await cliente().rpc("radar_gravar_laminas_relidas", { p_posts: itens });
      if (error) falhou("lâminas relidas", error);
    },
    async perfisComPosts(op = {}) {
      let q = cliente().from("nicho_perfis").select("id, usuario, nicho, seguidores, ig_id, nome").gt("posts_lidos", 0).limit(5000);
      if (op.nicho) q = q.eq("nicho", op.nicho);
      const { data, error } = await q;
      if (error) falhou("perfis com posts", error);
      return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id), usuario: String(r.usuario), nicho: r.nicho as Nicho, seguidores: num(r.seguidores), ig_id: txt(r.ig_id), nome: txt(r.nome),
      }));
    },
    async postsDoPerfil(perfilId, limite) {
      const { data, error } = await cliente()
        .from("nicho_posts")
        .select("id, fonte, media_type, media_product_type, legenda, permalink, publicado_em, curtidas, comentarios, visualizacoes, media_url, thumbnail_url, filhos_urls, viral, multiplo, nicho_analises(status, tentativas, erro, video, evidencia, serve_de_modelo, gatilho_salvar, gatilho_compartilhar)")
        .eq("perfil_id", perfilId)
        .order("publicado_em", { ascending: false, nullsFirst: false })
        .limit(limite);
      if (error) falhou("posts do perfil", error);
      return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        fonte: r.fonte as "meta-business-discovery" | "simulada",
        media_type: r.media_type as PostLido["media_type"],
        media_product_type: txt(r.media_product_type),
        legenda: txt(r.legenda) ?? "",
        permalink: txt(r.permalink),
        publicado_em: txt(r.publicado_em),
        curtidas: num(r.curtidas),
        comentarios: num(r.comentarios),
        visualizacoes: num(r.visualizacoes),
        media_url: txt(r.media_url),
        thumbnail_url: txt(r.thumbnail_url),
        filhos_urls: Array.isArray(r.filhos_urls) ? (r.filhos_urls as unknown[]).filter((u): u is string => typeof u === "string") : [],
        viral: r.viral === true,
        multiplo: num(r.multiplo),
        analise: analiseGuardada(umOuPrimeiro(r.nicho_analises)),
      }));
    },
  };
}

function analiseGuardada(a: Record<string, unknown> | null): AnaliseGuardada | null {
  if (!a) return null;
  return {
    status: String(a.status ?? ""), tentativas: num(a.tentativas), erro: txt(a.erro),
    // Rodada 11 (precisaVideoDeNovo): modelo de vídeo analisado só pela capa pede a mídia de novo.
    video: "video" in a ? a.video != null : null,
    evidencia: a.evidencia ?? null,
    modelo: a.serve_de_modelo === true && (a.gatilho_salvar != null || a.gatilho_compartilhar != null),
  };
}

let repositorioAtual: RepositorioRadar | null = null;
/** Troca o repositório (testes). */
export function definirRepositorioRadar(r: RepositorioRadar | null): void {
  repositorioAtual = r;
}
export function repositorioRadar(): RepositorioRadar {
  return repositorioAtual ?? repositorioRadarSupabase();
}

/** Sem Supabase configurado, o radar não tem banco: as consultas caem na curadoria. */
export function bancoDoRadarConfigurado(): boolean {
  return !!repositorioAtual || !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
