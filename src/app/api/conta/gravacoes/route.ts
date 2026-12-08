import { z } from "zod";
import { PrivateHttpError, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { lerCorpoLimitado } from "@/lib/contexto/requisicao";
import { criarEtapas, FONTES_GRAVACAO, linkParaOuvirGravacao, listarGravacoes, MAX_BYTES_AUDIO, MAX_SEGUNDOS_AUDIO, registrarGravacao } from "@/lib/gravacoes";
import { PERFIS_MEMORIA } from "@/lib/memoria";
import { reserveGravacaoFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Responde assim que o áudio está guardado e registrado; a transcrição, a resposta da entrevista e a memória
// terminam depois da resposta (after), dentro deste mesmo prazo.
export const maxDuration = 60;

/** Corpo inteiro: o áudio (até 4 MB) mais os campos do formulário. Abaixo dos 4,5 MB da Vercel. */
const MAX_CORPO = MAX_BYTES_AUDIO + 64 * 1024;

const booleano = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");
const camposSchema = z.object({
  fonte: z.enum(FONTES_GRAVACAO),
  perfil: z.enum(PERFIS_MEMORIA).optional(),
  pergunta: z.string().trim().max(500).optional(),
  entrevista_id: z.uuid().optional(),
  pergunta_id: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
  alimentar_memoria: booleano.default(true),
  // Duração medida pela tela. O teto de 5 min vale também aqui: acima disso, nem sobe.
  duracao_s: z.coerce.number().finite().min(0).max(MAX_SEGUNDOS_AUDIO).optional(),
}).strict();

const filtroSchema = z.object({
  fonte: z.enum(FONTES_GRAVACAO).optional(),
  entrevista_id: z.uuid().optional(),
  limite: z.coerce.number().int().min(1).max(100).optional(),
  ouvir: z.uuid().optional(),
}).strict();

/**
 * Gravações do dono, mais novas primeiro (sem URL do áudio). ?ouvir=<id> devolve um link assinado de 2 minutos.
 * Filtros: ?fonte=...&entrevista_id=...&limite=N.
 */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/gravacoes" });
    const parsed = filtroSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return privateJson({ codigo: "invalid_filter", erro: "Filtro inválido." }, 400);
    const { ouvir, ...filtro } = parsed.data;
    if (ouvir) return privateJson(await linkParaOuvirGravacao(scope, ouvir));
    return privateJson({ gravacoes: await listarGravacoes(scope, filtro) });
  } catch (error) { return privateError(error); }
}

/** Corpo do formulário, lido com teto de tamanho. */
async function lerFormulario(request: Request, tipo: string): Promise<FormData | null> {
  let bytes: Uint8Array;
  try { bytes = await lerCorpoLimitado(request, MAX_CORPO); }
  catch (e) {
    if (e && typeof e === "object" && "status" in e && e.status === 413) throw new PrivateHttpError(413, "audio_grande", "O áudio passou de 4 MB. Grave um trecho mais curto.");
    throw new PrivateHttpError(400, "invalid_body", "Dados inválidos.");
  }
  try { return await new Response(bytes as BodyInit, { headers: { "content-type": tipo } }).formData(); }
  catch { return null; }
}

/**
 * Recebe o áudio (multipart: audio, fonte, perfil?, pergunta?, entrevista_id?, pergunta_id?, alimentar_memoria?,
 * duracao_s?), guarda no bucket privado, registra como "pendente" e responde 202 { id, status, duracao_s }.
 * A tela acompanha por GET /api/conta/gravacoes/<id>. Cada gravação deixa uma linha "[gravacao] etapas" no log.
 */
export async function POST(request: Request) {
  const etapas = criarEtapas();
  try {
    requireAppOrigin(request);
    const scope = await etapas.medir("sessao", () => requireConta());
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/gravacoes" });
    const tipo = request.headers.get("content-type") ?? "";
    if (!tipo.startsWith("multipart/form-data")) return privateJson({ codigo: "invalid_body", erro: "Envie o áudio como formulário." }, 415);
    const form = await etapas.medir("corpo", () => lerFormulario(request, tipo));
    if (!form) return privateJson({ codigo: "invalid_body", erro: "Envio de áudio inválido." }, 400);

    const audio = form.get("audio");
    const campos: Record<string, string> = {};
    for (const [k, v] of form.entries()) {
      if (k === "audio") continue;
      if (typeof v !== "string" || k in campos) return privateJson({ codigo: "invalid_body", erro: "Dados inválidos." }, 400);
      campos[k] = v;
    }
    const parsed = camposSchema.safeParse(campos);
    if (!(audio instanceof File) || form.getAll("audio").length !== 1 || !parsed.success)
      return privateJson({ codigo: "invalid_body", erro: "Dados inválidos." }, 400);
    const c = parsed.data;
    if (c.fonte === "entrevista" && !c.entrevista_id)
      return privateJson({ codigo: "invalid_body", erro: "Resposta de entrevista precisa da entrevista." }, 400);
    if (c.pergunta_id && c.fonte !== "entrevista")
      return privateJson({ codigo: "invalid_body", erro: "Dados inválidos." }, 400);

    const r = await registrarGravacao(scope, {
      audio: new Uint8Array(await audio.arrayBuffer()),
      mimeDeclarado: audio.type,
      duracao_s: c.duracao_s ?? null,
      fonte: c.fonte,
      perfil: c.perfil,
      pergunta: c.pergunta || undefined,
      entrevista_id: c.entrevista_id,
      pergunta_id: c.pergunta_id,
      alimentar_memoria: c.alimentar_memoria,
    }, () => reserveGravacaoFrequency(scope), etapas);
    return privateJson(r, 202);
  } catch (error) { return privateError(error); }
}
