// Rodada 12 (Lente): o serviço da revisão do vídeo gravado, que a rota GET /api/conta/videos/[id]/revisao usa (tela
// "O que melhorar" da Vitral). A primeira consulta depois que a transcrição existe marca "analisando" (RPC com trava:
// duas consultas ao mesmo tempo não disparam duas revisões) e roda em segundo plano: as checagens em código (revisao.ts)
// e, se houver chave, o "o que regravar" do Gemini com as medidas como fatos (revisao-gemini.ts). A IA falhou, a
// revisão sai só com as medidas. Guardada em conta_videos.revisao (202610020160).
// Largura e altura vêm do navegador (videoWidth/videoHeight, já com a rotação do celular aplicada).
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { comTarefa, medirCusto } from "@/lib/llm/medidor";
import { emSegundoPlano } from "@/lib/memoria";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { abrirPauta } from "@/lib/pautas";
import { WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import type { EstadoVideo, Palavra } from "./contrato";
import { r2 } from "./r2";
import { checagensDaGravacao, fatosParaIA, revisaoParaTela, type RevisaoVideo } from "./revisao";
import { revisarGravacaoGemini, type RevisaoGravacao, type RoteiroParaRevisao } from "./revisao-gemini";

/** Análise parada há mais que isso (o segundo plano morreu): a próxima consulta começa de novo. */
export const REVISAO_PARADA_MS = 5 * 60_000;
/** Acima disso o vídeo não vai ao Gemini (download e envio longos demais para o segundo plano): só as medidas. */
export const MAX_BYTES_IA = 100 * 1024 * 1024;
const MODELO_GEMINI_REVISAO = "gemini-3.8-flash";

export type RevisaoGuardada =
  | { estado: "analisando"; iniciada_em: string }
  | { estado: "pronta" | "erro"; revisao: RevisaoVideo; com_ia: boolean; custo_usd: number; feita_em: string };

export interface VideoParaRevisao {
  id: string;
  estado: EstadoVideo;
  r2_key: string;
  tipo: string;
  bytes: number;
  duracao_s: number | null;
  largura: number | null;
  altura: number | null;
  roteiro_id: string | null;
  transcricao: { palavras: Palavra[]; [k: string]: unknown } | null;
  revisao: RevisaoGuardada | null;
}

export type IaDaRevisao = (video: VideoParaRevisao, roteiro: RoteiroParaRevisao | null, fatos: string) => Promise<{ revisao: RevisaoGravacao | null; dolares: number }>;

export interface DependenciasRevisao {
  repo: {
    buscar(scope: Scope, id: string): Promise<VideoParaRevisao | null>;
    gravar(scope: Scope, id: string, revisao: RevisaoGuardada, iniciar: boolean): Promise<"ok" | "conflito" | "missing">;
  };
  roteiro(scope: Scope, roteiroId: string | null): Promise<RoteiroParaRevisao | null>;
  ia: IaDaRevisao | null;
  segundoPlano(nome: string, tarefa: () => Promise<unknown>): void;
  agora(): Date;
}

const ANALISANDO: RevisaoVideo = { estado: "analisando", pode_publicar: false, achados: [] };

export function createRevisaoService(deps: DependenciasRevisao) {
  async function rodar(scope: Scope, v: VideoParaRevisao): Promise<void> {
    const palavras = v.transcricao?.palavras ?? [];
    const roteiro = await deps.roteiro(scope, v.roteiro_id).catch(() => null);
    const checagens = checagensDaGravacao({
      info: { duracao_ms: Math.round((v.duracao_s ?? 0) * 1000), largura: v.largura ?? 0, altura: v.altura ?? 0, tem_audio: true },
      palavras,
      roteiro: roteiro ? { gancho: roteiro.gancho } : null,
    });
    let ia: RevisaoGravacao | null = null;
    let custo = 0;
    if (deps.ia && palavras.length) {
      try {
        const r = await deps.ia(v, roteiro, fatosParaIA(checagens));
        ia = r.revisao;
        custo = r.dolares;
      } catch (e) {
        console.error(`[video] revisão pela IA falhou ${e instanceof Error ? e.message.slice(0, 120) : "erro"}`);
      }
    }
    await deps.repo.gravar(scope, v.id, {
      estado: "pronta", revisao: revisaoParaTela(checagens, ia, palavras), com_ia: !!ia, custo_usd: Math.round(custo * 1e6) / 1e6, feita_em: deps.agora().toISOString(),
    }, false);
  }

  /** A revisão para a tela; null = sem revisão (a rota responde 404 e a seção some). */
  async function revisaoDoVideo(scope: Scope, id: string): Promise<RevisaoVideo | null> {
    const v = await deps.repo.buscar(scope, id);
    if (!v) throw new WorkspaceError(404, "not_found", "Vídeo não encontrado.");
    const r = v.revisao;
    if (r && r.estado !== "analisando") return r.revisao;
    if (!v.transcricao) return v.estado === "erro" ? null : ANALISANDO;
    if (r && deps.agora().getTime() - Date.parse(r.iniciada_em) <= REVISAO_PARADA_MS) return ANALISANDO;
    const status = await deps.repo.gravar(scope, id, { estado: "analisando", iniciada_em: deps.agora().toISOString() }, true);
    if (status === "missing") throw new WorkspaceError(404, "not_found", "Vídeo não encontrado.");
    if (status === "ok") {
      deps.segundoPlano("revisao-video", async () => {
        try {
          await rodar(scope, v);
        } catch (e) {
          // Sem revisão gravada, a próxima consulta depois de 5 minutos tenta de novo.
          console.error(`[video] revisão falhou ${e instanceof Error ? e.name : "erro"}`);
        }
      });
    }
    return ANALISANDO;
  }

  return { revisaoDoVideo };
}

// ---------- produção ----------

const numero = z.union([z.number(), z.string().transform(Number)]).nullable().catch(null);
const linhaSchema = z.object({
  id: z.string(),
  estado: z.string(),
  r2_key: z.string(),
  tipo: z.string(),
  bytes: z.union([z.number(), z.string().transform(Number)]),
  duracao_s: numero,
  largura: numero,
  altura: numero,
  roteiro_id: z.string().nullable().catch(null),
  transcricao: z.object({ palavras: z.array(z.object({ texto: z.string(), ini_ms: z.number(), fim_ms: z.number() }).passthrough()) }).passthrough().nullable().catch(null),
  revisao: z.union([
    z.object({ estado: z.literal("analisando"), iniciada_em: z.string() }),
    z.object({ estado: z.enum(["pronta", "erro"]), revisao: z.custom<RevisaoVideo>((x) => !!x && typeof x === "object"), com_ia: z.boolean().catch(false), custo_usd: z.number().catch(0), feita_em: z.string().catch("") }),
  ]).nullable().catch(null),
});

const repoSupabase: DependenciasRevisao["repo"] = {
  async buscar(scope, id) {
    if (!z.uuid().safeParse(id).success) return null;
    const { data, error } = await (await clientFor(scope)).from("conta_videos")
      .select("id, estado, r2_key, tipo, bytes, duracao_s, largura, altura, roteiro_id, transcricao, revisao")
      .eq("id", id).eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    if (!data) return null;
    const p = linhaSchema.safeParse(data);
    if (!p.success) unavailable();
    return p.data as VideoParaRevisao;
  },
  async gravar(scope, id, revisao, iniciar) {
    const { data, error } = await (await serviceFor(scope)).rpc("gravar_revisao_conta_video", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_video_id: id, p_revisao: revisao, p_iniciar: iniciar,
    });
    const status = (data as { status?: unknown } | null)?.status;
    if (error || (status !== "ok" && status !== "conflito" && status !== "missing")) unavailable();
    return status as "ok" | "conflito" | "missing";
  },
};

/** O roteiro do vídeo (id "<análise>-v<n>"), pela pauta, como em index.ts. */
async function roteiroDaPauta(scope: Scope, roteiroId: string | null): Promise<RoteiroParaRevisao | null> {
  const m = roteiroId?.match(/^(.+)-v\d+$/);
  if (!m) return null;
  const pauta = await abrirPauta(scope, m[1]);
  const r = (pauta.analise.roteiros ?? []).find((x: RoteiroVideo) => x.id === roteiroId);
  return r ? { gancho: r.gancho, cenas: r.cenas.map((c) => ({ fala: c.fala })) } : null;
}

/** O Gemini assiste ao original do R2 (sem chave, sem R2 ou vídeo grande demais: só as medidas). */
function iaGemini(env: Record<string, string | undefined> = process.env): IaDaRevisao | null {
  const chave = env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  const modelo = env.GEMINI_MODEL_REVISAO?.trim() || MODELO_GEMINI_REVISAO;
  return async (v, roteiro, fatos) => {
    const cliente = r2();
    if (!cliente || v.bytes > MAX_BYTES_IA) return { revisao: null, dolares: 0 };
    const resp = await fetch(cliente.linkLeitura(v.r2_key, 600));
    if (!resp.ok) throw new Error(`R2 HTTP ${resp.status}`);
    const video = new Uint8Array(await resp.arrayBuffer());
    const { valor } = await medirCusto(() => comTarefa("video:revisao", () =>
      revisarGravacaoGemini(video, v.tipo, roteiro ?? { gancho: "" }, { chave, modelo, fatos })));
    return { revisao: valor.revisao, dolares: valor.dolares };
  };
}

let padrao: ReturnType<typeof createRevisaoService> | null = null;

export function revisaoDoVideo(scope: Scope, id: string): Promise<RevisaoVideo | null> {
  padrao ??= createRevisaoService({ repo: repoSupabase, roteiro: roteiroDaPauta, ia: iaGemini(), segundoPlano: emSegundoPlano, agora: () => new Date() });
  return padrao.revisaoDoVideo(scope, id);
}
