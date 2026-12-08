import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { novoSinalSchema } from "@/lib/resultados/contrato";
import { criarSinal, listarSinais } from "@/lib/resultados/sinais";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const filtroSchema = z.object({ dias: z.coerce.number().int().min(0).max(3650).optional() }).strict();

/** Sinais de negócio da conta, do mais novo para o mais antigo: { sinais }. ?dias=N (padrão 180; 0 = todos). */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/sinais" });
    const parsed = filtroSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return privateJson({ codigo: "invalid_filter", erro: "Filtro inválido." }, 400);
    return privateJson({ sinais: await listarSinais(scope, { dias: parsed.data.dias }) });
  } catch (error) { return privateError(error); }
}

/** "Chegou algo por causa de um post?": { tipo, texto?, analise_id?, post_id?, publicacao_id? } -> 201 { sinal }. */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/sinais" });
    const parsed = novoSinalSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_signal", erro: "Escolha o que chegou. O texto pode ter até 280 letras." }, 400);
    return privateJson({ sinal: await criarSinal(scope, parsed.data) }, 201);
  } catch (error) { return privateError(error); }
}
