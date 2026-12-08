// Pautas da conta (achado 14): recarregar a página ou voltar outro dia reabre a pauta em vez de pedir outra.
// A ligação análise ↔ workspace é o lotes_gerados (o motor grava em todo lote com conta); a análise inteira está na
// tabela analises (service role, pelo store). Decisões e cenas já são guardadas pelo id da análise; a personalização
// de cada post (cor, modelo, foto, texto editado) vai para post_personalizacoes (migração 202609300020).
// Leitura pelo RLS com a sessão; escrita só pela RPC de service role, que revalida o dono e que a pauta é do workspace.
import { z } from "zod";
import { aplicarFidelidadeGuardada, hashDoPostFiel, hashDasFontesFieis, fidelidadeBloqueanteLigada } from "@/lib/qualidade/fidelidade-bloqueante";
import { conferirFidelidadeFinal } from "@/lib/qualidade/fidelidade-final-servidor";
import { postFinal } from "@/lib/publicacao/regras";
import type { Scope } from "@/lib/assinatura/contrato";
import { listarCenas, type ResumoCena } from "@/lib/editor/cenas";
import { humanizarAnalise } from "@/lib/motor/checar-numeros";
import { comRevisao, textosVisiveis, type PecaRevisavel } from "@/lib/motor/revisao";
import { comRegistro, pedeRegistro } from "@/lib/conhecimento/registro";
import { trocarNoPost, trocarNoRoteiro } from "@/lib/motor/campos-visiveis";
import { regionalismoLidoSchema, type RoteiroVideo } from "@/lib/motor/contrato";
import type { RegionalismoLido } from "@/lib/motor/marca-voz";
import { revalidarProvas } from "@/lib/radar/motor";
import { store } from "@/lib/store";
import type { Analise } from "@/lib/types";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";

export const idPautaSchema = z.string().trim().min(1).max(80);
export const MAX_PAUTAS = 50;
/** Lotes lidos para montar a lista: lote sem análise salva (geração que não terminou) fica de fora. */
const MAX_LOTES_LIDOS = 300;

export interface ResumoPauta {
  id: string;
  /** Domínio do site (brand.dominio), o mesmo que a tela passa em ?site=. */
  site: string;
  /** Nome da marca. */
  nome: string;
  criado_em: string;
  /** Quantos posts a pauta tem. */
  posts: number;
  /** Gancho do primeiro post, para reconhecer a pauta na lista. */
  capa: string | null;
  aprovados: number;
  recusados: number;
  editados: number;
  /** Rodada 17: o jeito regional que o motor leu para esta pauta (ver Analise.regionalismo_lido); null quando não leu. */
  regionalismo_lido: RegionalismoLido | null;
}

export interface DecisaoDaPauta {
  tipo: "post" | "roteiro";
  post_id: string;
  decisao: "aprovado" | "recusado" | "editado";
  motivos: string[];
  motivo_livre: string | null;
  edicao: unknown;
  atualizado_em: string;
}

const cor = z.string().trim().regex(/^#[0-9a-fA-F]{3,8}$/);
const textoCurto = (max: number) => z.string().max(max);
/** Foto escolhida: mídia da biblioteca, arquivo do próprio site ou URL https (imagem criada com IA). */
const foto = z.string().trim().max(600).refine((s) => /^midia:[0-9a-f-]{36}$/i.test(s) || /^\/[^/]/.test(s) || /^https:\/\//.test(s));
/** R18: a foto de cada lâmina (posição 0 a 99 → foto; 0 é a capa) e a chave do texto de cada uma (imagem/chave-lamina.ts). Até 20 (o JSON da conta tem teto de 40 mil bytes). */
const fotosDasLaminas = z.record(z.string().regex(/^\d{1,2}$/), foto).refine((m) => Object.keys(m).length <= 20);
const chavesDasLaminas = z.record(z.string().regex(/^\d{1,2}$/), z.string().regex(/^[0-9a-f]{8}$/)).refine((m) => Object.keys(m).length <= 20);
/** A Personalizacao de src/lib/client/artes.ts, com os limites da rota de arte. */
export const personalizacaoSchema = z.object({
  cor: cor.nullable().optional(),
  template: z.string().trim().min(1).max(40).regex(/^[a-z0-9-]+$/).nullable().optional(),
  edicao: z.object({
    gancho: textoCurto(300).optional(),
    slides: z.array(z.object({ titulo: textoCurto(300), texto: textoCurto(700) })).max(20).optional(),
    legendas: z.partialRecord(z.enum(["instagram", "linkedin", "x", "facebook"]), textoCurto(5000)).optional(),
  }).nullable().optional(),
  foto: foto.nullable().optional(),
  /** R18: as fotos das outras lâminas do carrossel, que vão com o post para o editor e a publicação (antes só a da capa ia). */
  fotos_laminas: fotosDasLaminas.nullable().optional(),
  chaves_laminas: chavesDasLaminas.nullable().optional(),
  /** O founder conferiu o que o post pedia para revisar ("Revisei"): só então publicar pela Zernio é liberado. */
  revisado: z.boolean().optional(),
});
/** Somente o servidor escreve este campo; o schema de entrada acima o descarta. */
const personalizacaoGuardadaSchema = personalizacaoSchema.extend({
  fidelidade_publicacao: z.object({
    estado: z.enum(["aprovado", "bloqueado"]),
    texto_hash: z.string().regex(/^[0-9a-f]{64}$/),
    fontes_hash: z.string().regex(/^[0-9a-f]{64}$/),
    motivos: z.array(z.string()),
    caminho: z.literal("editar_texto_e_salvar"),
  }).optional().catch(undefined),
});
export type PersonalizacaoGuardada = z.infer<typeof personalizacaoGuardadaSchema>;

export const corpoPersonalizacaoSchema = z.object({ post_id: idPautaSchema, personalizacao: personalizacaoSchema.nullable() }).strict();

export interface PautaInteira {
  analise: Analise;
  decisoes: DecisaoDaPauta[];
  cenas: ResumoCena[];
  personalizacoes: Record<string, PersonalizacaoGuardada>;
}

interface LinhaResumo { id: string; site: string; nome: string; capa: string | null; posts: number; regionalismo_lido?: RegionalismoLido | null }
interface LinhaContagem { analise_id: string; decisao: string; foi_editado: boolean }

export interface PautasRepository {
  /** Lotes do workspace, mais novos primeiro. */
  lotes(scope: Scope, limite: number): Promise<{ analise_id: string; criado_em: string }[]>;
  temLote(scope: Scope, analiseId: string): Promise<boolean>;
  /** Resumo das análises salvas entre os ids (as que não existem ficam de fora). Com site, só as daquele domínio. */
  resumos(scope: Scope, ids: string[], site: string | null): Promise<LinhaResumo[]>;
  contagens(scope: Scope, ids: string[]): Promise<LinhaContagem[]>;
  analise(id: string): Promise<Analise | null>;
  decisoes(scope: Scope, analiseId: string): Promise<DecisaoDaPauta[]>;
  cenas(scope: Scope, analiseId: string): Promise<ResumoCena[]>;
  personalizacoes(scope: Scope, analiseId: string): Promise<Record<string, PersonalizacaoGuardada>>;
  salvarPersonalizacao(scope: Scope, analiseId: string, postId: string, dados: PersonalizacaoGuardada | null): Promise<boolean>;
}

/** "https://www.Exemplo.com.br/" vira "exemplo.com.br"; o perfil sem site (instagram.com/fulano) fica como está. */
export function normalizarSite(site: string): string {
  return site.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "").slice(0, 200);
}

function naoEncontrada(): never {
  throw new WorkspaceError(404, "pauta_nao_encontrada", "Pauta não encontrada.");
}

/**
 * Rodada 8.2: a capa da pauta antiga que ficou com foto importada que não combina com o negócio (a que a tela já põe
 * em "Não combinam") ganha um item que bloqueia. A capa é a foto da personalização (null: sem foto) ou a do motor.
 * Falha na consulta: a pauta sai como estava.
 */
/**
 * Rodada 9: o registro no conselho salvo na conta entra no lugar do [PREENCHER] de registro também nas pautas antigas
 * (sem regravar); sem registro salvo, a peça que pede ganha o item que pede o registro uma vez. Falha: como estava.
 */
export async function comRegistroDaConta(scope: Scope, analise: Analise, registroSalvo?: string | null): Promise<Analise> {
  const pede = (x: object) => textosVisiveis(x as PecaRevisavel).some(pedeRegistro);
  const roteiros = (analise as { roteiros?: RoteiroVideo[] }).roteiros ?? [];
  if (!analise.posts.some(pede) && !roteiros.some(pede)) return analise;
  let registro = registroSalvo;
  if (registro === undefined) {
    const { carregarContexto } = await import("@/lib/workspace/contexto");
    registro = ((await carregarContexto(scope).catch(() => ({ dados: null }))).dados as { registro_profissional?: string } | null)?.registro_profissional ?? null;
  }
  return {
    ...analise,
    posts: analise.posts.map((p) => comRevisao(comRegistro(p, registro, analise.nicho, trocarNoPost, textosVisiveis))),
    ...(roteiros.length ? { roteiros: roteiros.map((r) => comRevisao(comRegistro(r, registro, analise.nicho, trocarNoRoteiro, textosVisiveis))) } : {}),
  } as Analise;
}

export async function capasForaDoNegocio(scope: Scope, analise: Analise, pers: Record<string, PersonalizacaoGuardada>, fora?: (scope: Scope, ids: string[]) => Promise<Set<string>>): Promise<Analise> {
  const capa = (p: Analise["posts"][number]) => {
    const f = pers[p.id]?.foto;
    return f !== undefined ? (f && /^midia:/i.test(f) ? f.slice(6) : null) : ((p as { midia_id?: string | null }).midia_id ?? null);
  };
  const ids = [...new Set(analise.posts.map(capa).filter((x): x is string => !!x))];
  if (!ids.length) return analise;
  const consultar = fora ?? (async (s: Scope, i: string[]) => (await import("@/lib/midias")).midiasForaDoNegocio(s, i));
  const set = await consultar(scope, ids).catch(() => new Set<string>());
  if (!set.size) return analise;
  return { ...analise, posts: analise.posts.map((p) => comRevisao(p, { fotoDaCapa: pers[p.id]?.foto, fotosForaDoNegocio: set })) };
}

export function createPautasService(repository: PautasRepository) {
  return {
    async listar(scope: Scope, op: { limite?: number; site?: string | null } = {}): Promise<ResumoPauta[]> {
      validScope(scope);
      const limite = Math.max(1, Math.min(MAX_PAUTAS, Math.trunc(op.limite ?? 20) || 20));
      const site = op.site ? normalizarSite(op.site) || null : null;
      const lotes = await repository.lotes(scope, site ? MAX_LOTES_LIDOS : Math.min(MAX_LOTES_LIDOS, limite * 2 + 10));
      if (!lotes.length) return [];
      const ids = lotes.map((l) => l.analise_id);
      const resumos = new Map((await repository.resumos(scope, ids, site)).map((r) => [r.id, r]));
      const escolhidos = lotes.filter((l) => resumos.has(l.analise_id)).slice(0, limite);
      if (!escolhidos.length) return [];
      const contagem = new Map<string, { aprovados: number; recusados: number; editados: number }>();
      for (const c of await repository.contagens(scope, escolhidos.map((l) => l.analise_id))) {
        const n = contagem.get(c.analise_id) ?? { aprovados: 0, recusados: 0, editados: 0 };
        if (c.decisao === "aprovado") n.aprovados++;
        if (c.decisao === "recusado") n.recusados++;
        if (c.foi_editado || c.decisao === "editado") n.editados++;
        contagem.set(c.analise_id, n);
      }
      return escolhidos.map((l) => {
        const r = resumos.get(l.analise_id)!;
        return { ...r, regionalismo_lido: r.regionalismo_lido ?? null, criado_em: l.criado_em, ...(contagem.get(l.analise_id) ?? { aprovados: 0, recusados: 0, editados: 0 }) };
      });
    },

    /** A pauta inteira para reabrir o painel. De outra conta, ou sem a análise salva: 404 pauta_nao_encontrada. */
    async abrir(scope: Scope, id: string): Promise<PautaInteira> {
      validScope(scope);
      if (!idPautaSchema.safeParse(id).success || !(await repository.temLote(scope, id))) naoEncontrada();
      const [analise, decisoes, cenas, personalizacoes] = await Promise.all([
        repository.analise(id),
        repository.decisoes(scope, id),
        repository.cenas(scope, id),
        repository.personalizacoes(scope, id),
      ]);
      if (!analise || analise.id !== id) naoEncontrada();
      // Pauta guardada antes dos filtros de texto: limpa na leitura, sem regravar; a prova que cita um modelo do radar
      // é refeita pelo radar de hoje.
      const lida = await comRegistroDaConta(scope, await revalidarProvas(humanizarAnalise(analise)));
      return { analise: await capasForaDoNegocio(scope, lida, personalizacoes), decisoes, cenas, personalizacoes };
    },

    /** Post bruto autorizado, com a edição/carimbo guardados no servidor; nunca usa um post do cliente. */
    async carregarPostParaAprovacao(scope: Scope, id: string, postId: string): Promise<{ post: Analise["posts"][number]; fontesHash?: string } | null> {
      validScope(scope);
      if (!idPautaSchema.safeParse(id).success || !idPautaSchema.safeParse(postId).success || !(await repository.temLote(scope, id))) return null;
      const [analise, personalizacoes] = await Promise.all([repository.analise(id), repository.personalizacoes(scope, id)]);
      const original = analise?.posts.find(p => p.id === postId);
      if (!analise || analise.id !== id || !original) return null;
      const pers = personalizacoes[postId];
      const fontesHash = analise.fontes_fidelidade ? hashDasFontesFieis(analise.fontes_fidelidade.textos) : undefined;
      const combinado = postFinal(original, pers?.edicao);
      // Sem snapshot das fontes não há carimbo que possa liberar a aprovação.
      const carimbo = fontesHash ? pers?.fidelidade_publicacao ?? original.fidelidade_publicacao : undefined;
      return { post: aplicarFidelidadeGuardada(combinado, carimbo, fontesHash, !!pers?.fidelidade_publicacao), ...(fontesHash ? { fontesHash } : {}) };
    },

    /** Grava a personalização do post (null apaga). Pauta de outra conta: 404. */
    async salvarPersonalizacao(scope: Scope, id: string, postId: string, dados: PersonalizacaoGuardada | null): Promise<PersonalizacaoGuardada | undefined> {
      validScope(scope);
      if (!idPautaSchema.safeParse(id).success) naoEncontrada();
      if (!fidelidadeBloqueanteLigada()) {
        if (!(await repository.salvarPersonalizacao(scope, id, postId, dados))) naoEncontrada();
        return;
      }
      // O store usa service role: autorização do workspace vem ANTES da leitura da análise.
      if (!idPautaSchema.safeParse(postId).success || !(await repository.temLote(scope, id))) naoEncontrada();
      const [analise, personalizacoes] = await Promise.all([repository.analise(id), repository.personalizacoes(scope, id)]);
      const original = analise?.posts.find(p => p.id === postId);
      if (!analise || analise.id !== id || !original) naoEncontrada();
      // Mesmo a chamada direta ao serviço descarta aprovação/hash enviados pelo cliente.
      const limpa = personalizacaoSchema.parse(dados ?? {});
      const combinado = postFinal(original, limpa.edicao);
      const fontesHash = analise.fontes_fidelidade ? hashDasFontesFieis(analise.fontes_fidelidade.textos) : undefined;
      const candidatos = [personalizacoes[postId]?.fidelidade_publicacao, original.fidelidade_publicacao];
      const carimbo = fontesHash ? candidatos.find(c => c?.estado === "aprovado" && c.texto_hash === hashDoPostFiel(combinado) && c.fontes_hash === fontesHash) : undefined;
      // Troca somente visual reaproveita aprovação server válida; texto/fontes novos são conferidos outra vez.
      const conferir = aplicarFidelidadeGuardada(combinado, carimbo, fontesHash, carimbo !== undefined && carimbo === personalizacoes[postId]?.fidelidade_publicacao);
      const atual = await conferirFidelidadeFinal({ ...analise, posts: [conferir] }, { consertar: false });
      const guardada: PersonalizacaoGuardada = { ...limpa, fidelidade_publicacao: atual.posts[0]?.fidelidade_publicacao };
      // Reset de edição confere o texto original e conserva somente seu carimbo, sem campos visuais.
      if (!(await repository.salvarPersonalizacao(scope, id, postId, guardada))) naoEncontrada();
      return guardada;
    },
  };
}

const loteSchema = z.object({ analise_id: z.string(), criado_em: z.string() });
const resumoSchema = z.object({
  id: z.string(),
  site: z.string().nullish(),
  nome: z.string().nullish(),
  capa: z.string().nullish(),
  n_posts: z.number().int().nonnegative(),
  // Valor estragado na análise vira null: o campo é um extra, nunca derruba o resumo da lista.
  regionalismo_lido: regionalismoLidoSchema.nullish().catch(null),
});

/** O que a lista de pautas lê de cada análise salva (colunas do PostgREST, com o que sai de dentro do jsonb `dados`). */
export const COLUNAS_DO_RESUMO = "id, n_posts, site:dados->brand->>dominio, nome:dados->brand->>nome, capa:dados->posts->0->>gancho, regionalismo_lido:dados->regionalismo_lido";

/** Uma linha da consulta como resumo da pauta; null se não tem o essencial. */
export function linhaDoResumo(d: unknown): LinhaResumo | null {
  const r = resumoSchema.safeParse(d);
  return r.success ? { id: r.data.id, site: r.data.site ?? "", nome: r.data.nome ?? "", capa: r.data.capa ?? null, posts: r.data.n_posts, regionalismo_lido: r.data.regionalismo_lido ?? null } : null;
}
const contagemSchema = z.object({ analise_id: z.string(), decisao: z.string(), foi_editado: z.boolean() });
const decisaoSchema = z.object({
  tipo: z.enum(["post", "roteiro"]),
  post_id: z.string(),
  decisao: z.enum(["aprovado", "recusado", "editado"]),
  motivos: z.array(z.string()).nullish(),
  motivo_livre: z.string().nullish(),
  edicao: z.unknown(),
  atualizado_em: z.string(),
});
const personalizacaoLinhaSchema = z.object({ post_id: z.string(), dados: z.unknown() });

export const supabasePautasRepository: PautasRepository = {
  async lotes(scope, limite) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id, criado_em")
      .eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => { const l = loteSchema.safeParse(d); return l.success ? [l.data] : []; });
  },
  async temLote(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id")
      .eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).maybeSingle();
    if (error) unavailable();
    return !!data;
  },
  async resumos(scope, ids, site) {
    // A tabela analises não tem RLS de dono: só é lida depois que lotes_gerados (pelo RLS) deu os ids do workspace.
    const client = await serviceFor(scope);
    let q = client.from("analises").select(COLUNAS_DO_RESUMO).in("id", ids);
    if (site) q = q.in("dados->brand->>dominio", [site, `www.${site}`]);
    const { data, error } = await q;
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => linhaDoResumo(d) ?? []);
  },
  async contagens(scope, ids) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("decisoes_posts").select("analise_id, decisao, foi_editado")
      .eq("workspace_id", scope.workspaceId).eq("tipo", "post").in("analise_id", ids).limit(5000);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => { const c = contagemSchema.safeParse(d); return c.success ? [c.data] : []; });
  },
  analise(id) {
    return store.buscarAnalise(id);
  },
  async decisoes(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("decisoes_posts").select("tipo, post_id, decisao, motivos, motivo_livre, edicao, atualizado_em")
      .eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).limit(200);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => {
      const l = decisaoSchema.safeParse(d);
      return l.success ? [{ ...l.data, motivos: l.data.motivos ?? [], motivo_livre: l.data.motivo_livre ?? null, edicao: l.data.edicao ?? null }] : [];
    });
  },
  cenas(scope, analiseId) {
    return listarCenas(scope, analiseId);
  },
  async personalizacoes(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("post_personalizacoes").select("post_id, dados")
      .eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).limit(200);
    // Migração ainda não aplicada: a pauta abre sem as personalizações em vez de falhar.
    if (error) return {};
    if (!Array.isArray(data)) unavailable();
    const saida: Record<string, PersonalizacaoGuardada> = {};
    for (const d of data) {
      const l = personalizacaoLinhaSchema.safeParse(d);
      const p = l.success ? (fidelidadeBloqueanteLigada() ? personalizacaoGuardadaSchema : personalizacaoSchema).safeParse(l.data.dados) : null;
      if (l.success && p?.success) saida[l.data.post_id] = p.data;
    }
    return saida;
  },
  async salvarPersonalizacao(scope, analiseId, postId, dados) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_post_personalizacao", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_analise_id: analiseId, p_post_id: postId, p_dados: dados,
    });
    if (error || (data !== "ok" && data !== "missing")) unavailable();
    return data === "ok";
  },
};

const service = createPautasService(supabasePautasRepository);
export const listarPautas = service.listar.bind(service);
export const abrirPauta = service.abrir.bind(service);
export const salvarPersonalizacao = service.salvarPersonalizacao.bind(service);

export const carregarPostParaAprovacao = service.carregarPostParaAprovacao.bind(service);
