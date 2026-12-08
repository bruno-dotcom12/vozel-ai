// Gravações de áudio do founder feitas no site: sobe para o bucket privado "founders", registra como "pendente" e
// responde; a transcrição (que começa junto com o upload), a checagem de qualidade, a resposta da entrevista e a
// memória terminam em segundo plano. A tela acompanha pelo status, sem ver o texto. Leitura pelo RLS com a sessão; escrita só pelas RPCs de
// service role da migração 202609280003, que revalidam o dono. O áudio nunca tem URL pública: para ouvir, link
// assinado de 2 minutos.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { PrivateHttpError } from "@/lib/auth/http";
import { responderEntrevista } from "@/lib/entrevista";
import {
  alimentarMemoria,
  emSegundoPlano,
  extracaoDisponivel,
  fonteIdDoTexto,
  listarMemoria,
  PERFIS_MEMORIA,
  type PerfilMemoria,
} from "@/lib/memoria";
import {
  ErroTranscricao,
  problemaDaTranscricao,
  termosDoTexto,
  transcrever,
  transcricaoDisponivel,
  type EntradaTranscricao,
  type ResultadoTranscricao,
} from "@/lib/transcricao";
import { carregarContexto } from "@/lib/workspace/contexto";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { listarPerfis } from "@/lib/workspace/perfis";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { comTarefa } from "@/lib/llm/medidor";

export const BUCKET_FOUNDERS = "founders";
export const FONTES_GRAVACAO = ["onboarding", "fala", "entrevista", "manual"] as const;
export type FonteGravacao = (typeof FONTES_GRAVACAO)[number];
export const STATUS_GRAVACAO = ["pendente", "transcrita", "erro"] as const;

/** Teto do arquivo: o corpo de uma função da Vercel para em 4,5 MB, e o formulário leva um pouco além do áudio. */
export const MAX_BYTES_AUDIO = 4 * 1024 * 1024;
/** Até 5 minutos por gravação. */
export const MAX_SEGUNDOS_AUDIO = 300;
/** Link para ouvir: curto de propósito. */
export const SEGUNDOS_LINK = 120;

/** Tipos que a tela pode mandar (com ou sem ";codecs=...") e o tipo base que a gente guarda. */
const TIPOS_ACEITOS: Record<string, FormatoAudio["mime"]> = {
  "audio/webm": "audio/webm",
  "video/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/mp4": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/aac": "audio/mp4",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
};

export interface FormatoAudio {
  mime: "audio/webm" | "audio/ogg" | "audio/mp4" | "audio/mpeg" | "audio/wav";
  ext: "webm" | "ogg" | "m4a" | "mp3" | "wav";
}

/** Tipo declarado pela tela, sem parâmetros. null quando não é um áudio aceito. */
export function tipoDeclarado(mime: string): FormatoAudio["mime"] | null {
  const base = mime.split(";")[0].trim().toLowerCase();
  return TIPOS_ACEITOS[base] ?? null;
}

/** Formato pelos primeiros bytes do arquivo, sem confiar no tipo que a tela disse. */
export function formatoDoAudio(b: Uint8Array): FormatoAudio | null {
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "audio/webm", ext: "webm" };
  if (ascii(0, 4) === "OggS") return { mime: "audio/ogg", ext: "ogg" };
  if (ascii(4, 4) === "ftyp") return { mime: "audio/mp4", ext: "m4a" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE") return { mime: "audio/wav", ext: "wav" };
  if (ascii(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return { mime: "audio/mpeg", ext: "mp3" };
  return null;
}

export interface Gravacao {
  id: string;
  fonte: FonteGravacao;
  perfil: PerfilMemoria | null;
  pergunta: string | null;
  transcricao: string | null;
  duracao_s: number | null;
  mime: string;
  bytes: number;
  modelo: string | null;
  status: (typeof STATUS_GRAVACAO)[number];
  erro: string | null;
  entrevista_id: string | null;
  criado_em: string;
}

export interface NovaGravacao {
  id: string;
  audio_path: string;
  mime: FormatoAudio["mime"];
  bytes: number;
  duracao_s: number | null;
  fonte: FonteGravacao;
  perfil: PerfilMemoria | null;
  pergunta: string | null;
  entrevista_id: string | null;
}

/** Em "erro" por qualidade, o texto fica guardado só para conferência: nunca volta para a tela. */
export type CamposTranscricao =
  | { status: "transcrita"; transcricao: string; modelo: string; duracao_s?: number }
  | { status: "erro"; erro: string; modelo?: string; transcricao?: string };

export interface FiltroGravacoes {
  fonte?: FonteGravacao;
  entrevista_id?: string;
  limite?: number;
}

/** O que a tela consulta enquanto espera: sem caminho do áudio e com o texto só quando deu certo. */
export interface SituacaoGravacao {
  id: string;
  status: (typeof STATUS_GRAVACAO)[number];
  /** Código curto ("vazia", "falhou", "qualidade:pouca_fala", "interrompida"...), nunca o texto. */
  erro: string | null;
  duracao_s: number | null;
  transcricao: string | null;
}

export interface GravacoesRepository {
  /** `sinal` corta o envio (prazo da primeira tentativa). Arquivo que já existe no caminho conta como enviado. */
  subir(scope: Scope, caminho: string, audio: Uint8Array, mime: string, sinal?: AbortSignal): Promise<void>;
  /** null quando o workspace não é do usuário; "entrevista_missing" quando a entrevista não é dele. */
  criar(scope: Scope, g: NovaGravacao): Promise<Gravacao | "entrevista_missing" | null>;
  atualizar(scope: Scope, id: string, campos: CamposTranscricao): Promise<Gravacao | null>;
  buscar(scope: Scope, id: string): Promise<Gravacao | null>;
  listar(scope: Scope, filtro: FiltroGravacoes): Promise<Gravacao[]>;
  caminho(scope: Scope, id: string): Promise<string | null>;
  linkAssinado(scope: Scope, caminho: string, segundos: number): Promise<string>;
}

export interface DependenciasGravacoes {
  transcrever: (entrada: EntradaTranscricao) => Promise<ResultadoTranscricao>;
  transcricaoDisponivel: () => boolean;
  vocabulario: (scope: Scope) => Promise<{ termos: string[]; empresa: string | null }>;
  /** Manda a transcrição para a memória. Roda já em segundo plano; só chamado quando a extração está disponível. */
  alimentar: (scope: Scope, entrada: { texto: string; fonte: "fala" | "entrevista"; fonte_id: string; perfil?: PerfilMemoria }) => Promise<unknown>;
  extracaoDisponivel: () => boolean;
  /** Registra a gravação como resposta da pergunta da entrevista, no servidor. */
  responderEntrevista: (scope: Scope, entrada: { entrevista_id: string; pergunta_id: string; gravacao_id: string }) => Promise<unknown>;
  /** Roda depois da resposta (after() do Next), mesmo que a pessoa feche a página. */
  segundoPlano: (nome: string, tarefa: () => Promise<unknown>) => void;
  /** Prazo da primeira tentativa de upload, em ms. Padrão: prazoDoUpload. */
  prazoUpload?: (bytes: number) => number;
  agora?: () => number;
}

export interface EntradaGravacao {
  audio: Uint8Array;
  mimeDeclarado: string;
  duracao_s: number | null;
  fonte: FonteGravacao;
  perfil?: PerfilMemoria;
  pergunta?: string;
  entrevista_id?: string;
  /** Pergunta da entrevista que esta gravação responde: a resposta é registrada quando a transcrição termina. */
  pergunta_id?: string;
  alimentar_memoria: boolean;
}

/** Texto que vai para a memória: com a pergunta junto, o extrator entende a resposta. */
export function textoParaMemoria(pergunta: string | null | undefined, resposta: string): string {
  const p = pergunta?.trim();
  return p ? `Pergunta: ${p}\nResposta do founder: ${resposta.trim()}` : resposta.trim();
}

/**
 * Prazo da primeira tentativa de upload: 15 s mais 1 s a cada 50 KB, até 45 s. Um áudio de 1 min (~450 KB) sobe em
 * 1 a 2 s numa conexão comum; passar disso é conexão travada, e a segunda tentativa vai sem prazo.
 */
export function prazoDoUpload(bytes: number): number {
  return Math.min(45_000, 15_000 + Math.round(bytes / 50));
}

/** Gravação que ficou "pendente" por mais que isso: o segundo plano morreu no meio (servidor reiniciou). */
const PENDENTE_MAXIMO_MS = 10 * 60_000;

// ---------- Tempos por etapa ----------

export const ETAPAS_GRAVACAO = ["corpo", "sessao", "limite", "upload", "criar", "resposta", "vocab", "transcricao", "atualizar", "entrevista", "memoria"] as const;
export type EtapaGravacao = (typeof ETAPAS_GRAVACAO)[number];

/**
 * Cronômetro de uma gravação, do começo da requisição ao fim do segundo plano, numa linha só de log:
 * "[gravacao] etapas corpo=12ms sessao=640ms ... total=5200ms kb=428 segundos=69 status=transcrita".
 * Só tempos, tamanho e código de status: nada do áudio, do texto nem de quem gravou.
 */
export function criarEtapas(agora: () => number = Date.now) {
  const inicio = agora();
  const tempos = new Map<EtapaGravacao, number>();
  const extras = new Map<string, string | number>();
  let escrita = false;
  const somar = (nome: EtapaGravacao, ms: number) => tempos.set(nome, (tempos.get(nome) ?? 0) + Math.max(0, Math.round(ms)));
  return {
    /** Mede a etapa (soma, se ela se repetir), inclusive quando dá erro. */
    async medir<T>(nome: EtapaGravacao, tarefa: () => Promise<T>): Promise<T> {
      const t = agora();
      try {
        return await tarefa();
      } finally {
        somar(nome, agora() - t);
      }
    },
    /** Marca o tempo desde o começo (ex.: quando a resposta saiu). */
    marcarDesdeInicio(nome: EtapaGravacao) {
      tempos.set(nome, Math.max(0, Math.round(agora() - inicio)));
    },
    extra(chave: string, valor: string | number) {
      extras.set(chave, valor);
    },
    linha(status: string): string {
      const partes = ETAPAS_GRAVACAO.filter((e) => tempos.has(e)).map((e) => `${e}=${tempos.get(e)}ms`);
      partes.push(`total=${Math.max(0, Math.round(agora() - inicio))}ms`);
      for (const [k, v] of extras) partes.push(`${k}=${v}`);
      partes.push(`status=${status}`);
      return `[gravacao] etapas ${partes.join(" ")}`;
    },
    /** Escreve a linha uma vez só (a primeira chamada vale). */
    registrar(status: string) {
      if (escrita) return;
      escrita = true;
      console.info(this.linha(status));
    },
  };
}
export type Etapas = ReturnType<typeof criarEtapas>;

type Transcrito = { ok: true; resultado: ResultadoTranscricao } | { ok: false; codigo: string };

export function createGravacoesService(repository: GravacoesRepository, deps: DependenciasGravacoes) {
  const agora = deps.agora ?? Date.now;

  /** Vocabulário da memória e transcrição. Nunca rejeita: erro vira código. */
  async function transcreverAudio(scope: Scope, audio: Uint8Array, formato: FormatoAudio, pergunta: string | null, etapas: Etapas): Promise<Transcrito> {
    try {
      const vocab = await etapas.medir("vocab", () => deps.vocabulario(scope).catch(() => ({ termos: [] as string[], empresa: null })));
      const contexto = [
        `Fala de um founder brasileiro${vocab.empresa ? ` da empresa ${vocab.empresa}` : ""}, em português.`,
        pergunta ? `Respondendo à pergunta: ${pergunta}` : "",
      ].filter(Boolean).join(" ");
      const resultado = await etapas.medir("transcricao", () => deps.transcrever({
        audio, mime: formato.mime, nomeArquivo: `audio.${formato.ext}`, vocabulario: vocab.termos, contexto, idioma: "pt",
      }));
      return { ok: true, resultado };
    } catch (e) {
      return { ok: false, codigo: e instanceof ErroTranscricao ? e.codigo : "falhou" };
    }
  }

  /** Upload com prazo na primeira tentativa; se ela travar ou falhar, mais uma, sem prazo. */
  async function subirComPrazo(scope: Scope, caminho: string, audio: Uint8Array, mime: string, etapas: Etapas): Promise<void> {
    const prazo = (deps.prazoUpload ?? prazoDoUpload)(audio.byteLength);
    const controle = new AbortController();
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const primeira = repository.subir(scope, caminho, audio, mime, controle.signal).then(() => "ok" as const);
    primeira.catch(() => {});
    const expirou = new Promise<"expirou">((resolve) => {
      relogio = setTimeout(() => {
        controle.abort();
        resolve("expirou");
      }, prazo);
    });
    let motivo = "falhou";
    try {
      if ((await Promise.race([primeira, expirou])) === "ok") return;
      motivo = "prazo";
    } catch {
      /* segunda tentativa abaixo */
    } finally {
      clearTimeout(relogio);
    }
    etapas.extra("upload_tentativas", 2);
    console.warn(`[gravacao] upload ${motivo === "prazo" ? `passou de ${prazo}ms` : "falhou"}; tentando de novo`);
    await repository.subir(scope, caminho, audio, mime);
  }

  /** Segundo plano: espera a transcrição, confere a qualidade, grava, responde a entrevista e alimenta a memória. */
  async function concluir(scope: Scope, g: Gravacao, entrada: EntradaGravacao, pendente: Promise<Transcrito>, etapas: Etapas): Promise<void> {
    let status = "erro:falhou";
    try {
      const t = await pendente;
      if (!t.ok) {
        status = `erro:${t.codigo}`;
        await etapas.medir("atualizar", () => repository.atualizar(scope, g.id, { status: "erro", erro: t.codigo }));
        return;
      }
      const { resultado } = t;
      const texto = resultado.texto.slice(0, 20_000);
      const segundos = resultado.segundos ?? g.duracao_s;
      if (segundos !== null) etapas.extra("segundos", Math.round(segundos * 10) / 10);
      const problema = problemaDaTranscricao(texto, segundos);
      if (problema) {
        const erro = problema === "vazia" ? "vazia" : `qualidade:${problema}`;
        status = `erro:${erro}`;
        await etapas.medir("atualizar", () => repository.atualizar(scope, g.id, {
          status: "erro", erro, modelo: resultado.modelo, ...(problema === "vazia" ? {} : { transcricao: texto }),
        }));
        return;
      }
      const salva = await etapas.medir("atualizar", () => repository.atualizar(scope, g.id, {
        status: "transcrita", transcricao: texto, modelo: resultado.modelo,
        ...(resultado.segundos !== null ? { duracao_s: Math.round(resultado.segundos * 10) / 10 } : {}),
      }));
      if (!salva) {
        status = "erro:missing";
        return;
      }
      status = "transcrita";

      if (entrada.fonte === "entrevista" && entrada.entrevista_id && entrada.pergunta_id) {
        const entrevista = { entrevista_id: entrada.entrevista_id, pergunta_id: entrada.pergunta_id, gravacao_id: g.id };
        await etapas.medir("entrevista", () => deps.responderEntrevista(scope, entrevista)).catch((e: unknown) => {
          console.error(`[gravacao] resposta da entrevista falhou ${e instanceof Error ? e.name : "erro"}`);
        });
      }
      if (entrada.alimentar_memoria && deps.extracaoDisponivel()) {
        const fonte = entrada.fonte === "entrevista" ? "entrevista" : "fala";
        await etapas.medir("memoria", () => deps.alimentar(scope, {
          texto: textoParaMemoria(g.pergunta, texto), fonte,
          fonte_id: fonteIdDoTexto(fonte, `gravacao:${g.id}`, texto), ...(entrada.perfil ? { perfil: entrada.perfil } : {}),
        })).catch((e: unknown) => {
          console.error(`[gravacao] memoria falhou ${e instanceof Error ? e.name : "erro"}`);
        });
      }
    } catch (e) {
      console.error(`[gravacao] segundo plano falhou ${e instanceof Error ? e.name : "erro"}`);
      if (status !== "transcrita") await repository.atualizar(scope, g.id, { status: "erro", erro: "falhou" }).catch(() => null);
    } finally {
      etapas.registrar(status);
    }
  }

  return {
    /**
     * Valida, sobe o áudio e registra a gravação como "pendente"; aí responde. A transcrição começa junto com o
     * upload e termina em segundo plano (after), com a checagem de qualidade, a resposta da entrevista e a
     * memória: se a pessoa fechar a página, nada se perde. Erros de validação saem antes de qualquer custo.
     */
    async registrar(scope: Scope, entrada: EntradaGravacao, antesDeGastar?: () => Promise<void>, etapas: Etapas = criarEtapas(agora)): Promise<{ id: string; status: "pendente"; duracao_s: number | null }> {
      validScope(scope);
      if (!entrada.audio.byteLength) throw new WorkspaceError(400, "audio_vazio", "O áudio chegou vazio. Grave de novo.");
      if (entrada.audio.byteLength > MAX_BYTES_AUDIO)
        throw new WorkspaceError(413, "audio_grande", "O áudio passou de 4 MB. Grave um trecho mais curto.");
      if (!tipoDeclarado(entrada.mimeDeclarado)) throw new WorkspaceError(415, "audio_invalido", "Formato de áudio não aceito.");
      const formato = formatoDoAudio(entrada.audio);
      if (!formato) throw new WorkspaceError(415, "audio_invalido", "Formato de áudio não aceito.");
      if (entrada.duracao_s !== null && entrada.duracao_s > MAX_SEGUNDOS_AUDIO)
        throw new WorkspaceError(413, "audio_longo", "A gravação passou de 5 minutos. Grave um trecho mais curto.");
      if (!deps.transcricaoDisponivel())
        throw new WorkspaceError(503, "transcricao_indisponivel", "A transcrição de áudio não está ligada agora. Escreva a resposta.");
      etapas.extra("kb", Math.round(entrada.audio.byteLength / 1024));
      if (entrada.duracao_s !== null) etapas.extra("segundos", entrada.duracao_s);

      let criada: Gravacao;
      try {
        await etapas.medir("limite", async () => { await antesDeGastar?.(); });
        const id = randomUUID();
        const caminho = `${scope.workspaceId}/raw/${id}.${formato.ext}`;
        const pergunta = entrada.pergunta?.trim() || null;
        // A transcrição não depende do arquivo guardado: começa já, em paralelo com o upload.
        const pendente = transcreverAudio(scope, entrada.audio, formato, pergunta, etapas);
        await etapas.medir("upload", () => subirComPrazo(scope, caminho, entrada.audio, formato.mime, etapas));
        const r = await etapas.medir("criar", () => repository.criar(scope, {
          id, audio_path: caminho, mime: formato.mime, bytes: entrada.audio.byteLength,
          duracao_s: entrada.duracao_s === null ? null : Math.round(entrada.duracao_s * 10) / 10,
          fonte: entrada.fonte, perfil: entrada.perfil ?? null, pergunta, entrevista_id: entrada.entrevista_id ?? null,
        }));
        if (r === "entrevista_missing") throw new WorkspaceError(404, "not_found", "Entrevista não encontrada.");
        if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
        criada = r;
        etapas.marcarDesdeInicio("resposta");
        deps.segundoPlano("gravacao", () => concluir(scope, r, entrada, pendente, etapas));
      } catch (e) {
        etapas.registrar(`recusada:${e instanceof PrivateHttpError ? e.code : "erro"}`);
        throw e;
      }
      return { id: criada.id, status: "pendente", duracao_s: criada.duracao_s };
    },

    /** Situação de uma gravação do dono, para a tela acompanhar. O texto só vem quando a transcrição deu certo. */
    async situacao(scope: Scope, id: string): Promise<SituacaoGravacao> {
      validScope(scope);
      const g = z.uuid().safeParse(id).success ? await repository.buscar(scope, id) : null;
      if (!g) throw new WorkspaceError(404, "not_found", "Gravação não encontrada.");
      const parada = g.status === "pendente" && agora() - Date.parse(g.criado_em) > PENDENTE_MAXIMO_MS;
      return {
        id: g.id,
        status: parada ? "erro" : g.status,
        erro: parada ? "interrompida" : g.status === "erro" ? g.erro ?? "falhou" : null,
        duracao_s: g.duracao_s,
        transcricao: g.status === "transcrita" ? g.transcricao : null,
      };
    },

    async listar(scope: Scope, filtro: FiltroGravacoes = {}): Promise<Gravacao[]> {
      validScope(scope);
      // Texto de gravação recusada pela checagem de qualidade fica só no banco.
      return (await repository.listar(scope, filtro)).map((g) => (g.status === "transcrita" ? g : { ...g, transcricao: null }));
    },

    /** Link assinado de 2 minutos para ouvir uma gravação do dono. */
    async linkParaOuvir(scope: Scope, id: string): Promise<{ url: string; expira_em: string }> {
      validScope(scope);
      const caminho = z.uuid().safeParse(id).success ? await repository.caminho(scope, id) : null;
      if (!caminho || !caminho.startsWith(`${scope.workspaceId}/raw/`)) throw new WorkspaceError(404, "not_found", "Gravação não encontrada.");
      const url = await repository.linkAssinado(scope, caminho, SEGUNDOS_LINK);
      return { url, expira_em: new Date(Date.now() + SEGUNDOS_LINK * 1000).toISOString() };
    },
  };
}

// ---------- Vocabulário da conta ----------

/** Nomes da empresa e do founder, pilares, e termos pouco comuns da memória. Qualquer falha vira lista vazia. */
export async function vocabularioDaConta(scope: Scope): Promise<{ termos: string[]; empresa: string | null }> {
  const [itens, perfis, contexto] = await Promise.all([
    listarMemoria(scope, { ativo: true, limite: 150 }).catch(() => []),
    listarPerfis(scope).catch(() => []),
    carregarContexto(scope).catch(() => null),
  ]);
  const dados = contexto?.dados ?? null;
  const empresa = dados?.contexto_empresa?.empresa?.trim() || perfis.find((p) => p.tipo === "empresa")?.perfil.nome?.trim() || null;
  const nomes = [
    empresa,
    dados?.founder?.nome,
    ...perfis.flatMap((p) => [p.perfil.nome, ...(p.perfil.pilares ?? [])]),
    dados?.contexto_empresa?.entendimento?.segmento,
  ].filter((x): x is string => typeof x === "string" && !!x.trim());
  return { termos: termosDoTexto(itens.map((i) => i.texto), nomes), empresa };
}

// ---------- Repositório Supabase ----------

const COLUNAS = "id, workspace_id, fonte, perfil, pergunta, transcricao, duracao_s, mime, bytes, modelo, status, erro, entrevista_id, criado_em";
const linhaSchema = z.object({
  id: z.uuid(),
  workspace_id: z.uuid(),
  fonte: z.enum(FONTES_GRAVACAO),
  perfil: z.enum(PERFIS_MEMORIA).nullable(),
  pergunta: z.string().nullable(),
  transcricao: z.string().nullable(),
  duracao_s: z.coerce.number().nullable(),
  mime: z.string(),
  bytes: z.number().int(),
  modelo: z.string().nullable(),
  status: z.enum(STATUS_GRAVACAO),
  erro: z.string().nullable(),
  entrevista_id: z.uuid().nullable(),
  criado_em: z.string(),
});

export function gravacaoDaLinha(data: unknown, scope: Scope): Gravacao {
  const r = linhaSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId) unavailable();
  const { workspace_id: _ws, ...g } = r.data;
  void _ws;
  return g;
}

export const supabaseGravacoesRepository: GravacoesRepository = {
  async subir(scope, caminho, audio, mime, sinal) {
    const client = await serviceFor(scope, { sinal });
    const { error } = await client.storage.from(BUCKET_FOUNDERS).upload(caminho, audio, { contentType: mime, upsert: false, cacheControl: "3600" });
    // O caminho leva um id novo: se já existe, foi a tentativa anterior que chegou (a resposta é que se perdeu).
    const e = error as { status?: unknown; statusCode?: unknown; message?: unknown } | null;
    if (e && (e.status === 409 || e.statusCode === "409" || /already exists/i.test(String(e.message)))) return;
    if (error) throw new PrivateHttpError(503, "dependency_unavailable", "Não deu para guardar o áudio agora. Tente de novo.");
  },
  async criar(scope, g) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("criar_gravacao", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_gravacao: g });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; gravacao?: unknown };
    if (r.status === "missing") return null;
    if (r.status === "entrevista_missing") return "entrevista_missing";
    if (r.status !== "ok") unavailable();
    return gravacaoDaLinha(r.gravacao, scope);
  },
  async atualizar(scope, id, campos) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("atualizar_gravacao", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_gravacao_id: id, p_campos: campos });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; gravacao?: unknown };
    if (r.status === "missing") return null;
    if (r.status !== "ok") unavailable();
    return gravacaoDaLinha(r.gravacao, scope);
  },
  async buscar(scope, id) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("gravacoes").select(COLUNAS).eq("id", id).eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    return data ? gravacaoDaLinha(data, scope) : null;
  },
  async listar(scope, filtro) {
    const client = await clientFor(scope);
    let q = client.from("gravacoes").select(COLUNAS).eq("workspace_id", scope.workspaceId);
    if (filtro.fonte) q = q.eq("fonte", filtro.fonte);
    if (filtro.entrevista_id) q = q.eq("entrevista_id", filtro.entrevista_id);
    const { data, error } = await q.order("criado_em", { ascending: false }).limit(Math.min(100, Math.max(1, filtro.limite ?? 30)));
    if (error || !Array.isArray(data)) unavailable();
    return data.map((l) => gravacaoDaLinha(l, scope));
  },
  async caminho(scope, id) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("gravacoes").select("audio_path, workspace_id").eq("id", id).eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    const l = data as { audio_path?: unknown; workspace_id?: unknown } | null;
    return l && l.workspace_id === scope.workspaceId && typeof l.audio_path === "string" ? l.audio_path : null;
  },
  async linkAssinado(scope, caminho, segundos) {
    const client = await serviceFor(scope);
    const { data, error } = await client.storage.from(BUCKET_FOUNDERS).createSignedUrl(caminho, segundos);
    if (error || !data?.signedUrl) unavailable();
    return data.signedUrl;
  },
};

const service = createGravacoesService(supabaseGravacoesRepository, {
  // A transcrição soma em "transcricao" no livro, não em "memoria" (a rota é de gravações).
  transcrever: (entrada) => comTarefa("transcricao", () => transcrever(entrada)),
  transcricaoDisponivel: () => transcricaoDisponivel(),
  vocabulario: (scope) => vocabularioDaConta(scope),
  alimentar: (scope, entrada) => alimentarMemoria(scope, entrada),
  extracaoDisponivel: () => extracaoDisponivel(),
  responderEntrevista: (scope, e) => responderEntrevista(scope, { ...e, tipo: "gravacao" }),
  segundoPlano: (nome, tarefa) => emSegundoPlano(nome, tarefa),
});

export const registrarGravacao = service.registrar.bind(service);
export const listarGravacoes = service.listar.bind(service);
export const situacaoDaGravacao = service.situacao.bind(service);
export const linkParaOuvirGravacao = service.linkParaOuvir.bind(service);
