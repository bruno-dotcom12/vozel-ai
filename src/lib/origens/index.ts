// "Veio de:" (Rodada 5, parte 4): a origem real de cada post, para o founder ver que o post é dele. Sai do que o motor
// já registra: os itens da memória que o post usou (memoria_usada, com a fonte e a data de cada um), a foto da
// biblioteca (midia_id) e, sem nada disso, o origem_tema (site, notícia, padrão do nicho, o que ele contou). R20: o viral
// de que o post nasceu (viral_origem) entra no lugar do "padrão do nicho" (origens/viral.ts).
// Leitura pelo RLS com a sessão, só dos itens do próprio workspace.
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import type { FonteMemoria } from "@/lib/memoria/contrato";
import type { OrigemMidia } from "@/lib/midias/contrato";
import type { VeioDe } from "@/lib/motor/contrato";
import type { PostGerado } from "@/lib/types";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor, unavailable } from "@/lib/workspace/repository";
import { comViral, type ViralParaOrigem } from "./viral";

export type { VeioDe } from "@/lib/motor/contrato";

/** O mínimo do post que decide a origem. */
export type PostParaOrigem = Pick<PostGerado, "id" | "memoria_usada" | "origem_tema" | "midia_id"> & { viral_origem?: ViralParaOrigem | null };

export interface InfoOrigens {
  /** criado_em null: a origem sai sem data (o motor sem conta sabe a fonte, não a data). */
  memoria: Map<string, { fonte: FonteMemoria; criado_em: string | null }>;
  midias: Map<string, { origem: OrigemMidia }>;
}

/** AAAA-MM-DD em Brasília. */
export function dataEmBrasilia(iso: string): string | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t - 3 * 3600_000).toISOString().slice(0, 10);
}
const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** Uma origem da memória: a fonte vira o rótulo que a pessoa reconhece. */
export function origemDaMemoria(id: string, fonte: FonteMemoria, criadoEm: string | null): VeioDe {
  const data = criadoEm ? dataEmBrasilia(criadoEm) ?? undefined : undefined;
  const item = { aba: "memoria" as const, ancora: `memoria-${id}` };
  const com = (rotulo: string) => (data ? `${rotulo} de ${ddmm(data)}` : rotulo);
  switch (fonte) {
    case "entrevista": return { tipo: "entrevista", rotulo: com("entrevista"), data, item };
    case "fala": return { tipo: "fala", rotulo: com("sua fala"), data, item };
    case "whatsapp_audio":
    case "whatsapp_texto": return { tipo: "whatsapp", rotulo: com("seu WhatsApp"), data, item };
    case "onboarding": return { tipo: "cadastro", rotulo: "o que você contou no cadastro", data, item };
    case "material": return { tipo: "documento", rotulo: "seu material", data, item };
    case "site": return { tipo: "site", rotulo: "seu site", data, item };
    case "manual": return { tipo: "escrito", rotulo: "o que você escreveu", data, item };
  }
}

/** A foto da biblioteca que o post usa. */
export function origemDaFoto(id: string, origem: OrigemMidia | undefined): VeioDe {
  const item = { aba: "fotos" as const, ancora: `midia-${id}` };
  if (origem === "gerada_ia") return { tipo: "foto", rotulo: "foto sua criada com IA", item };
  if (origem === "site") return { tipo: "foto", rotulo: "foto do seu site", item };
  if (origem === "instagram") return { tipo: "foto", rotulo: "foto do seu Instagram", item };
  return { tipo: "foto", rotulo: "foto sua", item };
}

/** Sem item da memória: o que o motor registrou como origem do tema. */
export function origemDoTema(origem: PostGerado["origem_tema"]): VeioDe | null {
  switch (origem) {
    case "founder": return { tipo: "cadastro", rotulo: "o que você contou" };
    case "site": return { tipo: "site", rotulo: "seu site" };
    case "noticia": return { tipo: "noticia", rotulo: "notícia" };
    case "nicho": return { tipo: "nicho", rotulo: "padrão que funciona no seu nicho" };
    default: return null;
  }
}

/**
 * As origens de um post, na ordem: itens da memória (sem repetir o mesmo rótulo), a foto, e o origem_tema só quando
 * não há item da memória. Item da memória que não está mais na conta (apagado) fica de fora.
 */
export function veioDe(post: PostParaOrigem, info: InfoOrigens): VeioDe[] {
  const out: VeioDe[] = [];
  const vistos = new Set<string>();
  const por = (v: VeioDe | null) => {
    if (!v || vistos.has(v.rotulo)) return;
    vistos.add(v.rotulo);
    out.push(v);
  };
  for (const id of post.memoria_usada ?? []) {
    const m = info.memoria.get(id);
    if (m) por(origemDaMemoria(id, m.fonte, m.criado_em));
  }
  const temMemoria = out.length > 0;
  if (post.midia_id) por(origemDaFoto(post.midia_id, info.midias.get(post.midia_id)?.origem));
  if (!temMemoria) por(origemDoTema(post.origem_tema));
  return (comViral(out, post) as VeioDe[]).slice(0, 4);
}

// ---------- Leitura ----------

const uuid = z.uuid();

export interface OrigensRepository {
  memoria(scope: Scope, ids: string[]): Promise<InfoOrigens["memoria"]>;
  midias(scope: Scope, ids: string[]): Promise<InfoOrigens["midias"]>;
}

export const supabaseOrigensRepository: OrigensRepository = {
  async memoria(scope, ids) {
    if (!ids.length) return new Map();
    const client = await clientFor(scope);
    const { data, error } = await client.from("memoria_itens").select("id, workspace_id, fonte, criado_em").eq("workspace_id", scope.workspaceId).in("id", ids);
    if (error || !Array.isArray(data)) unavailable();
    return new Map(data.flatMap((l) => {
      const r = l as { id?: unknown; workspace_id?: unknown; fonte?: unknown; criado_em?: unknown };
      return r.workspace_id === scope.workspaceId && typeof r.id === "string" && typeof r.fonte === "string" && typeof r.criado_em === "string"
        ? [[r.id, { fonte: r.fonte as FonteMemoria, criado_em: r.criado_em }] as const] : [];
    }));
  },
  async midias(scope, ids) {
    if (!ids.length) return new Map();
    const client = await clientFor(scope);
    const { data, error } = await client.from("midias").select("id, workspace_id, origem").eq("workspace_id", scope.workspaceId).in("id", ids);
    if (error || !Array.isArray(data)) unavailable();
    return new Map(data.flatMap((l) => {
      const r = l as { id?: unknown; workspace_id?: unknown; origem?: unknown };
      return r.workspace_id === scope.workspaceId && typeof r.id === "string" && typeof r.origem === "string"
        ? [[r.id, { origem: r.origem as OrigemMidia }] as const] : [];
    }));
  },
};

/** As origens de vários posts (até 60), com uma leitura da memória e uma das fotos. */
export async function origensDosPosts(scope: Scope, posts: PostParaOrigem[], repo: OrigensRepository = supabaseOrigensRepository): Promise<Record<string, VeioDe[]>> {
  validScope(scope);
  const lista = posts.slice(0, 60);
  const idsMemoria = [...new Set(lista.flatMap((p) => p.memoria_usada ?? []))].filter((id) => uuid.safeParse(id).success).slice(0, 300);
  const idsMidias = [...new Set(lista.flatMap((p) => (p.midia_id ? [p.midia_id] : [])))].filter((id) => uuid.safeParse(id).success);
  const [memoria, midias] = await Promise.all([repo.memoria(scope, idsMemoria), repo.midias(scope, idsMidias)]);
  return Object.fromEntries(lista.map((p) => [p.id, veioDe(p, { memoria, midias })]));
}
