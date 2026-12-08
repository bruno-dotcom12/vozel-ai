import { z } from "zod";
import { PrivateHttpError, privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { lerCorpoLimitado } from "@/lib/contexto/requisicao";
import { concluirEnviosMidia, enviarMidias, listarMidias, MAX_ARQUIVOS_POR_ENVIO, MAX_BYTES_MULTIPART, STATUS_MIDIA, type ArquivoEnviado } from "@/lib/midias";
import { marcarCusto } from "@/lib/llm/medidor";
import { MAX_LISTAR_MIDIAS } from "@/lib/midias/contrato";

export const runtime = "nodejs";
// Responde assim que as fotos estão guardadas; a análise por visão termina depois (after), dentro deste prazo.
export const maxDuration = 120;

const filtroSchema = z.object({
  limite: z.coerce.number().int().min(1).max(MAX_LISTAR_MIDIAS).optional(),
  // Texto do post (gancho e título do slide): ordena pelo que combina.
  para: z.string().trim().max(500).optional(),
  status: z.enum(STATUS_MIDIA).optional(),
  // "1": só as que podem ir para um post (painel Fotos do editor).
  usaveis: z.enum(["1", "0"]).transform((v) => v === "1").optional(),
}).strict();

const envioSchema = z.object({ envios: z.array(z.uuid()).min(1).max(MAX_ARQUIVOS_POR_ENVIO) }).strict();

/** Mídias do dono, mais novas primeiro, com link assinado de 1 h. ?para=<texto> ordena pelo que combina. */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias" });
    const parsed = filtroSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return privateJson({ codigo: "invalid_filter", erro: "Filtro inválido." }, 400);
    return privateJson({ midias: await listarMidias(scope, parsed.data) });
  } catch (error) { return privateError(error); }
}

/** Arquivos do formulário (campo "arquivos" repetido), com teto do corpo inteiro. */
async function lerArquivos(request: Request, tipo: string): Promise<ArquivoEnviado[]> {
  let bytes: Uint8Array;
  try { bytes = await lerCorpoLimitado(request, MAX_BYTES_MULTIPART + 64 * 1024); }
  catch (e) {
    if (e && typeof e === "object" && "status" in e && e.status === 413)
      throw new PrivateHttpError(413, "grande", "As fotos passaram de 4 MB juntas. Envie menos de uma vez ou reduza antes.");
    throw new PrivateHttpError(400, "invalid_body", "Dados inválidos.");
  }
  let form: FormData;
  try { form = await new Response(bytes as BodyInit, { headers: { "content-type": tipo } }).formData(); }
  catch { throw new PrivateHttpError(400, "invalid_body", "Envio de fotos inválido."); }
  const out: ArquivoEnviado[] = [];
  for (const [k, v] of form.entries()) {
    if (k !== "arquivos" || !(v instanceof File)) throw new PrivateHttpError(400, "invalid_body", "Dados inválidos.");
    out.push({ nome: v.name, bytes: new Uint8Array(await v.arrayBuffer()) });
  }
  return out;
}

/**
 * Envia fotos: multipart com "arquivos" repetido (até 10, 4 MB juntas), ou JSON { envios: [id] } depois do envio
 * direto ao bucket (POST /api/conta/midias/envio). Responde 201 { midias, recusadas }; cada mídia nova vem "pendente"
 * e a tela acompanha por GET /api/conta/midias/<id>.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias" });
    const tipo = request.headers.get("content-type") ?? "";
    if (tipo.startsWith("multipart/form-data")) return privateJson(await enviarMidias(scope, await lerArquivos(request, tipo)), 201);
    if (tipo.startsWith("application/json")) {
      const parsed = envioSchema.safeParse(await privateBody(request, 4_000));
      if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Envios inválidos." }, 400);
      return privateJson(await concluirEnviosMidia(scope, parsed.data.envios), 201);
    }
    return privateJson({ codigo: "invalid_body", erro: "Envie as fotos como formulário." }, 415);
  } catch (error) { return privateError(error); }
}
