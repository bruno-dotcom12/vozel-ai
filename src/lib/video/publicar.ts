// Publicar o vídeo como Reels pela Zernio (Rodada 7), com as mesmas checagens e a mesma tabela de publicações da
// Rodada 5. O MP4 e a capa vão por link assinado do R2 com 7 dias (a Zernio busca na hora de publicar). Sem limite de
// 6 dias (decisão do Bruno, 01/10): o Reels agendado para mais de ~24 h fica guardado aqui (publicacoes.legenda,
// zernio_post_id null, migração 202610010073) e o cron de hora em hora (/api/cron/reels-agendados) manda na véspera,
// com link novo. Na tabela publicacoes o vídeo entra com analise_id "video:<id>" e post_id <id>: uma publicação ativa
// por vídeo e rede, e o "texto já publicado nesta conta" vale entre posts e vídeos.
import type { Scope } from "@/lib/assinatura/contrato";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { abrirPauta } from "@/lib/pautas";
import {
  ErroPublicacao,
  motivoDoErro,
  supabasePublicacaoRepository,
  zernioDisponivel,
  type Publicacao,
  type PublicacaoRepository,
} from "@/lib/publicacao";
import {
  checarPublicacao,
  dataCurta,
  deBrasilia,
  estadoDoPost,
  FUSO,
  hashDoTexto,
  horaLocal,
  sugerirHorarioComFonte,
  type ProblemaPublicacao,
} from "@/lib/publicacao/regras";
import * as zernioApi from "@/lib/publicacao/zernio";
import type { PostGerado } from "@/lib/types";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { comoServidor } from "@/lib/workspace/servidor";

import { duracaoFinalMs, RENDER, type PublicarVideoPedido } from "./contrato";
import { chaveCapa, supabaseVideoRepository, type VideoGuardado, type VideoRepository } from "./index";
import { r2, type ClienteR2 } from "./r2";

/** Validade do link do MP4 e da capa entregues à Zernio (o máximo do SigV4). */
export const SEGUNDOS_LINK_ZERNIO = 7 * 24 * 3600;
/**
 * Reels agendado para mais longe que isto fica guardado aqui; o cron (de hora em hora) manda à Zernio quando faltar
 * isto ou menos, com link novo. 25 h: o cron passa pelo menos uma vez entre 25 h e 24 h antes.
 */
export const ANTECEDENCIA_ENVIO_MS = 25 * 3600e3;
/** Teto de sanidade do agendamento (data digitada errada). */
export const MAX_DIAS_AGENDAR = 90;
export const MIN_DURACAO_REELS_S = 3;

export const analiseDoVideo = (id: string) => `video:${id}`;

export interface ChecagemVideo {
  problemas: ProblemaPublicacao[];
  sugestao_horario: string | null;
  sugestao_fonte: "calendario" | "janela" | null;
  /** O horário do calendário do roteiro (ISO); null sem agenda. */
  calendario_horario: string | null;
  conta: { id: string; nome: string } | null;
  peca: { legenda: string; laminas: number };
  /** A publicação ativa ou a última deste vídeo, para a tela mostrar o estado. */
  publicacao: Publicacao | null;
}

/** Reels guardado esperando a véspera, com a conta dona (o cron roda sem sessão). */
export interface ReelsGuardado {
  publicacao: Publicacao & { legenda: string | null };
  workspace_id: string;
  dono: string | null;
}

export interface DependenciasPublicarVideo {
  videos: Pick<VideoRepository, "buscar">;
  publicacoes: Pick<PublicacaoRepository, "redes" | "textoNaConta" | "criar" | "atualizar" | "publicacoes">;
  zernio: Pick<typeof zernioApi, "criarPost" | "cancelarPost" | "reagendarPost">;
  /** Reels guardados que já estão na hora de ir para a Zernio (agendado_para até `ate`), mais cedo primeiro. */
  guardados?: (ate: string, limite: number) => Promise<ReelsGuardado[]>;
  comoServidor?: <T>(scope: Scope, fn: () => Promise<T>) => Promise<T>;
  disponivel: () => { disponivel: boolean; motivo?: string };
  r2: () => ClienteR2 | null;
  roteiro: (scope: Scope, roteiroId: string | null | undefined) => Promise<Pick<RoteiroVideo, "legenda" | "agenda"> | null>;
  agora: () => Date;
}

/**
 * Checagens do Reels: as da Rodada 5 sobre a legenda (conta, tique de IA, [PREENCHER], hashtags, link, tamanho, texto
 * repetido) e as do vídeo (gerado com a edição atual, entre 3 e 90 s).
 */
export function checarVideo(e: { video: VideoGuardado; legenda: string; conta: { id: string; nome: string } | null; jaPublicado: boolean }): ProblemaPublicacao[] {
  const post = { gancho: "", slides: [], legendas: {}, hashtags: [], precisa_revisao: [] } as unknown as PostGerado;
  const out: ProblemaPublicacao[] = [];
  if (e.video.estado !== "renderizado" || !e.video.mp4_key) {
    out.push({ codigo: "sem_mp4", mensagem: "Gere o vídeo final antes de publicar.", bloqueia: true });
  }
  const ms = e.video.edicao ? duracaoFinalMs(e.video.edicao) : 0;
  if (e.video.edicao && ms < MIN_DURACAO_REELS_S * 1000) out.push({ codigo: "sem_arte", mensagem: `O Reels precisa de pelo menos ${MIN_DURACAO_REELS_S} segundos.`, bloqueia: true });
  if (ms > RENDER.max_duracao_s * 1000) out.push({ codigo: "sem_arte", mensagem: `O Reels vai até ${RENDER.max_duracao_s} segundos. Corte mais um pouco.`, bloqueia: true });
  // Rodada 8 (A4): marca d'água de outro app, vista pela IA junto com a capa (custos.capa.marca_dagua).
  const marcaDagua = (e.video.custos?.capa as { marca_dagua?: unknown } | undefined)?.marca_dagua;
  const regras = checarPublicacao({
    post, rede: "instagram", legenda: e.legenda, aprovado: true, conta: e.conta, laminas: 1, jaPublicado: e.jaPublicado, revisado: true,
    a4: { marcaDagua: typeof marcaDagua === "string" && marcaDagua ? marcaDagua : null },
  });
  return [...out, ...regras];
}

function indisponivel(motivo?: string): never {
  throw new ErroPublicacao(503, "publicacao_indisponivel", motivo ?? "Publicar nas redes não está disponível agora.");
}

export function createPublicarVideoService(deps: DependenciasPublicarVideo) {
  async function video(scope: Scope, id: string): Promise<VideoGuardado> {
    validScope(scope);
    const v = /^[0-9a-f-]{36}$/i.test(id) ? await deps.videos.buscar(scope, id) : null;
    if (!v) throw new WorkspaceError(404, "not_found", "Vídeo não encontrado.");
    return v;
  }

  async function montar(scope: Scope, v: VideoGuardado, legendaPedida: string | null) {
    const [redes, roteiro, publicacoes] = await Promise.all([
      deps.publicacoes.redes(scope),
      deps.roteiro(scope, v.roteiro_id).catch(() => null),
      deps.publicacoes.publicacoes(scope, analiseDoVideo(v.id)),
    ]);
    const conta = redes.find((r) => r.rede === "instagram") ?? null;
    const legenda = (legendaPedida ?? roteiro?.legenda ?? "").trim();
    const hash = hashDoTexto(legenda);
    const jaPublicado = conta && legenda ? await deps.publicacoes.textoNaConta(scope, conta.conta_id, hash, { analiseId: analiseDoVideo(v.id), postId: v.id }) : false;
    const contaTela = conta ? { id: conta.id, nome: conta.nome ?? conta.usuario ?? "Instagram" } : null;
    const problemas = checarVideo({ video: v, legenda, conta: contaTela, jaPublicado });
    const slot = roteiro?.agenda ? { data: roteiro.agenda.data, horario: roteiro.agenda.horario, rede: "instagram" } : null;
    const ativa = publicacoes.find((p) => ["agendado", "publicando", "publicado"].includes(p.estado)) ?? publicacoes[0] ?? null;
    const calendario = slot && /^\d{2}:\d{2}/.test(slot.horario ?? "") ? deBrasilia(slot.data, slot.horario.slice(0, 5)) : null;
    // O horário do calendário do roteiro quando ainda está pela frente; senão, a janela da rede.
    const s = sugerirHorarioComFonte("instagram", deps.agora(), slot, []);
    return { conta, contaTela, legenda, hash, problemas, sugestao: s, calendario, publicacao: ativa };
  }

  return {
    /** GET /api/conta/videos/{id}/publicar. `legenda`: a que está na tela (sem ela, a do roteiro). */
    async checar(scope: Scope, id: string, legenda: string | null = null): Promise<ChecagemVideo> {
      const v = await video(scope, id);
      const m = await montar(scope, v, legenda);
      return {
        problemas: m.problemas,
        sugestao_horario: m.sugestao.iso,
        sugestao_fonte: m.sugestao.fonte === "calendario" ? "calendario" : "janela",
        calendario_horario: m.calendario,
        conta: m.contaTela,
        peca: { legenda: m.legenda, laminas: v.estado === "renderizado" ? 1 : 0 },
        publicacao: m.publicacao,
      };
    },

    /**
     * Publica agora (quando null) ou agenda (5 min a 90 dias). Só com o vídeo gerado e sem problema na checagem. Mais de
     * ~24 h à frente: fica guardado (estado agendado, sem id da Zernio) e o cron manda na véspera.
     */
    async publicar(scope: Scope, id: string, pedido: PublicarVideoPedido): Promise<Publicacao> {
      const d = deps.disponivel();
      if (!d.disponivel) indisponivel(d.motivo);
      const quando = pedido.quando ? horarioValido(pedido.quando, deps.agora()) : null;
      const v = await video(scope, id);
      if (!deps.r2()) indisponivel("O vídeo ainda não está disponível para publicar.");
      const m = await montar(scope, v, pedido.legenda);
      if (!m.conta) throw new ErroPublicacao(409, "sem_conta_da_rede", "Conecte o seu Instagram em Sobre você, em Suas redes.");
      if (m.problemas.some((p) => p.bloqueia)) throw new ErroPublicacao(422, "checagem", "O vídeo tem algo a ajustar antes de publicar.", { problemas: m.problemas });
      const r = await deps.publicacoes.criar(scope, {
        analise_id: analiseDoVideo(v.id), post_id: v.id, rede: "instagram", conta_id: m.conta.conta_id,
        estado: quando ? "agendado" : "publicando", agendado_para: quando, texto_hash: m.hash, legenda: m.legenda,
      });
      if (r.status === "missing") throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      if (r.status === "conflito") throw new ErroPublicacao(409, "ja_agendado", "Este vídeo já está agendado ou publicado no Instagram.");
      if (quando && !naVespera(quando, deps.agora())) return r.publicacao;
      return enviar(scope, v, r.publicacao, m.legenda, quando);
    },

    /**
     * Muda o horário de um Reels agendado. Guardado: só troca o horário (e manda já, se caiu na véspera). Já na Zernio:
     * tira de lá e faz o mesmo, com link novo. Agendado antes da migração 202610010073 (sem legenda guardada): muda o
     * horário na própria Zernio.
     */
    async reagendar(scope: Scope, pub: Publicacao & { legenda?: string | null }, quandoPedido: string): Promise<Publicacao> {
      validScope(scope);
      if (pub.estado !== "agendado") throw new ErroPublicacao(409, "nao_agendado", "Só dá para mudar o horário de uma publicação agendada.");
      const quando = horarioValido(quandoPedido, deps.agora());
      const d = deps.disponivel();
      if (!d.disponivel) indisponivel(d.motivo);
      if (!pub.legenda) {
        if (!pub.zernio_post_id) throw new ErroPublicacao(409, "nao_agendado", "Só dá para mudar o horário de uma publicação agendada.");
        await deps.zernio.reagendarPost(pub.zernio_post_id, { local: horaLocal(quando), fuso: FUSO }).catch((e: unknown) => {
          throw new ErroPublicacao(502, "rede_falhou", motivoDoErro(e), { motivo: motivoDoErro(e) });
        });
        return (await deps.publicacoes.atualizar(scope, pub.id, { agendado_para: quando })) ?? { ...pub, agendado_para: quando };
      }
      if (pub.zernio_post_id) {
        try {
          await deps.zernio.cancelarPost(pub.zernio_post_id);
        } catch (e) {
          if (!(e instanceof zernioApi.ErroZernio && e.status === 404)) throw new ErroPublicacao(502, "rede_falhou", motivoDoErro(e), { motivo: motivoDoErro(e) });
        }
      }
      const guardado = (await deps.publicacoes.atualizar(scope, pub.id, { zernio_post_id: null, agendado_para: quando })) ?? { ...pub, zernio_post_id: null, agendado_para: quando };
      if (!naVespera(quando, deps.agora())) return guardado;
      return enviar(scope, await video(scope, pub.post_id), guardado, pub.legenda, quando);
    },

    /**
     * Cron de hora em hora: manda à Zernio os Reels guardados que chegaram à véspera, com link novo. Vídeo apagado ou
     * não gerado, ou conta desconectada: a publicação vira "falhou" com o motivo. Nunca lança; devolve só contagens.
     */
    async enviarGuardados(op: { limite?: number; prazoMs?: number } = {}): Promise<{ enviados: number; falharam: number; pendentes: number }> {
      const inicio = Date.now();
      const agora = deps.agora();
      if (!deps.guardados || !deps.disponivel().disponivel) return { enviados: 0, falharam: 0, pendentes: 0 };
      const lista = await deps.guardados(new Date(agora.getTime() + ANTECEDENCIA_ENVIO_MS).toISOString(), op.limite ?? 50);
      let enviados = 0;
      let falharam = 0;
      for (const g of lista) {
        if (op.prazoMs && Date.now() - inicio > op.prazoMs) break;
        if (!g.dono) continue;
        const scope = { userId: g.dono, workspaceId: g.workspace_id };
        const rodar = deps.comoServidor ?? (<T>(_s: Scope, fn: () => Promise<T>) => fn());
        const ok = await rodar(scope, async () => {
          const falhar = async (motivo: string) => {
            await deps.publicacoes.atualizar(scope, g.publicacao.id, { estado: "falhou", motivo }).catch(() => null);
            return false;
          };
          if (!g.publicacao.legenda) return falhar("Não achamos a legenda deste Reels. Agende de novo.");
          const v = await deps.videos.buscar(scope, g.publicacao.post_id).catch(() => null);
          if (!v || v.estado !== "renderizado" || !v.mp4_key) return falhar("O vídeo não está mais pronto. Gere o vídeo e agende de novo.");
          const redes = await deps.publicacoes.redes(scope).catch(() => []);
          if (!redes.some((r) => r.rede === "instagram" && r.conta_id === g.publicacao.conta_id)) return falhar("O Instagram desta publicação foi desconectado. Conecte de novo e agende.");
          // Passou do horário (o cron atrasou): publica agora.
          const quando = g.publicacao.agendado_para && new Date(g.publicacao.agendado_para).getTime() > deps.agora().getTime() + 2 * 60e3 ? g.publicacao.agendado_para : null;
          return enviar(scope, v, g.publicacao, g.publicacao.legenda, quando).then(() => true, () => false);
        }).catch(() => false);
        if (ok) enviados++;
        else falharam++;
      }
      return { enviados, falharam, pendentes: Math.max(0, lista.length - enviados - falharam) };
    },
  };

  /** Manda o Reels à Zernio (link novo do MP4 e da capa, 7 dias) e grava o id. Falha vira "falhou" com o motivo. */
  async function enviar(scope: Scope, v: VideoGuardado, pub: Publicacao, legenda: string, quando: string | null): Promise<Publicacao> {
    const cliente = deps.r2();
    if (!cliente) indisponivel("O vídeo ainda não está disponível para publicar.");
    const temCapa = (v.custos.render as { capa?: boolean } | undefined)?.capa === true;
    try {
      const criado = await deps.zernio.criarPost({
        texto: legenda, rede: "instagram", contaId: pub.conta_id, imagens: [],
        video: {
          url: cliente.linkLeitura(v.mp4_key!, SEGUNDOS_LINK_ZERNIO),
          capa: temCapa ? cliente.linkLeitura(chaveCapa(v.conta_id, v.id), SEGUNDOS_LINK_ZERNIO) : null,
        },
        quando: quando ? { local: horaLocal(quando), fuso: FUSO } : null,
        // Com o horário na chave: o mesmo Reels reagendado não volta como o post que a Zernio já apagou.
        idempotencia: `${pub.id}-${pub.tentativas}-${quando ?? "agora"}`,
      });
      const lido = estadoDoPost(criado, pub.conta_id);
      const estado = lido.estado === "publicando" && quando ? "agendado" : lido.estado;
      return (await deps.publicacoes.atualizar(scope, pub.id, { zernio_post_id: criado._id, ...lido, estado })) ?? pub;
    } catch (e) {
      if (e instanceof ErroPublicacao) throw e;
      const motivo = motivoDoErro(e);
      console.error(`[video] reels recusado ${e instanceof zernioApi.ErroZernio ? `${e.status} ${e.code ?? "-"}` : e instanceof Error ? e.name : "erro"}`);
      await deps.publicacoes.atualizar(scope, pub.id, { estado: "falhou", motivo }).catch(() => null);
      throw new ErroPublicacao(502, "rede_falhou", motivo, { motivo, publicacao_id: pub.id });
    }
  }
}

/** Horário pedido (ISO) validado: de 5 minutos a 90 dias à frente. */
function horarioValido(pedido: string, agora: Date): string {
  const t = new Date(pedido).getTime();
  if (Number.isNaN(t)) throw new ErroPublicacao(400, "horario_invalido", "Horário inválido.");
  if (t < agora.getTime() + 5 * 60e3) throw new ErroPublicacao(400, "horario_invalido", "Escolha um horário daqui a pelo menos 5 minutos.");
  const teto = agora.getTime() + MAX_DIAS_AGENDAR * 86400e3;
  if (t > teto) throw new ErroPublicacao(400, "horario_invalido", `Dá para agendar até ${dataCurta(new Date(teto))}. Escolha uma data mais perto.`);
  return new Date(t).toISOString();
}

/** O horário já está na véspera: vai para a Zernio agora; senão, fica guardado para o cron. */
const naVespera = (quando: string, agora: Date) => new Date(quando).getTime() - agora.getTime() <= ANTECEDENCIA_ENVIO_MS;

/** Legenda e agenda do roteiro que o founder gravou ("<analise>-v<n>"). */
async function roteiroDaPauta(scope: Scope, roteiroId: string | null | undefined): Promise<Pick<RoteiroVideo, "legenda" | "agenda"> | null> {
  const m = roteiroId?.match(/^(.+)-v\d+$/);
  if (!m) return null;
  const pauta = await abrirPauta(scope, m[1]);
  const r = (pauta.analise.roteiros ?? []).find((x) => x.id === roteiroId);
  return r ? { legenda: r.legenda, agenda: r.agenda } : null;
}

/** Reels guardados até `ate` (service role: o cron não tem sessão), com o dono de cada conta. */
async function guardadosNoBanco(ate: string, limite: number): Promise<ReelsGuardado[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.from("publicacoes").select("*").eq("estado", "agendado").is("zernio_post_id", null)
    .like("analise_id", "video:%").lte("agendado_para", ate).order("agendado_para", { ascending: true }).limit(limite);
  if (error || !Array.isArray(data)) throw new Error(`guardados ${error?.code ?? "sem dados"}`);
  const linhas = data as (Publicacao & { workspace_id: string; legenda: string | null })[];
  const ws = [...new Set(linhas.map((l) => l.workspace_id))];
  const donos = new Map<string, string>();
  if (ws.length) {
    const w = await c.from("workspaces").select("id, owner_user_id").in("id", ws);
    for (const x of (w.data ?? []) as { id: string; owner_user_id: string | null }[]) if (x.owner_user_id) donos.set(x.id, x.owner_user_id);
  }
  return linhas.map((l) => ({ publicacao: l, workspace_id: l.workspace_id, dono: donos.get(l.workspace_id) ?? null }));
}

const service = createPublicarVideoService({
  videos: supabaseVideoRepository,
  publicacoes: supabasePublicacaoRepository,
  zernio: zernioApi,
  disponivel: zernioDisponivel,
  r2: () => r2(),
  roteiro: roteiroDaPauta,
  agora: () => new Date(),
  guardados: guardadosNoBanco,
  comoServidor: (scope, fn) => comoServidor(scope, fn),
});

export const checarPublicacaoDoVideo = service.checar.bind(service);
export const publicarVideo = service.publicar.bind(service);
export const reagendarReels = service.reagendar.bind(service);
export const enviarReelsGuardados = service.enviarGuardados.bind(service);
