// Sinais de negócio ("Chegou algo por causa de um post?"): gravar, listar e apagar, sempre do dono.
// O aprendizado da Forja lê daqui com listarSinais (peso em PESO_SINAL).
import type { Scope } from "@/lib/assinatura/contrato";
import { PrivateHttpError } from "@/lib/auth/http";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { TIPOS_SINAL, type NovoSinal, type SinalNegocio } from "./contrato";

export { PESO_SINAL, type SinalNegocio, type TipoSinal } from "./contrato";

/** Período padrão da lista (a linha do tempo de Resultados). */
export const DIAS_SINAIS = 180;
const MAX_SINAIS = 200;

export interface SinaisRepository {
  listar(scope: Scope, desde: string | null): Promise<SinalNegocio[]>;
  criar(scope: Scope, s: NovoSinal): Promise<SinalNegocio | null>;
  apagar(scope: Scope, id: string): Promise<boolean>;
}

/** Linha do banco para o contrato; linha estranha fica de fora em vez de quebrar a tela. */
export function sinalDaLinha(r: unknown): SinalNegocio | null {
  if (!r || typeof r !== "object") return null;
  const l = r as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" && v ? v : null);
  if (typeof l.id !== "string" || typeof l.criado_em !== "string" || !TIPOS_SINAL.includes(l.tipo as never)) return null;
  return {
    id: l.id,
    tipo: l.tipo as SinalNegocio["tipo"],
    texto: texto(l.texto),
    analise_id: texto(l.analise_id),
    post_id: texto(l.post_id),
    publicacao_id: texto(l.publicacao_id),
    criado_em: l.criado_em,
  };
}

const COLUNAS = "id, tipo, texto, analise_id, post_id, publicacao_id, criado_em";

export const supabaseSinaisRepository: SinaisRepository = {
  async listar(scope, desde) {
    const client = await clientFor(scope);
    let q = client.from("sinais_negocio").select(COLUNAS).eq("workspace_id", scope.workspaceId);
    if (desde) q = q.gte("criado_em", desde);
    const { data, error } = await q.order("criado_em", { ascending: false }).limit(MAX_SINAIS);
    // Migração ainda não aplicada: sem sinais, sem erro na tela.
    if (error) return error.code === "42P01" ? [] : unavailable();
    return (data ?? []).map(sinalDaLinha).filter((s): s is SinalNegocio => !!s);
  },
  async criar(scope, s) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("criar_sinal_negocio", {
      p_actor_user_id: scope.userId,
      p_workspace_id: scope.workspaceId,
      p_dados: { tipo: s.tipo, texto: s.texto || null, analise_id: s.analise_id ?? null, post_id: s.post_id ?? null, publicacao_id: s.publicacao_id ?? null },
    });
    if (error?.code === "54000") throw new PrivateHttpError(429, "too_many_signals", "Muitos registros hoje. Tente de novo amanhã.");
    if (error) unavailable();
    return sinalDaLinha(data);
  },
  async apagar(scope, id) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("apagar_sinal_negocio", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id });
    if (error) unavailable();
    return data === true;
  },
};

export function createSinaisService(repository: SinaisRepository, agora: () => Date = () => new Date()) {
  return {
    /** Sinais do workspace, do mais novo para o mais antigo. dias: só os dos últimos N dias (padrão 180; 0 = todos). */
    async listar(scope: Scope, op: { dias?: number } = {}): Promise<SinalNegocio[]> {
      validScope(scope);
      const dias = op.dias ?? DIAS_SINAIS;
      const desde = dias > 0 ? new Date(agora().getTime() - dias * 86_400_000).toISOString() : null;
      return repository.listar(scope, desde);
    },
    async criar(scope: Scope, s: NovoSinal): Promise<SinalNegocio> {
      validScope(scope);
      const sinal = await repository.criar(scope, s);
      if (!sinal) throw new PrivateHttpError(404, "not_found", "Conta não encontrada.");
      return sinal;
    },
    async apagar(scope: Scope, id: string): Promise<boolean> {
      validScope(scope);
      return repository.apagar(scope, id);
    },
  };
}

const service = createSinaisService(supabaseSinaisRepository);
/** Para o aprendizado: sinais do workspace (padrão: últimos 180 dias). */
export const listarSinais = service.listar;
export const criarSinal = service.criar;
export const apagarSinal = service.apagar;
