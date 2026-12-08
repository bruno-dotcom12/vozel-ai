import { auditoriaR22Ligada } from "@/lib/auditoria-r22/contrato";
import { confirmacaoRegrasDoServidor, type criarConfirmacaoRegras } from "@/lib/auditoria-r22/confirmacao";
// Aprendizado com as decisões do founder (Fase 3): grava aprovar, recusar e editar com motivo; em segundo plano
// tira uma regra curta (Haiku) das recusas e edições e guarda o embedding dos aprovados; entrega ao motor as regras
// fortes, os aprovados parecidos com o tema e os temas a evitar; mede aprovação de primeira contra o grupo de controle.
// Leitura pelo RLS com a sessão; escrita e busca só pelas RPCs de service role da migração 202609290002, que
// revalidam o dono. O que roda em segundo plano nunca derruba quem chamou.
import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { emSegundoPlano } from "@/lib/memoria";
import { gerarEmbeddings } from "@/lib/memoria/embeddings";
import { PERFIS_MEMORIA, type PerfilMemoria } from "@/lib/memoria/contrato";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import type { PostGerado, Rede } from "@/lib/types";
import { fidelidadeBloqueanteLigada, hashDoPostFiel, motivoDoBloqueioFiel } from "@/lib/qualidade/fidelidade-bloqueante";
import {
  FRACAO_CONTROLE,
  MIN_LOTES_DECIDIDOS_CONTROLE,
  ladoEdicaoSchema,
  MAX_EXEMPLOS,
  MIN_APROVADOS_EXEMPLOS,
  MIN_EVIDENCIAS_MOTOR,
  PERIODO_METRICAS_DIAS,
  perfilDaDecisao,
  postFinal,
  regraLinhaSchema,
  SEMANAS_TEMA_EVITADO,
  type AprendizadoMotor,
  type AprovadoBuscado,
  type CorpoDecisao,
  type DecisaoParaGravar,
  type ExemploAprovado,
  type HistoricoMarca,
  type LinhaDecisaoMetrica,
  type LinhaLoteMetrica,
  type MetricasAprendizado,
  type PostRecente,
  type RegraAprendida,
} from "./contrato";
import { assuntosEsgotados, formulasDoTexto } from "@/lib/qualidade/repeticao";
import { aprovadosSemEdicao, calcularMetricas, metricasPorGrupo, type MetricasGrupo } from "./metricas";
import { MOTIVO_TEMA_REPETIDO, type DecisaoPost } from "./motivos";
import {
  desempenhoPorPrincipio, desempenhoPorPrincipioNicho, principioValido,
  type DecisaoComPrincipio, type DesempenhoPrincipio, type DesempenhoPrincipioNicho, type MetricaComPrincipio,
} from "./principios";
import { decisaoEnsina, extrairRegra, type PropostaRegra } from "./regras";
import { aberturaDoGancho } from "./tiques";
import { chaveDaHistoria, historiasCandidatas, historiasPendentes, idDeHistoriaValido, type EstadoHistoria, type HistoriaGuardada } from "./historias";
import { arquetiposRecentes } from "@/lib/motor/arquetipos";
import { alternanciaLigada, ehFonteDaIdeia, historicoDaAlternancia } from "@/lib/motor/alternancia";
import type { EstiloVisual } from "@/lib/imagem/estilo";

export * from "./contrato";

/** Regras que vão para o motor em cada lote (as de mais peso). */
export const MAX_REGRAS_MOTOR = 12;
/** Rodada 16 (consertos da v2): as outras histórias dos posts recentes que vão ao estrategista. */
export const MAX_HISTORIAS_GUARDADAS = 6;
/** Temas recusados por "já falei disso" que vão para o motor. */
export const MAX_TEMAS_EVITAR = 15;
/** Quantas pautas anteriores entram na lista de ganchos que a pauta nova não repete, e quantos ganchos no máximo. */
/**
 * Rodada 10: um post salvo (dados->posts da análise) como post recente: gancho, assunto, tipo e o texto da rede dele
 * (para contar fórmulas). Sem gancho, null.
 */
export function postRecenteDoSalvo(p: unknown, op: { aprovado?: boolean } = {}): PostRecente | null {
  const x = (p && typeof p === "object" ? p : {}) as { gancho?: unknown; assunto?: unknown; tipo_pauta?: unknown; arquetipo?: unknown; estilo_visual?: unknown; rede_principal?: unknown; slides?: unknown; legendas?: unknown; viral_origem?: unknown; outra_historia?: unknown; forma?: unknown; fonte_ideia?: unknown; fonte_ref?: unknown; regras_usadas?: unknown };
  if (typeof x.gancho !== "string" || !x.gancho.trim()) return null;
  const slides = Array.isArray(x.slides) ? (x.slides as { titulo?: unknown; texto?: unknown }[]) : [];
  const legendas = (x.legendas && typeof x.legendas === "object" ? x.legendas : {}) as Record<string, unknown>;
  const legenda = typeof x.rede_principal === "string" && typeof legendas[x.rede_principal] === "string" ? (legendas[x.rede_principal] as string) : "";
  const texto = [x.gancho, ...slides.flatMap((s) => [s?.titulo, s?.texto]), legenda].filter((t): t is string => typeof t === "string" && !!t.trim()).join("\n");
  return {
    gancho: x.gancho.trim().slice(0, 220),
    ...(typeof x.assunto === "string" && x.assunto.trim() ? { assunto: x.assunto.trim().slice(0, 60) } : {}),
    ...(typeof x.tipo_pauta === "string" && x.tipo_pauta ? { tipo_pauta: x.tipo_pauta } : {}),
    ...(arquetiposRecentes([x.arquetipo as string])[0] ? { arquetipo: x.arquetipo as string } : {}),
    ...(["foto_real", "foto_ia_realista", "tipografia"].includes(String(x.estilo_visual)) ? { estilo_visual: x.estilo_visual as EstiloVisual } : {}),
    texto: texto.slice(0, 3000),
    // Rodada 13: o viral de origem do post (o lote novo evita repetir).
    ...((id) => (typeof id === "string" && id ? { viral_origem_id: id } : {}))((x.viral_origem as { id?: unknown } | undefined)?.id),
    // Rodada 16 (consertos da v2): a outra história que ficou fora do post (candidata a post na pauta nova).
    ...(typeof x.outra_historia === "string" && x.outra_historia.trim() ? { outra_historia: x.outra_historia.trim().slice(0, 300) } : {}),
    // Rodada 19 (alternância): a forma e a fonte da ideia do post, para o lote novo alternar (sem migração: já vêm no post salvo).
    ...(typeof x.forma === "string" && x.forma.trim() ? { forma: x.forma.trim().slice(0, 60) } : {}),
    ...(ehFonteDaIdeia(x.fonte_ideia) ? { fonte_ideia: x.fonte_ideia } : {}),
    ...(ehFonteDaIdeia(x.fonte_ideia) && typeof x.fonte_ref === "string" && x.fonte_ref.trim() ? { fonte_ref: x.fonte_ref.trim().slice(0, 300) } : {}),
    // Rodada 19, Onda 2: o founder aceitou o post (o público viu) e as regras do repertório que ele recebeu.
    ...(op.aprovado ? { aprovado: true } : {}),
    ...((rs) => (rs.length ? { regras_usadas: rs } : {}))(Array.isArray(x.regras_usadas) ? x.regras_usadas.filter((r): r is string => typeof r === "string" && !!r.trim()).slice(0, 4) : []),
  };
}

/**
 * Rodada 19 (decisão do Bruno, 07/10): as decisões que contam como "o público viu" no histórico do estrategista. Todos os posts das
 * últimas pautas contam para não repetir; estes entram marcados. Trocar aqui muda o filtro (por exemplo, só "aprovado").
 */
export const DECISOES_QUE_O_PUBLICO_VIU = ["aprovado", "editado"] as const;

export const chaveDaDecisao = (analiseId: string, postId: string) => `${analiseId}|${postId}`;

/** As chaves (pauta e post) das decisões que contam como "o público viu"; linha sem os dois ids ou de outra decisão fica de fora. */
export function aprovadosDasDecisoes(linhas: { analise_id?: unknown; post_id?: unknown; decisao?: unknown }[]): Set<string> {
  const ok = new Set<string>();
  for (const l of linhas) {
    if (typeof l.analise_id === "string" && typeof l.post_id === "string" && l.analise_id && l.post_id && (DECISOES_QUE_O_PUBLICO_VIU as readonly unknown[]).includes(l.decisao)) ok.add(chaveDaDecisao(l.analise_id, l.post_id));
  }
  return ok;
}

/**
 * Revisão da R13: os ids dos Reels de origem dos roteiros salvos (dados->roteiros[].viral_origem), para o lote novo
 * não repetir o Reels de origem entre pautas (antes só os posts contavam).
 */
export function viraisDosRoteiros(roteiros: unknown): string[] {
  if (!Array.isArray(roteiros)) return [];
  return roteiros.flatMap((r) => {
    const id = (r && typeof r === "object" ? ((r as { viral_origem?: { id?: unknown } }).viral_origem?.id) : undefined);
    return typeof id === "string" && id ? [id] : [];
  });
}

/** Rodada 10: as fórmulas (ids) que as análises de outras marcas usaram; a marca de quem pede fica de fora. */
export function formulasDasAnalises(analises: { dominio: string; posts: unknown[] }[], dominio?: string): string[] {
  const fora = (dominio ?? "").toLowerCase();
  const ids = new Set<string>();
  for (const a of analises) {
    if (fora && a.dominio.toLowerCase() === fora) continue;
    for (const p of a.posts) {
      const r = postRecenteDoSalvo(p);
      if (r) formulasDoTexto(r.texto).forEach((f) => ids.add(f));
    }
  }
  return [...ids];
}

/** Rodada 10: teto de análises lidas para as fórmulas da semana, e o tempo que a leitura vale (por processo). */
const MAX_ANALISES_SEMANA = 300;
const CACHE_SEMANA_MS = 10 * 60_000;
let cacheSemana: { em: number; desde: string; analises: { dominio: string; posts: unknown[] }[] } | null = null;

export const PAUTAS_GANCHOS_RECENTES = 5;
/** Rodada 10: quantos posts recentes da marca contam para fórmula, assunto e rotação. */
export const POSTS_HISTORICO = 15;
export const MAX_GANCHOS_RECENTES = 40;
/** História (item da memória) usada nas últimas N pautas só volta com ângulo novo declarado. */
export const PAUTAS_MEMORIA_RECENTE = 2;

export interface InfoLote {
  controle: boolean;
  regras: number;
  exemplos: number;
}

export interface AprendizadoRepository {
  /** null quando o workspace não é do usuário. */
  salvarDecisao(scope: Scope, d: DecisaoParaGravar): Promise<{ id: string; controle: boolean } | null>;
  /** Apaga a decisão do post (desfazer). false quando não havia decisão ou o workspace não é do usuário. */
  apagarDecisao?(scope: Scope, d: { tipo: "post" | "roteiro"; analise_id: string; post_id: string }): Promise<boolean>;
  gravarEmbeddingDecisao(scope: Scope, id: string, embedding: number[]): Promise<boolean>;
  listarRegras(scope: Scope): Promise<RegraAprendida[]>;
  /** Com regra_id reforça essa regra; sem ele grava o texto (repetido reforça). null: workspace ou regra não encontrados. */
  salvarRegra(scope: Scope, input: { perfil: PerfilMemoria; regra: string | null; regra_id: string | null; origem_id: string | null }): Promise<RegraAprendida | null>;
  editarRegra(scope: Scope, id: string, ativa: boolean): Promise<RegraAprendida | null>;
  apagarRegra(scope: Scope, id: string): Promise<boolean>;
  buscarAprovados(scope: Scope, input: { embedding: number[] | null; perfil: PerfilMemoria | null; limite: number }): Promise<AprovadoBuscado[]>;
  /** Ids das decisões do workspace feitas em pautas deste domínio (a marca). Ausente: sem filtro por marca. */
  decisoesDoDominio?(scope: Scope, dominio: string): Promise<Set<string>>;
  /** Quantas decisões, quantos aprovados e a última mudança: entram na assinatura do cache. */
  resumoDecisoes(scope: Scope): Promise<{ total: number; aprovados: number; ultima: string | null }>;
  /** Posts recusados por "já falei disso" desde a data. */
  temasRecusados(scope: Scope, desde: string): Promise<Record<string, unknown>[]>;
  /**
   * Das últimas `pautas` pautas geradas pela conta (mais novas primeiro): os ganchos dos posts de todas e os itens da
   * memória usados nas `comMemoria` mais novas.
   */
  pautasRecentes?(scope: Scope, pautas: number, comMemoria: number): Promise<{ ganchos: string[]; memoria: string[]; ganchosUltimas?: string[]; posts?: PostRecente[]; virais_roteiros?: string[] }>;
  /**
   * Rodada 10: as fórmulas (ids) que outras marcas usaram desde `desde`. Lido só no servidor; nada do texto de outra
   * conta sai daqui.
   */
  formulasDaSemana?(scope: Scope, desde: string, dominio?: string): Promise<string[]>;
  registrarLote(scope: Scope, analiseId: string, info: InfoLote): Promise<void>;
  /**
   * Rodada 17: as histórias guardadas (outra_historia) que o founder descartou ou que já viraram pauta, pelo id (sha1 curto
   * do texto). Ausente (ou antes da migração 202610070230): nenhuma resolvida.
   */
  historiasResolvidas?(scope: Scope): Promise<{ chave: string; estado: EstadoHistoria }[]>;
  /** Marca a história. Idempotente (a primeira marca fica). false: workspace que não é do usuário. */
  resolverHistoria?(scope: Scope, chave: string, estado: EstadoHistoria): Promise<boolean>;
  /** Quantos lotes diferentes têm alguma decisão do founder. */
  lotesDecididos(scope: Scope): Promise<number>;
  decisoesDesde(scope: Scope, desde: string): Promise<LinhaDecisaoMetrica[]>;
  /** Decisões de posts de uma pauta, de qualquer data. */
  decisoesDaAnalise(scope: Scope, analiseId: string): Promise<LinhaDecisaoMetrica[]>;
  lotesDesde(scope: Scope, desde: string): Promise<LinhaLoteMetrica[]>;
  /**
   * Rodada 9: decisões de posts e roteiros com principio_aplicado desde a data, e as leituras das métricas da Zernio
   * com princípio. Ausentes (ou antes da migração 202610010092): sem a conta por princípio.
   */
  decisoesComPrincipio?(scope: Scope, desde: string): Promise<DecisaoComPrincipio[]>;
  metricasComPrincipio?(scope: Scope, desde: string): Promise<MetricaComPrincipio[]>;
}

export interface DependenciasAprendizado {
  confirmacaoRegrasR22?: ReturnType<typeof criarConfirmacaoRegras>;
  embeddar: (textos: string[], finalidade: "documento" | "consulta") => Promise<number[][] | null>;
  extrairRegra: (d: DecisaoParaGravar, regras: RegraAprendida[]) => Promise<PropostaRegra>;
  /** Roda a tarefa sem segurar quem chamou. Ausente: dispara e só loga a falha. */
  segundoPlano?: (nome: string, tarefa: () => Promise<unknown>) => void;
  agora?: () => Date;
  /** Número de 0 a 1 para sortear o grupo de controle. */
  aleatorio?: () => number;
  /** P0-B: leitura autorizada do post/personalização e fontes guardados no servidor. Nunca lê o carimbo do cliente. */
  carregarPostParaAprovacao?: (scope: Scope, analiseId: string, postId: string) => Promise<{ post: PostGerado; fontesHash?: string } | null>;
}

/** Texto do post final que vai para o embedding: gancho, slides e a legenda da rede principal. */
export function textoDoPost(post: Record<string, unknown>, depois?: z.infer<typeof ladoEdicaoSchema> | null): string {
  const final = postFinal(post as Parameters<typeof postFinal>[0], depois);
  const rede = (typeof post.rede_principal === "string" ? post.rede_principal : "instagram") as Rede;
  const legenda = final.legendas[rede] ?? Object.values(final.legendas).find(Boolean) ?? "";
  return [final.gancho, ...final.slides.map((s) => `${s.titulo} ${s.texto}`), legenda]
    .map((t) => (t ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);
}

const corte = (t: unknown, n: number) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Aprovado no formato compacto do CONTEXTO: o texto como o founder aprovou (com a edição, se houve). */
export function exemploDoAprovado(a: AprovadoBuscado): ExemploAprovado {
  const depois = ladoEdicaoSchema.safeParse(a.edicao?.depois ?? {});
  const final = postFinal(a.post as Parameters<typeof postFinal>[0], depois.success ? depois.data : null);
  const rede = (typeof a.post.rede_principal === "string" ? a.post.rede_principal : "instagram") as Rede;
  return {
    perfil: a.perfil,
    formato: corte(a.post.formato, 40),
    gancho: corte(final.gancho, 200),
    slides: (Array.isArray(final.slides) ? final.slides : []).slice(0, 7).map((s) => ({ titulo: corte(s?.titulo, 120), texto: corte(s?.texto, 220) })),
    legenda: corte(final.legendas[rede] ?? Object.values(final.legendas).find(Boolean), 600),
  };
}

/** Tema de um post recusado: o gancho ou, sem ele, o título da capa. */
function temaDoPost(post: Record<string, unknown>): string {
  const slides = Array.isArray(post.slides) ? (post.slides as { titulo?: unknown }[]) : [];
  return corte(post.gancho, 160) || corte(slides[0]?.titulo, 160);
}

function hashCurto(dados: unknown): string {
  return createHash("sha256").update(JSON.stringify(dados)).digest("base64url").slice(0, 10);
}

/** Decisão da tela pronta para gravar: perfil resolvido, motivos só na recusa e sem repetir. */
export function decisaoParaGravar(e: CorpoDecisao): DecisaoParaGravar {
  const motivos = e.decisao === "recusado" ? [...new Set(e.motivos ?? [])] : [];
  const livre = e.decisao === "recusado" ? e.motivo_livre?.trim() : "";
  const base = { analise_id: e.analise_id, decisao: e.decisao, motivos, motivo_livre: livre || null };
  // Rodada 9: o princípio do cânone que o post traz vai junto da decisão (a coluna da 202610010092 lê do post); id fora
  // do formato vira null. Peça antiga, sem o campo, segue como veio.
  const comPrincipio = <T extends Record<string, unknown>>(p: T): T =>
    ("principio_aplicado" in p ? { ...p, principio_aplicado: principioValido(p.principio_aplicado) } : p);
  // Roteiro é a voz do founder quando a tela não diz outra coisa.
  if (e.tipo === "roteiro") return { ...base, tipo: "roteiro", post_id: e.roteiro_id, perfil: e.perfil ?? "founder", post: comPrincipio(e.roteiro), edicao: e.edicao ?? null };
  return { ...base, tipo: "post", post_id: e.post_id, perfil: perfilDaDecisao(e), post: comPrincipio(e.post), edicao: e.edicao ?? null };
}

export function createAprendizadoService(repository: AprendizadoRepository, deps: DependenciasAprendizado) {
  const segundoPlano = deps.segundoPlano ?? ((nome: string, tarefa: () => Promise<unknown>) => {
    void tarefa().catch((e) => console.error(`[aprendizado] ${nome} falhou ${e instanceof Error ? e.name : "erro"}`));
  });
  const agora = () => deps.agora?.() ?? new Date();
  const diasAtras = (dias: number) => new Date(agora().getTime() - dias * 86_400_000).toISOString();

  /** As histórias já resolvidas (descartadas ou usadas). Sem a tabela ainda (antes da migração) ou com falha: nenhuma. */
  async function resolvidasDe(scope: Scope): Promise<Map<string, EstadoHistoria>> {
    if (!repository.historiasResolvidas) return new Map();
    const linhas = await repository.historiasResolvidas(scope).catch(() => []);
    return new Map(linhas.map((l) => [l.chave, l.estado] as const));
  }

  /** Os posts das últimas pautas da conta (o mais novo primeiro): de onde saem as histórias guardadas. */
  async function postsDasPautasRecentes(scope: Scope): Promise<PostRecente[]> {
    if (!repository.pautasRecentes) return [];
    const r = await repository.pautasRecentes(scope, PAUTAS_GANCHOS_RECENTES, PAUTAS_MEMORIA_RECENTE);
    return (r.posts ?? []).slice(0, POSTS_HISTORICO);
  }

  async function aplicarProposta(scope: Scope, d: DecisaoParaGravar, decisaoId: string, proposta: PropostaRegra) {
    if (proposta.acao === "nenhuma") return null;
    if (auditoriaR22Ligada()) {
      const regra = proposta.acao === "nova" ? proposta.regra : (await repository.listarRegras(scope)).find(r => r.id === proposta.regra_id)?.regra;
      if (regra) await (deps.confirmacaoRegrasR22 ?? await confirmacaoRegrasDoServidor()).propor(scope, { regra, perfil: d.perfil, origem_id: decisaoId });
      return null; // Proposta pendente não salva nem reforça regra permanente.
    }
    return repository.salvarRegra(scope, {
      perfil: d.perfil,
      regra: proposta.acao === "nova" ? proposta.regra : null,
      regra_id: proposta.acao === "reforcar" ? proposta.regra_id : null,
      origem_id: decisaoId,
    });
  }

  return {
    /**
     * Grava a decisão vigente do post e responde logo. Depois da resposta: embedding do post aprovado ou editado
     * (few-shot) e, na recusa ou edição, a regra que a decisão ensina.
     */
    /** Desfaz a decisão do post: some da conta, e a evidência que deu às regras sai junto. Sem decisão: nada muda. */
    async apagarDecisao(scope: Scope, d: { tipo: "post" | "roteiro"; analise_id: string; post_id: string }): Promise<boolean> {
      validScope(scope);
      if (!repository.apagarDecisao) return false;
      return repository.apagarDecisao(scope, d);
    },

    async registrarDecisao(scope: Scope, entrada: CorpoDecisao): Promise<{ id: string }> {
      validScope(scope);
      let d = decisaoParaGravar(entrada);
      if (d.tipo === "post" && d.decisao !== "recusado" && fidelidadeBloqueanteLigada()) {
        // A guarda fica no serviço: qualquer caller precisa validar antes de escrita/embedding/aprendizado.
        let salvo: Awaited<ReturnType<NonNullable<DependenciasAprendizado["carregarPostParaAprovacao"]>>>;
        try { salvo = await deps.carregarPostParaAprovacao?.(scope, d.analise_id, d.post_id) ?? null; }
        catch { throw new WorkspaceError(409, "fidelidade_bloqueada", "Não foi possível conferir este rascunho. Abra o editor e salve o texto para conferir novamente."); }
        if (!salvo || salvo.post.id !== d.post_id)
          throw new WorkspaceError(409, "fidelidade_bloqueada", "Este rascunho não está disponível para conferência. Abra a pauta e salve o texto no editor.");
        if (!salvo.fontesHash)
          throw new WorkspaceError(409, "fidelidade_bloqueada", "As fontes deste rascunho ainda não foram guardadas para conferência. Abra o editor e salve o texto para conferir novamente.");
        const motivo = motivoDoBloqueioFiel(salvo.post, salvo.fontesHash);
        if (motivo) throw new WorkspaceError(409, "fidelidade_bloqueada", motivo);
        // Edição enviada junto da decisão nunca libera um texto diferente do que o servidor conferiu.
        if (d.edicao) {
          const final = postFinal(salvo.post, d.edicao.depois as z.infer<typeof ladoEdicaoSchema>);
          const editado = { ...salvo.post, ...final, legendas: final.legendas as PostGerado["legendas"] };
          if (hashDoPostFiel(editado) !== hashDoPostFiel(salvo.post))
            throw new WorkspaceError(409, "fidelidade_bloqueada", "Você mudou o texto depois da conferência. Salve a edição para conferir os fatos antes de aprovar.");
        }
        // A decisão e o embedding também usam a versão server-owned, sem carimbo/edição forjados do cliente.
        d = { ...d, post: salvo.post as unknown as Extract<DecisaoParaGravar, { tipo: "post" }>["post"], edicao: null };
      }
      const r = await repository.salvarDecisao(scope, d);
      if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      // Embedding só de post: é o que o few-shot usa.
      if (d.tipo === "post" && d.decisao !== "recusado") {
        segundoPlano("embedding da decisão", async () => {
          const [vetor] = (await deps.embeddar([textoDoPost(d.post, d.edicao?.depois as z.infer<typeof ladoEdicaoSchema> | undefined)], "documento")) ?? [];
          if (vetor) await repository.gravarEmbeddingDecisao(scope, r.id, vetor);
        });
      }
      if (decisaoEnsina(d)) {
        segundoPlano("regra da decisão", async () => {
          const regras = await repository.listarRegras(scope);
          const proposta = await deps.extrairRegra(d, regras);
          const regra = await aplicarProposta(scope, d, r.id, proposta);
          if (regra) console.info(`[aprendizado] regra ${proposta.acao === "nova" ? "nova" : "reforçada"} com ${regra.evidencias} evidências`);
        });
      }
      return { id: r.id };
    },

    /** Tira e grava a regra de uma decisão já gravada (a rota usa em segundo plano; os testes, direto). */
    async aprenderComDecisao(scope: Scope, d: DecisaoParaGravar, decisaoId: string): Promise<RegraAprendida | null> {
      validScope(scope);
      if (!decisaoEnsina(d)) return null;
      return aplicarProposta(scope, d, decisaoId, await deps.extrairRegra(d, await repository.listarRegras(scope)));
    },

    async listarRegras(scope: Scope): Promise<RegraAprendida[]> {
      validScope(scope);
      // As decisões de origem ficam no servidor (servem para contar evidência por marca).
      return (await repository.listarRegras(scope)).map(({ origem_ids: _o, ...r }) => (void _o, r));
    },

    async editarRegra(scope: Scope, id: string, ativa: boolean): Promise<RegraAprendida> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success) throw new WorkspaceError(404, "not_found", "Regra não encontrada.");
      const r = await repository.editarRegra(scope, id, ativa);
      if (!r) throw new WorkspaceError(404, "not_found", "Regra não encontrada.");
      return r;
    },

    async apagarRegra(scope: Scope, id: string): Promise<void> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success || !(await repository.apagarRegra(scope, id)))
        throw new WorkspaceError(404, "not_found", "Regra não encontrada.");
    },

    /**
     * O que o motor recebe: regras ativas com 3 evidências ou mais, os aprovados mais parecidos com a consulta (a partir
     * de 5 aprovados) e os temas recusados por "já falei disso" nas últimas semanas. No grupo de controle, só os temas
     * a evitar (é restrição, como as proibições, e não personalização). A assinatura muda com qualquer decisão ou regra.
     */
    async paraMotor(scope: Scope, consulta: string, op: { controle?: boolean; dominio?: string } = {}): Promise<AprendizadoMotor> {
      validScope(scope);
      // Exemplos de estilo e regras só de pautas desta marca (mesma regra do B1): outra marca da conta não empresta voz.
      const daMarca = op.dominio && repository.decisoesDoDominio ? await repository.decisoesDoDominio(scope, op.dominio).catch(() => null) : null;
      const [regrasTodas, resumo, recusados, recentes, resolvidas] = await Promise.all([
        op.controle ? Promise.resolve([] as RegraAprendida[]) : repository.listarRegras(scope),
        repository.resumoDecisoes(scope),
        repository.temasRecusados(scope, diasAtras(SEMANAS_TEMA_EVITADO * 7)),
        // Ganchos das últimas pautas: restrição (não repetir), vale também no grupo de controle. Falha vira lista vazia.
        repository.pautasRecentes
          ? repository.pautasRecentes(scope, PAUTAS_GANCHOS_RECENTES, PAUTAS_MEMORIA_RECENTE).catch(() => ({ ganchos: [] as string[], memoria: [] as string[], ganchosUltimas: [] as string[] }))
          : Promise.resolve({ ganchos: [] as string[], memoria: [] as string[], ganchosUltimas: [] as string[] }),
        resolvidasDe(scope),
      ]);
      const ganchos = recentes.ganchos;
      // Rodada 10: variedade da marca (rotação de pauta, assunto no máximo 2 vezes em 15, fórmula 1 vez em 15 e nunca
      // em 2 marcas na mesma semana). Falha vira histórico vazio.
      const postsRecentes = ((recentes as { posts?: PostRecente[] }).posts ?? []).slice(0, POSTS_HISTORICO);
      const daSemana = repository.formulasDaSemana
        ? await repository.formulasDaSemana(scope, diasAtras(7), op.dominio).catch(() => [] as string[])
        : [];
      const historico: HistoricoMarca = {
        tipos_recentes: postsRecentes.map((p) => p.tipo_pauta).filter((t): t is string => !!t),
        ...((a) => (a.length ? { arquetipos_recentes: a } : {}))(arquetiposRecentes(postsRecentes.map((p) => p.arquetipo))),
        ...((e) => (e.length ? { estilos_recentes: e } : {}))(postsRecentes.map((p) => p.estilo_visual).filter((v): v is EstiloVisual => !!v)),
        assuntos_esgotados: assuntosEsgotados(postsRecentes.map((p) => p.assunto ?? "")),
        formulas_bloqueadas: [...new Set([...postsRecentes.flatMap((p) => formulasDoTexto(p.texto)), ...daSemana])],
        // Os virais de origem dos posts e (revisão da R13) os Reels de origem dos roteiros das últimas pautas.
        ...((v) => (v.length ? { virais_recentes: v } : {}))([
          ...new Set([...postsRecentes.map((p) => p.viral_origem_id), ...((recentes as { virais_roteiros?: string[] }).virais_roteiros ?? [])].filter((x): x is string => !!x)),
        ]),
        // Rodada 19 (ALTERNANCIA=1): o que a alternância lê do histórico (formas e fontes recentes e o resumo dos posts).
        ...(alternanciaLigada() ? historicoDaAlternancia(postsRecentes) : {}),
      };
      const temHistorico = Object.values(historico).some((l) => l.length);
      // Regra conta só a evidência de decisões da marca (regra antiga sem origem fica como estava).
      const regras = daMarca
        ? regrasTodas.map((r) => (r.origem_ids?.length ? { ...r, evidencias: r.origem_ids.filter((id) => daMarca.has(id)).length } : r))
        : regrasTodas;
      const fortes = regras
        .filter((r) => r.ativa && r.evidencias >= MIN_EVIDENCIAS_MOTOR)
        .sort((a, b) => b.evidencias - a.evidencias || b.atualizado_em.localeCompare(a.atualizado_em))
        .slice(0, MAX_REGRAS_MOTOR);
      let exemplos: ExemploAprovado[] = [];
      let idsExemplos: string[] = [];
      if (!op.controle && resumo.aprovados >= MIN_APROVADOS_EXEMPLOS) {
        const texto = consulta.trim();
        const vetor = texto ? ((await deps.embeddar([texto], "consulta"))?.[0] ?? null) : null;
        const brutos = await repository.buscarAprovados(scope, { embedding: vetor, perfil: null, limite: daMarca ? MAX_EXEMPLOS * 4 : MAX_EXEMPLOS });
        const achados = (daMarca ? brutos.filter((a) => daMarca.has(a.id)) : brutos).slice(0, MAX_EXEMPLOS);
        idsExemplos = achados.map((a) => a.id);
        exemplos = achados.map(exemploDoAprovado).filter((e) => e.gancho || e.slides.length);
      }
      const temas = [...new Set(recusados.map(temaDoPost).filter(Boolean))].slice(0, MAX_TEMAS_EVITAR);
      const regrasMotor = auditoriaR22Ligada() ? (op.controle ? [] : await (deps.confirmacaoRegrasR22 ?? await confirmacaoRegrasDoServidor()).paraMotor(scope, op.dominio).catch(() => [])) : fortes.map((r) => ({ perfil: r.perfil, regra: r.regra }));
      const vazio = !regrasMotor.length && !exemplos.length && !temas.length && !resumo.total;
      return {
        regras: regrasMotor,
        exemplos,
        temas_a_evitar: temas,
        ...(ganchos.length ? { ganchos_recentes: ganchos.slice(0, MAX_GANCHOS_RECENTES) } : {}),
        ...(recentes.memoria.length ? { memoria_recente: [...new Set(recentes.memoria)] } : {}),
        // Rodada 17: a mesma lista que a tela mostra; a que o founder descartou ou que já virou pauta não volta.
        ...((h) => (h.length ? { historias_guardadas: h } : {}))(historiasPendentes(postsRecentes, resolvidas, MAX_HISTORIAS_GUARDADAS).map((h) => h.texto)),
        ...(recentes.ganchosUltimas?.length ? { aberturas_recentes: [...new Set(recentes.ganchosUltimas.map(aberturaDoGancho).filter(Boolean))] } : {}),
        ...(temHistorico ? { historico_marca: historico } : {}),
        assinatura: vazio
          ? ""
          : hashCurto([op.controle ? "controle" : "", fortes.map((r) => [r.id, r.evidencias]), ...(auditoriaR22Ligada() ? [regrasMotor] : []), idsExemplos, temas, resumo.total, resumo.ultima]),
      };
    },

    /**
     * Sorteia se o próximo lote vai para o grupo de controle (10%). Antes de 5 lotes com decisão, nunca: o founder
     * testando o produto sempre vê a memória e o que ensinou.
     */
    async sortearControle(scope: Scope): Promise<boolean> {
      validScope(scope);
      if ((deps.aleatorio ?? Math.random)() >= FRACAO_CONTROLE) return false;
      return (await repository.lotesDecididos(scope)) >= MIN_LOTES_DECIDIDOS_CONTROLE;
    },

    async registrarLote(scope: Scope, analiseId: string, info: InfoLote): Promise<void> {
      validScope(scope);
      const id = analiseId.trim();
      if (!id || id.length > 80) return;
      await repository.registrarLote(scope, id, info);
    },

    /**
     * Rodada 17, "Próximas histórias": as segundas causas que ficaram fora dos posts das últimas pautas (até 6, a mais nova
     * primeiro), sem as que o founder descartou nem as que já viraram pauta. É a lista que o motor lê (historias_guardadas).
     */
    async listarHistorias(scope: Scope): Promise<HistoriaGuardada[]> {
      validScope(scope);
      const [posts, resolvidas] = await Promise.all([postsDasPautasRecentes(scope), resolvidasDe(scope)]);
      return historiasPendentes(posts, resolvidas, MAX_HISTORIAS_GUARDADAS);
    },

    /**
     * Tira a história da lista (e do motor). "ok" também quando já estava descartada; "nao_encontrada" para id que não
     * está entre as histórias da conta (inexistente, mal formado ou já usada em uma pauta).
     */
    async descartarHistoria(scope: Scope, id: string): Promise<"ok" | "nao_encontrada"> {
      validScope(scope);
      if (!idDeHistoriaValido(id)) return "nao_encontrada";
      const [posts, resolvidas] = await Promise.all([postsDasPautasRecentes(scope), resolvidasDe(scope)]);
      if (!historiasCandidatas(posts).some((h) => h.id === id)) return "nao_encontrada";
      const estado = resolvidas.get(id);
      if (estado === "descartada") return "ok";
      if (estado || !repository.resolverHistoria) return "nao_encontrada";
      return (await repository.resolverHistoria(scope, id, "descartada")) ? "ok" : "nao_encontrada";
    },

    /** A história escolhida virou pauta (o lote foi registrado): marca como usada. Falha só vai para o log. */
    async usarHistoria(scope: Scope, texto: string): Promise<void> {
      validScope(scope);
      if (!texto.trim() || !repository.resolverHistoria) return;
      await repository.resolverHistoria(scope, chaveDaHistoria(texto), "usada").catch((e: unknown) => {
        console.error(`[aprendizado] não marcou a história como usada: ${e instanceof Error ? e.name : "erro"}`);
      });
    },

    /**
     * Métricas do período. O número principal (aprovados sem edição) em todas as pautas conta só os lotes normais (o
     * grupo de controle é a régua). Com `pauta`, vem também o recorte só dela, na base dos posts dela.
     */
    async metricas(scope: Scope, dias = PERIODO_METRICAS_DIAS, pauta?: { analiseId: string; totalPosts?: number }): Promise<MetricasAprendizado> {
      validScope(scope);
      const desde = diasAtras(dias);
      const [decisoes, lotes, daPauta, comPrincipio, metricasPrincipio] = await Promise.all([
        repository.decisoesDesde(scope, desde), repository.lotesDesde(scope, desde),
        pauta ? repository.decisoesDaAnalise(scope, pauta.analiseId) : Promise.resolve(null),
        // A conta por princípio nunca derruba o painel: falhou, fica de fora.
        repository.decisoesComPrincipio ? repository.decisoesComPrincipio(scope, desde).catch(() => []) : Promise.resolve([]),
        repository.metricasComPrincipio ? repository.metricasComPrincipio(scope, desde).catch(() => []) : Promise.resolve([]),
      ]);
      const porPrincipio = desempenhoPorPrincipio(comPrincipio, metricasPrincipio);
      return {
        ...calcularMetricas(decisoes, lotes, dias),
        ...(porPrincipio.length ? { por_principio: porPrincipio } : {}),
        sem_edicao: aprovadosSemEdicao(decisoes.filter((d) => !d.controle), { escopo: "todas", periodoDias: dias }),
        ...(daPauta ? { sem_edicao_pauta: aprovadosSemEdicao(daPauta, { escopo: "pauta", totalPosts: pauta!.totalPosts }) } : {}),
      };
    },
  };
}

// ---------- Repositório Supabase ----------

const COLUNAS_REGRA = "id, workspace_id, perfil, regra, evidencias, peso, ativa, atualizado_em, origem_ids";

function regraDaLinha(data: unknown, scope: Scope): RegraAprendida {
  const r = regraLinhaSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId) unavailable();
  return {
    id: r.data.id, perfil: r.data.perfil, regra: r.data.regra, evidencias: r.data.evidencias, ativa: r.data.ativa, atualizado_em: r.data.atualizado_em,
    ...(r.data.origem_ids ? { origem_ids: r.data.origem_ids } : {}),
  };
}

const decisaoMetricaSchema = z.object({
  analise_id: z.string(),
  decisao: z.enum(["aprovado", "recusado", "editado"]),
  primeira_decisao: z.enum(["aprovado", "recusado", "editado"]),
  foi_editado: z.boolean(),
  controle: z.boolean(),
  criado_em: z.string().optional(),
  formato: z.string().max(40).nullable().optional(),
  post: z.object({ formato: z.string().max(40).optional() }).passthrough().optional(),
});
const loteMetricaSchema = z.object({ analise_id: z.string(), controle: z.boolean(), criado_em: z.string() });
const aprovadoSchema = z.object({
  id: z.uuid(),
  perfil: z.enum(PERFIS_MEMORIA),
  post: z.record(z.string(), z.unknown()),
  edicao: z.object({ antes: z.unknown().optional(), depois: z.unknown().optional() }).passthrough().nullable(),
  similaridade: z.number().nullable(),
});

/** Domínio da chave de cache da pauta ("v2:metodo-claro.com#m:..." ou "local:v2:loja.com.br/x#..."). */
export function dominioDaChave(chave: string): string | null {
  const m = chave.match(/v\d+:([^/#]+)/);
  return m ? m[1].toLowerCase().replace(/^www\./, "") : null;
}

const vetorTexto = (v: number[] | null) => (v ? JSON.stringify(v) : null);

function linhaDecisaoMetrica(l: unknown): LinhaDecisaoMetrica[] {
  const r = decisaoMetricaSchema.safeParse(l);
  if (!r.success) return [];
  return [{ analise_id: r.data.analise_id, decisao: r.data.decisao as DecisaoPost, primeira_decisao: r.data.primeira_decisao as DecisaoPost, editado: r.data.foi_editado, controle: r.data.controle, ...(r.data.criado_em ? { criado_em: r.data.criado_em } : {}),
    ...((f) => (f ? { formato: f } : {}))(r.data.formato ?? r.data.post?.formato) }];
}

const decisaoPrincipioSchema = z.object({
  decisao: z.enum(["aprovado", "recusado", "editado"]),
  primeira_decisao: z.enum(["aprovado", "recusado", "editado"]),
  motivos: z.array(z.string()).nullable().optional(),
  principio: z.string().nullable().optional(),
});
function linhaDecisaoPrincipio(l: unknown): DecisaoComPrincipio[] {
  const r = decisaoPrincipioSchema.safeParse(l);
  const principio = r.success ? principioValido(r.data.principio) : null;
  if (!r.success || !principio) return [];
  return [{ principio, decisao: r.data.decisao, primeira_decisao: r.data.primeira_decisao, motivos: r.data.motivos ?? [] }];
}

const metricaPrincipioSchema = z.object({
  publicacao_id: z.string(),
  janela: z.enum(["24h", "72h", "7d"]),
  nicho: z.string().nullable().optional(),
  alcance: z.number().nullable(),
  salvamentos: z.number().nullable(),
  compartilhamentos: z.number().nullable(),
  skip_rate: z.union([z.number(), z.string()]).nullable().optional(),
  principio_aplicado: z.string().nullable(),
});
function linhaMetricaPrincipio(l: unknown): MetricaComPrincipio[] {
  const r = metricaPrincipioSchema.safeParse(l);
  const principio = r.success ? principioValido(r.data.principio_aplicado) : null;
  if (!r.success || !principio) return [];
  const skip = r.data.skip_rate == null ? null : Number(r.data.skip_rate);
  return [{
    publicacao_id: r.data.publicacao_id, principio, janela: r.data.janela, nicho: r.data.nicho ?? null, alcance: r.data.alcance,
    salvamentos: r.data.salvamentos, compartilhamentos: r.data.compartilhamentos, skip_rate: Number.isFinite(skip) ? skip : null,
  }];
}

function linhaLoteMetrica(l: unknown): LinhaLoteMetrica[] {
  const r = loteMetricaSchema.safeParse(l);
  return r.success ? [r.data] : [];
}

export const supabaseAprendizadoRepository: AprendizadoRepository = {
  async salvarDecisao(scope, d) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_decisao_post", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_embedding: null,
      p_dados: { tipo: d.tipo, analise_id: d.analise_id, post_id: d.post_id, perfil: d.perfil, decisao: d.decisao, motivos: d.motivos,
        motivo_livre: d.motivo_livre, post: d.post, edicao: d.edicao },
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; id?: unknown; controle?: unknown };
    if (r.status === "missing") return null;
    if (r.status !== "ok" || typeof r.id !== "string") unavailable();
    return { id: r.id, controle: r.controle === true };
  },
  async apagarDecisao(scope, d) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_decisao_post", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_tipo: d.tipo, p_analise_id: d.analise_id, p_post_id: d.post_id,
    });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async gravarEmbeddingDecisao(scope, id, embedding) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("gravar_embedding_decisao", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_decisao_id: id, p_embedding: vetorTexto(embedding),
    });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async listarRegras(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("regras_aprendidas").select(COLUNAS_REGRA).eq("workspace_id", scope.workspaceId)
      .order("evidencias", { ascending: false }).order("atualizado_em", { ascending: false }).limit(200);
    if (error || !Array.isArray(data)) unavailable();
    return data.map((l) => regraDaLinha(l, scope));
  },
  async salvarRegra(scope, input) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_regra_aprendida", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_perfil: input.perfil, p_regra: input.regra,
      p_regra_id: input.regra_id, p_origem_id: input.origem_id,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; regra?: unknown };
    // "ignorada": a decisão já não ensina (o founder mudou de recusa para aprovado no meio).
    if (r.status === "missing" || r.status === "ignorada") return null;
    if (r.status !== "ok") unavailable();
    return regraDaLinha(r.regra, scope);
  },
  async editarRegra(scope, id, ativa) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("editar_regra_aprendida", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_regra_id: id, p_ativa: ativa,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; regra?: unknown };
    if (r.status === "missing") return null;
    if (r.status !== "ok") unavailable();
    return regraDaLinha(r.regra, scope);
  },
  async apagarRegra(scope, id) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_regra_aprendida", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_regra_id: id });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async buscarAprovados(scope, input) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("buscar_aprovados", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_embedding: vetorTexto(input.embedding),
      p_perfil: input.perfil, p_limite: input.limite,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; itens?: unknown };
    if (r.status === "missing") return [];
    if (r.status !== "ok" || !Array.isArray(r.itens)) unavailable();
    return r.itens.flatMap((i) => {
      const p = aprovadoSchema.safeParse(i);
      return p.success ? [p.data as AprovadoBuscado] : [];
    });
  },
  async decisoesDoDominio(scope, dominio) {
    const client = await serviceFor(scope);
    const d = await client.from("decisoes_posts").select("id, analise_id").eq("workspace_id", scope.workspaceId).limit(3000);
    if (d.error || !Array.isArray(d.data)) unavailable();
    const linhas = d.data as { id: string; analise_id: string }[];
    const ids = [...new Set(linhas.map((l) => l.analise_id))];
    if (!ids.length) return new Set<string>();
    // O domínio de cada pauta sai da chave guardada ("v2:<dominio>/...#m:...", "local:v2:...").
    const a = await client.from("analises").select("id, url_chave").in("id", ids.slice(0, 500));
    if (a.error || !Array.isArray(a.data)) unavailable();
    const alvo = dominio.toLowerCase().replace(/^www\./, "");
    const daMarca = new Set((a.data as { id: string; url_chave: string }[]).filter((x) => dominioDaChave(x.url_chave) === alvo).map((x) => x.id));
    return new Set(linhas.filter((l) => daMarca.has(l.analise_id)).map((l) => l.id));
  },
  async resumoDecisoes(scope) {
    const client = await clientFor(scope);
    const [todas, aprovadas] = await Promise.all([
      client.from("decisoes_posts").select("atualizado_em", { count: "exact" }).eq("workspace_id", scope.workspaceId)
        .order("atualizado_em", { ascending: false }).limit(1),
      client.from("decisoes_posts").select("id", { count: "exact", head: true }).eq("workspace_id", scope.workspaceId).eq("decisao", "aprovado"),
    ]);
    if (todas.error || aprovadas.error || !Array.isArray(todas.data)) unavailable();
    const ultima = (todas.data[0] as { atualizado_em?: unknown } | undefined)?.atualizado_em;
    return { total: todas.count ?? todas.data.length, aprovados: aprovadas.count ?? 0, ultima: typeof ultima === "string" ? ultima : null };
  },
  async temasRecusados(scope, desde) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("decisoes_posts").select("post").eq("workspace_id", scope.workspaceId)
      .eq("decisao", "recusado").contains("motivos", [MOTIVO_TEMA_REPETIDO]).gte("atualizado_em", desde)
      .order("atualizado_em", { ascending: false }).limit(40);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((l) => {
      const post = (l as { post?: unknown }).post;
      return post && typeof post === "object" ? [post as Record<string, unknown>] : [];
    });
  },
  async pautasRecentes(scope, pautas, comMemoria) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id")
      .eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(pautas);
    if (error || !Array.isArray(data)) unavailable();
    const ids = data.map((l) => (l as { analise_id?: unknown }).analise_id).filter((x): x is string => typeof x === "string");
    if (!ids.length) return { ganchos: [], memoria: [] };
    // A tabela analises não tem RLS de dono: só é lida com os ids que o lotes_gerados (pelo RLS) deu.
    const service = await serviceFor(scope);
    const r = await service.from("analises").select("id, posts:dados->posts, roteiros:dados->roteiros").in("id", ids);
    if (r.error || !Array.isArray(r.data)) unavailable();
    const porId = new Map(r.data.map((a) => [(a as { id: string }).id, (a as { posts?: unknown }).posts]));
    // Revisão da R13: os Reels de origem dos roteiros, na ordem das pautas (a mais nova primeiro).
    const roteirosPorId = new Map(r.data.map((a) => [(a as { id: string }).id, (a as { roteiros?: unknown }).roteiros]));
    const virais_roteiros = ids.flatMap((id) => viraisDosRoteiros(roteirosPorId.get(id)));
    const ganchos: string[] = [];
    const memoria: string[] = [];
    const ganchosUltimas: string[] = [];
    // Rodada 10: os últimos posts da marca (o mais novo primeiro) para a variedade (fórmula, assunto, rotação).
    const posts: PostRecente[] = [];
    // Só as pautas que terminaram (têm análise salva) contam, na ordem da mais nova.
    // Rodada 19 (ALTERNANCIA=1): as decisões do founder nessas pautas; o aprovado entra marcado no histórico. Falha vira sem marca.
    const aprovados = alternanciaLigada()
      ? aprovadosDasDecisoes(
          await client.from("decisoes_posts").select("analise_id, post_id, decisao").eq("workspace_id", scope.workspaceId).in("analise_id", ids).in("decisao", [...DECISOES_QUE_O_PUBLICO_VIU])
            .then((d) => (Array.isArray(d.data) ? (d.data as { analise_id?: unknown; post_id?: unknown; decisao?: unknown }[]) : []), () => []),
        )
      : new Set<string>();
    ids.filter((id) => Array.isArray(porId.get(id))).forEach((id, k) => {
      for (const p of porId.get(id) as { id?: unknown; gancho?: unknown; memoria_usada?: unknown }[]) {
        const recente = postRecenteDoSalvo(p, { aprovado: typeof p?.id === "string" && aprovados.has(chaveDaDecisao(id, p.id)) });
        if (recente && posts.length < POSTS_HISTORICO) posts.push(recente);
        if (typeof p?.gancho === "string" && p.gancho.trim()) {
          ganchos.push(p.gancho.trim().slice(0, 220));
          if (k < comMemoria) ganchosUltimas.push(p.gancho);
        }
        if (k < comMemoria && Array.isArray(p?.memoria_usada)) memoria.push(...p.memoria_usada.filter((x): x is string => typeof x === "string"));
      }
    });
    return { ganchos, memoria, ganchosUltimas, posts, virais_roteiros };
  },
  async formulasDaSemana(scope, desde, dominio) {
    const agora = Date.now();
    if (cacheSemana && agora - cacheSemana.em < CACHE_SEMANA_MS && cacheSemana.desde.slice(0, 10) === desde.slice(0, 10)) return formulasDasAnalises(cacheSemana.analises, dominio);
    // Todas as contas, só no servidor: os textos viram ids de fórmula aqui e nunca saem (decisão do Maestro).
    const service = await serviceFor(scope);
    const r = await service.from("analises").select("dominio:dados->brand->>dominio, posts:dados->posts").gte("criado_em", desde)
      .order("criado_em", { ascending: false }).limit(MAX_ANALISES_SEMANA);
    if (r.error || !Array.isArray(r.data)) unavailable();
    const analises = (r.data as { dominio?: unknown; posts?: unknown }[]).map((a) => ({ dominio: typeof a.dominio === "string" ? a.dominio : "", posts: Array.isArray(a.posts) ? a.posts : [] }));
    cacheSemana = { em: agora, desde, analises };
    return formulasDasAnalises(analises, dominio);
  },
  async registrarLote(scope, analiseId, info) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("registrar_lote", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_analise_id: analiseId,
      p_controle: info.controle, p_regras: info.regras, p_exemplos: info.exemplos,
    });
    if (error || !data || typeof data !== "object") unavailable();
  },
  async historiasResolvidas(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("historias_resolvidas").select("chave, estado").eq("workspace_id", scope.workspaceId).limit(1000);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((l) => {
      const { chave, estado } = l as { chave?: unknown; estado?: unknown };
      return typeof chave === "string" && (estado === "descartada" || estado === "usada") ? [{ chave, estado }] : [];
    });
  },
  async resolverHistoria(scope, chave, estado) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("resolver_historia", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_chave: chave, p_estado: estado });
    if (error || typeof data !== "string") unavailable();
    return data === "ok";
  },
  async lotesDecididos(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("decisoes_posts").select("analise_id").eq("workspace_id", scope.workspaceId)
      .order("atualizado_em", { ascending: false }).limit(2000);
    if (error || !Array.isArray(data)) unavailable();
    return new Set(data.map((l) => (l as { analise_id?: unknown }).analise_id).filter((x) => typeof x === "string")).size;
  },
  async decisoesDesde(scope, desde) {
    const client = await clientFor(scope);
    // Métricas de aprovação contam só posts (roteiro só tem edição).
    const { data, error } = await client.from("decisoes_posts").select("analise_id, decisao, primeira_decisao, foi_editado, controle, criado_em, formato:post->>formato")
      .eq("workspace_id", scope.workspaceId).eq("tipo", "post").gte("atualizado_em", desde).limit(5000);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap(linhaDecisaoMetrica);
  },
  async decisoesDaAnalise(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("decisoes_posts").select("analise_id, decisao, primeira_decisao, foi_editado, controle, criado_em, formato:post->>formato")
      .eq("workspace_id", scope.workspaceId).eq("tipo", "post").eq("analise_id", analiseId).limit(200);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap(linhaDecisaoMetrica);
  },
  async decisoesComPrincipio(scope, desde) {
    const client = await clientFor(scope);
    // Pelo post da decisão (funciona antes e depois da coluna da 202610010092); decisão antiga, sem o campo, fica fora.
    const { data, error } = await client.from("decisoes_posts").select("decisao, primeira_decisao, motivos, principio:post->>principio_aplicado")
      .eq("workspace_id", scope.workspaceId).gte("atualizado_em", desde).not("post->>principio_aplicado", "is", null).limit(5000);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap(linhaDecisaoPrincipio);
  },
  async metricasComPrincipio(scope, desde) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("publicacao_metricas")
      .select("publicacao_id, janela, nicho, alcance, salvamentos, compartilhamentos, skip_rate, principio_aplicado")
      .eq("workspace_id", scope.workspaceId).gte("coletado_em", desde).not("principio_aplicado", "is", null).limit(5000);
    // Antes da 202610010092 a coluna não existe: sem desempenho por princípio, sem erro.
    if (error || !Array.isArray(data)) return [];
    return data.flatMap(linhaMetricaPrincipio);
  },
  async lotesDesde(scope, desde) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id, controle, criado_em")
      .eq("workspace_id", scope.workspaceId).gte("criado_em", desde).limit(5000);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap(linhaLoteMetrica);
  },
};

const service = createAprendizadoService(supabaseAprendizadoRepository, {
  embeddar: (textos, finalidade) => gerarEmbeddings(textos, finalidade),
  extrairRegra: (d, regras) => extrairRegra(d, regras),
  segundoPlano: (nome, tarefa) => emSegundoPlano(nome, tarefa),
  carregarPostParaAprovacao: async (scope, analiseId, postId) => {
    // Pautas usa aprendizado nas leituras; import tardio evita ciclo no carregamento do módulo.
    const { carregarPostParaAprovacao } = await import("@/lib/pautas");
    return carregarPostParaAprovacao(scope, analiseId, postId);
  },
});

export const registrarDecisao = service.registrarDecisao.bind(service);
export const apagarDecisao = service.apagarDecisao.bind(service);
export const listarRegras = service.listarRegras.bind(service);
export const editarRegra = service.editarRegra.bind(service);
export const apagarRegra = service.apagarRegra.bind(service);
export const metricasDoWorkspace = service.metricas.bind(service);
export const listarHistorias = service.listarHistorias.bind(service);
export const descartarHistoria = service.descartarHistoria.bind(service);

/** Ponte da conta para o motor: sorteia o controle, carrega o aprendizado e registra o lote gerado. */
export function aprendizadoDoMotor(scope: Scope) {
  return {
    sortearControle: () => service.sortearControle(scope),
    carregar: async (consulta: string, controle: boolean, dominio?: string): Promise<AprendizadoMotor> => {
      const [motor, sinais] = await Promise.all([
        service.paraMotor(scope, consulta, { controle, dominio }),
        // "Chegou algo" (Rodada 6): o sinal mais forte do aprendizado. Falha vira nenhum sinal.
        controle
          ? Promise.resolve([])
          : import("@/lib/resultados/sinais").then(({ listarSinais, PESO_SINAL }) =>
              listarSinais(scope, { dias: 180 }).then((l) => l.filter((s) => s.post_id).map((s) => ({ post_id: s.post_id!, peso: PESO_SINAL[s.tipo] ?? 0 }))),
            ).catch(() => [] as { post_id: string; peso: number }[]),
      ]);
      if (!sinais.length) return motor;
      return { ...motor, sinais_posts: sinais, assinatura: hashCurto([motor.assinatura, "sinais", sinais.map((s) => s.post_id)]) };
    },
    registrarLote: (analiseId: string, info: InfoLote) => service.registrarLote(scope, analiseId, info),
    /** Rodada 17: a história escolhida em "Próximas histórias" virou pauta; sai da lista. */
    usarHistoria: (texto: string) => service.usarHistoria(scope, texto),
  };
}

export type PonteAprendizado = ReturnType<typeof aprendizadoDoMotor>;

// ---------- Admin: métricas de todos os workspaces ----------

export interface LinhaAdminAprendizado {
  workspace_id: string;
  nome: string | null;
  normal: MetricasGrupo;
  controle: MetricasGrupo;
  regras_ativas: number;
  atualizado_em: string | null;
  /** Rodada 9: aprovação e desempenho por princípio do cânone nesta conta (4 decisões ou mais por princípio). */
  por_principio: DesempenhoPrincipio[];
}

/** Rodada 9: o painel inteiro do admin, com a conta por princípio de todas as contas e por nicho. */
export interface PainelAdminAprendizado {
  workspaces: LinhaAdminAprendizado[];
  /** Todas as contas juntas, 4 decisões ou mais por princípio. */
  principios: DesempenhoPrincipio[];
  /** Métricas da Zernio por princípio e nicho, 4 publicações ou mais por par (o dado próprio de princípio por nicho). */
  principios_por_nicho: DesempenhoPrincipioNicho[];
}

/**
 * Métricas de cada workspace com decisão ou lote no período, normal contra controle. Service role direto (a rota
 * confere a senha do admin antes). Sem Supabase configurado, lista vazia.
 */
export async function metricasAdmin(dias = PERIODO_METRICAS_DIAS, agora = new Date()): Promise<LinhaAdminAprendizado[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const desde = new Date(agora.getTime() - dias * 86_400_000).toISOString();
  const [dec, lot, reg] = await Promise.all([
    client.from("decisoes_posts").select("workspace_id, analise_id, decisao, primeira_decisao, foi_editado, controle, atualizado_em")
      .eq("tipo", "post").gte("atualizado_em", desde).limit(20000),
    client.from("lotes_gerados").select("workspace_id, analise_id, controle, criado_em").gte("criado_em", desde).limit(20000),
    client.from("regras_aprendidas").select("workspace_id").eq("ativa", true).limit(20000),
  ]);
  if (dec.error || lot.error || reg.error) unavailable();
  const porWs = new Map<string, { decisoes: LinhaDecisaoMetrica[]; lotes: LinhaLoteMetrica[]; ultima: string | null }>();
  const doWs = (id: string) => {
    let w = porWs.get(id);
    if (!w) porWs.set(id, (w = { decisoes: [], lotes: [], ultima: null }));
    return w;
  };
  for (const l of (dec.data ?? []) as { workspace_id?: unknown; atualizado_em?: unknown }[]) {
    if (typeof l.workspace_id !== "string") continue;
    const w = doWs(l.workspace_id);
    w.decisoes.push(...linhaDecisaoMetrica(l));
    if (typeof l.atualizado_em === "string" && (!w.ultima || l.atualizado_em > w.ultima)) w.ultima = l.atualizado_em;
  }
  for (const l of (lot.data ?? []) as { workspace_id?: unknown; criado_em?: unknown }[]) {
    if (typeof l.workspace_id !== "string") continue;
    const w = doWs(l.workspace_id);
    w.lotes.push(...linhaLoteMetrica(l));
    if (typeof l.criado_em === "string" && (!w.ultima || l.criado_em > w.ultima)) w.ultima = l.criado_em;
  }
  const regras = new Map<string, number>();
  for (const l of (reg.data ?? []) as { workspace_id?: unknown }[])
    if (typeof l.workspace_id === "string") regras.set(l.workspace_id, (regras.get(l.workspace_id) ?? 0) + 1);
  const principios = await leiturasDePrincipio(client, desde);

  const ids = [...porWs.keys()];
  const nomes = new Map<string, string>();
  if (ids.length) {
    // Nome do workspace: o e-mail do dono (workspace não tem nome próprio).
    const { data } = await client.from("workspaces").select("id, owner_user_id").in("id", ids);
    await Promise.all(((data ?? []) as { id: string; owner_user_id: string }[]).map(async (w) => {
      const u = await client.auth.admin.getUserById(w.owner_user_id).catch(() => null);
      const email = u?.data?.user?.email;
      if (email) nomes.set(w.id, email);
    }));
  }
  return ids
    .map((id) => {
      const w = porWs.get(id)!;
      return {
        workspace_id: id, nome: nomes.get(id) ?? null, ...metricasPorGrupo(w.decisoes, w.lotes), regras_ativas: regras.get(id) ?? 0, atualizado_em: w.ultima,
        por_principio: desempenhoPorPrincipio(principios.decisoes.get(id) ?? [], principios.metricas.get(id) ?? []),
      };
    })
    .sort((a, b) => (b.atualizado_em ?? "").localeCompare(a.atualizado_em ?? ""));
}

/**
 * Decisões (posts e roteiros) e métricas da Zernio com princípio desde a data, por workspace. Falha ou antes da
 * migração 202610010092: vazio (o painel segue sem a conta por princípio).
 */
async function leiturasDePrincipio(client: SupabaseClient, desde: string) {
  const decisoes = new Map<string, DecisaoComPrincipio[]>();
  const metricas = new Map<string, MetricaComPrincipio[]>();
  const [dec, met] = await Promise.all([
    client.from("decisoes_posts").select("workspace_id, decisao, primeira_decisao, motivos, principio:post->>principio_aplicado")
      .gte("atualizado_em", desde).not("post->>principio_aplicado", "is", null).limit(20000),
    client.from("publicacao_metricas").select("workspace_id, publicacao_id, janela, nicho, alcance, salvamentos, compartilhamentos, skip_rate, principio_aplicado")
      .gte("coletado_em", desde).not("principio_aplicado", "is", null).limit(20000),
  ]);
  for (const l of (dec.error ? [] : dec.data ?? []) as { workspace_id?: unknown }[]) {
    if (typeof l.workspace_id !== "string") continue;
    decisoes.set(l.workspace_id, [...(decisoes.get(l.workspace_id) ?? []), ...linhaDecisaoPrincipio(l)]);
  }
  for (const l of (met.error ? [] : met.data ?? []) as { workspace_id?: unknown }[]) {
    if (typeof l.workspace_id !== "string") continue;
    metricas.set(l.workspace_id, [...(metricas.get(l.workspace_id) ?? []), ...linhaMetricaPrincipio(l)]);
  }
  return { decisoes, metricas };
}

/**
 * Rodada 9: a conta por princípio de todas as contas juntas (4 decisões ou mais) e o desempenho por princípio e nicho
 * pelas métricas da Zernio (4 publicações ou mais por par). Service role direto, como metricasAdmin.
 */
export async function principiosAdmin(dias = PERIODO_METRICAS_DIAS, agora = new Date()): Promise<Omit<PainelAdminAprendizado, "workspaces">> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { principios: [], principios_por_nicho: [] };
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { decisoes, metricas } = await leiturasDePrincipio(client, new Date(agora.getTime() - dias * 86_400_000).toISOString());
  const todasMetricas = [...metricas.values()].flat();
  return { principios: desempenhoPorPrincipio([...decisoes.values()].flat(), todasMetricas), principios_por_nicho: desempenhoPorPrincipioNicho(todasMetricas) };
}
