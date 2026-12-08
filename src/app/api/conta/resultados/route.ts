import { z } from "zod";
import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { montarResultados } from "@/lib/resultados";

export const runtime = "nodejs";

const analiseSchema = z.string().trim().min(1).max(80);

/**
 * Aba Resultados da conta: { posts, o_que_funcionou, falta_para_aprender, sinais, nicho } (RespostaResultados).
 * Posts publicados de todas as pautas, na ordem de salvamentos e compartilhamentos por alcance.
 * ?analise_id= (a pauta aberta na tela): o nicho do radar é o dela, se for da conta.
 */
export async function GET(request: Request) {
  try {
    const analise = analiseSchema.safeParse(new URL(request.url).searchParams.get("analise_id") ?? undefined);
    return privateJson(await montarResultados(await requireConta(), analise.success ? { analiseId: analise.data } : {}));
  } catch (error) { return privateError(error); }
}
