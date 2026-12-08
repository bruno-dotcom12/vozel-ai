// Onde as regras do motor ficam (Rodada 17, Frente A; Forja): tabela regras_motor (migração 202610070220) pela service
// role, escrevendo só pelas funções criar_regra_motor e mudar_regra_motor; sem banco (testes, scripts com --sem-banco,
// DEMO_MODE), no arquivo data/regras-motor/regras.json. Só o servidor importa este arquivo.
//
// As transições são decididas aqui e conferidas no banco por compare-and-set (mudar_regra_motor só muda se o estado
// ainda é o que lemos): proposta → aprovada | recusada; aprovada → ligada | reprovada_na_prova (só por gravarProva, que
// exige a prova) | recusada; ligada → desligada. Recusada, reprovada_na_prova e desligada são finais.
// O caminho do motor (regrasLigadas) nunca lança: sem regra ou com erro, o motor segue como sempre.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  ESTADOS_REGRA,
  LIMITE_FRASE_NOTA,
  LIMITE_PRINCIPIO,
  origemSchema,
  perguntaSchema,
  propostaSchema,
  provaSchema,
  regraMotorSchema,
  sobMedidaSchema,
  validacaoSchema,
  type EstadoRegra,
  type Origem,
  type PerguntaProposta,
  type Proposta,
  type Prova,
  type RegraMotor,
  type SobMedida,
  type Validacao,
} from "./contrato";
import { checarProposta, contextoDaOrigem } from "./sob-medida";

export const MIGRACAO_REGRAS = "202610070220";

// ---------- Erros (a rota traduz cada um num status) ----------

export class SemTabela extends Error {
  constructor() {
    super(`A tabela de regras do motor ainda não foi criada neste banco (migração ${MIGRACAO_REGRAS}).`);
  }
}
export class SemBanco extends Error {
  constructor() {
    super("O banco não está configurado neste ambiente: as regras não teriam onde ficar.");
  }
}
export class RegraNaoEncontrada extends Error {
  constructor() {
    super("Essa regra não existe mais.");
  }
}
export class EntradaInvalida extends Error {}
export class TransicaoInvalida extends Error {
  constructor(public regra: RegraMotor, acao: string) {
    super(`Não dá para ${acao} esta regra agora: ela está ${ROTULO_DO_ESTADO[regra.estado]}.`);
  }
}
export class SobMedidaReprovou extends Error {
  constructor(public achados: SobMedida["achados"]) {
    super("O texto traz parte do caso (nome, número, nicho ou frase da nota). A regra vale para todas as contas: escreva de forma geral.");
  }
}

const ROTULO_DO_ESTADO: Record<EstadoRegra, string> = {
  proposta: "esperando a sua decisão",
  recusada: "recusada",
  aprovada: "aprovada, esperando a prova",
  ligada: "ligada",
  reprovada_na_prova: "reprovada na prova",
  desligada: "desligada",
};

// ---------- Armazém: banco ou arquivo ----------

type Mudanca = Partial<Pick<RegraMotor, "estado" | "principio" | "pergunta" | "sob_medida" | "validacao" | "prova" | "comentario_bruno" | "decidida_em" | "ligada_em">>;
type ResultadoMudar = { status: "ok"; regra: RegraMotor } | { status: "nao_achou" } | { status: "estado_mudou"; regra: RegraMotor };

export interface Armazem {
  tipo: "banco" | "local";
  listar(): Promise<RegraMotor[]>;
  obter(id: string): Promise<RegraMotor | null>;
  criar(regra: RegraMotor): Promise<RegraMotor>;
  mudar(id: string, de: readonly EstadoRegra[], campos: Mudanca): Promise<ResultadoMudar>;
}

function iso(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Uma linha do banco como regra do contrato; null se não passar no schema (a linha estragada não derruba a lista). */
export function daLinha(l: unknown): RegraMotor | null {
  if (!l || typeof l !== "object") return null;
  const x = l as Record<string, unknown>;
  const r = regraMotorSchema.safeParse({ ...x, criada_em: iso(x.criada_em) ?? "", decidida_em: iso(x.decidida_em), ligada_em: iso(x.ligada_em) });
  return r.success ? r.data : null;
}

const erroDeTabela = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202";

/** O armazém sobre um cliente Supabase (exportado para o teste trocar o cliente por um falso). */
export function armazemDoBanco(c: SupabaseClient): Armazem {
  const daRpc = (data: unknown): ResultadoMudar => {
    const d = (data ?? {}) as { status?: string; regra?: unknown };
    if (d.status === "nao_achou") return { status: "nao_achou" };
    const regra = daLinha(d.regra);
    if (!regra) throw new Error("A regra voltou do banco fora do formato.");
    return d.status === "ok" ? { status: "ok", regra } : { status: "estado_mudou", regra };
  };
  return {
    tipo: "banco",
    async listar() {
      const out: RegraMotor[] = [];
      for (let pagina = 0; pagina < 20; pagina++) {
        const r = await c.from("regras_motor").select("*").order("criada_em", { ascending: false }).range(pagina * 1000, pagina * 1000 + 999);
        if (r.error) throw erroDeTabela(r.error) ? new SemTabela() : new Error(r.error.message);
        out.push(...(r.data as unknown[]).flatMap((l) => daLinha(l) ?? []));
        if (r.data.length < 1000) break;
      }
      return out;
    },
    async obter(id) {
      const r = await c.from("regras_motor").select("*").eq("id", id).maybeSingle();
      if (r.error) throw erroDeTabela(r.error) ? new SemTabela() : new Error(r.error.message);
      return r.data ? daLinha(r.data) : null;
    },
    async criar(regra) {
      const { id, principio, pergunta, alcance, origem, proposta, sob_medida, validacao, criada_em } = regra;
      const r = await c.rpc("criar_regra_motor", { p_regra: { id, principio, pergunta, alcance, origem, proposta, sob_medida, validacao, criada_em } });
      if (r.error) throw erroDeTabela(r.error) ? new SemTabela() : new Error(r.error.message);
      const criada = daLinha(r.data);
      if (!criada) throw new Error("A regra voltou do banco fora do formato.");
      return criada;
    },
    async mudar(id, de, campos) {
      const r = await c.rpc("mudar_regra_motor", { p_id: id, p_de: [...de], p_campos: campos });
      if (r.error) throw erroDeTabela(r.error) ? new SemTabela() : new Error(r.error.message);
      return daRpc(r.data);
    },
  };
}

const arquivoLocal = () => process.env.REGRAS_MOTOR_ARQUIVO || path.join(process.cwd(), "data", "regras-motor", "regras.json");

const doArquivo = (): Armazem => armazemDoArquivo(arquivoLocal());

/** O armazém sobre um arquivo (exportado para o script que sobe as regras ligadas ao banco ler o arquivo local de qualquer ambiente). */
export function armazemDoArquivo(arquivo: string): Armazem {
  /** As linhas como estão no arquivo (a estragada fica onde está: nada se perde por ela). */
  const lerBruto = async (): Promise<unknown[]> => {
    try {
      const lido = JSON.parse(await fs.readFile(arquivo, "utf8")) as { regras?: unknown };
      return Array.isArray(lido.regras) ? lido.regras : [];
    } catch {
      return [];
    }
  };
  const gravarBruto = async (regras: unknown[]) => {
    await fs.mkdir(path.dirname(arquivo), { recursive: true });
    const tmp = `${arquivo}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ versao: 1, regras }, null, 1) + "\n");
    await fs.rename(tmp, arquivo);
  };
  const idDe = (x: unknown) => (x && typeof x === "object" ? (x as { id?: unknown }).id : undefined);
  return {
    tipo: "local",
    async listar() {
      return (await lerBruto()).flatMap((x) => daLinha(x) ?? []).sort((a, b) => b.criada_em.localeCompare(a.criada_em));
    },
    async obter(id) {
      const x = (await lerBruto()).find((y) => idDe(y) === id);
      return x ? daLinha(x) : null;
    },
    async criar(regra) {
      await gravarBruto([...(await lerBruto()), regra]);
      return regra;
    },
    async mudar(id, de, campos) {
      const todas = await lerBruto();
      const i = todas.findIndex((y) => idDe(y) === id);
      const atual = i >= 0 ? daLinha(todas[i]) : null;
      if (!atual) return { status: "nao_achou" };
      if (!de.includes(atual.estado)) return { status: "estado_mudou", regra: atual };
      const nova = regraMotorSchema.parse({ ...atual, ...campos });
      todas[i] = nova;
      await gravarBruto(todas);
      return { status: "ok", regra: nova };
    },
  };
}

/**
 * Onde as regras ficam agora. Arquivo: DEMO_MODE, REGRAS_MOTOR_SEM_BANCO=1 (os scripts com --sem-banco) ou Supabase não
 * configurado fora da Vercel. null: produção sem banco (nada a ler nem a gravar).
 */
export function armazemRegras(): Armazem | null {
  const ligado = (v: string | undefined) => v === "1" || v === "true";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const semBanco = ligado(process.env.DEMO_MODE) || ligado(process.env.REGRAS_MOTOR_SEM_BANCO);
  if (!semBanco && url && key) return armazemDoBanco(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
  return process.env.VERCEL ? null : doArquivo();
}

const exigir = (): Armazem => {
  const a = armazemRegras();
  if (!a) throw new SemBanco();
  return a;
};

// ---------- Leitura ----------

export async function listarRegras(estado?: EstadoRegra): Promise<RegraMotor[]> {
  const a = armazemRegras();
  if (!a) return [];
  const todas = await a.listar();
  return estado ? todas.filter((r) => r.estado === estado) : todas;
}

/** Quantas regras em cada estado, com os seis estados sempre presentes (a tela mostra o número em cada aba). */
export function contagemDe(regras: readonly RegraMotor[]): Record<EstadoRegra, number> {
  const c = Object.fromEntries(ESTADOS_REGRA.map((e) => [e, 0])) as Record<EstadoRegra, number>;
  for (const r of regras) c[r.estado]++;
  return c;
}

export async function contagemPorEstado(): Promise<Record<EstadoRegra, number>> {
  return contagemDe(await listarRegras());
}

// ---------- Cache do motor: 60 s ----------

const VALIDADE_MS = 60_000;
/** Falha ao ler (banco fora): tenta de novo logo, sem martelar a cada pauta. */
const VALIDADE_DA_FALHA_MS = 10_000;
let cache: { em: number; validade: number; regras: RegraMotor[] } | null = null;

export function limparCacheDasRegras() {
  cache = null;
}

/**
 * As regras ligadas, que o motor põe no prompt (regrasParaEtapa filtra por etapa e formato). Guardadas por 60 s; ligar,
 * desligar e gravar prova limpam na hora a lista desta instância. Nunca lança: com erro, o motor segue sem regras.
 */
export async function regrasLigadas(): Promise<RegraMotor[]> {
  const agora = Date.now();
  if (cache && agora - cache.em < cache.validade) return cache.regras;
  try {
    const regras = await listarRegras("ligada");
    cache = { em: agora, validade: VALIDADE_MS, regras };
    return regras;
  } catch (e) {
    console.warn(`[regras-motor] não deu para ler as regras ligadas (${e instanceof Error ? e.name : "erro"}); o motor segue sem elas`);
    cache = { em: agora, validade: VALIDADE_DA_FALHA_MS, regras: [] };
    return [];
  }
}

// ---------- Escrita ----------

const agoraIso = () => new Date().toISOString();

function lido<T>(schema: z.ZodType<T>, valor: unknown, onde: string): T {
  const r = schema.safeParse(valor);
  if (!r.success) throw new EntradaInvalida(`${onde}: ${r.error.issues[0]?.message ?? "fora do formato"}.`);
  return r.data;
}

export interface NovaProposta {
  proposta: Proposta;
  origem: readonly Origem[];
  sob_medida: SobMedida;
  validacao?: Validacao | null;
}

/** Guarda a proposta (já com a trava e a validação) no estado "proposta". */
export async function criarProposta(dados: NovaProposta): Promise<RegraMotor> {
  const a = exigir();
  const proposta = lido(propostaSchema, dados.proposta, "Proposta");
  const regra = lido(
    regraMotorSchema,
    {
      id: randomUUID(),
      estado: "proposta",
      principio: proposta.principio,
      pergunta: proposta.pergunta,
      alcance: proposta.alcance,
      origem: lido(z.array(origemSchema).min(1), dados.origem, "Origem"),
      proposta,
      sob_medida: lido(sobMedidaSchema, dados.sob_medida, "Trava"),
      validacao: dados.validacao ? lido(validacaoSchema, dados.validacao, "Validação") : null,
      prova: null,
      comentario_bruno: null,
      criada_em: agoraIso(),
      decidida_em: null,
      ligada_em: null,
    },
    "Regra",
  );
  const criada = await a.criar(regra);
  limparCacheDasRegras();
  return criada;
}

export interface Decisao {
  acao: "aprovar" | "editar_e_aprovar" | "recusar" | "desligar";
  /** Só em "editar_e_aprovar": o princípio novo (ausente mantém). */
  principio?: string;
  /** Só em "editar_e_aprovar": a pergunta nova (ausente mantém; null tira). */
  pergunta?: PerguntaProposta | null;
  comentario?: string;
}

const ACOES: Record<Decisao["acao"], { de: readonly EstadoRegra[]; para: EstadoRegra; verbo: string }> = {
  aprovar: { de: ["proposta"], para: "aprovada", verbo: "aprovar" },
  editar_e_aprovar: { de: ["proposta"], para: "aprovada", verbo: "editar" },
  recusar: { de: ["proposta", "aprovada"], para: "recusada", verbo: "recusar" },
  desligar: { de: ["ligada"], para: "desligada", verbo: "desligar" },
};

const textoDoPrincipio = z.string().min(20, "O princípio precisa de pelo menos 20 caracteres").max(LIMITE_PRINCIPIO, `O princípio passa de ${LIMITE_PRINCIPIO} caracteres`);
const textoDoComentario = z.string().max(LIMITE_FRASE_NOTA, `O comentário passa de ${LIMITE_FRASE_NOTA} caracteres`);

/** O que o Bruno decide numa regra. Cada ação vale só a partir dos estados certos; do contrário, TransicaoInvalida. */
export async function decidirRegra(id: string, decisao: Decisao): Promise<RegraMotor> {
  const a = exigir();
  const atual = await a.obter(id);
  if (!atual) throw new RegraNaoEncontrada();
  const regra = ACOES[decisao.acao];
  if (!regra.de.includes(atual.estado)) throw new TransicaoInvalida(atual, regra.verbo);

  const campos: Mudanca = { estado: regra.para, decidida_em: agoraIso() };
  if (decisao.comentario !== undefined) campos.comentario_bruno = lido(textoDoComentario, decisao.comentario, "Comentário");

  if (decisao.acao === "editar_e_aprovar") {
    const principio = decisao.principio !== undefined ? lido(textoDoPrincipio, decisao.principio, "Princípio") : undefined;
    const pergunta = decisao.pergunta === undefined || decisao.pergunta === null ? decisao.pergunta : lido(perguntaSchema, decisao.pergunta, "Pergunta");
    const principioMudou = principio !== undefined && principio !== atual.principio;
    const perguntaMudou = pergunta !== undefined && pergunta !== null && pergunta.texto !== atual.pergunta?.texto;
    if (principioMudou || perguntaMudou) {
      const trava = checarProposta({ principio: principioMudou ? principio : "", pergunta: perguntaMudou ? pergunta : null }, contextoDaOrigem(atual.origem));
      if (!trava.passou) throw new SobMedidaReprovou(trava.achados);
      campos.sob_medida = { passou: true, achados: [] };
    }
    if (principio !== undefined) campos.principio = principio;
    if (pergunta !== undefined) campos.pergunta = pergunta;
  }

  const r = await a.mudar(id, regra.de, campos);
  if (r.status === "nao_achou") throw new RegraNaoEncontrada();
  limparCacheDasRegras();
  if (r.status === "estado_mudou") throw new TransicaoInvalida(r.regra, regra.verbo);
  return r.regra;
}

/**
 * Guarda a prova curta de uma regra aprovada: "liga" leva a "ligada", "reprova" a "reprovada_na_prova". Só se liga com
 * prova, e só quando a versão com a regra não perdeu nenhum par (a regra da banca cega).
 */
export async function gravarProva(id: string, prova: Prova): Promise<RegraMotor> {
  const a = exigir();
  const p = lido(provaSchema, prova, "Prova");
  if (p.resultado === "liga" && (!p.pares.length || p.pares.some((x) => x.vencedor === "sem"))) {
    throw new EntradaInvalida("Prova incoerente: só liga a regra que ganha ou empata em todos os pares, e com pelo menos um par.");
  }
  const atual = await a.obter(id);
  if (!atual) throw new RegraNaoEncontrada();
  if (atual.estado !== "aprovada") throw new TransicaoInvalida(atual, "gravar a prova de");
  const liga = p.resultado === "liga";
  const r = await a.mudar(id, ["aprovada"], { estado: liga ? "ligada" : "reprovada_na_prova", prova: p, ...(liga ? { ligada_em: agoraIso() } : {}) });
  if (r.status === "nao_achou") throw new RegraNaoEncontrada();
  limparCacheDasRegras();
  if (r.status === "estado_mudou") throw new TransicaoInvalida(r.regra, "gravar a prova de");
  return r.regra;
}
