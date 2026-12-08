// A cena de cada post guardada na conta (tabela post_cenas, migração 202609300003). Leitura pelo RLS com a sessão;
// escrita só pela RPC de service role, que revalida o dono. Cada gravação sobe a versão (chave de cache do PNG).
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { demoPorId } from "@/lib/engine/demo";
import { handleDe } from "@/lib/render/templates";
import { store } from "@/lib/store";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { cenaSchema, type Cena } from "./cena";
import type { MarcaCena } from "./LaminaCena";

export const idPostSchema = z.string().trim().min(1).max(80);

export interface CenaGuardada {
  cena: Cena;
  versao: number;
  atualizado_em: string;
}

export interface ResumoCena {
  post_id: string;
  versao: number;
  laminas: number;
}

export interface CenaRepository {
  carregar(scope: Scope, analiseId: string, postId: string): Promise<CenaGuardada | null>;
  listar(scope: Scope, analiseId: string): Promise<ResumoCena[]>;
  /** "conflict" quando outra aba gravou antes (versão esperada diferente); null quando o workspace não é do usuário. */
  salvar(scope: Scope, analiseId: string, postId: string, cena: Cena, versaoEsperada: number | null): Promise<{ versao: number; atualizado_em: string } | { conflito: number } | null>;
  apagar(scope: Scope, analiseId: string, postId: string): Promise<boolean>;
}

const linhaSchema = z.object({ workspace_id: z.uuid(), post_id: z.string(), cena: z.unknown(), versao: z.number().int().positive(), atualizado_em: z.string() });

export const supabaseCenaRepository: CenaRepository = {
  async carregar(scope, analiseId, postId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("post_cenas").select("workspace_id, post_id, cena, versao, atualizado_em")
      .eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).eq("post_id", postId).maybeSingle();
    if (error) unavailable();
    if (!data) return null;
    const l = linhaSchema.safeParse(data);
    if (!l.success || l.data.workspace_id !== scope.workspaceId) unavailable();
    // Cena gravada antes de uma mudança do contrato: o zod completa os padrões; se não passar, é como se não houvesse.
    const cena = cenaSchema.safeParse(l.data.cena);
    return cena.success ? { cena: cena.data, versao: l.data.versao, atualizado_em: l.data.atualizado_em } : null;
  },
  async listar(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("post_cenas").select("workspace_id, post_id, cena, versao, atualizado_em")
      .eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).limit(40);
    if (error || !Array.isArray(data)) unavailable();
    return data.flatMap((d) => {
      const l = linhaSchema.safeParse(d);
      const laminas = l.success ? (l.data.cena as { laminas?: unknown[] })?.laminas : null;
      return l.success && Array.isArray(laminas) ? [{ post_id: l.data.post_id, versao: l.data.versao, laminas: laminas.length }] : [];
    });
  },
  async salvar(scope, analiseId, postId, cena, versaoEsperada) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_post_cena", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_analise_id: analiseId, p_post_id: postId, p_cena: cena, p_versao_esperada: versaoEsperada,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; versao?: unknown; atualizado_em?: unknown };
    if (r.status === "missing") return null;
    if (r.status === "conflict") return { conflito: Number(r.versao) || 0 };
    if (r.status !== "ok" || !Number.isSafeInteger(r.versao)) unavailable();
    return { versao: r.versao as number, atualizado_em: String(r.atualizado_em ?? "") };
  },
  async apagar(scope, analiseId, postId) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_post_cena", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_analise_id: analiseId, p_post_id: postId });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
};

export function createCenaService(repository: CenaRepository) {
  const conferir = (scope: Scope, analiseId: string, postId: string) => {
    validScope(scope);
    if (!idPostSchema.safeParse(analiseId).success || !idPostSchema.safeParse(postId).success)
      throw new WorkspaceError(400, "invalid_scene", "Post inválido.");
  };
  return {
    async carregar(scope: Scope, analiseId: string, postId: string): Promise<CenaGuardada | null> {
      conferir(scope, analiseId, postId);
      return repository.carregar(scope, analiseId, postId);
    },
    async listar(scope: Scope, analiseId: string): Promise<ResumoCena[]> {
      conferir(scope, analiseId, "x");
      return repository.listar(scope, analiseId);
    },
    /** Grava a cena já validada. Versão esperada diferente da atual: 409 com a versão que está lá. */
    async salvar(scope: Scope, analiseId: string, postId: string, cena: Cena, versaoEsperada: number | null = null) {
      conferir(scope, analiseId, postId);
      const r = await repository.salvar(scope, analiseId, postId, cenaSchema.parse(cena), versaoEsperada);
      if (!r) throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      if ("conflito" in r) throw Object.assign(new WorkspaceError(409, "scene_conflict", "Esta arte foi mudada em outra aba. Recarregue para continuar."), { versao: r.conflito });
      return r;
    },
    async apagar(scope: Scope, analiseId: string, postId: string): Promise<void> {
      conferir(scope, analiseId, postId);
      if (!(await repository.apagar(scope, analiseId, postId))) throw new WorkspaceError(404, "not_found", "Arte não encontrada.");
    },
  };
}

const service = createCenaService(supabaseCenaRepository);
export const carregarCena = service.carregar.bind(service);
export const listarCenas = service.listar.bind(service);
export const salvarCena = service.salvar.bind(service);
export const apagarCena = service.apagar.bind(service);

/** Nome, @, logo e site da marca do post, pela análise salva (ou da demo). Sem análise, só em branco. */
export async function marcaDoPost(analiseId: string, postId: string): Promise<MarcaCena> {
  const a = demoPorId(analiseId) ?? (await store.buscarAnalise(analiseId).catch(() => null));
  if (!a) return { nome: "", handle: "", logo: null };
  const post = a.posts.find((p) => p.id === postId) ?? a.posts[0];
  return { nome: a.brand.nome, handle: post ? handleDe(a.brand, post) : "", logo: a.brand.logo ?? null, dominio: a.brand.dominio };
}
