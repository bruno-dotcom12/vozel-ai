// Memória do founder ligada ao workspace: extrair → embeddar → gravar, buscar para o motor e marcar o que foi usado.
// Leitura (lista, fontes processadas, estilo) pelo RLS com a sessão; escrita e busca só pelas RPCs de service role
// da migração 202609280002, que revalidam o dono. Tudo o que roda em segundo plano nunca derruba quem chamou.
import { createHash } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { provedorConfigurado } from "@/lib/llm";
import { chavesDeHistoria, gruposDoModelo, gruposPorPalavras } from "./historias";
import { completarFicha, fichaCompleta, fichaDaMemoria, type FichaFounder } from "./ficha";
import type { ConhecimentoFounder, Preferencias } from "@/lib/motor/contrato";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import {
  estiloGuardadoSchema,
  estiloPublico,
  FONTES_MEMORIA,
  LIMITE_TEXTO_NARRADO,
  limiteDoTexto,
  MAX_PALAVRAS_QUE_USA,
  PERFIS_MEMORIA,
  TIPOS_MEMORIA,
  type EstiloGuardado,
  type EstiloMemoria,
  type FonteMemoria,
  type ItemBuscado,
  type ItemMemoria,
  type MemoriaMotor,
  type PerfilMemoria,
  type TipoMemoria,
} from "./contrato";
import { comTarefa } from "@/lib/llm/medidor";
import { gerarEmbeddings, provedorEmbeddings } from "./embeddings";
import { eEstilo, extrairMemoria, type ExtracaoMemoria, type ItemExtraido } from "./extrator";

export * from "./contrato";

/** Itens da memória que vão para o motor em cada lote. */
export const LIMITE_MEMORIA_MOTOR = 20;
/** Itens sem embedding que o reparo pega de uma vez (uma chamada ao provedor). */
export const LIMITE_REPARO_EMBEDDINGS = 50;
/** Quanto o motor espera o reparo antes de buscar: passou disso, busca com o que tem e o reparo segue sozinho. */
export const PRAZO_REPARO_MOTOR_MS = 10_000;
/** Expressões vistas uma vez guardadas em candidatas (as mais recentes ficam). */
const MAX_CANDIDATAS = 60;

export interface ItemParaGravar extends ItemExtraido {
  embedding: number[] | null;
}

export interface FiltroMemoria {
  perfil?: PerfilMemoria;
  tipo?: TipoMemoria;
  ativo?: boolean;
  limite?: number;
}

export type EdicaoMemoria = { texto?: string; tipo?: TipoMemoria; ativo?: boolean };

export interface MemoriaRepository {
  /** null quando o workspace não é do usuário. */
  inserir(scope: Scope, input: { fonte: FonteMemoria; fonte_id: string | null; itens: ItemParaGravar[] }): Promise<{ inseridos: number; ids: string[] } | null>;
  fontesProcessadas(scope: Scope, fonteIds: string[]): Promise<Set<string>>;
  listar(scope: Scope, filtro: FiltroMemoria): Promise<ItemMemoria[]>;
  editar(scope: Scope, id: string, campos: EdicaoMemoria, embedding: number[] | null): Promise<ItemMemoria | "duplicado" | null>;
  apagar(scope: Scope, id: string): Promise<boolean>;
  buscar(scope: Scope, input: { embedding: number[] | null; perfil: PerfilMemoria | null; limite: number }): Promise<ItemBuscado[]>;
  marcarUsados(scope: Scope, ids: string[]): Promise<number>;
  carregarEstilos(scope: Scope): Promise<Partial<Record<PerfilMemoria, { dados: EstiloGuardado; versao: number }>>>;
  salvarEstilo(scope: Scope, perfil: PerfilMemoria, versaoEsperada: number, dados: EstiloGuardado): Promise<"ok" | "conflict" | "missing">;
  /** Itens ativos do workspace ainda sem embedding, os mais antigos primeiro. */
  semEmbedding(scope: Scope, limite: number): Promise<{ id: string; texto: string }[]>;
  /** Grava o embedding só de item do dono que ainda está sem. Devolve quantos gravou. */
  gravarEmbeddings(scope: Scope, itens: { id: string; embedding: number[] }[]): Promise<number>;
  /** Rodada 10: a ficha fixa do founder (tabela ficha_founder), ou null. */
  carregarFicha?(scope: Scope): Promise<FichaFounder | null>;
  /** Rodada 10: grava a ficha; soVazios (o motor) só preenche campo nulo e não mexe na ficha que o founder editou. */
  salvarFicha?(scope: Scope, ficha: { nome?: string; ano_inicio?: number; origem?: string; item_memoria_id?: string }, soVazios: boolean): Promise<FichaFounder | null>;
}

export interface DependenciasMemoria {
  extrair: (entrada: { texto: string; fonte: FonteMemoria; perfil?: PerfilMemoria }) => Promise<ExtracaoMemoria>;
  embeddar: (textos: string[], finalidade: "documento" | "consulta") => Promise<number[][] | null>;
  /** Sem provedor de embedding o reparo nem consulta o banco. Ausente: há provedor. */
  temEmbeddings?: () => boolean;
  /** Roda a tarefa sem segurar quem chamou. Ausente: dispara e só loga a falha. */
  segundoPlano?: (nome: string, tarefa: () => Promise<unknown>) => void;
  /** Agrupa pelo sentido os itens que contam a mesma história. Ausente ou falha: só a comparação de palavras. */
  agrupar?: (itens: { id: string; texto: string }[]) => Promise<string[][] | null>;
}

/** Entrada de alimentarMemoria: um texto de uma fonte. */
export interface EntradaMemoria {
  texto: string;
  fonte: FonteMemoria;
  fonte_id?: string | null;
  perfil?: PerfilMemoria;
  /** Extração já feita (a conversa extrai antes para o medidor): grava sem chamar o extrator de novo. */
  extracao?: ExtracaoMemoria;
}

export interface ResultadoAlimentar {
  extraidos: number;
  inseridos: number;
  ids: string[];
  estilo: boolean;
}

/** Texto para comparar e para o hash: sem diferença de caixa e espaços (o mesmo que o texto_hash da migração). */
export const normalizarTexto = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();

/** Id estável de um texto de uma fonte: o mesmo texto dá o mesmo id, e salvar de novo não reprocessa. */
export function fonteIdDoTexto(fonte: FonteMemoria, rotulo: string, texto: string): string {
  const h = createHash("sha256").update(normalizarTexto(texto)).digest("base64url").slice(0, 22);
  return `${fonte}:${rotulo}:${h}`.slice(0, 200);
}

/** Tira repetidos pelo texto normalizado, ficando com o primeiro. */
function semRepetir<T>(lista: T[], chave: (x: T) => string): T[] {
  const vistos = new Set<string>();
  return lista.filter((x) => {
    const k = chave(x);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/**
 * Junta estilo novo ao que já existe: listas somam sem repetir (o mais novo na frente), o resto fica com o sinal
 * mais novo. palavras_que_usa é mais rígida: expressão nova vira candidata e só entra quando aparece numa segunda
 * extração; saudação, vocativo e palavrão nunca entram (e saem do que já estava); no máximo 15.
 */
export function mesclarEstilo(atual: EstiloGuardado | EstiloMemoria | null | undefined, novo: EstiloMemoria): EstiloGuardado {
  const base = estiloGuardadoSchema.parse(atual ?? {});
  const soma = (a: string[], b: string[], max: number) => semRepetir([...b, ...a], normalizarTexto).slice(0, max);

  const aceitas = base.palavras_que_usa.filter(eEstilo);
  const jaAceitas = new Set(aceitas.map(normalizarTexto));
  const candidatas = new Map(Object.entries(base.candidatas));
  const promovidas: string[] = [];
  for (const p of semRepetir(novo.palavras_que_usa.filter(eEstilo), normalizarTexto)) {
    const k = normalizarTexto(p);
    if (!k) continue;
    if (jaAceitas.has(k)) {
      promovidas.push(p);
      continue;
    }
    const vezes = (candidatas.get(k) ?? 0) + 1;
    candidatas.delete(k); // reinsere no fim: as mais recentes ficam quando passar do teto
    if (vezes >= 2) promovidas.push(p);
    else candidatas.set(k, vezes);
  }

  return estiloGuardadoSchema.parse({
    tom: novo.tom || base.tom,
    palavras_que_usa: soma(aceitas, promovidas, MAX_PALAVRAS_QUE_USA),
    palavras_proibidas: soma(base.palavras_proibidas, novo.palavras_proibidas, 40),
    ganchos_preferidos: soma(base.ganchos_preferidos, novo.ganchos_preferidos, 12),
    tamanho_frase: novo.tamanho_frase ?? base.tamanho_frase,
    emojis: novo.emojis ?? base.emojis,
    candidatas: Object.fromEntries([...candidatas].slice(-MAX_CANDIDATAS)),
  });
}

/** Textos do contexto salvo que alimentam a memória, cada um com fonte, perfil e id estável. */
export interface TextoParaMemoria {
  texto: string;
  fonte: FonteMemoria;
  fonte_id: string;
  perfil?: PerfilMemoria;
}

const PERGUNTAS_FOUNDER: Record<keyof ConhecimentoFounder, string> = {
  problema_cliente: "Qual problema você resolve para o cliente?",
  objecao_cliente: "Qual dúvida ou objeção mais aparece antes de alguém comprar?",
  diferencial: "Por que o cliente escolhe vocês e não outra opção?",
  crenca_contraria: "No que você discorda do que todo mundo no seu mercado fala?",
  historia: "Conte uma história real de um cliente ou do seu negócio.",
  caso_com_numero: "Um resultado real, com número, que você já entregou.",
};
const CAMPOS_MATERIAL = new Set(["negocio", "publico", "oferta", "diferencial"]);

export function textosDoContexto(dados: Preferencias | null | undefined): TextoParaMemoria[] {
  if (!dados) return [];
  const out: TextoParaMemoria[] = [];
  for (const [campo, pergunta] of Object.entries(PERGUNTAS_FOUNDER) as [keyof ConhecimentoFounder, string][]) {
    const resposta = dados.conhecimento_founder?.[campo]?.trim();
    if (!resposta) continue;
    // A pergunta vai junto para o modelo entender a resposta; o id depende só da resposta.
    out.push({ texto: `Pergunta: ${pergunta}\nResposta do founder: ${resposta}`, fonte: "onboarding", fonte_id: fonteIdDoTexto("onboarding", campo, resposta) });
  }
  const fala = dados.founder?.transcricao_audio?.trim();
  if (fala) out.push({ texto: fala, fonte: "fala", fonte_id: fonteIdDoTexto("fala", "transcricao_audio", fala) });
  const brandBook = dados.brand_book_texto?.trim();
  if (brandBook) out.push({ texto: brandBook, fonte: "material", perfil: "empresa", fonte_id: fonteIdDoTexto("material", "brand_book", brandBook) });
  for (const m of dados.contexto_empresa?.materiais ?? []) {
    const fatos = m.fatos.filter((f) => CAMPOS_MATERIAL.has(f.campo)).map((f) => `${f.texto}${f.evidencia ? ` (trecho: "${f.evidencia}")` : ""}`);
    if (!fatos.length) continue;
    const texto = `Material "${m.nome}":\n- ${fatos.join("\n- ")}`;
    out.push({ texto, fonte: "material", perfil: "empresa", fonte_id: fonteIdDoTexto("material", "fatos", texto) });
  }
  return out;
}

export function createMemoriaService(repository: MemoriaRepository, deps: DependenciasMemoria) {
  const segundoPlano = deps.segundoPlano ?? ((nome: string, tarefa: () => Promise<unknown>) => {
    void tarefa().catch((e) => console.error(`[memoria] ${nome} falhou ${e instanceof Error ? e.name : "erro"}`));
  });

  async function gravarEstilo(scope: Scope, perfil: PerfilMemoria, novo: EstiloMemoria): Promise<boolean> {
    // Duas tentativas: outra gravação no meio (aba aberta, WhatsApp) só faz ler de novo e mesclar outra vez.
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const atual = (await repository.carregarEstilos(scope))[perfil];
      const r = await repository.salvarEstilo(scope, perfil, atual?.versao ?? 0, mesclarEstilo(atual?.dados, novo));
      if (r === "ok") return true;
      if (r === "missing") return false;
    }
    return false;
  }

  /**
   * Grava os itens de várias fontes com UMA chamada de embedding para todos (o provedor pode ter limite de
   * poucas requisições por minuto). Um resultado por lote, na mesma ordem.
   */
  async function gravarLotes(
    scope: Scope,
    lotes: { fonte: FonteMemoria; fonte_id: string | null; itens: ItemExtraido[] }[],
  ): Promise<{ inseridos: number; ids: string[] }[]> {
    // Repetido dentro do próprio lote sai antes (o banco cuida do que já existe).
    const unicos = lotes.map((l) => semRepetir(l.itens, (i) => normalizarTexto(i.texto)));
    const todos = unicos.flat();
    const vetores = todos.length ? await deps.embeddar(todos.map((i) => i.texto), "documento") : null;
    const out: { inseridos: number; ids: string[] }[] = [];
    let inicio = 0;
    for (const [n, lote] of lotes.entries()) {
      const deste = unicos[n];
      const itens = deste.map((i, k) => ({ ...i, embedding: vetores?.[inicio + k] ?? null }));
      inicio += deste.length;
      if (!itens.length && !lote.fonte_id) {
        out.push({ inseridos: 0, ids: [] });
        continue;
      }
      const r = await repository.inserir(scope, { fonte: lote.fonte, fonte_id: lote.fonte_id, itens });
      if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      out.push(r);
    }
    return out;
  }

  /** Extrai (até 3 ao mesmo tempo), grava tudo com um embedding só e junta o estilo de cada texto. */
  async function alimentar(scope: Scope, entradas: EntradaMemoria[]): Promise<ResultadoAlimentar[]> {
    const extracoes: ExtracaoMemoria[] = [];
    for (let i = 0; i < entradas.length; i += 3)
      extracoes.push(...(await Promise.all(entradas.slice(i, i + 3).map((e) => e.extracao ?? deps.extrair({ texto: e.texto, fonte: e.fonte, perfil: e.perfil })))));
    const gravados = await gravarLotes(scope, entradas.map((e, n) => ({
      fonte: e.fonte,
      fonte_id: e.fonte_id ?? fonteIdDoTexto(e.fonte, "texto", e.texto),
      itens: extracoes[n].itens,
    })));
    const out: ResultadoAlimentar[] = [];
    for (const [n, e] of entradas.entries()) {
      const estilo = extracoes[n].estilo ? await gravarEstilo(scope, e.perfil ?? "founder", extracoes[n].estilo!) : false;
      out.push({ extraidos: extracoes[n].itens.length, inseridos: gravados[n].inseridos, ids: gravados[n].ids, estilo });
    }
    return out;
  }

  return {
    /**
     * Extrai, embedda e grava. Texto repetido no workspace é ignorado pelo banco; a fonte fica registrada como
     * processada. `perfil`, quando vem, vale para todos os itens. No fim, completa em segundo plano o embedding
     * do que ficou sem.
     */
    async alimentarMemoria(scope: Scope, entrada: EntradaMemoria): Promise<ResultadoAlimentar> {
      validScope(scope);
      const [r] = await alimentar(scope, [entrada]);
      segundoPlano("reparo de embeddings", () => this.completarEmbeddings(scope));
      return r;
    },

    /** Grava itens já prontos (extraídos ou digitados), com embedding quando houver provedor. */
    async gravarItens(scope: Scope, input: { fonte: FonteMemoria; fonte_id: string | null; itens: ItemExtraido[] }): Promise<{ inseridos: number; ids: string[] }> {
      validScope(scope);
      return (await gravarLotes(scope, [input]))[0];
    },

    /** Processa o que o contexto salvo tem de novo (fonte_id que ainda não passou pelo extrator). */
    async alimentarDoContexto(scope: Scope, dados: Preferencias | null | undefined): Promise<{ fontes: number; inseridos: number }> {
      validScope(scope);
      const textos = textosDoContexto(dados);
      if (!textos.length) return { fontes: 0, inseridos: 0 };
      const feitas = await repository.fontesProcessadas(scope, textos.map((t) => t.fonte_id));
      const novas = textos.filter((t) => !feitas.has(t.fonte_id));
      if (!novas.length) return { fontes: 0, inseridos: 0 };
      const inseridos = (await alimentar(scope, novas)).reduce((s, x) => s + x.inseridos, 0);
      console.info(`[memoria] contexto: ${novas.length} textos novos, ${inseridos} itens gravados`);
      segundoPlano("reparo de embeddings", () => this.completarEmbeddings(scope));
      return { fontes: novas.length, inseridos };
    },

    /**
     * Reparo: gera numa chamada só o embedding dos itens ativos que ficaram sem (até 50) e grava. Devolve quantos
     * ganharam vetor. Sem provedor, ou se a chamada falhar, não faz nada: tenta de novo na próxima vez.
     */
    async completarEmbeddings(scope: Scope): Promise<number> {
      validScope(scope);
      if (deps.temEmbeddings && !deps.temEmbeddings()) return 0;
      const pendentes = await repository.semEmbedding(scope, LIMITE_REPARO_EMBEDDINGS);
      if (!pendentes.length) return 0;
      const vetores = await deps.embeddar(pendentes.map((p) => p.texto), "documento");
      if (!vetores || vetores.length !== pendentes.length) return 0;
      const n = await repository.gravarEmbeddings(scope, pendentes.map((p, k) => ({ id: p.id, embedding: vetores[k] })));
      console.info(`[memoria] reparo: ${n} de ${pendentes.length} itens ganharam embedding`);
      return n;
    },

    /** Itens mais relevantes para a consulta e menos usados. Sem embedding, ordena por uso e data. */
    async buscarMemoria(scope: Scope, input: { consulta: string; perfil?: PerfilMemoria | null; limite?: number }): Promise<ItemBuscado[]> {
      validScope(scope);
      const consulta = input.consulta.trim();
      const vetor = consulta ? ((await deps.embeddar([consulta], "consulta"))?.[0] ?? null) : null;
      const limite = Math.min(60, Math.max(1, Math.round(input.limite ?? LIMITE_MEMORIA_MOTOR)));
      return repository.buscar(scope, { embedding: vetor, perfil: input.perfil ?? null, limite });
    },

    /** Itens e estilo para o CONTEXTO do motor. */
    async memoriaParaMotor(scope: Scope, consulta: string): Promise<MemoriaMotor> {
      // Antes de buscar, completa o embedding do que ficou sem, para esses itens também concorrerem pela
      // similaridade. Falha ou demora não seguram o motor: passado o prazo, busca com o que tem.
      await comPrazo(
        this.completarEmbeddings(scope).catch((e) => console.error(`[memoria] reparo de embeddings falhou ${e instanceof Error ? e.name : "erro"}`)),
        PRAZO_REPARO_MOTOR_MS,
      );
      const [itens, estilos] = await Promise.all([
        this.buscarMemoria(scope, { consulta, limite: LIMITE_MEMORIA_MOTOR }),
        repository.carregarEstilos(scope),
      ]);
      const estilo: MemoriaMotor["estilo"] = {};
      for (const p of PERFIS_MEMORIA) if (estilos[p]) estilo[p] = estiloPublico(estilos[p]!.dados);
      // Mesma história com outras palavras: a mesma chave, para a pauta repartir histórias e não ids.
      const doModelo = itens.length > 1 && deps.agrupar ? await deps.agrupar(itens.map((i) => ({ id: i.id, texto: i.texto }))).catch(() => null) : null;
      const chaves = chavesDeHistoria(itens, [...(doModelo ?? []), ...gruposPorPalavras(itens)]);
      return { itens: itens.map((i) => ({ ...i, historia: chaves.get(i.id) })), estilo };
    },

    /**
     * Rodada 10: a ficha fixa do founder para o motor. Incompleta (e não editada pelo founder), completa com a
     * história da memória que diz o ano e como começou, gravando só os campos vazios. Sem a tabela ou com erro, null.
     */
    async garantirFicha(scope: Scope, nome: string | null): Promise<FichaFounder | null> {
      try {
        const atual = (await repository.carregarFicha?.(scope)) ?? null;
        if (atual?.fonte === "founder" || (fichaCompleta(atual) && atual?.nome)) return atual;
        const historias = await repository.listar(scope, { tipo: "historia", ativo: true, limite: 50 });
        const nova = fichaDaMemoria(historias, nome);
        const completa = completarFicha(atual, nova);
        const mudou = completa.nome !== (atual?.nome ?? null) || completa.ano_inicio !== (atual?.ano_inicio ?? null) || completa.origem !== (atual?.origem ?? null);
        if (!mudou || !repository.salvarFicha) return atual ?? (mudou ? completa : null);
        return (await repository.salvarFicha(scope, nova, true)) ?? completa;
      } catch (e) {
        console.error(`[memoria] ficha do founder indisponível: ${e instanceof Error ? e.name : "erro"}`);
        return null;
      }
    },

    async marcarUsados(scope: Scope, ids: string[]): Promise<number> {
      validScope(scope);
      const validos = [...new Set(ids)].filter((id) => z.uuid().safeParse(id).success).slice(0, 60);
      return validos.length ? repository.marcarUsados(scope, validos) : 0;
    },

    async listar(scope: Scope, filtro: FiltroMemoria = {}): Promise<ItemMemoria[]> {
      validScope(scope);
      return repository.listar(scope, filtro);
    },

    /** Estilo guardado de cada perfil, para a tela mostrar (só leitura). */
    async estilos(scope: Scope): Promise<MemoriaMotor["estilo"]> {
      validScope(scope);
      const estilos = await repository.carregarEstilos(scope);
      const out: MemoriaMotor["estilo"] = {};
      for (const p of PERFIS_MEMORIA) if (estilos[p]) out[p] = estiloPublico(estilos[p]!.dados);
      return out;
    },

    async editar(scope: Scope, id: string, campos: EdicaoMemoria): Promise<ItemMemoria> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success) throw new WorkspaceError(404, "not_found", "Item não encontrado.");
      const texto = campos.texto?.trim();
      // Sem o tipo novo, vale o teto maior (história e cliente); o banco confere o texto contra o tipo do item.
      if (campos.texto !== undefined && (!texto || texto.length > (campos.tipo ? limiteDoTexto(campos.tipo) : LIMITE_TEXTO_NARRADO)))
        throw new WorkspaceError(400, "invalid_memory", "Revise o texto do item.");
      const embedding = texto ? await gerarVetor(deps, texto) : null;
      const r = await repository.editar(scope, id, { ...campos, ...(texto ? { texto } : {}) }, embedding);
      if (r === "duplicado") throw new WorkspaceError(409, "duplicate_memory", "Já existe um item com esse texto.");
      if (!r) throw new WorkspaceError(404, "not_found", "Item não encontrado.");
      return r;
    },

    async apagar(scope: Scope, id: string): Promise<void> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success || !(await repository.apagar(scope, id))) throw new WorkspaceError(404, "not_found", "Item não encontrado.");
    },
  };
}

/** Espera a promessa até `ms`; depois disso segue sem ela (ela continua rodando). */
async function comPrazo(p: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([p, new Promise<void>((r) => { timer = setTimeout(r, ms); })]);
  clearTimeout(timer);
}

async function gerarVetor(deps: DependenciasMemoria, texto: string): Promise<number[] | null> {
  return (await deps.embeddar([texto], "documento"))?.[0] ?? null;
}

// ---------- Repositório Supabase ----------

const COLUNAS = "id, workspace_id, perfil, tipo, texto, texto_original, fonte, fonte_id, usado_em_posts, ultimo_uso, ativo, criado_em, atualizado_em";
const linhaSchema = z.object({
  id: z.uuid(),
  workspace_id: z.uuid(),
  perfil: z.enum(PERFIS_MEMORIA),
  tipo: z.enum(TIPOS_MEMORIA),
  texto: z.string(),
  texto_original: z.string().nullable(),
  fonte: z.enum(FONTES_MEMORIA),
  fonte_id: z.string().nullable(),
  usado_em_posts: z.number().int().nonnegative(),
  ultimo_uso: z.string().nullable(),
  ativo: z.boolean(),
  criado_em: z.string(),
  atualizado_em: z.string(),
});
const pendenteSchema = z.object({ id: z.uuid(), workspace_id: z.uuid(), texto: z.string().min(1) });
const buscadoSchema = z.object({
  id: z.uuid(),
  perfil: z.enum(PERFIS_MEMORIA),
  tipo: z.enum(TIPOS_MEMORIA),
  texto: z.string(),
  fonte: z.enum(FONTES_MEMORIA),
  usado_em_posts: z.number().int().nonnegative(),
  similaridade: z.number().nullable(),
});

export function itemDaLinha(data: unknown, scope: Scope): ItemMemoria {
  const r = linhaSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId) unavailable();
  const { workspace_id: _ws, ...item } = r.data;
  void _ws;
  return item;
}

/** Vetor no formato de texto que o pgvector lê ("[0.1,0.2,...]"). */
const vetorTexto = (v: number[] | null) => (v ? JSON.stringify(v) : null);

export const supabaseMemoriaRepository: MemoriaRepository = {
  async inserir(scope, input) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("inserir_memoria_itens", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_fonte: input.fonte, p_fonte_id: input.fonte_id,
      p_itens: input.itens.map((i) => ({ perfil: i.perfil, tipo: i.tipo, texto: i.texto, texto_original: i.texto_original, embedding: i.embedding })),
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; inseridos?: unknown; ids?: unknown };
    if (r.status === "missing") return null;
    if (r.status !== "ok" || !Number.isSafeInteger(r.inseridos) || !Array.isArray(r.ids)) unavailable();
    return { inseridos: r.inseridos as number, ids: (r.ids as unknown[]).filter((x): x is string => typeof x === "string") };
  },
  async fontesProcessadas(scope, fonteIds) {
    if (!fonteIds.length) return new Set();
    const client = await clientFor(scope);
    const { data, error } = await client.from("memoria_fontes").select("fonte_id").eq("workspace_id", scope.workspaceId).in("fonte_id", fonteIds);
    if (error || !Array.isArray(data)) unavailable();
    return new Set(data.map((l) => (l as { fonte_id?: unknown }).fonte_id).filter((x): x is string => typeof x === "string"));
  },
  async listar(scope, filtro) {
    const client = await clientFor(scope);
    let q = client.from("memoria_itens").select(COLUNAS).eq("workspace_id", scope.workspaceId);
    if (filtro.perfil) q = q.eq("perfil", filtro.perfil);
    if (filtro.tipo) q = q.eq("tipo", filtro.tipo);
    if (filtro.ativo !== undefined) q = q.eq("ativo", filtro.ativo);
    const { data, error } = await q.order("criado_em", { ascending: false }).limit(Math.min(500, Math.max(1, filtro.limite ?? 200)));
    if (error || !Array.isArray(data)) unavailable();
    return data.map((l) => itemDaLinha(l, scope));
  },
  async editar(scope, id, campos, embedding) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("editar_memoria_item", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_item_id: id, p_campos: campos, p_embedding: vetorTexto(embedding),
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; item?: unknown };
    if (r.status === "missing") return null;
    if (r.status === "duplicado") return "duplicado";
    if (r.status !== "ok") unavailable();
    return itemDaLinha(r.item, scope);
  },
  async apagar(scope, id) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_memoria_item", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_item_id: id });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async buscar(scope, input) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("buscar_memoria", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_embedding: vetorTexto(input.embedding),
      p_perfil: input.perfil, p_limite: input.limite,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; itens?: unknown };
    if (r.status === "missing") return [];
    if (r.status !== "ok" || !Array.isArray(r.itens)) unavailable();
    return r.itens.flatMap((i) => {
      const p = buscadoSchema.safeParse(i);
      return p.success ? [p.data] : [];
    });
  },
  async marcarUsados(scope, ids) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("marcar_memoria_usada", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_ids: ids });
    if (error || !Number.isSafeInteger(data)) unavailable();
    return data as number;
  },
  async carregarEstilos(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("memoria_estilo").select("workspace_id, perfil, dados, versao").eq("workspace_id", scope.workspaceId);
    if (error || !Array.isArray(data)) unavailable();
    const out: Partial<Record<PerfilMemoria, { dados: EstiloGuardado; versao: number }>> = {};
    for (const l of data as { workspace_id?: unknown; perfil?: unknown; dados?: unknown; versao?: unknown }[]) {
      if (l.workspace_id !== scope.workspaceId || (l.perfil !== "founder" && l.perfil !== "empresa") || !Number.isSafeInteger(l.versao)) continue;
      const dados = estiloGuardadoSchema.safeParse(l.dados);
      if (dados.success) out[l.perfil] = { dados: dados.data, versao: l.versao as number };
    }
    return out;
  },
  async carregarFicha(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("ficha_founder").select("nome, ano_inicio, origem, fonte").eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    return data ? fichaDaLinha(data) : null;
  },
  async salvarFicha(scope, ficha, soVazios) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_ficha_founder", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_ficha: ficha, p_so_vazios: soVazios,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; ficha?: unknown };
    return r.status === "ok" && r.ficha && typeof r.ficha === "object" ? fichaDaLinha(r.ficha) : null;
  },
  async salvarEstilo(scope, perfil, versaoEsperada, dados) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_memoria_estilo", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_perfil: perfil, p_versao_esperada: versaoEsperada, p_dados: dados,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const s = (data as { status?: unknown }).status;
    if (s === "ok" || s === "conflict" || s === "missing") return s;
    return unavailable();
  },
  async semEmbedding(scope, limite) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("memoria_itens").select("id, workspace_id, texto")
      .eq("workspace_id", scope.workspaceId).eq("ativo", true).is("embedding", null)
      .order("criado_em", { ascending: true }).limit(limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((l) => {
      const r = pendenteSchema.safeParse(l);
      return r.success && r.data.workspace_id === scope.workspaceId ? [{ id: r.data.id, texto: r.data.texto }] : [];
    });
  },
  async gravarEmbeddings(scope, itens) {
    if (!itens.length) return 0;
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("gravar_embeddings_memoria", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_itens: itens.map((i) => ({ id: i.id, embedding: i.embedding })),
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; atualizados?: unknown };
    if (r.status === "missing") return 0;
    if (r.status !== "ok" || !Number.isSafeInteger(r.atualizados)) unavailable();
    return r.atualizados as number;
  },
};

/** Agrupamentos das histórias já feitos neste servidor, por conjunto de itens (1 hora). */
const GRUPOS_GUARDADOS = new Map<string, { grupos: string[][]; ate: number }>();

const service = createMemoriaService(supabaseMemoriaRepository, {
  extrair: (entrada) => extrairMemoria(entrada),
  embeddar: (textos, finalidade) => gerarEmbeddings(textos, finalidade),
  temEmbeddings: () => provedorEmbeddings() !== null,
  segundoPlano: (nome, tarefa) => emSegundoPlano(nome, tarefa),
  agrupar: async (itens) => {
    const llm = provedorConfigurado("rapido", "agrupar-historias");
    if (!llm) return null;
    // A memória muda pouco entre pautas: os mesmos itens não pagam o agrupamento de novo (ele estava no caminho do
    // primeiro post, 4 s por pauta). Falha não é guardada.
    const chave = createHash("sha256").update(JSON.stringify(itens.map((i) => [i.id, i.texto]))).digest("hex");
    const guardado = GRUPOS_GUARDADOS.get(chave);
    if (guardado && guardado.ate > Date.now()) return guardado.grupos;
    const grupos = await gruposDoModelo(itens, llm);
    if (grupos) {
      if (GRUPOS_GUARDADOS.size >= 200) GRUPOS_GUARDADOS.delete(GRUPOS_GUARDADOS.keys().next().value!);
      GRUPOS_GUARDADOS.set(chave, { grupos, ate: Date.now() + 60 * 60_000 });
    }
    return grupos;
  },
});

/** Extração para a memória, com as chamadas de IA rotuladas "memoria" no livro de custos (vem de várias rotas). */
export const alimentarMemoria: typeof service.alimentarMemoria = (...args) => comTarefa("memoria", () => service.alimentarMemoria(...args));
export const gravarItensMemoria = service.gravarItens.bind(service);
export const alimentarDoContexto = service.alimentarDoContexto.bind(service);
export const completarEmbeddings = service.completarEmbeddings.bind(service);
export const buscarMemoria = service.buscarMemoria.bind(service);
export const memoriaParaMotor = service.memoriaParaMotor.bind(service);
export const marcarMemoriaUsada = service.marcarUsados.bind(service);
export const listarMemoria = service.listar.bind(service);
export const lerEstiloMemoria = service.estilos.bind(service);
export const editarItemMemoria = service.editar.bind(service);
export const apagarItemMemoria = service.apagar.bind(service);

/**
 * Roda a tarefa depois da resposta (after() do Next) e, fora de uma requisição (script, teste), na hora sem esperar.
 * Falha só vai para o log.
 */
export function emSegundoPlano(nome: string, tarefa: () => Promise<unknown>): void {
  const rodar = async () => {
    try {
      await tarefa();
    } catch (e) {
      console.error(`[memoria] ${nome} falhou ${e instanceof Error ? e.name : "erro"}`);
    }
  };
  try {
    after(rodar);
  } catch {
    void rodar();
  }
}

/** Sem LLM configurado não há o que extrair: o contexto salvo nem chega a consultar o banco. */
export function extracaoDisponivel(): boolean {
  return provedorConfigurado("rapido") !== null;
}

/** Linha da tabela ficha_founder como o motor lê. */
function fichaDaLinha(l: unknown): FichaFounder {
  const x = l as { nome?: unknown; ano_inicio?: unknown; origem?: unknown; fonte?: unknown };
  return {
    nome: typeof x.nome === "string" && x.nome.trim() ? x.nome : null,
    ano_inicio: typeof x.ano_inicio === "number" ? x.ano_inicio : null,
    origem: typeof x.origem === "string" && x.origem.trim() ? x.origem : null,
    fonte: x.fonte === "founder" ? "founder" : "memoria",
  };
}

/** Ponte da conta para o motor: busca os itens do lote e marca os que os posts usaram. */
export function memoriaDoMotor(scope: Scope) {
  return {
    buscar: (consulta: string) => memoriaParaMotor(scope, consulta),
    marcarUsados: (ids: string[]) => marcarMemoriaUsada(scope, ids).then(() => undefined),
    /** Rodada 10: a ficha fixa do founder (completa com a memória o que faltar). */
    ficha: (nome: string | null) => service.garantirFicha(scope, nome),
  };
}
