import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import {
  alimentarMemoria,
  fonteIdDoTexto,
  gravarItensMemoria,
  lerEstiloMemoria,
  limiteDoTexto,
  listarMemoria,
  PERFIS_MEMORIA,
  TIPOS_MEMORIA,
} from "@/lib/memoria";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;

const filtroSchema = z.object({
  perfil: z.enum(PERFIS_MEMORIA).optional(),
  tipo: z.enum(TIPOS_MEMORIA).optional(),
  ativo: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  limite: z.coerce.number().int().min(1).max(500).optional(),
}).strict();

// Texto livre passa pelo extrator. Com tipo, o founder está escrevendo o item ele mesmo: grava como veio.
const postSchema = z.object({
  texto: z.string().trim().min(3).max(6000),
  perfil: z.enum(PERFIS_MEMORIA).optional(),
  tipo: z.enum(TIPOS_MEMORIA).optional(),
}).strict().refine((b) => !b.tipo || b.texto.length <= limiteDoTexto(b.tipo), { message: "Item direto tem até 700 caracteres (história e cliente) ou 400 (os demais)." });

/**
 * O que a memória sabe do founder e da empresa, com o estilo guardado de cada perfil.
 * Filtros dos itens: ?perfil=founder|empresa&tipo=...&ativo=true|false&limite=N.
 */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/memoria" });
    const parsed = filtroSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return privateJson({ codigo: "invalid_filter", erro: "Filtro inválido." }, 400);
    const [itens, estilo] = await Promise.all([listarMemoria(scope, parsed.data), lerEstiloMemoria(scope)]);
    return privateJson({ itens, estilo });
  } catch (error) { return privateError(error); }
}

/** Adiciona à memória um texto escrito pelo founder (fonte "manual"). */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/memoria" });
    const parsed = postSchema.safeParse(await privateBody(request, 20_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_memory", erro: "Texto inválido." }, 400);
    const { texto, perfil, tipo } = parsed.data;
    if (tipo) {
      const r = await gravarItensMemoria(scope, {
        fonte: "manual",
        fonte_id: fonteIdDoTexto("manual", "item", texto),
        itens: [{ tipo, perfil: perfil ?? "founder", texto, texto_original: texto }],
      });
      return privateJson({ extraidos: 1, inseridos: r.inseridos, ids: r.ids, estilo: false }, 201);
    }
    return privateJson(await alimentarMemoria(scope, { texto, fonte: "manual", fonte_id: fonteIdDoTexto("manual", "texto", texto), perfil }), 201);
  } catch (error) { return privateError(error); }
}
