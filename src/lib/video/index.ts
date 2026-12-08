// Vídeos que o founder envia da galeria (Rodada 7): envio em partes direto para o R2, transcrição com tempo por
// palavra e edição automática em segundo plano, e a edição que a tela revisa. Contrato em ./contrato.ts; tabela
// conta_videos (migração 202610010060). Leitura pelo RLS com a sessão; escrita só pelas RPCs de service role, que
// revalidam o dono. O arquivo nunca passa pela Vercel nem pelo Supabase: a tela recebe links assinados do R2.
import { pontuarSeFaltar } from "./pontuar";
import { estornarCreditos } from "@/lib/creditos";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import type { Scope } from "@/lib/assinatura/contrato";
import { provedorConfigurado } from "@/lib/llm";
import { comTarefa, medirCusto } from "@/lib/llm/medidor";
import { emSegundoPlano } from "@/lib/memoria";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { abrirPauta } from "@/lib/pautas";
import { problemaDaTranscricao } from "@/lib/transcricao";
import { carregarContexto } from "@/lib/workspace/contexto";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { listarPerfis } from "@/lib/workspace/perfis";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { comoServidor } from "@/lib/workspace/servidor";

import {
  duracaoFinalMs,
  DURACAO_ALVO_PADRAO_S,
  edicaoVideoSchema,
  ESTADOS_VIDEO,
  MAX_BYTES_CLIPE,
  MAX_CLIPES,
  MAX_DURACAO_CLIPE_S,
  RENDER,
  SEGUNDOS_LINK_ENVIO,
  SEGUNDOS_LINK_LEITURA,
  TAMANHO_PARTE,
  transcricaoSchema,
  type EdicaoResposta,
  type EdicaoVideo,
  type EnvioPartes,
  type EnvioPedido,
  type EnvioResposta,
  type EstadoVideo,
  type RenderPedido,
  type TipoVideo,
  type Transcricao,
  type VideoDetalhe,
  type VideoEnvio,
} from "./contrato";
import { entradaDoEstilo } from "./musicas-apps";
import { faixaPorId } from "./musica-escolha";
import { ajustePedidoSchema, aplicarOperacoes, resumoDasRecusas, type AjustePedido, type AjusteResposta, type InterpretacaoDoAjuste } from "./ajuste";
import { candidatosDaCapa, escolherQuadroDaCapa, quadroPadrao, type QuadroCandidato } from "./capa";
import { medirRostoNaCapa } from "./capa-rosto";
import type { RostoNaCapa } from "./estilos-legenda";
import { edicaoAutomatica } from "./edicao-auto";
import { montarKitMarcaVideo } from "./kit-marca";
import { kitMarcaLigado } from "./kit-marca-integracao";
import type { BrandProfile } from "@/lib/types";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";
import { pedidoComEscolha, pedirAjuste } from "./ajuste-ia";
import { aplicarGanchoPelaIa } from "./gancho-ia";
import { supabaseConversaRepository } from "@/lib/entrevista/conversa";
import { r2, type ClienteR2 } from "./r2";
import type { RetornoMidia } from "./tarefa-midia";
import {
  AMOSTRA_INDISPONIVEL,
  chaveAudio,
  chaveQuadro,
  configuracaoVps,
  ErroProvedorMidia,
  lerTicket,
  provedorLocal,
  QUADROS_POR_VIDEO,
  provedorVps,
  segredoDoTicket,
  fonteDoVideo,
  tarefaDeAmostra,
  tarefaDeAudio,
  tarefaDeRender,
  type ProvedorMidia,
  type RecursosMidia,
} from "./tarefas";
import { chaveRostos, rostosDoRetorno, rostosPendentes, tarefaDoRosto } from "./rosto-guardado";
import { transcreverAudioVideo, transcricaoVideoDisponivel } from "./transcricao";
import { carregarDnas } from "@/lib/radar/dna-banco";
import type { DnaVisual, VideoLido } from "@/lib/radar/dna-contrato";

export * from "./contrato";

/** Linha do banco: o que a tela vê mais o que só o servidor usa. */
export interface VideoGuardado extends VideoEnvio {
  tipo: TipoVideo;
  upload_id: string | null;
  transcricao: Transcricao | null;
  edicao: EdicaoVideo | null;
  edicao_versao: number;
  mp4_key: string | null;
  custos: Record<string, unknown>;
}

export type CamposVideo = Partial<Pick<VideoGuardado, "erro" | "transcricao" | "duracao_s" | "largura" | "altura" | "mp4_key" | "upload_id">> & {
  estado: EstadoVideo;
  custos?: Record<string, unknown>;
};

export interface VideoRepository {
  criar(scope: Scope, dados: Record<string, unknown>): Promise<VideoGuardado | "limite" | null>;
  buscar(scope: Scope, id: string): Promise<VideoGuardado | null>;
  listar(scope: Scope, limite: number): Promise<VideoGuardado[]>;
  /** `de`: só muda se o estado atual for um desses. */
  atualizar(scope: Scope, id: string, campos: CamposVideo, de: EstadoVideo[] | null): Promise<VideoGuardado | "conflito" | null>;
  salvarEdicao(scope: Scope, id: string, edicao: EdicaoVideo, versaoEsperada: number): Promise<VideoGuardado | "conflito" | null>;
  apagar(scope: Scope, id: string): Promise<{ r2_key: string; upload_id: string | null; mp4_key: string | null } | null>;
}

/** O que a edição automática recebe além da transcrição. */
export interface ContextoEdicao {
  /** `titulo` vira o texto da capa (capa P2, decisão do Bruno 01/10). */
  roteiro: { gancho: string; gancho_tela?: string; titulo?: string; cenas: { fala: string }[] } | null;
  /** Rodada 14B: o Reels viral que originou o roteiro (leitura do vídeo e DNA): escolhe o estilo de edição. */
  viral?: { id: string; video: VideoLido | null; dna: DnaVisual | null } | null;
  marca: { cor: string; fonte: string };
  /** A fonte de título própria da marca (manda sobre a letra do viral no gancho); null quando a marca não tem. */
  fonte_marca?: string | null;
  termos: string[];
  /** Nicho da conta (para o gancho pelos Reels do nicho); null sem contexto ou "outro". */
  nicho: string | null;
  /** Só com VIDEO_KIT_MARCA=1: o que o kit de marca lê (perfil da marca e contexto confirmado); a fala entra depois da transcrição. */
  kit_entrada?: { brand: BrandProfile | null; contexto: ContextoConfirmado | null } | null;
}

export interface DependenciasVideo {
  r2: () => ClienteR2 | null;
  transcricaoDisponivel: () => boolean;
  /** Quem executa o ffmpeg (tirar o áudio, gerar o vídeo): local ou o VPS. Recebe o concluir do serviço. */
  midia: (concluir: (r: RetornoMidia) => Promise<void>) => ProvedorMidia;
  /** MP3 mono (lido do R2) -> transcrição com tempo por palavra. */
  transcrever: (mp3: Uint8Array, op: { duracao_s: number; termos: string[] }) => Promise<{ transcricao: Transcricao; custos: Record<string, unknown> }>;
  /** Lê um arquivo pequeno do R2 (o MP3 da transcrição). */
  baixar: (url: string) => Promise<Uint8Array>;
  /**
   * Gancho na tela escolhido pela IA (trecho literal da fala) com os padrões do nicho (Lente, gancho-ia.ts), só sem
   * roteiro. Nunca lança: na dúvida devolve a edição como veio. GANCHO_IA_VIDEO=1 liga.
   */
  gancho: (edicao: EdicaoVideo, t: Transcricao, op: { nicho: string | null; temRoteiro: boolean }) => Promise<{ edicao: EdicaoVideo; custos: Record<string, unknown> | null }>;
  /** Escolhe o quadro da capa (rosto de frente) entre os candidatos, na ordem. indice null: nenhum serve. */
  escolherCapa: (quadros: { ms: number; url: string }[]) => Promise<{ indice: number | null; motivo: string; usd: number; ms: number; marca_dagua?: string | null }>;
  /** Onde está o rosto no quadro (capa P2 da Lente: o título não cobre os olhos). Ausente: posição padrão. */
  medirRosto?: (url: string) => Promise<RostoNaCapa | null>;
  contexto: (scope: Scope, video: VideoGuardado) => Promise<ContextoEdicao>;
  /**
   * R22: a trilha própria do vídeo (a faixa escolhida pela energia, o link de leitura do MP3 no R2 e o ganho em dB), ou null.
   * Ausente ou null: o MP4 sai sem trilha. Nunca lança para o render: erro vira sem trilha.
   */
  trilha?: (op: { semente: string; energia: "baixa" | "media" | "alta"; /** Banca 14: o id da faixa que o founder escolheu na edição (musica-faixas.json = catalogo/sons/manifesto.json); ausente: a escolha automática de sempre. */ faixa?: string }) => Promise<{ url: string; volume_db: number } | null>;
  /** Créditos do piloto (Rodada 11): o preparo que falha devolve o débito do vídeo (referência video:<id>). */
  estornarCreditos?: (scope: Scope, referencia: string, motivo: string) => Promise<unknown>;
  editar: typeof edicaoAutomatica;
  /** Retorno do VPS: segredo do ticket, URL de volta, dono do workspace e execução como servidor (sem sessão). */
  segredoTicket: () => string;
  retorno: () => string;
  dono: (workspaceId: string) => Promise<string | null>;
  comoServidor: <T>(scope: Scope, fn: () => Promise<T>) => Promise<T>;
  /** Etapa em andamento há mais que isto conta como presa (a fila do VPS pede mais folga que o modo local). */
  presoMs: () => number;
  /**
   * "Pedir ajuste": o cérebro (Lente, ajuste-ia.ts) traduz o pedido em operações, com a transcrição e a edição atual.
   * Ausente (sem IA): o pedido responde 501.
   */
  interpretar?: (op: { pedido: string; edicao: EdicaoVideo; transcricao: Transcricao; duracao_ms: number }) => Promise<InterpretacaoDoAjuste>;
  /** Gravação do pedido por voz: o texto quando transcrita; "pendente" enquanto transcreve. */
  gravacao?: (scope: Scope, id: string) => Promise<{ status: "transcrita"; texto: string } | { status: "pendente" | "erro" } | null>;
  esperar?: (ms: number) => Promise<void>;
  agora: () => Date;
}

const EXTENSAO: Record<TipoVideo, string> = {
  "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v", "video/webm": "webm", "video/3gpp": "3gp",
};
/** Quantas linhas a listagem lê: a galeria mostra 50 vídeos e os clipes (até 8) ficam fora dessa conta. */
const LIMITE_LISTA = 100;
export const MARCA_PADRAO = { cor: "#FFD400", fonte: "Inter" } as const;

export const chaveOriginal = (workspaceId: string, id: string, tipo: TipoVideo) => `videos/${workspaceId}/${id}/original.${EXTENSAO[tipo]}`;
export const chaveFinal = (workspaceId: string, id: string) => `videos/${workspaceId}/${id}/final.mp4`;
export const chaveCapa = (workspaceId: string, id: string) => `videos/${workspaceId}/${id}/capa.jpg`;
/** Amostra de 10 s (Rodada 14B): os primeiros segundos editados, para aprovar antes do vídeo inteiro. */
export const chaveAmostra = (workspaceId: string, id: string) => `videos/${workspaceId}/${id}/amostra.mp4`;
/** Etapa em andamento há mais que isto (a função caiu no meio): a tela vê "erro" e pode tentar de novo. */
export const PRESO_MS = 6 * 60_000;
/** Com o VPS, a tarefa pode esperar na fila dele. */
export const PRESO_VPS_MS = 20 * 60_000;
/** Quanto a capa espera os quadros da segunda fase do áudio antes de sair a padrão. */
export const ESPERA_QUADROS_MS = 90_000;

const EM_ANDAMENTO: EstadoVideo[] = ["transcrevendo", "editando", "renderizando"];
export const preso = (v: Pick<VideoGuardado, "estado" | "atualizado_em">, agora: Date, limiteMs = PRESO_MS) =>
  EM_ANDAMENTO.includes(v.estado) && agora.getTime() - new Date(v.atualizado_em).getTime() > limiteMs;
/** Nome do MP4 baixado: o do arquivo enviado, sem extensão, com "-vozel". */
export const nomeDoMp4 = (nome: string) => `${nome.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 80) || "video"}-vozel.mp4`;
export const totalDePartes = (bytes: number) => Math.max(1, Math.ceil(bytes / TAMANHO_PARTE));

/** O que a tela vê (sem upload_id, transcrição, edição, chaves e custos). Etapa presa aparece como erro. */
export function videoParaTela(v: VideoGuardado, agora: Date = new Date(), limiteMs = PRESO_MS): VideoEnvio {
  const parado = preso(v, agora, limiteMs);
  return {
    id: v.id, conta_id: v.conta_id, r2_key: v.r2_key, nome: v.nome, bytes: v.bytes, duracao_s: v.duracao_s,
    largura: v.largura, altura: v.altura, estado: parado ? "erro" : v.estado,
    erro: parado ? "Demorou mais que o esperado. Tente de novo." : v.erro ?? null, roteiro_id: v.roteiro_id ?? null,
    post_id: v.post_id ?? null, mp4_versao: v.mp4_key ? versaoDoMp4(v) : null, ...(ehClipe(v) ? { finalidade: "clipe" as const } : {}),
    criado_em: v.criado_em, atualizado_em: v.atualizado_em,
  };
}

/** O founder recusou a nossa trilha ("Prefiro pôr a música no Instagram ou no TikTok"): o MP4 sai sem música. */
export const semTrilha = (v: Pick<VideoGuardado, "custos"> & { edicao?: Pick<NonNullable<VideoGuardado["edicao"]>, "musica"> | null }) => (v.custos.musica as { sem_trilha?: unknown } | undefined)?.sem_trilha === true || v.edicao?.musica?.ativa === false;

/** Clima e energia do vídeo (do estilo de edição e do ritmo) para casar as músicas dos apps, e a escolha de trilha. */
export function musicaDoVideo(v: Pick<VideoGuardado, "custos" | "edicao">): NonNullable<VideoDetalhe["musica"]> {
  const e = v.edicao?.estilo_edicao;
  return { entrada: e ? entradaDoEstilo(e.id, e.ritmo) : {}, sem_trilha: semTrilha(v) };
}

/** Vídeo curto do negócio enviado para apoiar outros vídeos (R22): marcado em custos.finalidade, sem coluna nova. */
export const ehClipe = (v: Pick<VideoGuardado, "custos">) => v.custos.finalidade === "clipe";

/** Clipe do founder como imagem de apoio do B-roll: link de leitura do original no R2 (a primeira fonte, antes do banco). */
export interface ClipeParaBroll {
  id: string;
  nome: string;
  url: string;
  duracao_s: number | null;
  largura: number | null;
  altura: number | null;
}

/** A edicao.versao que o MP4 atual renderizou (custos.render.versao), ou null. */
export function versaoDoMp4(v: Pick<VideoGuardado, "custos">): number | null {
  const n = (v.custos.render as { versao?: unknown } | undefined)?.versao;
  return typeof n === "number" ? n : null;
}

/** Aviso de duração para a tela: passou do alvo (com 10% de folga) ou do teto do Reels. */
export function avisoDeDuracao(finalMs: number, alvoS: number): string | null {
  const s = Math.round(finalMs / 1000);
  if (s > RENDER.max_duracao_s) return `O vídeo ficou com ${s} s; o Reels pronto vai até ${RENDER.max_duracao_s} s. Corte mais um pouco.`;
  if (s > alvoS * 1.1) return `O vídeo ficou com ${s} s; o alvo é ${alvoS} s.`;
  return null;
}

/**
 * Confere a edição que a tela mandou contra a transcrição e o vídeo: trechos em ordem, sem sobrepor e dentro do
 * vídeo; correções apontando para palavras que existem; capa dentro do vídeo. Devolve a mensagem do primeiro problema.
 */
export function problemaDaEdicao(e: EdicaoVideo, t: Transcricao, duracaoMs: number | null): string | null {
  const fim = duracaoMs ?? Math.max(0, ...t.palavras.map((p) => p.fim_ms));
  let anterior = -1;
  for (const tr of e.trechos) {
    if (tr.ini_ms < anterior) return "Os trechos precisam vir em ordem, sem sobrepor.";
    if (fim > 0 && tr.ini_ms >= fim + 500) return "Há um trecho depois do fim do vídeo.";
    anterior = tr.fim_ms;
  }
  if (e.legenda.correcoes.some((c) => c.indice >= t.palavras.length)) return "Há correção de uma palavra que não existe.";
  if (fim > 0 && e.capa.quadro_ms > fim) return "A capa precisa ser um quadro do vídeo.";
  if (duracaoFinalMs(e) <= 0) return "O vídeo ficou sem nenhum trecho.";
  return null;
}

function naoEncontrado(): never { throw new WorkspaceError(404, "not_found", "Vídeo não encontrado."); }
function semR2(): never { throw new WorkspaceError(501, "video_indisponivel", "O envio de vídeo ainda não está disponível."); }

export function createVideoService(repository: VideoRepository, deps: DependenciasVideo) {
  /** Qualquer registro da conta, clipe inclusive (envio, pronto e apagar). */
  async function buscarQualquer(scope: Scope, id: string): Promise<VideoGuardado> {
    validScope(scope);
    if (!z.uuid().safeParse(id).success) naoEncontrado();
    return (await repository.buscar(scope, id)) ?? naoEncontrado();
  }
  /** O vídeo principal: clipe do negócio não se edita, renderiza nem baixa (404). */
  async function buscar(scope: Scope, id: string): Promise<VideoGuardado> {
    const v = await buscarQualquer(scope, id);
    if (ehClipe(v)) naoEncontrado();
    return v;
  }

  /** O navegador terminou as partes do clipe: junta no R2 e pronto. Sem transcrição, edição nem tarefa no VPS. */
  async function concluirClipe(scope: Scope, v: VideoGuardado, cliente: ClienteR2): Promise<VideoGuardado> {
    if (v.estado !== "enviando") return v;
    const feitas = await cliente.listarPartes(v.r2_key, v.upload_id!);
    const bytes = feitas.reduce((soma, p) => soma + p.bytes, 0);
    if (feitas.length < totalDePartes(v.bytes) || bytes !== v.bytes) {
      throw new WorkspaceError(409, "faltam_partes", "O envio ainda não terminou. Continue de onde parou.");
    }
    await cliente.concluirEnvio(v.r2_key, v.upload_id!, feitas);
    const r = await repository.atualizar(scope, v.id, { estado: "pronto", upload_id: null }, ["enviando"]);
    if (r === null) naoEncontrado();
    return r === "conflito" ? await buscarQualquer(scope, v.id) : r;
  }

  function partes(cliente: ClienteR2, v: VideoGuardado, enviadas: number[]): EnvioPartes {
    const total = totalDePartes(v.bytes);
    const feitas = new Set(enviadas);
    const faltam = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !feitas.has(n));
    return {
      upload_id: v.upload_id!,
      tamanho_parte: TAMANHO_PARTE,
      total_partes: total,
      partes: faltam.map((numero) => ({ numero, url: cliente.linkParte(v.r2_key, v.upload_id!, numero, SEGUNDOS_LINK_ENVIO) })),
      enviadas: [...feitas].sort((a, b) => a - b),
      expira_em: new Date(deps.agora().getTime() + SEGUNDOS_LINK_ENVIO * 1000).toISOString(),
    };
  }

  async function falhar(scope: Scope, id: string, mensagem: string) {
    await repository.atualizar(scope, id, { estado: "erro", erro: mensagem }, null).catch(() => null);
    await deps.estornarCreditos?.(scope, `video:${id}`, `preparo falhou: ${mensagem}`).catch(() => null);
  }

  const tela = (v: VideoGuardado) => videoParaTela(v, deps.agora(), deps.presoMs());

  /** Texto do pedido por voz, esperando a transcrição que começou no envio da gravação (até 12 s). */
  async function textoDaGravacao(scope: Scope, gravacaoId: string): Promise<string> {
    if (!deps.gravacao) throw new WorkspaceError(501, "ajuste_indisponivel", "Pedir ajuste por voz ainda não está disponível.");
    const fim = deps.agora().getTime() + 12_000;
    for (;;) {
      const g = await deps.gravacao(scope, gravacaoId);
      if (!g) throw new WorkspaceError(404, "not_found", "Gravação não encontrada.");
      if (g.status === "transcrita") return g.texto;
      if (g.status === "erro") throw new WorkspaceError(422, "gravacao_erro", "Não conseguimos entender o áudio. Grave de novo ou escreva o pedido.");
      if (deps.agora().getTime() >= fim) throw new WorkspaceError(409, "gravacao_pendente", "O áudio ainda está sendo transcrito. Tente de novo em instantes.");
      await (deps.esperar ?? ((x: number) => new Promise((ok) => setTimeout(ok, x))))(400);
    }
  }
  const estaPreso = (v: VideoGuardado) => preso(v, deps.agora(), deps.presoMs());
  const retorno = () => deps.retorno();

  /** A tarefa que o vídeo espera agora (a última despachada). Retorno de outra tarefa é ignorado. */
  const tarefaAtual = (v: VideoGuardado) => (v.custos.tarefa as { id?: string; tipo?: string; versao?: number } | undefined) ?? null;
  const amostraAtual = (v: VideoGuardado) => (v.custos.amostra as { id?: string; versao?: number; em?: string; pronta?: boolean; erro?: string | null } | undefined) ?? null;

  /**
   * Começa o render da edição atual (-> "renderizando"). Devolve null quando não dá (sem R2, sem edição, longo demais,
   * outro pedido começou antes): quem chama decide se é erro (o botão) ou se o vídeo fica em "pronto" (o automático).
   */
  /**
   * O rosto do quadro da capa, antes do render, quando o founder trocou o quadro (capa.rosto é de outro): mede no JPEG
   * do candidato (guardado em custos.rostos por quadro, para não medir de novo) e vai só na tarefa.
   */
  async function comRostoDaCapa(scope: Scope, v: VideoGuardado): Promise<VideoGuardado> {
    const e = v.edicao;
    const cliente = deps.r2();
    if (!e || !cliente || !deps.medirRosto || e.capa.rosto?.quadro_ms === e.capa.quadro_ms) return v;
    const guardados = (v.custos.rostos as Record<string, RostoNaCapa | null> | undefined) ?? {};
    let rosto = guardados[String(e.capa.quadro_ms)];
    if (rosto === undefined) {
      const q = ((v.custos.capa as { quadros?: QuadroCandidato[] } | undefined)?.quadros ?? []).find((x) => x.ms === e.capa.quadro_ms);
      if (!q) return v;
      rosto = await deps.medirRosto(cliente.linkLeitura(chaveQuadro(v.conta_id, v.id, q.i), 600)).catch(() => null);
      await repository.atualizar(scope, v.id, { estado: v.estado, custos: { rostos: { ...guardados, [String(e.capa.quadro_ms)]: rosto } } }, [v.estado]).catch(() => null);
    }
    return rosto ? { ...v, edicao: { ...e, capa: { ...e.capa, rosto: { quadro_ms: e.capa.quadro_ms, ...rosto } } } } : v;
  }

  /**
   * O que quem executa sabe fazer (Rodada 14B: zoom, amostra, letras novas). VPS antigo não declara: o render sai sem
   * zoom e com uma letra parecida, e a amostra não é pedida. Sem a função (testes, modo local): tudo.
   */
  async function recursosDaMidia() {
    const p = deps.midia(async (r) => { await concluirRetorno(r); });
    return p.recursos ? p.recursos().catch(() => undefined) : undefined;
  }

  /** A trilha do render/amostra: só com a dependência ligada, o servidor declarando "musica" e o founder sem ter recusado a nossa trilha. */
  async function trilhaDoVideo(v: VideoGuardado, recursos: RecursosMidia | undefined): Promise<{ url: string; volume_db: number } | undefined> {
    if (!deps.trilha || semTrilha(v) || (recursos && !recursos.has("musica"))) return undefined;
    const energia = musicaDoVideo(v)?.entrada.energia ?? "baixa";
    const faixa = faixaPorId(v.edicao?.musica?.faixa)?.id; // faixa que não existe mais ou não serve de fundo: cai na automática
    return (await deps.trilha({ semente: v.id, energia, ...(faixa ? { faixa } : {}) }).catch(() => null)) ?? undefined;
  }

  async function iniciarRender(scope: Scope, v: VideoGuardado): Promise<VideoGuardado | null> {
    const cliente = deps.r2();
    if (!cliente || !v.edicao || !v.transcricao || duracaoFinalMs(v.edicao) > RENDER.max_duracao_s * 1000) return null;
    const recursos = await recursosDaMidia();
    const musica = await trilhaDoVideo(v, recursos);
    const tarefa = tarefaDeRender(await comRostoDaCapa(scope, v), cliente, { mp4: chaveFinal(v.conta_id, v.id), capa: chaveCapa(v.conta_id, v.id) }, { retorno: retorno(), segredo: deps.segredoTicket(), recursos, ...(musica ? { musica } : {}) });
    const r = await repository.atualizar(scope, v.id, {
      estado: "renderizando", custos: { tarefa: { id: tarefa.id, tipo: "render", versao: v.edicao_versao, em: deps.agora().toISOString() } },
    }, [v.estado]);
    if (!r || r === "conflito") return null;
    await despachar(scope, v.id, tarefa);
    return (await repository.buscar(scope, v.id)) ?? r;
  }

  /**
   * Render automático (velocidade, 01/10): o MP4 fica pronto antes do Publicar. Espera o gancho e a capa da IA (sem
   * render com gancho provisório). Falha fica no log e o vídeo em "pronto".
   */
  async function renderAutomatico(scope: Scope, id: string) {
    try {
      const v = await repository.buscar(scope, id);
      if (v && v.estado === "pronto" && !capaPendente(v) && !ganchoPendente(v)) await iniciarRender(scope, v);
    } catch (e) {
      console.error(`[video] render automático não começou ${e instanceof Error ? e.name : "erro"}`);
    }
  }

  /** Entrega a tarefa a quem executa. Falha na entrega: o vídeo vai para "erro" com a mensagem. */
  async function despachar(scope: Scope, id: string, tarefa: Parameters<ProvedorMidia["enviar"]>[0]) {
    try {
      await deps.midia(async (r) => { await concluirRetorno(r); }).enviar(tarefa);
    } catch (e) {
      await repository.atualizar(scope, id, {
        estado: "erro", erro: e instanceof ErroProvedorMidia ? e.message : "O servidor de vídeo não respondeu. Tente de novo.",
      }, [tarefa.tipo === "render" ? "renderizando" : "transcrevendo"]).catch(() => null);
    }
  }

  /** Capa ainda esperando os quadros da segunda fase do áudio (ou a escolha pela IA). */
  const capaPendente = (v: VideoGuardado) => (v.custos.capa as { pendente?: unknown } | undefined)?.pendente === true;
  /** Gancho ainda esperando a IA (legenda primeiro, decisão do Bruno 01/10). */
  const ganchoPendente = (v: VideoGuardado) => (v.custos.gancho as { pendente?: unknown } | undefined)?.pendente === true;

  /** Grava custos sem mudar o estado (relê e tenta de novo se o estado mudou no meio). */
  async function marcarCustos(scope: Scope, id: string, custos: Record<string, unknown>) {
    for (let i = 0; i < 3; i++) {
      const v = await repository.buscar(scope, id);
      if (!v) return;
      const r = await repository.atualizar(scope, id, { estado: v.estado, custos }, [v.estado]).catch(() => null);
      if (r && r !== "conflito") return;
    }
  }

  /**
   * Atualização automática da edição (gancho ou capa da IA), só onde o founder não mexeu. Guarda em custos.auto_edicao
   * de que versão a sequência automática partiu e o que havia nela, para o PUT da tela a partir daquela versão ser
   * mesclado em vez de dar 409. Devolve false quando a regra mandou não escrever (o founder já mexeu).
   */
  async function aplicarAutomatico(scope: Scope, id: string, mudar: (e: EdicaoVideo, v: VideoGuardado) => EdicaoVideo | null, custos: Record<string, unknown>): Promise<boolean> {
    for (let i = 0; i < 3; i++) {
      const v = await repository.buscar(scope, id);
      if (!v?.edicao) return false;
      const nova = mudar(v.edicao, v);
      if (!nova || JSON.stringify(nova) === JSON.stringify(v.edicao)) {
        await marcarCustos(scope, id, custos);
        return !!nova;
      }
      const r = await repository.salvarEdicao(scope, id, nova, v.edicao_versao).catch(() => null);
      if (r === "conflito") continue;
      if (!r) return false;
      const antes = autoEdicao(v);
      const base = antes && antes.versao === v.edicao_versao ? antes : { desde: v.edicao_versao, gancho: v.edicao.gancho_tela.texto, capa_texto: v.edicao.capa.texto, quadro_ms: v.edicao.capa.quadro_ms };
      await marcarCustos(scope, id, { ...custos, auto_edicao: { ...base, versao: r.edicao_versao } });
      return true;
    }
    return false;
  }

  /** Desde o preparo, só o servidor escreveu a edição (o founder ainda não salvou nada). */
  const soAutomaticoDesde = (v: VideoGuardado, preparo: number) => {
    const a = autoEdicao(v);
    return v.edicao_versao === preparo || (!!a && a.desde === preparo && a.versao === v.edicao_versao);
  };

  /** De que versão a última sequência automática partiu, o que havia nela e a versão a que chegou. */
  const autoEdicao = (v: VideoGuardado) =>
    (v.custos.auto_edicao as { desde: number; versao: number; gancho: string; capa_texto: string; quadro_ms: number } | undefined) ?? null;

  /**
   * Gancho pela IA depois da legenda. Founder ainda sem salvar nada desde o preparo: o servidor aplica (a versão sobe);
   * já salvou: não escreve, guarda o gancho em custos.gancho.ia e a tela aplica se ele não mexeu no gancho.
   */
  async function ganchoDepoisDaLegenda(scope: Scope, id: string, t: Transcricao, contexto: ContextoEdicao, inicial: EdicaoVideo, versaoDoPreparo: number) {
    const g = await deps.gancho(inicial, t, { nicho: contexto.nicho, temRoteiro: !!contexto.roteiro }).catch(() => ({ edicao: inicial, custos: null }));
    const lida = edicaoVideoSchema.safeParse(g.edicao);
    const daIa = lida.success ? lida.data : inicial;
    const mudou = daIa.gancho_tela.texto !== inicial.gancho_tela.texto || daIa.capa.texto !== inicial.capa.texto || !!daIa.gancho_tela.sugestoes?.length;
    const ia = mudou ? { texto: daIa.gancho_tela.texto, ...(daIa.gancho_tela.padrao ? { padrao: daIa.gancho_tela.padrao } : {}), ...(daIa.gancho_tela.sugestoes?.length ? { sugestoes: daIa.gancho_tela.sugestoes } : {}), capa_texto: daIa.capa.texto } : null;
    const custos = { gancho: { ...(g.custos ?? {}), pendente: false, ia: null } };
    if (!mudou) await marcarCustos(scope, id, custos);
    else {
      const aplicou = await aplicarAutomatico(scope, id, (e, v) => {
        // Só enquanto a edição é a do preparo (ou só mudou por atualização automática) e o gancho é o de antes.
        if (e.gancho_tela.texto !== inicial.gancho_tela.texto || !soAutomaticoDesde(v, versaoDoPreparo)) return null;
        return { ...e, gancho_tela: { ...daIa.gancho_tela, ini_ms: e.gancho_tela.ini_ms, fim_ms: e.gancho_tela.fim_ms }, capa: { ...e.capa, texto: e.capa.texto === inicial.capa.texto ? daIa.capa.texto : e.capa.texto } };
      }, custos);
      // O founder já tinha salvo (ou mudou o gancho): o servidor não escreve; a tela aplica se ele não mexeu no gancho.
      if (!aplicou) await marcarCustos(scope, id, { gancho: { ...custos.gancho, ia } });
    }
    await renderAutomatico(scope, id);
  }

  /**
   * Escolhe a capa entre os quadros (IA, rosto de frente) e começa o MP4 quando nada mais falta. Marca "escolhendo"
   * antes, para os dois retornos do áudio não fazerem isto duas vezes. A capa escolhida entra onde o founder não mexeu.
   */
  async function capaDosQuadros(scope: Scope, v: VideoGuardado, quadros: { i: number; ms: number }[]) {
    if (!v.edicao || (v.custos.capa as { escolhendo?: unknown } | undefined)?.escolhendo === true) return;
    const marcado = await repository.atualizar(scope, v.id, { estado: v.estado, custos: { capa: { pendente: true, escolhendo: true } } }, [v.estado]);
    if (!marcado || marcado === "conflito") return;
    const cliente = deps.r2();
    const candidatos = candidatosDaCapa(quadros, v.edicao);
    const escolha = candidatos.length && cliente
      ? await deps.escolherCapa(candidatos.map((q) => ({ ms: q.ms, url: cliente.linkLeitura(chaveQuadro(v.conta_id, v.id, q.i), 600) }))).catch(() => null)
      : null;
    const quadro_ms = escolha?.indice != null ? candidatos[escolha.indice].ms : quadroPadrao(v.edicao, candidatos);
    // Capa P2: onde está o rosto no quadro escolhido, para o título não cobrir os olhos.
    const escolhido = candidatos.find((q) => q.ms === quadro_ms);
    const rosto = escolhido && cliente && deps.medirRosto
      ? await deps.medirRosto(cliente.linkLeitura(chaveQuadro(v.conta_id, v.id, escolhido.i), 600)).catch(() => null)
      : null;
    const inicial = v.edicao.capa.quadro_ms;
    await aplicarAutomatico(scope, v.id, (e) => (e.capa.quadro_ms === inicial ? { ...e, capa: { ...e.capa, quadro_ms, ...(rosto ? { rosto: { quadro_ms, ...rosto } } : {}) } } : null), {
      capa: { pendente: false, escolhendo: false, quadros: candidatos, escolhido_ms: quadro_ms, pela_ia: escolha?.indice != null, motivo: escolha?.motivo ?? "", usd: escolha?.usd ?? 0, ms: escolha?.ms ?? 0, marca_dagua: escolha?.marca_dagua ?? null },
    });
    await renderAutomatico(scope, v.id);
  }

  /** Guarda o resultado da medição do rosto (ok ou falhou). Nunca mexe no estado do vídeo: o rosto é um complemento, e a falha em gravar só deixa o vídeo sem rosto. */
  async function guardarRosto(scope: Scope, id: string, r: RetornoMidia) {
    const guardado = rostosDoRetorno(r.id, chaveRostos(scope.workspaceId, id), deps.agora(), r.audio);
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const atual = await repository.buscar(scope, id).catch(() => null);
      if (!atual) return;
      const feito = await repository.atualizar(scope, id, { estado: atual.estado, custos: { rostos_video: guardado } }, [atual.estado]).catch(() => null);
      if (feito && feito !== "conflito") return;
    }
  }

  /**
   * Segunda fase do áudio: os quadros da capa. Se a primeira ainda está no site (transcrevendo), guarda os quadros para
   * ela; senão, escolhe a capa agora.
   */
  async function concluirQuadros(scope: Scope, v: VideoGuardado, r: RetornoMidia) {
    const quadros = r.ok ? r.audio?.quadros ?? [] : [];
    if (v.edicao && capaPendente(v)) return capaDosQuadros(scope, v, quadros);
    if (v.estado !== "transcrevendo") return;
    await repository.atualizar(scope, v.id, { estado: "transcrevendo", custos: { quadros_brutos: quadros } }, ["transcrevendo"]).catch(() => null);
    // A primeira fase pode ter terminado nesse meio tempo sem ver os quadros.
    const depois = await repository.buscar(scope, v.id);
    if (depois?.edicao && capaPendente(depois)) await capaDosQuadros(scope, depois, quadros);
  }

  /**
   * Áudio pronto no R2: transcrição -> edição automática, salva LOGO (a legenda aparece; decisão do Bruno 01/10). O
   * gancho pela IA e a capa entram depois, como atualização da edição (onde o founder não mexeu); o MP4 automático
   * começa quando os dois terminam. Falha deixa o vídeo em "erro".
   */
  async function concluirAudio(scope: Scope, v: VideoGuardado, r: RetornoMidia) {
    if (r.audio?.fase === "quadros") return concluirQuadros(scope, v, r);
    if (v.estado !== "transcrevendo") return;
    if (!r.ok || !r.audio) return falhar(scope, v.id, r.erro ?? "Não deu para ler o áudio do vídeo.");
    const cliente = deps.r2();
    if (!cliente) return falhar(scope, v.id, "O envio de vídeo ainda não está disponível.");
    try {
      // Contexto (roteiro, marca, termos) e o áudio ao mesmo tempo.
      const [contexto, mp3] = await Promise.all([deps.contexto(scope, v), deps.baixar(cliente.linkLeitura(chaveAudio(v.conta_id, v.id), 600))]);
      const duracao_s = r.audio.duracao_s || v.duracao_s || 0;
      const t = await deps.transcrever(mp3, { duracao_s, termos: contexto.termos });
      // Vídeo só com música: o whisper inventa ("MÚSICA DE FUNDO"). Sem fala, não há o que cortar nem legendar.
      const problema = t.transcricao.palavras.length ? problemaDaTranscricao(t.transcricao.texto, duracao_s || null) : "vazia";
      if (problema === "vazia" || problema === "alucinacao") return falhar(scope, v.id, "Não encontramos fala no vídeo. Confira se o áudio gravou.");
      const automatica = edicaoVideoSchema.parse(deps.editar(t.transcricao, {
        duracao_s,
        roteiro: contexto.roteiro,
        marca: contexto.marca,
        viral: contexto.viral ?? null,
        nicho: contexto.nicho,
        fonte_marca: contexto.fonte_marca ?? null,
        ...(contexto.kit_entrada ? { kit: montarKitMarcaVideo({ ...contexto.kit_entrada, fala: { palavras: t.transcricao.palavras, idioma: t.transcricao.idioma ?? null } }) } : {}),
        silencios: r.audio.silencios,
        energia: r.audio.energia,
        duracao_alvo_s: DURACAO_ALVO_PADRAO_S.max,
      }));
      // Áudio em duas fases: os quadros da capa chegam depois (concluirQuadros).
      const quadros = r.audio.fase === "audio" ? null : r.audio.quadros ?? [];
      // Capa P2: o texto da capa já vem do título do roteiro (tituloDaCapa, na edição automática da Lente); o quadro
      // provisório é o candidato do meio, até a IA escolher.
      const inicial: EdicaoVideo = { ...automatica, capa: { ...automatica.capa, quadro_ms: quadroPadrao(automatica, quadros ? candidatosDaCapa(quadros, automatica) : []) } };
      const editando = await repository.atualizar(scope, v.id, {
        estado: "editando", transcricao: t.transcricao, duracao_s: duracao_s || v.duracao_s,
        custos: { ...t.custos, audio: { ms: r.ms, fila_ms: r.fila_ms ?? 0, bytes: r.audio.bytes }, capa: { pendente: true }, gancho: { pendente: true } },
      }, ["transcrevendo"]);
      if (!editando || editando === "conflito") return;
      const salvo = await repository.salvarEdicao(scope, v.id, inicial, 0);
      if (!salvo || salvo === "conflito") return;
      // A legenda já está na tela. Gancho e capa pela IA ao mesmo tempo (os quadros podem ter chegado antes).
      const brutos = quadros ?? (Array.isArray(salvo.custos.quadros_brutos) ? (salvo.custos.quadros_brutos as { i: number; ms: number }[]) : null);
      await Promise.all([
        ganchoDepoisDaLegenda(scope, v.id, t.transcricao, contexto, inicial, salvo.edicao_versao),
        brutos ? capaDosQuadros(scope, salvo, brutos) : null,
      ]);
    } catch (e) {
      console.error(`[video] preparo falhou ${e instanceof Error ? e.name : "erro"}`);
      await falhar(scope, v.id, e instanceof Error && e.name === "ErroTranscricao" ? e.message : "Não conseguimos preparar o vídeo. Tente de novo.");
    }
  }

  /**
   * MP4 e capa já no R2 (ou o erro de quem executou). A edição mudou durante o render: o MP4 fica guardado com a versão
   * antiga e o render recomeça com a edição atual (várias mudanças durante um render viram um render só).
   */
  async function concluirRender(scope: Scope, v: VideoGuardado, r: RetornoMidia) {
    if (v.estado !== "renderizando") return;
    if (!r.ok || !r.render) {
      await repository.atualizar(scope, v.id, { estado: "erro", erro: r.erro ?? "Não deu para gerar o vídeo. Tente de novo." }, ["renderizando"]).catch(() => null);
      return;
    }
    const versao = tarefaAtual(v)?.versao ?? v.edicao_versao;
    const velho = versao !== v.edicao_versao;
    const feito = await repository.atualizar(scope, v.id, {
      estado: velho ? "pronto" : "renderizado", mp4_key: chaveFinal(v.conta_id, v.id),
      custos: { render: { ms: r.ms, fila_ms: r.fila_ms ?? 0, bytes: r.render.bytes, lufs: r.render.lufs, duracao_ms: r.render.duracao_ms, versao, capa: r.render.capa } },
    }, ["renderizando"]);
    if (velho && feito && feito !== "conflito") await iniciarRender(scope, feito);
  }

  /** Amostra de 10 s pronta (ou com erro): só os custos mudam; o estado do vídeo fica como está. */
  async function concluirAmostra(scope: Scope, v: VideoGuardado, r: RetornoMidia) {
    const a = amostraAtual(v);
    if (!a || a.id !== r.id) return;
    await marcarCustos(scope, v.id, {
      amostra: { ...a, pronta: r.ok, erro: r.ok ? null : r.erro ?? "Não deu para gerar a amostra.", ms: r.ms, fila_ms: r.fila_ms ?? 0, bytes: r.render?.bytes ?? 0 },
    });
  }

  /** Resultado de uma tarefa com o dono já conhecido. Tarefa que não é a atual do vídeo é ignorada. */
  async function concluirNoEscopo(scope: Scope, r: RetornoMidia) {
    let v = await repository.buscar(scope, r.video_id);
    if (v && r.tipo === "render" && amostraAtual(v)?.id === r.id) return concluirAmostra(scope, v, r);
    // Rodada 22: o rosto chega por último e pode vir depois de o vídeo já ter outra tarefa (o render automático). Vale se o id é o da medição que o site pediu.
    if (v && r.tipo === "audio" && r.ok && r.audio && tarefaDoRosto(v.custos) === r.id) {
      if (r.audio.fase === "rosto") return guardarRosto(scope, v.id, r);
      if (r.audio.rostos || r.audio.rosto_falhou) {
        await guardarRosto(scope, v.id, r);
        v = await repository.buscar(scope, r.video_id);
      }
    }
    if (!v || tarefaAtual(v)?.id !== r.id) return;
    if (r.tipo === "audio") await concluirAudio(scope, v, r);
    else await concluirRender(scope, v, r);
  }

  /**
   * Resultado de uma tarefa (do VPS, por /api/render/pronto, ou do modo local): confere o ticket que o site assinou,
   * acha o dono do workspace no banco e conclui como o servidor. Devolve false quando o ticket não vale.
   */
  async function concluirRetorno(r: RetornoMidia): Promise<boolean> {
    const t = lerTicket(r.ticket, deps.segredoTicket(), deps.agora().getTime());
    if (!t || t.v !== r.video_id || t.j !== r.id || t.t !== r.tipo) return false;
    const userId = await deps.dono(t.w);
    if (!userId) return false;
    const scope = { userId, workspaceId: t.w };
    await deps.comoServidor(scope, () => concluirNoEscopo(scope, r));
    return true;
  }

  return {
    /** Registra o vídeo e devolve os links de cada parte. Limite de envios: 20 por dia. */
    async iniciarEnvio(scope: Scope, pedido: EnvioPedido): Promise<EnvioResposta> {
      validScope(scope);
      const cliente = deps.r2() ?? semR2();
      const clipe = pedido.finalidade === "clipe";
      if (clipe) {
        if (pedido.bytes > MAX_BYTES_CLIPE) throw new WorkspaceError(400, "clipe_grande", "Este clipe passa de 200 MB. Grave em 1080p ou corte o clipe no celular.");
        if ((pedido.duracao_s ?? 0) > MAX_DURACAO_CLIPE_S) throw new WorkspaceError(400, "clipe_longo", "Este clipe tem mais de 1 min. Corte no celular e envie de novo.");
        if ((await repository.listar(scope, LIMITE_LISTA)).filter(ehClipe).length >= MAX_CLIPES) {
          throw new WorkspaceError(409, "limite_clipes", `Você já tem ${MAX_CLIPES} clipes. Apague um para enviar outro.`);
        }
      }
      const id = randomUUID();
      const r2_key = chaveOriginal(scope.workspaceId, id, pedido.tipo);
      const upload_id = await cliente.criarEnvio(r2_key, pedido.tipo);
      const abortar = () => cliente.abortarEnvio(r2_key, upload_id).catch(() => {});
      let criado = await repository.criar(scope, {
        id, r2_key, upload_id, nome: pedido.nome, tipo: pedido.tipo, bytes: pedido.bytes,
        duracao_s: pedido.duracao_s ?? null, largura: pedido.largura ?? null, altura: pedido.altura ?? null,
        roteiro_id: pedido.roteiro_id ?? null, post_id: pedido.post_id ?? null,
      }).catch(async (e) => { await abortar(); throw e; });
      if (criado === "limite" || criado === null) {
        await abortar();
        if (criado === null) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
        throw new WorkspaceError(429, "limite_videos", "Você já enviou 20 vídeos hoje. Amanhã dá para enviar mais.");
      }
      if (clipe) {
        // A função do banco só aceita as colunas de sempre: a marca vai em custos, logo em seguida. Se falhar, o registro sai.
        const marcado = await repository.atualizar(scope, id, { estado: "enviando", custos: { finalidade: "clipe" } }, ["enviando"]).catch(() => null);
        if (!marcado || marcado === "conflito") {
          await repository.apagar(scope, id).catch(() => null);
          await abortar();
          throw new WorkspaceError(503, "video_indisponivel", "Não deu para registrar o clipe agora. Tente de novo.");
        }
        criado = marcado;
      }
      return { video: tela(criado), envio: partes(cliente, criado, []) };
    },

    /** Retomar: links novos só das partes que o R2 ainda não tem. */
    async retomarEnvio(scope: Scope, id: string): Promise<EnvioPartes> {
      const v = await buscarQualquer(scope, id);
      if (v.estado !== "enviando" || !v.upload_id) throw new WorkspaceError(409, "ja_enviado", "Este vídeo já foi enviado.");
      const cliente = deps.r2() ?? semR2();
      const feitas = await cliente.listarPartes(v.r2_key, v.upload_id);
      return partes(cliente, v, feitas.map((p) => p.numero));
    },

    /**
     * O navegador terminou as partes: junta no R2 e começa a transcrição em segundo plano. Chamar de novo com o vídeo
     * já em andamento devolve o estado atual; com o vídeo em "erro" depois do envio, tenta o preparo de novo.
     */
    async pronto(scope: Scope, id: string): Promise<VideoEnvio> {
      let v = await buscarQualquer(scope, id);
      const cliente = deps.r2() ?? semR2();
      if (ehClipe(v)) return tela(await concluirClipe(scope, v, cliente));
      // Tenta o preparo de novo: erro antes da edição existir, ou transcrição/edição presa (a função caiu no meio).
      const reprocessar = (v.estado === "erro" && !v.upload_id && !v.edicao)
        || ((v.estado === "transcrevendo" || v.estado === "editando") && estaPreso(v));
      if (v.estado !== "enviando" && !reprocessar) return tela(v);
      if (!deps.transcricaoDisponivel()) throw new WorkspaceError(501, "transcricao_indisponivel", "A transcrição do vídeo não está ligada agora.");
      if (v.estado === "enviando") {
        const feitas = await cliente.listarPartes(v.r2_key, v.upload_id!);
        const total = totalDePartes(v.bytes);
        const bytes = feitas.reduce((s, p) => s + p.bytes, 0);
        if (feitas.length < total || bytes !== v.bytes) {
          throw new WorkspaceError(409, "faltam_partes", "O envio ainda não terminou. Continue de onde parou.");
        }
        await cliente.concluirEnvio(v.r2_key, v.upload_id!, feitas);
      }
      // Rodada 22: o rosto por quadro só é pedido a quem declara "rosto" no /saude (VPS antigo, fora do ar ou modo local: segue sem rosto, e o layout por rosto não liga).
      const pedirRosto = !!(await recursosDaMidia())?.has("rosto");
      const tarefa = tarefaDeAudio(v, cliente, { retorno: retorno(), segredo: deps.segredoTicket(), rosto: pedirRosto });
      const r = await repository.atualizar(scope, id, {
        estado: "transcrevendo", upload_id: null, custos: { tarefa: { id: tarefa.id, tipo: "audio", em: deps.agora().toISOString() }, ...(pedirRosto ? { rostos_video: rostosPendentes(tarefa.id, deps.agora()) } : {}) },
      }, [v.estado]);
      if (r === null) naoEncontrado();
      if (r === "conflito") return tela(await buscar(scope, id));
      v = r;
      await despachar(scope, id, tarefa);
      return tela((await repository.buscar(scope, id)) ?? v);
    },

    /** Galeria: só os vídeos principais (clipe do negócio fica de fora). */
    async listar(scope: Scope): Promise<VideoEnvio[]> {
      validScope(scope);
      return (await repository.listar(scope, LIMITE_LISTA)).filter((v) => !ehClipe(v)).slice(0, 50).map(tela);
    },

    /** Clipes do negócio da conta, mais novos primeiro (até MAX_CLIPES). */
    async listarClipes(scope: Scope): Promise<VideoEnvio[]> {
      validScope(scope);
      return (await repository.listar(scope, LIMITE_LISTA)).filter(ehClipe).slice(0, MAX_CLIPES).map(tela);
    },

    /**
     * Primeira fonte do B-roll (antes do banco de vídeos): os clipes prontos do founder que servem a este vídeo, os do
     * mesmo roteiro ou post e os da conta sem vínculo. Cada um vem com o link de leitura do original no R2.
     */
    async clipesParaBroll(scope: Scope, alvo: { roteiro_id?: string | null; post_id?: string | null }): Promise<ClipeParaBroll[]> {
      validScope(scope);
      const cliente = deps.r2();
      if (!cliente) return [];
      return (await repository.listar(scope, LIMITE_LISTA))
        .filter((v) => ehClipe(v) && v.estado === "pronto")
        .filter((v) => (!v.roteiro_id && !v.post_id) || (!!alvo.roteiro_id && v.roteiro_id === alvo.roteiro_id) || (!!alvo.post_id && v.post_id === alvo.post_id))
        .slice(0, MAX_CLIPES)
        .map((v) => ({ id: v.id, nome: v.nome, url: cliente.linkLeitura(v.r2_key, SEGUNDOS_LINK_LEITURA), duracao_s: v.duracao_s, largura: v.largura, altura: v.altura }));
    },

    async detalhe(scope: Scope, id: string): Promise<VideoDetalhe> {
      let v = await buscar(scope, id);
      // Salvaguarda: os quadros da capa ou o gancho da IA não chegaram (VPS ou IA caíram no meio). Depois de 90 s,
      // fica o que já está na edição (capa padrão, gancho automático) e o MP4 começa.
      if (v.estado === "pronto" && (capaPendente(v) || ganchoPendente(v)) && deps.agora().getTime() - Date.parse(v.atualizado_em) > ESPERA_QUADROS_MS) {
        if (capaPendente(v)) await marcarCustos(scope, id, { capa: { pendente: false, escolhendo: false } });
        if (ganchoPendente(v)) await marcarCustos(scope, id, { gancho: { pendente: false } });
        await renderAutomatico(scope, id);
        v = await buscar(scope, id);
      }
      const cliente = deps.r2();
      const enviado = v.estado !== "enviando";
      const renderizado = v.estado === "renderizado" && !!v.mp4_key;
      const temCapa = (v.custos.render as { capa?: boolean } | undefined)?.capa === true;
      const quadros = ((v.custos.capa as { quadros?: QuadroCandidato[] } | undefined)?.quadros ?? []).filter((q) => Number.isInteger(q?.i) && Number.isInteger(q?.ms));
      return {
        video: tela(v),
        original_url: cliente && enviado ? cliente.linkLeitura(v.r2_key, SEGUNDOS_LINK_LEITURA) : null,
        // Para tocar na tela; baixar vai por /api/conta/videos/{id}/baixar (com o nome do arquivo).
        mp4_url: cliente && renderizado ? cliente.linkLeitura(v.mp4_key!, SEGUNDOS_LINK_LEITURA) : null,
        capa_url: cliente && renderizado && temCapa ? cliente.linkLeitura(chaveCapa(v.conta_id, v.id), SEGUNDOS_LINK_LEITURA) : null,
        quadros_capa: cliente ? quadros.map((q) => ({ ms: q.ms, url: cliente.linkLeitura(chaveQuadro(v.conta_id, v.id, q.i), SEGUNDOS_LINK_LEITURA) })) : [],
        edicao: v.edicao,
        musica: musicaDoVideo(v),
        transcricao: v.transcricao,
        gancho_pendente: ganchoPendente(v),
        capa_pendente: capaPendente(v),
        gancho_ia: ((v.custos.gancho as { ia?: VideoDetalhe["gancho_ia"] } | undefined)?.ia) ?? null,
        amostra: detalheDaAmostra(v, cliente),
      };
    },

    /**
     * Amostra de 10 s (Rodada 14B): os primeiros segundos com o estilo de edição (ritmo, legenda, zoom, gancho), em
     * 720x1280 e sem capa, para o founder aprovar antes do vídeo inteiro. Não muda o estado do vídeo; pronta, o GET traz
     * `amostra.url`. A mesma versão da edição não gera de novo.
     */
    async amostra(scope: Scope, id: string, op: { reservar?: () => Promise<void> } = {}): Promise<VideoDetalhe["amostra"]> {
      const v = await buscar(scope, id);
      const cliente = deps.r2();
      if (!cliente) semR2();
      if (!v.edicao || !v.transcricao) throw new WorkspaceError(409, "edicao_pendente", "A edição ainda está sendo preparada.");
      const a = amostraAtual(v);
      const recente = a?.em ? deps.agora().getTime() - Date.parse(a.em) < deps.presoMs() : false;
      if (a && a.versao === v.edicao_versao && (a.pronta || (recente && !a.erro))) return detalheDaAmostra(v, cliente);
      // VPS de antes da 14B renderizaria o vídeo inteiro como "amostra": nada é mandado.
      const recursos = await recursosDaMidia();
      if (recursos && !recursos.has("amostra")) throw new WorkspaceError(503, "amostra_indisponivel", AMOSTRA_INDISPONIVEL);
      // O limite (o da rota) só conta quando uma amostra nova vai de fato para o servidor.
      await op.reservar?.();
      const musica = await trilhaDoVideo(v, recursos);
      const tarefa = tarefaDeAmostra(v, cliente!, chaveAmostra(v.conta_id, v.id), { retorno: retorno(), segredo: deps.segredoTicket(), recursos, ...(musica ? { musica } : {}) });
      await marcarCustos(scope, id, { amostra: { id: tarefa.id, versao: v.edicao_versao, em: deps.agora().toISOString(), pronta: false, erro: null } });
      try {
        await deps.midia(async (r) => { await concluirRetorno(r); }).enviar(tarefa);
      } catch (e) {
        await marcarCustos(scope, id, { amostra: { id: tarefa.id, versao: v.edicao_versao, em: deps.agora().toISOString(), pronta: false, erro: e instanceof ErroProvedorMidia ? e.message : "O servidor de vídeo não respondeu." } });
      }
      return detalheDaAmostra((await repository.buscar(scope, id)) ?? v, cliente);
    },

    /**
     * Gera o MP4 em segundo plano (-> { video } em "renderizando"). Vale com a edição pronta, depois de um render
     * (gerar de novo), depois de um erro de render ou com um render preso. Limite próprio na rota (15 por hora).
     */
    async render(scope: Scope, id: string, pedido: RenderPedido = {}): Promise<VideoEnvio> {
      let v = await buscar(scope, id);
      if (!deps.r2()) semR2();
      if (!v.edicao || !v.transcricao) throw new WorkspaceError(409, "edicao_pendente", "A edição ainda está sendo preparada.");
      const pode = v.estado === "pronto" || v.estado === "renderizado" || v.estado === "erro" || (v.estado === "renderizando" && estaPreso(v));
      if (!pode) return tela(v);
      if (duracaoFinalMs(v.edicao) > RENDER.max_duracao_s * 1000) {
        throw new WorkspaceError(422, "longo_demais", `O Reels vai até ${RENDER.max_duracao_s} s. Corte mais um pouco antes de gerar.`);
      }
      // "Prefiro pôr a música no Instagram ou no TikTok": a escolha fica guardada; sem dizer nada, vale a de antes.
      if (pedido.sem_trilha !== undefined && pedido.sem_trilha !== semTrilha(v)) {
        const r = await repository.atualizar(scope, id, { estado: v.estado, custos: { musica: { sem_trilha: pedido.sem_trilha } } }, [v.estado]);
        if (r === null) naoEncontrado();
        if (r === "conflito") return tela(await buscar(scope, id));
        v = r;
      }
      return tela((await iniciarRender(scope, v)) ?? (await buscar(scope, id)));
    },

    /**
     * "Pedir ajuste" por voz ou texto: a IA traduz o pedido em operações e elas são aplicadas e validadas sobre a
     * edição salva (ou a que a tela mandou). Devolve a PROPOSTA com o resumo; nada é salvo (a tela salva pelo PUT
     * /edicao). Pedido ambíguo volta com pergunta; fora do contrato, com nao_da.
     */
    async ajustar(scope: Scope, id: string, pedido: AjustePedido): Promise<AjusteResposta> {
      const v = await buscar(scope, id);
      if (!v.edicao || !v.transcricao) throw new WorkspaceError(409, "edicao_pendente", "A edição ainda está sendo preparada.");
      if (pedido.versao !== undefined && pedido.versao !== v.edicao_versao) {
        throw new WorkspaceError(409, "versao_antiga", "A edição mudou em outra aba. Recarregue para ver a versão nova.");
      }
      if (!deps.interpretar) throw new WorkspaceError(501, "ajuste_indisponivel", "Pedir ajuste ainda não está disponível.");
      const base = pedido.edicao ? { ...pedido.edicao, versao: v.edicao_versao } : v.edicao;
      const duracao_ms = v.duracao_s ? Math.round(v.duracao_s * 1000) : Math.max(0, ...v.transcricao.palavras.map((p) => p.fim_ms));
      const doAudio = !!pedido.gravacao_id;
      const texto = pedido.escolha
        ? pedidoComEscolha(pedido.escolha.pedido, pedido.escolha.pergunta, pedido.escolha.opcao)
        : pedido.texto ?? (await textoDaGravacao(scope, pedido.gravacao_id!));
      const ia = await deps.interpretar({ pedido: texto, edicao: base, transcricao: v.transcricao, duracao_ms });
      const transcrito = doAudio ? { pedido_transcrito: texto } : {};
      if (ia.nao_da && !ia.operacoes.length) return { operacoes: [], resumo: [], edicao: base, nao_da: ia.nao_da, ...transcrito };
      if (ia.pergunta && !ia.operacoes.length) return { operacoes: [], resumo: [], edicao: base, pergunta: ia.pergunta, ...transcrito };
      const r = aplicarOperacoes(base, ia.operacoes, v.transcricao, duracao_ms);
      // Proposta que não passa na validação da edição (não deveria): volta a de antes, com o motivo.
      const valida = edicaoVideoSchema.safeParse(r.edicao);
      const problema = valida.success ? problemaDaEdicao(valida.data, v.transcricao, duracao_ms) : "A edição ficou inválida.";
      if (problema) return { operacoes: [], resumo: [`Não mudei: ${problema.charAt(0).toLowerCase()}${problema.slice(1)}`], edicao: base, ...transcrito };
      const ms = duracaoFinalMs(r.edicao);
      return {
        operacoes: r.aplicadas,
        resumo: [...(ia.resumo ?? []), ...r.resumo, ...resumoDasRecusas(r.recusadas)],
        edicao: r.edicao,
        ...(ia.pergunta ? { pergunta: ia.pergunta } : {}),
        ...(ia.nao_da ? { nao_da: ia.nao_da } : {}),
        ...transcrito,
        aviso: avisoDeDuracao(ms, r.edicao.duracao_alvo_s),
      };
    },

    /** Link assinado do MP4 com o nome do arquivo (Baixar MP4 no celular). 404 sem render. */
    async linkParaBaixar(scope: Scope, id: string): Promise<string> {
      const v = await buscar(scope, id);
      const cliente = deps.r2() ?? semR2();
      if (v.estado !== "renderizado" || !v.mp4_key) throw new WorkspaceError(404, "sem_mp4", "O vídeo ainda não foi gerado.");
      return cliente.linkLeitura(v.mp4_key, 600, nomeDoMp4(v.nome));
    },

    async lerEdicao(scope: Scope, id: string): Promise<EdicaoResposta> {
      const v = await buscar(scope, id);
      if (!v.edicao || !v.transcricao) throw new WorkspaceError(409, "edicao_pendente", "A edição ainda está sendo preparada.");
      const ms = duracaoFinalMs(v.edicao);
      return { edicao: v.edicao, transcricao: v.transcricao, duracao_final_s: Math.round(ms / 100) / 10, aviso: avisoDeDuracao(ms, v.edicao.duracao_alvo_s) };
    },

    /**
     * Grava a edição do founder e já começa o MP4 novo. Durante um render, a edição é aceita e o render recomeça quando
     * aquele terminar (migração 202610010074). Versão antiga: 409 com a edição atual.
     */
    async salvarEdicao(scope: Scope, id: string, edicao: EdicaoVideo): Promise<EdicaoResposta> {
      const v = await buscar(scope, id);
      if (!v.edicao || !v.transcricao) throw new WorkspaceError(409, "edicao_pendente", "A edição ainda está sendo preparada.");
      const problema = problemaDaEdicao(edicao, v.transcricao, v.duracao_s ? Math.round(v.duracao_s * 1000) : null);
      if (problema) throw new WorkspaceError(400, "edicao_invalida", problema);
      let r = await repository.salvarEdicao(scope, id, edicao, edicao.versao);
      if (r === null) naoEncontrado();
      // A tela mandou a partir da versão de antes de uma atualização automática (gancho ou capa da IA): junta as duas.
      // O que o founder mudou vale; o gancho e a capa da IA ficam onde ele não mexeu. Sem 409 por isso.
      if (r === "conflito") {
        const atual = await repository.buscar(scope, id);
        const a = atual ? autoEdicao(atual) : null;
        if (atual?.edicao && a && edicao.versao === a.desde && atual.edicao_versao === a.versao) {
          const servidor = atual.edicao;
          const mesclada: EdicaoVideo = {
            ...edicao,
            gancho_tela: edicao.gancho_tela.texto === a.gancho ? servidor.gancho_tela : edicao.gancho_tela,
            capa: {
              texto: edicao.capa.texto === a.capa_texto ? servidor.capa.texto : edicao.capa.texto,
              quadro_ms: edicao.capa.quadro_ms === a.quadro_ms ? servidor.capa.quadro_ms : edicao.capa.quadro_ms,
            },
          };
          const junto = await repository.salvarEdicao(scope, id, mesclada, atual.edicao_versao);
          if (junto === null) naoEncontrado();
          r = junto;
        }
      }
      // Banco sem a 202610010074: durante o render a edição ainda é recusada.
      if (r === "conflito" && v.estado === "renderizando" && edicao.versao === v.edicao_versao) {
        throw new WorkspaceError(409, "renderizando", "Espere o vídeo ficar pronto para mudar a edição.");
      }
      if (r === "conflito") throw new WorkspaceError(409, "versao_antiga", "A edição mudou em outra aba. Recarregue para ver a versão nova.");
      if (r.estado === "pronto") await renderAutomatico(scope, id);
      else if (r.estado === "renderizando" && estaPreso(r)) await iniciarRender(scope, r);
      const ms = duracaoFinalMs(r.edicao!);
      return { edicao: r.edicao!, transcricao: r.transcricao!, duracao_final_s: Math.round(ms / 100) / 10, aviso: avisoDeDuracao(ms, r.edicao!.duracao_alvo_s) };
    },

    /** Resultado de uma tarefa do VPS (/api/render/pronto, assinatura já conferida). false: ticket inválido. */
    concluirRetorno,

    /** Cancela o envio ou apaga o vídeo, com os arquivos do R2. */
    async apagar(scope: Scope, id: string): Promise<void> {
      validScope(scope);
      if (!z.uuid().safeParse(id).success) naoEncontrado();
      const r = (await repository.apagar(scope, id)) ?? naoEncontrado();
      const cliente = deps.r2();
      if (!cliente) return;
      await Promise.all([
        r.upload_id ? cliente.abortarEnvio(r.r2_key, r.upload_id).catch(() => {}) : null,
        cliente.apagar(r.r2_key).catch(() => {}),
        r.mp4_key ? cliente.apagar(r.mp4_key).catch(() => {}) : null,
        cliente.apagar(chaveCapa(scope.workspaceId, id)).catch(() => {}),
        cliente.apagar(chaveAudio(scope.workspaceId, id)).catch(() => {}),
        cliente.apagar(chaveRostos(scope.workspaceId, id)).catch(() => {}),
        ...Array.from({ length: QUADROS_POR_VIDEO }, (_, i) => cliente.apagar(chaveQuadro(scope.workspaceId, id, i)).catch(() => {})),
      ]);
    },
  };
}

// ---------- Repositório Supabase ----------

const COLUNAS = "id, workspace_id, r2_key, nome, tipo, bytes, duracao_s, largura, altura, estado, erro, upload_id, roteiro_id, post_id, transcricao, edicao, edicao_versao, mp4_key, custos, criado_em, atualizado_em";
const numeroOuNulo = z.union([z.number(), z.string().transform(Number)]).nullable().catch(null);
const linhaSchema = z.object({
  id: z.uuid(),
  workspace_id: z.uuid(),
  r2_key: z.string(),
  nome: z.string(),
  tipo: z.enum(["video/mp4", "video/quicktime", "video/x-m4v", "video/webm", "video/3gpp"]),
  bytes: z.union([z.number(), z.string().transform(Number)]),
  duracao_s: numeroOuNulo,
  largura: numeroOuNulo,
  altura: numeroOuNulo,
  estado: z.enum(ESTADOS_VIDEO),
  erro: z.string().nullable().catch(null),
  upload_id: z.string().nullable().catch(null),
  roteiro_id: z.string().nullable().catch(null),
  post_id: z.string().nullable().catch(null),
  transcricao: transcricaoSchema.nullable().catch(null),
  edicao: edicaoVideoSchema.nullable().catch(null),
  edicao_versao: z.number().int().catch(0),
  mp4_key: z.string().nullable().catch(null),
  custos: z.record(z.string(), z.unknown()).catch({}),
  criado_em: z.string(),
  atualizado_em: z.string(),
});

export function videoDaLinha(data: unknown, scope: Scope): VideoGuardado {
  const r = linhaSchema.safeParse(data);
  if (!r.success || r.data.workspace_id !== scope.workspaceId) unavailable();
  const { workspace_id, ...v } = r.data;
  return { ...v, conta_id: workspace_id };
}

async function rpc(scope: Scope, nome: string, args: Record<string, unknown>): Promise<{ status?: unknown; video?: unknown; [k: string]: unknown }> {
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc(nome, { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, ...args });
  if (error || !data || typeof data !== "object") unavailable();
  return data as { status?: unknown; video?: unknown };
}

function resultado(scope: Scope, r: { status?: unknown; video?: unknown }): VideoGuardado | "conflito" | null {
  if (r.status === "missing") return null;
  if (r.status === "conflito") return "conflito";
  if (r.status !== "ok") unavailable();
  return videoDaLinha(r.video, scope);
}

export const supabaseVideoRepository: VideoRepository = {
  async criar(scope, dados) {
    const r = await rpc(scope, "criar_conta_video", { p_video: dados });
    if (r.status === "limite") return "limite";
    const v = resultado(scope, r);
    return v === "conflito" ? unavailable() : v;
  },
  async buscar(scope, id) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("conta_videos").select(COLUNAS).eq("workspace_id", scope.workspaceId).eq("id", id).maybeSingle();
    if (error) unavailable();
    return data ? videoDaLinha(data, scope) : null;
  },
  async listar(scope, limite) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("conta_videos")
      .select("id, workspace_id, r2_key, nome, tipo, bytes, duracao_s, largura, altura, estado, erro, upload_id, roteiro_id, post_id, edicao_versao, mp4_key, finalidade:custos->>finalidade, criado_em, atualizado_em")
      .eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(limite);
    if (error || !Array.isArray(data)) unavailable();
    return data.map(({ finalidade, ...l }) => videoDaLinha({ ...l, transcricao: null, edicao: null, custos: finalidade === "clipe" ? { finalidade } : {} }, scope));
  },
  async atualizar(scope, id, campos, de) {
    return resultado(scope, await rpc(scope, "atualizar_conta_video", { p_video_id: id, p_campos: campos, p_de: de }));
  },
  async salvarEdicao(scope, id, edicao, versaoEsperada) {
    return resultado(scope, await rpc(scope, "salvar_edicao_conta_video", { p_video_id: id, p_edicao: edicao, p_versao_esperada: versaoEsperada }));
  },
  async apagar(scope, id) {
    const r = await rpc(scope, "apagar_conta_video", { p_video_id: id });
    if (r.status === "missing") return null;
    if (r.status !== "ok" || typeof r.r2_key !== "string") unavailable();
    return { r2_key: r.r2_key as string, upload_id: (r.upload_id as string | null) ?? null, mp4_key: (r.mp4_key as string | null) ?? null };
  },
};

/** A amostra para a tela: link quando pronta e da versão atual da edição; pendente enquanto o servidor trabalha. */
function detalheDaAmostra(v: VideoGuardado, cliente: ClienteR2 | null): VideoDetalhe["amostra"] {
  const a = v.custos.amostra as { versao?: number; pronta?: boolean; erro?: string | null } | undefined;
  if (!a) return null;
  const atual = a.versao === v.edicao_versao;
  return {
    url: cliente && a.pronta && atual ? cliente.linkLeitura(chaveAmostra(v.conta_id, v.id), SEGUNDOS_LINK_LEITURA) : null,
    pendente: atual && !a.pronta && !a.erro,
    atual,
    erro: a.erro ?? null,
  };
}

// ---------- Dependências reais ----------

/** Roteiro pelo id ("<analise>-v<n>"): a análise da pauta traz os roteiros. */
async function roteiroDoVideo(scope: Scope, roteiroId: string | null | undefined): Promise<(NonNullable<ContextoEdicao["roteiro"]> & { viral_origem?: RoteiroVideo["viral_origem"] }) | null> {
  const m = roteiroId?.match(/^(.+)-v\d+$/);
  if (!m) return null;
  try {
    const pauta = await abrirPauta(scope, m[1]);
    const r = (pauta.analise.roteiros ?? []).find((x: RoteiroVideo) => x.id === roteiroId) as (RoteiroVideo & { gancho_tela?: string }) | undefined;
    return r ? { gancho: r.gancho, gancho_tela: r.gancho_tela, titulo: r.titulo, cenas: r.cenas.map((c) => ({ fala: c.fala })), viral_origem: r.viral_origem } : null;
  } catch {
    return null;
  }
}

/** O Reels de origem do roteiro com a leitura do vídeo e o DNA (do roteiro; o que faltar, do banco ou do arquivo). */
async function viralDoRoteiro(vo: RoteiroVideo["viral_origem"] | undefined): Promise<ContextoEdicao["viral"]> {
  if (!vo?.id) return null;
  let video = vo.video ?? null;
  let dna = vo.dna ?? null;
  if (!video || !dna) {
    const achado = (await carregarDnas([vo.id], (() => { try { return clienteServicoVideo(); } catch { return null; } })()).catch(() => null))?.get(vo.id);
    video ??= achado?.video ?? null;
    dna ??= achado?.dna ?? null;
  }
  return video || dna ? { id: vo.id, video, dna } : null;
}

/** Cor de destaque e fonte da marca (perfil da empresa, depois a paleta do contexto); nome da empresa como termo. */
async function contextoDoVideo(scope: Scope, v: VideoGuardado): Promise<ContextoEdicao> {
  const [roteiro, perfis, contexto] = await Promise.all([
    roteiroDoVideo(scope, v.roteiro_id),
    listarPerfis(scope).catch(() => []),
    carregarContexto(scope).then((c) => c.dados).catch(() => null),
  ]);
  const empresa = perfis.find((p) => p.tipo === "empresa")?.perfil as { nome?: string; marca?: { cores?: string[]; fontes?: string[] } } | undefined;
  const founder = perfis.find((p) => p.tipo === "founder")?.perfil as { nome?: string } | undefined;
  const cor = contexto?.contexto_empresa?.paleta?.destaque ?? empresa?.marca?.cores?.[0] ?? MARCA_PADRAO.cor;
  const termos = [empresa?.nome, contexto?.contexto_empresa?.empresa, founder?.nome].filter((t): t is string => !!t?.trim());
  const nicho = contexto?.contexto_empresa?.entendimento.nicho;
  const viral = await viralDoRoteiro(roteiro?.viral_origem).catch(() => null);
  const r = roteiro ? { gancho: roteiro.gancho, gancho_tela: roteiro.gancho_tela, titulo: roteiro.titulo, cenas: roteiro.cenas } : null;
  return {
    roteiro: r, viral, marca: { cor, fonte: empresa?.marca?.fontes?.[0] ?? MARCA_PADRAO.fonte }, fonte_marca: fonteDeTituloPropria(empresa?.marca?.fontes),
    termos: [...new Set(termos)], nicho: nicho && nicho !== "outro" ? nicho : null,
    ...(kitMarcaLigado() ? { kit_entrada: { brand: (empresaBrand(empresa) as BrandProfile | null), contexto: contexto?.contexto_empresa ?? null } } : {}),
  };
}

/** O perfil da empresa guardado já é o BrandProfile quando traz a paleta (perfis antigos só têm marca.cores): senão o kit usa o contexto confirmado. */
const empresaBrand = (e: unknown): unknown => (e && typeof e === "object" && "paleta" in e && "fontes" in e ? e : null);

/**
 * Fonte de título própria da marca, a regra da arte (render/planta.ts fontesDaPlanta): diferente da do corpo, fora das
 * genéricas e com arquivo no servidor de vídeo. Sem isso, o gancho usa a letra curada no estilo do viral.
 */
export function fonteDeTituloPropria(fontes: string[] | undefined): string | null {
  const [titulo, corpo] = (fontes ?? []).map((f) => f.split(",")[0].replace(/["']/g, "").trim());
  if (!titulo || !corpo || titulo.toLowerCase() === corpo.toLowerCase()) return null;
  if (/^(inter|arial|helvetica|roboto|system-ui|sans-serif|serif|times new roman|open sans)$/i.test(titulo)) return null;
  const noServidor = fonteDoVideo(titulo);
  return noServidor.toLowerCase() === titulo.toLowerCase() ? noServidor : null;
}

async function baixarDoR2(url: string): Promise<Uint8Array> {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`R2 ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Cliente de service role (retorno do VPS sem sessão; leitura dos padrões do nicho para o gancho). */
function clienteServicoVideo(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Dono do workspace (service role): o retorno do VPS não tem sessão. */
async function donoDoWorkspace(workspaceId: string): Promise<string | null> {
  if (!z.uuid().safeParse(workspaceId).success) return null;
  const c = clienteServicoVideo();
  const { data, error } = await c.from("workspaces").select("owner_user_id").eq("id", workspaceId).maybeSingle();
  const dono = (data as { owner_user_id?: unknown } | null)?.owner_user_id;
  return !error && typeof dono === "string" ? dono : null;
}

let provedor: ProvedorMidia | null = null;

const service = createVideoService(supabaseVideoRepository, {
  estornarCreditos: (scope, referencia, motivo) => estornarCreditos(scope, referencia, motivo),
  r2: () => r2(),
  transcricaoDisponivel: () => transcricaoVideoDisponivel(),
  midia: (concluir) => {
    const vps = configuracaoVps();
    if (vps) return provedorVps(vps);
    provedor ??= provedorLocal({ segundoPlano: emSegundoPlano, concluir: async (r) => { await concluir(r); } });
    return provedor;
  },
  transcrever: async (mp3, op) => {
    const t = await transcreverAudioVideo({ audio: mp3, nomeArquivo: "audio.mp3", mime: "audio/mpeg", termos: op.termos, duracao_s: op.duracao_s });
    // Fala que veio quase sem ponto ganha a pontuação de volta (só pontuação; palavra mudada é descartada).
    const inicioP = Date.now();
    const p = await pontuarSeFaltar(t.transcricao, provedorConfigurado("rapido"));
    return {
      transcricao: p.transcricao,
      custos: {
        transcricao: { provedor: t.provedor, modelo: t.modelo, usd: t.custo_usd, ms: t.ms },
        ...(p.pontuou || p.dolares ? { pontuacao: { pontuou: p.pontuou, usd: p.dolares, ms: Date.now() - inicioP } } : {}),
      },
    };
  },
  baixar: baixarDoR2,
  gancho: async (edicao, t, op) => {
    if (process.env.GANCHO_IA_VIDEO !== "1") return { edicao, custos: null };
    const r = await aplicarGanchoPelaIa(edicao, t, { nicho: op.nicho, temRoteiro: op.temRoteiro, cliente: clienteServicoVideo });
    return { edicao: r.edicao, custos: r.gancho ? { fonte: r.gancho.fonte, usd: r.gancho.dolares, motivo: r.gancho.motivo ?? "", padrao: r.gancho.padrao?.nome ?? null } : null };
  },
  escolherCapa: async (quadros) => {
    const inicio = Date.now();
    const imagens = (await Promise.all(quadros.map((q) => baixarDoR2(q.url).catch(() => null))));
    const validos = imagens.map((b, i) => ({ b, i })).filter((x): x is { b: Uint8Array; i: number } => !!x.b);
    const { valor, dolares } = await medirCusto(() => escolherQuadroDaCapa(provedorConfigurado("rapido"), validos.map((x) => x.b)));
    return { indice: valor.indice != null ? validos[valor.indice].i : null, motivo: valor.motivo, usd: dolares, ms: Date.now() - inicio, marca_dagua: valor.marca_dagua ?? null };
  },
  // Custo na tarefa video_capa (livro de custos).
  medirRosto: async (url) => comTarefa("video_capa", async () => medirRostoNaCapa(provedorConfigurado("rapido"), await baixarDoR2(url))),
  contexto: contextoDoVideo,
  editar: edicaoAutomatica,
  segredoTicket: () => segredoDoTicket(),
  retorno: () => `${appOrigin()}/api/render/pronto`,
  dono: donoDoWorkspace,
  comoServidor: (scope, fn) => comoServidor(scope, fn),
  presoMs: () => (configuracaoVps() ? PRESO_VPS_MS : PRESO_MS),
  gravacao: (scope, id) => supabaseConversaRepository.gravacao(scope, id),
  interpretar: (op) => pedirAjuste(op),
  agora: () => new Date(),
});

export const iniciarEnvioVideo = service.iniciarEnvio.bind(service);
export const retomarEnvioVideo = service.retomarEnvio.bind(service);
export const videoPronto = service.pronto.bind(service);
export const listarVideos = service.listar.bind(service);
export const listarClipesDoNegocio = service.listarClipes.bind(service);
export const clipesParaBroll = service.clipesParaBroll.bind(service);
export const detalheDoVideo = service.detalhe.bind(service);
export const lerEdicaoVideo = service.lerEdicao.bind(service);
export const salvarEdicaoVideo = service.salvarEdicao.bind(service);
export const apagarVideo = service.apagar.bind(service);
export const renderizarVideoDaConta = service.render.bind(service);
export const pedirAmostraDoVideo = service.amostra.bind(service);
export const linkParaBaixarVideo = service.linkParaBaixar.bind(service);
export const concluirTarefaDeVideo = service.concluirRetorno;
export const ajustarVideo = service.ajustar.bind(service);
export { ajustePedidoSchema };
