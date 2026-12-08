import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireScope } from "@/lib/auth/scope";
import { saveDraft } from "@/lib/workspace/drafts";
import type { DraftBody } from "@/lib/assinatura/contrato";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
const createSchema = z.object({ expectedVersion: z.literal(0), body: z.unknown() }).strict();

export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireScope();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "workspace/drafts" });
    const parsed = createSchema.safeParse(await privateBody(request, 155_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_draft", erro: "Rascunho inválido." }, 400);
    const draft = await saveDraft(scope, { expectedVersion: 0, body: parsed.data.body as DraftBody });
    return privateJson(draft, 201);
  } catch (error) { return privateError(error); }
}
