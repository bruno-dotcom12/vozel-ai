// Onda C (Rodada 11): o envio do material e os leads ligados ao banco (migração 202610020140), à Zernio e ao material
// aprovado da Vitral (src/lib/material). O serviço puro fica em ./material.ts. Só servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { appOrigin } from "@/lib/assinatura/config";
import type { Scope } from "@/lib/assinatura/contrato";
import { materialAprovado } from "@/lib/material";
import { analiseDoPost } from "@/lib/material/servico";
import * as zernioApi from "@/lib/publicacao/zernio";
import type { ClasseMensagem } from "@/lib/respostas/contrato";
import { store } from "@/lib/store";
import { textoDaArte } from "@/lib/render/caixas";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { comoServidor } from "@/lib/workspace/servidor";
import type { LeadCliente } from "./contrato-onda-c";
import { supabaseCaixaRepository, type LinhaCaixa } from "./index";
import { createEnvioMaterialService, type EnvioMaterial, type EnvioMaterialRepository } from "./material";

function servico(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const envio = (d: unknown): EnvioMaterial | null =>
  d && typeof d === "object" && typeof (d as { id?: unknown }).id === "string" ? (d as EnvioMaterial) : null;

const rpc = async (scope: Scope, fn: string, args: Record<string, unknown>) => {
  const c = await serviceFor(scope);
  const { data, error } = await c.rpc(fn, { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, ...args });
  if (error) unavailable();
  return data as unknown;
};

const CAMPOS_LEAD = "id, nome, perfil, rede, post_id, analise_id, post_titulo, pedido, origem, palavra, conversa_id, mensagem_id, criado_em, estado";

export const supabaseEnvioMaterialRepository: EnvioMaterialRepository = {
  async reservar(scope, e, espacoS) {
    const r = (await rpc(scope, "reservar_envio_material", { p_envio: e, p_espaco_s: espacoS })) as { status?: string; envio?: unknown } | null;
    const ok = envio(r?.envio);
    if (r?.status === "ok" && ok) return { status: "ok", envio: ok };
    return { status: r?.status === "repetido" || r?.status === "proprio" || r?.status === "sem_conta" ? r.status : "missing" };
  },
  async tomar(scope, id) {
    return envio(await rpc(scope, "tomar_envio_material", { p_id: id }));
  },
  async marcar(scope, id, estado, idExterno, motivo, proxima) {
    return envio(await rpc(scope, "marcar_envio_material", { p_id: id, p_estado: estado, p_id_externo: idExterno, p_motivo: motivo, p_proxima: proxima }));
  },
  async devidos(presosAntes, limite) {
    const { data, error } = await servico().rpc("material_envios_devidos", { p_presos_antes: presosAntes, p_limite: limite });
    if (error) unavailable();
    return ((data ?? []) as { id: string; workspace_id: string; user_id: string; preso: boolean }[]).map((d) => ({ id: d.id, workspaceId: d.workspace_id, userId: d.user_id, preso: d.preso }));
  },
  async fecharPreso(scope, id, antes, motivo) {
    return envio(await rpc(scope, "fechar_envio_material_preso", { p_id: id, p_antes: antes, p_motivo: motivo }));
  },
  async naoSaiu(scope, mensagemId, aviso) {
    return (await rpc(scope, "caixa_material_nao_saiu", { p_mensagem_id: mensagemId, p_aviso: aviso })) === true;
  },
  async falhouNaMensagem(scope, mensagemId) {
    const c = await serviceFor(scope);
    const { data, error } = await c.from("material_envios").select("motivo").eq("workspace_id", scope.workspaceId).eq("mensagem_id", mensagemId).eq("estado", "falhou").limit(1).maybeSingle();
    if (error) unavailable();
    return (data as { motivo?: string | null } | null)?.motivo ?? null;
  },
  async registrarLead(scope, l) {
    const r = (await rpc(scope, "registrar_lead", { p_lead: l })) as { status?: string; lead?: LeadCliente } | null;
    return r && (r.status === "novo" || r.status === "existe") && r.lead ? { status: r.status, lead: r.lead } : null;
  },
  async leads(scope, limite) {
    const c = await clientFor(scope);
    const { data, error } = await c.from("leads_cliente").select(CAMPOS_LEAD).eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(limite);
    if (error) unavailable();
    return (data ?? []) as LeadCliente[];
  },
};

/** O gancho do post (pela pauta salva), para a aba Clientes. */
async function tituloDoPost(postId: string): Promise<string | null> {
  const a = await store.buscarAnalise(analiseDoPost(postId)).catch(() => null);
  const p = a?.posts.find((x) => x.id === postId);
  return p ? textoDaArte(p.slides[0]?.titulo || p.gancho).slice(0, 300) || null : null;
}

const service = createEnvioMaterialService(supabaseEnvioMaterialRepository, {
  zernio: zernioApi,
  materialAprovado: (scope, postId) => materialAprovado(scope, postId),
  publicacao: (scope, id) => supabaseCaixaRepository.publicacao(scope, id),
  origemApp: () => appOrigin(),
  tituloDoPost,
  disponivel: () => zernioApi.zernioDisponivel().disponivel,
  comoServidor,
});

/** Webhook: a mensagem nova da caixa é um comentário com a palavra do material? Manda a DM. Não lança. */
export async function enviarMaterialDaCaixa(scope: Scope, mensagemId: string) {
  try {
    const l = await supabaseCaixaRepository.mensagem(scope, mensagemId);
    return l ? await service.aoComentario(scope, l) : null;
  } catch (e) {
    console.error(`[material] envio do comentário falhou (${e instanceof Error ? e.name : "erro"})`);
    return null;
  }
}

/** Depois da classificação da Lente (lead e aviso de material que não saiu). Não lança. */
export async function depoisDeClassificarMaterial(scope: Scope, l: LinhaCaixa, classe: ClasseMensagem | null): Promise<void> {
  await service.depoisDeClassificar(scope, l, classe).catch(() => undefined);
}

export const clientesDaConta = service.clientes.bind(service);
export const rodarCronDoMaterial = service.rodarCron.bind(service);
