// Perfis de publicação da conta (tabela perfis_publicacao): um do founder e um da empresa por workspace.
// Leitura pelo RLS com a sessão; escrita só pela RPC de service role (upsert por tipo).
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { perfilEmpresaSchema, perfilFounderSchema, tomDeVozSchema, type PerfilEmpresa, type PerfilFounder } from "@/lib/motor/contrato";
import { validScope, WorkspaceError } from "./drafts";
import { clientFor, serviceFor, unavailable } from "./repository";

export const TIPOS_PERFIL = ["founder", "empresa"] as const;
export type TipoPerfil = (typeof TIPOS_PERFIL)[number];

/** Caminho no storage da foto padrão do founder. Sempre dentro da pasta do próprio workspace (conferido no serviço). */
const caminhoFoto = z.string().trim().min(1).max(500).regex(/^[A-Za-z0-9][A-Za-z0-9/_.-]*$/).refine((v) => !v.includes(".."));

/** O que a conta guarda: o perfil do motor, mais a foto padrão (só founder). Campos fora do contrato são recusados. */
export const perfilFounderContaSchema = perfilFounderSchema.extend({ foto_padrao_path: caminhoFoto.optional() }).strict();
export const perfilEmpresaContaSchema = perfilEmpresaSchema.strict();

export type PerfilPublicacao =
  | { tipo: "founder"; perfil: PerfilFounder & { foto_padrao_path?: string }; atualizado_em: string }
  | { tipo: "empresa"; perfil: PerfilEmpresa; atualizado_em: string };
export type PerfilParaSalvar =
  | { tipo: "founder"; perfil: z.infer<typeof perfilFounderContaSchema> }
  | { tipo: "empresa"; perfil: z.infer<typeof perfilEmpresaContaSchema> };

export interface PerfisRepository {
  listar(scope: Scope): Promise<PerfilPublicacao[]>;
  salvar(scope: Scope, input: PerfilParaSalvar): Promise<PerfilPublicacao | null>;
}

export function createPerfisService(repository: PerfisRepository) {
  return {
    async listar(scope: Scope): Promise<PerfilPublicacao[]> {
      validScope(scope);
      return repository.listar(scope);
    },
    async salvar(scope: Scope, input: { tipo: unknown; perfil: unknown }): Promise<PerfilPublicacao> {
      validScope(scope);
      let valido: PerfilParaSalvar;
      if (input.tipo === "founder") {
        const parsed = perfilFounderContaSchema.safeParse(input.perfil);
        if (!parsed.success) throw new WorkspaceError(400, "invalid_profile", "Revise os dados do perfil.");
        const foto = parsed.data.foto_padrao_path;
        if (foto && !foto.startsWith(`${scope.workspaceId}/`)) throw new WorkspaceError(400, "invalid_profile", "Foto fora da sua conta.");
        valido = { tipo: "founder", perfil: parsed.data };
      } else if (input.tipo === "empresa") {
        const parsed = perfilEmpresaContaSchema.safeParse(input.perfil);
        if (!parsed.success) throw new WorkspaceError(400, "invalid_profile", "Revise os dados do perfil.");
        valido = { tipo: "empresa", perfil: parsed.data };
      } else {
        throw new WorkspaceError(400, "invalid_profile", "Tipo de perfil inválido.");
      }
      const salvo = await repository.salvar(scope, valido);
      if (!salvo) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      return salvo;
    },
  };
}

const textoOuNulo = z.string().nullable();
const linhaSchema = z.object({
  workspace_id: z.uuid(),
  tipo: z.enum(TIPOS_PERFIL),
  nome: textoOuNulo,
  instagram: textoOuNulo,
  linkedin_url: textoOuNulo,
  x: textoOuNulo,
  tom: tomDeVozSchema.nullable(),
  pilares: z.array(z.string()).nullable(),
  marca: z.object({ cores: z.array(z.string()), fontes: z.array(z.string()) }).nullable(),
  foto_padrao_path: textoOuNulo,
  atualizado_em: z.string(),
});
const COLUNAS = "workspace_id, tipo, nome, instagram, linkedin_url, x, tom, pilares, marca, foto_padrao_path, atualizado_em";

/** Linha do banco para o formato da API: nulo vira campo ausente. */
export function perfilDaLinha(data: unknown, scope: Scope): PerfilPublicacao {
  const parsed = linhaSchema.safeParse(data);
  if (!parsed.success || parsed.data.workspace_id !== scope.workspaceId) unavailable();
  const r = parsed.data;
  const base = {
    ...(r.nome ? { nome: r.nome } : {}),
    ...(r.instagram ? { instagram: r.instagram } : {}),
    ...(r.linkedin_url ? { linkedin_url: r.linkedin_url } : {}),
    ...(r.tom ? { tom: r.tom } : {}),
    pilares: r.pilares ?? [],
  };
  if (r.tipo === "founder") {
    return { tipo: "founder", atualizado_em: r.atualizado_em,
      perfil: { ...base, ...(r.x ? { x: r.x } : {}), ...(r.foto_padrao_path ? { foto_padrao_path: r.foto_padrao_path } : {}) } };
  }
  return { tipo: "empresa", atualizado_em: r.atualizado_em, perfil: { ...base, ...(r.marca ? { marca: r.marca } : {}) } };
}

export const supabasePerfisRepository: PerfisRepository = {
  async listar(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("perfis_publicacao").select(COLUNAS).eq("workspace_id", scope.workspaceId).order("tipo");
    if (error || !Array.isArray(data)) unavailable();
    return data.map((row) => perfilDaLinha(row, scope));
  },
  async salvar(scope, input) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_perfil_publicacao", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_tipo: input.tipo, p_perfil: input.perfil,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; perfil?: unknown };
    if (r.status === "missing") return null;
    if (r.status !== "ok") unavailable();
    return perfilDaLinha(r.perfil, scope);
  },
};

const service = createPerfisService(supabasePerfisRepository);
export const listarPerfis = service.listar;
export const salvarPerfil = service.salvar;
