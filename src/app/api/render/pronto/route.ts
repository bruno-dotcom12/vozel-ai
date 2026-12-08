import { after } from "next/server";
import { lerCorpoLimitado } from "@/lib/contexto/requisicao";
import { concluirTarefaDeVideo } from "@/lib/video";
import { CABECALHO_ASSINATURA, conferirAssinatura, lerRetorno } from "@/lib/video/tarefa-midia";
import { configuracaoVps, lerTicket } from "@/lib/video/tarefas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Responde logo; a transcrição (áudio) e a edição automática rodam depois (after).
export const maxDuration = 300;

const json = (dados: unknown, status: number) => Response.json(dados, { status, headers: { "cache-control": "no-store" } });

/**
 * Retorno do VPS de render (infra/render-vps): { id, tipo, video_id, ticket, ok, erro?, ms, fila_ms?, render? | audio? },
 * assinado com RENDER_VPS_SECRET no cabeçalho x-vozel-assinatura. 202: recebido (o VPS não tenta de novo); 401:
 * assinatura; 400: corpo ou ticket inválido; 404: VPS não configurado.
 */
export async function POST(request: Request) {
  const vps = configuracaoVps();
  if (!vps) return json({ erro: "Render externo desligado." }, 404);
  // A conta entra quando o retorno é concluído (comoServidor, com o dono do vídeo).
  marcarCusto({ rota: "render/pronto" });
  let corpo: string;
  try {
    corpo = new TextDecoder("utf-8", { fatal: true }).decode(await lerCorpoLimitado(request, 2_000_000));
  } catch {
    return json({ erro: "Corpo inválido." }, 400);
  }
  if (!conferirAssinatura(vps.segredo, corpo, request.headers.get(CABECALHO_ASSINATURA))) return json({ erro: "Assinatura inválida." }, 401);
  let bruto: unknown;
  try { bruto = JSON.parse(corpo); } catch { return json({ erro: "Corpo inválido." }, 400); }
  const retorno = lerRetorno(bruto);
  if (!retorno || !lerTicket(retorno.ticket, vps.segredo)) return json({ erro: "Retorno inválido." }, 400);
  after(async () => {
    try {
      await concluirTarefaDeVideo(retorno);
    } catch (e) {
      console.error(`[video] retorno do vps falhou ${e instanceof Error ? e.name : "erro"}`);
    }
  });
  return json({ ok: true }, 202);
}
