// Material por DM (Rodada 11): o serviço ligado ao banco (tabela material_dm, migração 202610020130), ao R2 e ao PDF.
// O envio do Ocre usa materialAprovado(scope, postId) e urlDoMaterial(token, origemApp) (src/lib/material/token.ts).
import { appOrigin } from "@/lib/assinatura/config";
import type { Scope } from "@/lib/assinatura/contrato";
import { demoPorId } from "@/lib/engine/demo";
import { comoDataUri } from "@/lib/render/imagens";
import { store } from "@/lib/store";
import { r2 } from "@/lib/video/r2";
import { serviceFor, unavailable } from "@/lib/workspace/repository";
import { pdfDoMaterial } from "./pdf";
import { analiseDoPost, createMaterialService, type LinhaMaterial, type MaterialRepository } from "./servico";

export { urlDoMaterial } from "./token";

const CAMPOS = "analise_id, post_id, palavra, texto_dm, contato, pdf_chave, aprovado_em, atualizado_em";

function linhaDe(d: unknown): LinhaMaterial {
  const x = d as Record<string, unknown>;
  const c = (x.contato ?? {}) as { tipo?: unknown; valor?: unknown };
  return {
    analise_id: String(x.analise_id), post_id: String(x.post_id), palavra: String(x.palavra), texto_dm: String(x.texto_dm),
    contato: { tipo: c.tipo === "agenda" || c.tipo === "site" ? c.tipo : "whatsapp", valor: typeof c.valor === "string" ? c.valor : "" },
    pdf_chave: typeof x.pdf_chave === "string" ? x.pdf_chave : null,
    aprovado_em: typeof x.aprovado_em === "string" ? x.aprovado_em : null,
    atualizado_em: String(x.atualizado_em ?? ""),
  };
}

export const supabaseMaterialRepository: MaterialRepository = {
  async ler(scope: Scope, analiseId: string, postId: string) {
    // Pela service role: o envio (Ocre) roda sem sessão. O dono já foi conferido pelo escopo da conta.
    const client = await serviceFor(scope);
    const { data, error } = await client.from("material_dm").select(CAMPOS).eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).eq("post_id", postId).maybeSingle();
    if (error) unavailable();
    return data ? linhaDe(data) : null;
  },
  async salvar(scope: Scope, analiseId: string, postId: string, material: Record<string, unknown>, aprovar: boolean) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_material_dm", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_analise_id: analiseId, p_post_id: postId, p_material: material, p_aprovar: aprovar,
    });
    const r = data as { status?: unknown; material?: unknown } | null;
    if (error || r?.status !== "ok" || !r.material) unavailable();
    return linhaDe(r.material);
  },
};

/** O post e a marca pela pauta salva (ou pela demo). */
async function buscarPost(postId: string) {
  const id = analiseDoPost(postId);
  const a = demoPorId(id) ?? (await store.buscarAnalise(id).catch(() => null));
  const post = a?.posts.find((p) => p.id === postId);
  return a && post ? { post, brand: a.brand, tom: a.tom_de_voz ?? "" } : null;
}

const service = createMaterialService(supabaseMaterialRepository, {
  r2: () => r2(),
  segredo: () => process.env.MATERIAL_SEGREDO?.trim() || null,
  gerarPdf: async ({ post, brand, contato, tom }) => pdfDoMaterial({ post, brand, contato, tom, logo: await comoDataUri(brand.logo) }),
  buscarPost,
  origemApp: () => appOrigin(),
});

export const estadoDoMaterial = service.estado.bind(service);
export const salvarMaterial = service.salvar.bind(service);
export const aprovarMaterial = service.aprovar.bind(service);
export const materialAprovado = service.materialAprovado.bind(service);
export const abrirMaterial = service.abrir.bind(service);
export { buscarPost as postDoMaterial };
