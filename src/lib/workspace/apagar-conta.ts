// Apagar uma conta inteira (Rodada 17; Forja, a pedido do Bruno): o login, o workspace e tudo que cai em cascata, e o que a
// cascata não alcança. É o núcleo de scripts/r17-apagar-conta.ts. Planeja primeiro (seco por padrão: lista linhas por tabela e
// arquivos) e só apaga quando o script recebe --aplicar.
//
// O que o banco apaga sozinho: workspaces.owner_user_id tem on delete cascade para auth.users, e as 51 tabelas com workspace_id têm
// on delete cascade para workspaces (a lista fica em TABELAS_COM_CASCATA, e tests/r17-apagar-conta.test.ts confere com as migrações).
// Apagar o login (Auth admin) é, então, o gesto que leva o resto. O que não cai sozinho, e este módulo cobre:
//  - Storage: bucket founders (midias/<workspace>/ com fotos, recortes, rosto e envios; <workspace>/ com os áudios) e bucket
//    posts (semanal/<pauta>/ das pautas só desta conta);
//  - R2: vídeos em videos/<workspace>/ (as chaves das linhas de conta_videos e o que o bucket tiver sob o prefixo; envio em partes é abortado);
//  - a tabela analises (as pautas guardadas, sem ligação por cascata): as pautas que as tabelas da conta citam e que nenhuma outra
//    conta usa; e, com --incluir-legado, as linhas por e-mail da demonstração (leads, uso, validacao, analises).
// O que NÃO cobre está dito no texto do plano (custos_ia, billing_events e billing_risks ficam; Zernio, o provedor de pagamento e o
// Canva guardam coisa do lado deles; o convite; imagens sem dono no bucket posts; backups).
//
// Ordem de quem apaga: arquivos, R2, pautas, legado e, por último, o login. Se qualquer passo antes do login falha, o login fica e
// rodar de novo completa (o plano lê tudo de novo). Nada aqui chama IA.
import type { SupabaseClient } from "@supabase/supabase-js";

/** As tabelas com workspace_id e on delete cascade (draft_versions cai junto com drafts). Ordem das migrações. */
export const TABELAS_COM_CASCATA = [
  "drafts", "draft_versions", "workspace_analyses", "workspace_billing_access", "usage_operations", "billing_customers", "checkout_attempts",
  "billing_operator_holds", "billing_reconcile_leases", "billing_subscriptions", "billing_paid_periods", "workspace_contexto", "perfis_publicacao",
  "memoria_itens", "memoria_fontes", "memoria_estilo", "conta_entrevistas", "gravacoes", "lotes_gerados", "decisoes_posts", "regras_aprendidas",
  "canva_conexoes", "canva_pedidos", "post_cenas", "midias", "post_personalizacoes", "rosto_consentimentos", "rosto_geradas", "zernio_perfis",
  "redes_conectadas", "publicacoes", "email_semanal", "envios_semanais", "publicacao_metricas", "sinais_negocio", "conta_videos", "conta_conversas",
  "caixa_mensagens", "caixa_respostas", "avisos_founder", "reunioes_sexta", "avisos_enviados", "perfis_alvo", "rascunhos_comentario", "ficha_founder",
  "creditos_contas", "creditos_lancamentos", "material_dm", "material_envios", "leads_cliente", "historias_resolvidas", "pesquisa_lote",
] as const;

/** As com workspace_id e on delete set null: a linha fica, sem o workspace. */
export const TABELAS_QUE_FICAM = ["billing_events", "billing_risks", "custos_ia"] as const;

const MOTIVO_QUE_FICA: Record<(typeof TABELAS_QUE_FICAM)[number], string> = {
  billing_events: "a linha fica, sem o workspace (evento do provedor de pagamento, sem dado pessoal além do id do objeto)",
  billing_risks: "a linha fica, sem o workspace (registro de risco da cobrança)",
  custos_ia: "a service role só lê esta tabela: a linha fica, sem o workspace (e com o e-mail, se ele foi gravado)",
};

/** As tabelas da conta que citam o id de uma pauta (analises.id). */
const TABELAS_COM_ID_DE_PAUTA = ["lotes_gerados", "decisoes_posts", "post_cenas", "post_personalizacoes", "publicacoes", "envios_semanais", "sinais_negocio", "material_dm", "material_envios", "leads_cliente"] as const;
/** Onde olhar se a pauta também é de outra conta (a pauta em cache volta com o mesmo id para quem pede igual). */
const TABELAS_DE_OUTRA_CONTA = ["lotes_gerados", "decisoes_posts", "publicacoes"] as const;
/** As tabelas da demonstração, por e-mail. */
const LEGADO = [{ tabela: "leads", coluna: "email" }, { tabela: "uso", coluna: "email" }, { tabela: "validacao", coluna: "email" }, { tabela: "analises", coluna: "email" }] as const;

const BUCKET_FOUNDERS = "founders";
const BUCKET_POSTS = "posts";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOTE = 100;

export interface ContaAlvo {
  workspaceId: string | null;
  userId: string | null;
  email: string | null;
  /** false: o workspace já não existe no banco (só procuro arquivos e vídeos que sobraram). */
  existe: boolean;
}

/** O que o R2 precisa fazer por este módulo (src/lib/video/r2.ts tem os três). */
export interface ClienteR2Apagar {
  listar(prefixo: string): Promise<{ key: string; bytes: number }[]>;
  apagar(key: string): Promise<void>;
  abortarEnvio(key: string, uploadId: string): Promise<void>;
}

export interface DependenciasDeApagar {
  db: SupabaseClient;
  r2: ClienteR2Apagar | null;
  /** Espera antes de apagar (dá tempo de Ctrl+C). Ausente: não espera. */
  pausa?: (ms: number) => Promise<void>;
}

// ---------- Achar a conta ----------

export async function acharConta(db: SupabaseClient, alvo: { workspace?: string; email?: string }): Promise<ContaAlvo> {
  const workspace = alvo.workspace?.trim();
  const email = alvo.email?.trim().toLowerCase();
  if (workspace && email) throw new Error("Diga só um: --workspace ou --email.");
  if (!workspace && !email) throw new Error("Diga qual conta apagar: --workspace <uuid> ou --email <e-mail>.");
  if (workspace) {
    if (!UUID.test(workspace)) throw new Error("--workspace precisa ser um uuid.");
    const r = await db.from("workspaces").select("id, owner_user_id").eq("id", workspace).maybeSingle();
    if (r.error) throw new Error(`Não consegui ler o workspace: ${r.error.message}`);
    if (!r.data) return { workspaceId: workspace, userId: null, email: null, existe: false };
    const userId = String((r.data as { owner_user_id: unknown }).owner_user_id);
    const u = await db.auth.admin.getUserById(userId);
    return { workspaceId: workspace, userId, email: u.data?.user?.email?.toLowerCase() ?? null, existe: true };
  }
  for (let pagina = 1; pagina <= 200; pagina++) {
    const r = await db.auth.admin.listUsers({ page: pagina, perPage: 1000 });
    if (r.error) throw new Error(`Não consegui listar os usuários: ${r.error.message}`);
    const usuarios = r.data?.users ?? [];
    if (!usuarios.length) break;
    const u = usuarios.find((x) => x.email?.toLowerCase() === email);
    if (u) {
      const w = await db.from("workspaces").select("id").eq("owner_user_id", u.id).maybeSingle();
      if (w.error) throw new Error(`Não consegui ler o workspace: ${w.error.message}`);
      return { workspaceId: w.data ? String((w.data as { id: unknown }).id) : null, userId: u.id, email: email ?? null, existe: true };
    }
  }
  throw new Error(`Nenhum usuário com o e-mail ${email}.`);
}

/** Erro com o código HTTP que a rota devolve (R18): o texto já é o que a tela mostra. */
export class ErroDeApagar extends Error {
  constructor(public readonly status: number, public readonly codigo: string, mensagem: string) {
    super(mensagem);
  }
}

/**
 * A conta de quem está logado, para a rota apagar (R18). Só apaga a própria: o workspace tem de ser do usuário da sessão
 * e o e-mail digitado tem de ser o da conta (a confirmação forte da tela, conferida de novo aqui). Sem e-mail no Auth não
 * dá para conferir, e a conta não é apagada.
 */
export async function acharContaDoDono(db: SupabaseClient, dono: { userId: string; workspaceId: string }, emailDigitado: string): Promise<ContaAlvo> {
  const conta = await acharConta(db, { workspace: dono.workspaceId });
  if (!conta.existe || conta.userId !== dono.userId) throw new ErroDeApagar(404, "conta_nao_encontrada", "Não achamos a sua conta.");
  if (!conta.email) throw new ErroDeApagar(503, "dependency_unavailable", "Não deu para conferir o e-mail da conta agora. Tente de novo em instantes.");
  if (emailDigitado.trim().toLowerCase() !== conta.email) throw new ErroDeApagar(400, "confirmacao_invalida", "O e-mail digitado não é o da conta.");
  return conta;
}

// ---------- O plano ----------

export interface LinhasDeTabela {
  tabela: string;
  /** null: não consegui ler (o motivo está em erro). */
  linhas: number | null;
  erro?: string;
}

export interface GrupoDeArquivos {
  bucket: string;
  prefixo: string;
  arquivos: { caminho: string; bytes: number }[];
  erro?: string;
}

export interface PlanoDeApagar {
  conta: ContaAlvo;
  incluirLegado: boolean;
  cascata: LinhasDeTabela[];
  ficam: (LinhasDeTabela & { motivo: string; porEmail?: number })[];
  analises: { apagar: string[]; compartilhadas: string[]; avisos: string[] };
  arquivos: GrupoDeArquivos[];
  videos: { configurado: boolean; chaves: { key: string; bytes: number | null }[]; envios: { key: string; uploadId: string }[]; aviso?: string; erro?: string };
  legado: { tabela: string; coluna: string; linhas: number | null; apagar: boolean }[];
  externos: string[];
}

async function contar(db: SupabaseClient, tabela: string, coluna: string, valor: string): Promise<LinhasDeTabela> {
  const r = await db.from(tabela).select("*", { count: "exact", head: true }).eq(coluna, valor);
  return r.error ? { tabela, linhas: null, erro: r.error.message } : { tabela, linhas: r.count ?? 0 };
}

/** Os arquivos sob a pasta, entrando nas subpastas (o Storage lista um nível por vez; pasta vem com id nulo). */
async function arquivosSob(db: SupabaseClient, bucket: string, pasta: string, profundidade = 0): Promise<{ caminho: string; bytes: number }[]> {
  if (profundidade > 8) throw new Error(`Pasta funda demais em ${bucket}/${pasta}`);
  const achados: { caminho: string; bytes: number }[] = [];
  for (let deslocamento = 0; ; ) {
    const r = await db.storage.from(bucket).list(pasta, { limit: 1000, offset: deslocamento });
    if (r.error) throw new Error(r.error.message);
    const itens = r.data ?? [];
    for (const item of itens) {
      const caminho = `${pasta}/${item.name}`;
      if (item.id === null || item.id === undefined) achados.push(...(await arquivosSob(db, bucket, caminho, profundidade + 1)));
      else achados.push({ caminho, bytes: Number((item.metadata as { size?: number } | null)?.size ?? 0) });
    }
    if (itens.length < 1000) break;
    deslocamento += itens.length;
  }
  return achados;
}

async function grupo(db: SupabaseClient, bucket: string, prefixo: string): Promise<GrupoDeArquivos> {
  try {
    return { bucket, prefixo, arquivos: await arquivosSob(db, bucket, prefixo) };
  } catch (e) {
    return { bucket, prefixo, arquivos: [], erro: e instanceof Error ? e.message : "erro" };
  }
}

async function idsDePautas(db: SupabaseClient, workspaceId: string): Promise<{ ids: Set<string>; avisos: string[] }> {
  const ids = new Set<string>();
  const avisos: string[] = [];
  for (const tabela of TABELAS_COM_ID_DE_PAUTA) {
    for (let de = 0; ; de += 1000) {
      const r = await db.from(tabela).select("analise_id").eq("workspace_id", workspaceId).range(de, de + 999);
      if (r.error) {
        avisos.push(`não li as pautas de ${tabela}: ${r.error.message}`);
        break;
      }
      const linhas = (r.data ?? []) as { analise_id?: unknown }[];
      for (const l of linhas) if (typeof l.analise_id === "string" && l.analise_id) ids.add(l.analise_id);
      if (linhas.length < 1000) break;
    }
  }
  return { ids, avisos };
}

async function usadasPorOutrasContas(db: SupabaseClient, ids: string[], workspaceId: string): Promise<{ usadas: Set<string>; avisos: string[] }> {
  const usadas = new Set<string>();
  const avisos: string[] = [];
  for (let i = 0; i < ids.length; i += LOTE) {
    const lote = ids.slice(i, i + LOTE);
    for (const tabela of TABELAS_DE_OUTRA_CONTA) {
      const r = await db.from(tabela).select("analise_id").in("analise_id", lote).neq("workspace_id", workspaceId);
      if (r.error) {
        // Sem poder conferir, a pauta é tratada como de outra conta: melhor sobrar uma pauta do que apagar a de alguém.
        avisos.push(`não consegui conferir ${tabela}: ${r.error.message}; as pautas deste lote ficam`);
        lote.forEach((id) => usadas.add(id));
        continue;
      }
      for (const l of (r.data ?? []) as { analise_id?: unknown }[]) if (typeof l.analise_id === "string") usadas.add(l.analise_id);
    }
  }
  return { usadas, avisos };
}

async function planejarVideos(deps: DependenciasDeApagar, workspaceId: string): Promise<PlanoDeApagar["videos"]> {
  const { db, r2 } = deps;
  const r = await db.from("conta_videos").select("id, r2_key, mp4_key, upload_id, estado, bytes").eq("workspace_id", workspaceId);
  if (r.error) return { configurado: !!r2, chaves: [], envios: [], erro: `não li conta_videos: ${r.error.message}` };
  const linhas = (r.data ?? []) as { r2_key?: string; mp4_key?: string | null; upload_id?: string | null; estado?: string; bytes?: number | null }[];
  const chaves = new Map<string, number | null>();
  const envios: { key: string; uploadId: string }[] = [];
  for (const l of linhas) {
    if (l.estado === "enviando" && l.upload_id && l.r2_key) {
      envios.push({ key: l.r2_key, uploadId: l.upload_id });
      continue;
    }
    if (l.r2_key) chaves.set(l.r2_key, l.bytes ?? null);
    if (l.mp4_key) chaves.set(l.mp4_key, null);
  }
  let aviso: string | undefined;
  let erro: string | undefined;
  if (r2) {
    try {
      for (const o of await r2.listar(`videos/${workspaceId}/`)) chaves.set(o.key, o.bytes);
    } catch (e) {
      erro = `não consegui listar o R2: ${e instanceof Error ? e.message : "erro"}`;
    }
  } else {
    aviso = "O R2 não está configurado neste ambiente (faltam R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET_VIDEOS): listei só as chaves das linhas de conta_videos e não olhei o bucket.";
  }
  return { configurado: !!r2, chaves: [...chaves].map(([key, bytes]) => ({ key, bytes })), envios, ...(aviso ? { aviso } : {}), ...(erro ? { erro } : {}) };
}

async function planejarExternos(db: SupabaseClient, conta: ContaAlvo): Promise<string[]> {
  const ws = conta.workspaceId;
  const linhas: string[] = [];
  if (ws) {
    const z = await db.from("zernio_perfis").select("perfil_id").eq("workspace_id", ws);
    for (const l of (z.data ?? []) as { perfil_id?: string }[]) linhas.push(`Zernio: o perfil ${l.perfil_id} e as redes ligadas a ele continuam no Zernio; apague lá.`);
    const redes = await db.from("redes_conectadas").select("rede, conta_id, usuario").eq("workspace_id", ws);
    for (const l of (redes.data ?? []) as { rede?: string; conta_id?: string; usuario?: string | null }[]) linhas.push(`Rede conectada: ${l.rede} ${l.usuario ? `@${l.usuario} ` : ""}(${l.conta_id}); a autorização continua do lado da rede e do Zernio.`);
    const pagamento = await db.from("billing_customers").select("customer_id").eq("workspace_id", ws);
    for (const l of (pagamento.data ?? []) as { customer_id?: string | null }[]) if (l.customer_id) linhas.push(`Cobrança: o cliente ${l.customer_id} continua no provedor de pagamento; apague lá.`);
    const canva = await contar(db, "canva_conexoes", "workspace_id", ws);
    if (canva.linhas) linhas.push("Canva: o token da conta é apagado daqui, mas a autorização continua no Canva (revogue em Configurações, Apps conectados).");
  }
  if (conta.email) {
    const convite = await contar(db, "convites", "email", conta.email);
    if (convite.linhas) linhas.push(`Convite: o e-mail ${conta.email} continua convidado (a conta nova poderia se cadastrar de novo); apague ou revogue o convite à mão se quiser.`);
  }
  linhas.push("Imagens geradas por IA no bucket posts fora de semanal/ (ia/...) não têm dono no nome do arquivo e ficam.");
  linhas.push("Backups do Supabase e os registros dos provedores (hospedagem, IA, e-mail) seguem as regras de cada um e não são tocados.");
  return linhas;
}

/** Lê tudo o que a conta tem e monta o plano. Só lê. */
export async function planejarApagar(deps: DependenciasDeApagar, conta: ContaAlvo, opcoes: { incluirLegado?: boolean } = {}): Promise<PlanoDeApagar> {
  const { db } = deps;
  const ws = conta.workspaceId;
  const incluirLegado = !!opcoes.incluirLegado;
  const cascata = ws && conta.existe ? await Promise.all(TABELAS_COM_CASCATA.map((t) => contar(db, t, "workspace_id", ws))) : [];
  const ficam = ws && conta.existe
    ? await Promise.all(TABELAS_QUE_FICAM.map(async (t) => {
        const base = await contar(db, t, "workspace_id", ws);
        const porEmail = t === "custos_ia" && conta.email ? (await contar(db, t, "email", conta.email)).linhas ?? undefined : undefined;
        return { ...base, motivo: MOTIVO_QUE_FICA[t], ...(porEmail !== undefined ? { porEmail } : {}) };
      }))
    : [];

  const analises: PlanoDeApagar["analises"] = { apagar: [], compartilhadas: [], avisos: [] };
  if (ws && conta.existe) {
    const { ids, avisos } = await idsDePautas(db, ws);
    const todos = [...ids].sort();
    const { usadas, avisos: avisos2 } = await usadasPorOutrasContas(db, todos, ws);
    analises.apagar = todos.filter((id) => !usadas.has(id));
    analises.compartilhadas = todos.filter((id) => usadas.has(id));
    analises.avisos = [...avisos, ...avisos2];
  }

  const arquivos: GrupoDeArquivos[] = [];
  if (ws) {
    arquivos.push(await grupo(db, BUCKET_FOUNDERS, `midias/${ws}`), await grupo(db, BUCKET_FOUNDERS, ws));
    for (const id of analises.apagar) arquivos.push(await grupo(db, BUCKET_POSTS, `semanal/${id}`));
  }
  const videos: PlanoDeApagar["videos"] = ws ? await planejarVideos(deps, ws) : { configurado: !!deps.r2, chaves: [], envios: [] };

  const legado: PlanoDeApagar["legado"] = [];
  if (conta.email) {
    for (const l of LEGADO) {
      const c = await contar(db, l.tabela, l.coluna, conta.email);
      legado.push({ tabela: l.tabela, coluna: l.coluna, linhas: c.linhas, apagar: incluirLegado });
    }
  }
  return { conta, incluirLegado, cascata, ficam, analises, arquivos, videos, legado, externos: await planejarExternos(db, conta) };
}

// ---------- O texto do plano ----------

const mb = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function comandoDeApagar(plano: PlanoDeApagar): string {
  const alvo = plano.conta.workspaceId ? `--workspace ${plano.conta.workspaceId}` : `--email ${plano.conta.email}`;
  return `npx tsx --env-file=.env.local scripts/r17-apagar-conta.ts ${alvo}${plano.incluirLegado ? " --incluir-legado" : ""} --aplicar`;
}

/** O plano em texto para o terminal. */
export function textoDoPlano(plano: PlanoDeApagar, aplicar: boolean): string {
  const { conta } = plano;
  const t: string[] = [];
  t.push(`Conta: ${conta.email ?? "(e-mail desconhecido)"} | login ${conta.userId ?? "(nenhum)"} | workspace ${conta.workspaceId ?? "(nenhum)"}`);
  if (!conta.existe) t.push(`O workspace ${conta.workspaceId} não existe mais no banco: só procuro arquivos e vídeos que tenham sobrado.`);

  if (plano.cascata.length) {
    const comLinhas = plano.cascata.filter((x) => x.linhas === null || x.linhas > 0);
    const total = plano.cascata.reduce((s, x) => s + (x.linhas ?? 0), 0);
    t.push("", `LINHAS que somem junto com o login (cascata do banco): ${total} em ${comLinhas.length} das ${plano.cascata.length} tabelas`);
    for (const x of comLinhas) t.push(`  ${x.tabela.padEnd(26)} ${x.linhas === null ? `? (${x.erro})` : x.linhas}`);
  }
  if (plano.ficam.length) {
    t.push("", "LINHAS que ficam (sem cascata):");
    for (const x of plano.ficam) t.push(`  ${x.tabela.padEnd(26)} ${x.linhas === null ? `? (${x.erro})` : x.linhas}${x.porEmail ? ` (mais ${x.porEmail} com o e-mail)` : ""}: ${x.motivo}`);
    const custos = plano.ficam.find((x) => x.tabela === "custos_ia");
    if (custos && ((custos.linhas ?? 0) > 0 || (custos.porEmail ?? 0) > 0) && conta.workspaceId) {
      const sql = `delete from public.custos_ia where workspace_id = '${conta.workspaceId}'${conta.email ? ` or email = '${conta.email.replace(/'/g, "''")}'` : ""};`;
      t.push("  Para apagar também essas linhas, rode ANTES no SQL Editor do Supabase (depois do login apagado o workspace não é mais achado):", `    ${sql}`);
    }
  }

  if (conta.existe) {
    t.push("", `PAUTAS guardadas (tabela analises, sem cascata): ${plano.analises.apagar.length} a apagar`);
    if (plano.analises.compartilhadas.length) t.push(`  ${plano.analises.compartilhadas.length} não apago porque outra conta também usa: ${plano.analises.compartilhadas.join(", ")}`);
    for (const a of plano.analises.avisos) t.push(`  aviso: ${a}`);
  }

  t.push("", "ARQUIVOS no Storage:");
  const comArquivos = plano.arquivos.filter((g) => g.arquivos.length || g.erro);
  if (!comArquivos.length) t.push("  nenhum");
  for (const g of comArquivos) {
    if (g.erro) t.push(`  ${g.bucket}/${g.prefixo}/: NÃO consegui listar (${g.erro})`);
    else {
      t.push(`  ${g.bucket}/${g.prefixo}/: ${g.arquivos.length} arquivo(s), ${mb(g.arquivos.reduce((s, a) => s + a.bytes, 0))}`);
      for (const a of g.arquivos.slice(0, 5)) t.push(`    ${a.caminho}`);
      if (g.arquivos.length > 5) t.push(`    ... e mais ${g.arquivos.length - 5}`);
    }
  }

  t.push("", "VÍDEOS no R2:");
  if (plano.videos.aviso) t.push(`  ${plano.videos.aviso}`);
  if (plano.videos.erro) t.push(`  ERRO: ${plano.videos.erro}`);
  if (!plano.videos.chaves.length && !plano.videos.envios.length) t.push("  nenhum");
  for (const c of plano.videos.chaves) t.push(`  ${c.key}${c.bytes ? ` (${mb(c.bytes)})` : ""}`);
  for (const e of plano.videos.envios) t.push(`  envio em partes a abortar: ${e.key} (${e.uploadId})`);

  if (plano.legado.length) {
    t.push("", `LINHAS por e-mail da demonstração (${plano.incluirLegado ? "entram, por causa de --incluir-legado" : "ficam; use --incluir-legado para apagar"}):`);
    for (const l of plano.legado) t.push(`  ${l.tabela.padEnd(26)} ${l.linhas === null ? "?" : l.linhas}`);
  }

  t.push("", conta.userId ? `LOGIN: apagaria o usuário ${conta.email ?? conta.userId} do Auth (leva o workspace e a cascata). Sem volta.` : "LOGIN: não há login a apagar.");
  t.push("", "O QUE O SCRIPT NÃO COBRE (confira à mão):", ...plano.externos.map((e) => `  - ${e}`));
  if (!aplicar) t.push("", "Seco: nada foi apagado.", `Para apagar: ${comandoDeApagar(plano)}`);
  return t.join("\n");
}

// ---------- Apagar ----------

export interface PassoDeApagar {
  nome: string;
  ok: boolean;
  mensagem: string;
}
export interface ResultadoDeApagar {
  passos: PassoDeApagar[];
  contaApagada: boolean;
  /** O que ainda existia depois (linhas, arquivos, vídeos), para o script avisar. */
  restos: string[];
}

const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : "erro");
const PAUSA_MS = 5000;

export async function aplicarApagar(deps: DependenciasDeApagar, plano: PlanoDeApagar): Promise<ResultadoDeApagar> {
  const { db, r2 } = deps;
  const { conta } = plano;
  const passos: PassoDeApagar[] = [];
  const parar = (nome: string, mensagem: string): ResultadoDeApagar => ((passos.push({ nome, ok: false, mensagem }), { passos, contaApagada: false, restos: [] }));

  // Antes de apagar qualquer coisa: se não deu para olhar um lugar, não começa (ou apaga tudo, ou nada).
  const semLista = plano.arquivos.find((g) => g.erro);
  if (semLista) return parar("conferência", `não consegui listar ${semLista.bucket}/${semLista.prefixo}/ (${semLista.erro}); nada foi apagado`);
  if (plano.videos.erro) return parar("conferência", `${plano.videos.erro}; nada foi apagado`);
  const temVideo = plano.videos.chaves.length > 0 || plano.videos.envios.length > 0;
  if (temVideo && !r2) return parar("conferência", `há ${plano.videos.chaves.length + plano.videos.envios.length} vídeo(s) no R2 e o R2 não está configurado: sem as chaves, apagar a conta deixaria os vídeos órfãos. Ponha R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET_VIDEOS no .env.local e rode de novo; nada foi apagado`);

  await deps.pausa?.(PAUSA_MS);

  for (const g of plano.arquivos.filter((x) => x.arquivos.length)) {
    const nome = `arquivos ${g.bucket}/${g.prefixo}`;
    try {
      for (let i = 0; i < g.arquivos.length; i += LOTE) {
        const r = await db.storage.from(g.bucket).remove(g.arquivos.slice(i, i + LOTE).map((a) => a.caminho));
        if (r.error) throw new Error(r.error.message);
      }
      passos.push({ nome, ok: true, mensagem: `${g.arquivos.length} arquivo(s) apagado(s)` });
    } catch (e) {
      return parar(nome, `${mensagemDe(e)}; o login não foi apagado, rode de novo`);
    }
  }

  if (r2 && temVideo) {
    for (const e of plano.videos.envios) {
      try {
        await r2.abortarEnvio(e.key, e.uploadId);
      } catch (erro) {
        return parar("vídeos no R2", `não abortei o envio de ${e.key}: ${mensagemDe(erro)}; o login não foi apagado, rode de novo`);
      }
    }
    for (const c of plano.videos.chaves) {
      try {
        await r2.apagar(c.key);
      } catch (erro) {
        return parar("vídeos no R2", `não apaguei ${c.key}: ${mensagemDe(erro)}; o login não foi apagado, rode de novo`);
      }
    }
    passos.push({ nome: "vídeos no R2", ok: true, mensagem: `${plano.videos.chaves.length} objeto(s) apagado(s), ${plano.videos.envios.length} envio(s) abortado(s)` });
  }

  if (plano.analises.apagar.length) {
    try {
      let apagadas = 0;
      for (let i = 0; i < plano.analises.apagar.length; i += LOTE) {
        const r = await db.from("analises").delete({ count: "exact" }).in("id", plano.analises.apagar.slice(i, i + LOTE));
        if (r.error) throw new Error(r.error.message);
        apagadas += r.count ?? 0;
      }
      passos.push({ nome: "pautas (analises)", ok: true, mensagem: `${apagadas} apagada(s)` });
    } catch (e) {
      return parar("pautas (analises)", `${mensagemDe(e)}; o login não foi apagado, rode de novo`);
    }
  }

  if (plano.incluirLegado && conta.email) {
    for (const l of plano.legado.filter((x) => x.apagar && (x.linhas ?? 0) > 0)) {
      const r = await db.from(l.tabela).delete({ count: "exact" }).eq(l.coluna, conta.email);
      if (r.error) return parar(`legado ${l.tabela}`, `${r.error.message}; o login não foi apagado, rode de novo`);
      passos.push({ nome: `legado ${l.tabela}`, ok: true, mensagem: `${r.count ?? 0} linha(s) apagada(s)` });
    }
  }

  let contaApagada = false;
  if (conta.userId) {
    const r = await db.auth.admin.deleteUser(conta.userId);
    if (r.error) {
      passos.push({ nome: "login", ok: false, mensagem: `${r.error.message}. O resto já foi apagado; rode de novo para tentar o login outra vez` });
      return { passos, contaApagada: false, restos: [] };
    }
    contaApagada = true;
    passos.push({ nome: "login", ok: true, mensagem: "usuário apagado do Auth (o workspace e a cascata saem junto)" });
  } else {
    passos.push({ nome: "login", ok: true, mensagem: "não havia login a apagar" });
  }

  // Conferência final: o que ainda existe.
  const restos: string[] = [];
  if (conta.workspaceId) {
    const ws = conta.workspaceId;
    for (const x of await Promise.all(TABELAS_COM_CASCATA.map((t) => contar(db, t, "workspace_id", ws)))) if (x.linhas) restos.push(`${x.tabela}: ${x.linhas} linha(s)`);
    for (const g of plano.arquivos) {
      const ainda = await grupo(db, g.bucket, g.prefixo);
      if (ainda.arquivos.length) restos.push(`${g.bucket}/${g.prefixo}/: ${ainda.arquivos.length} arquivo(s)`);
    }
    if (r2) {
      try {
        const ainda = await r2.listar(`videos/${ws}/`);
        if (ainda.length) restos.push(`R2 videos/${ws}/: ${ainda.length} objeto(s)`);
      } catch {
        /* sem listar o R2 não dá para conferir; o passo de apagar já disse o que fez */
      }
    }
  }
  return { passos, contaApagada, restos };
}

// ---------- Planejar e apagar de uma vez (o script e a rota usam esta) ----------

export interface ResultadoDaConta {
  plano: PlanoDeApagar;
  /** null quando só planejou (aplicar false). */
  resultado: ResultadoDeApagar | null;
  /** Algum passo falhou, sobrou algo ou o login continua: rodar de novo completa. */
  falhou: boolean;
}

/**
 * Lê o que a conta tem e, com `aplicar`, apaga (R18: a mesma função do script r17 e da rota DELETE /api/conta/apagar).
 * Sem `aplicar` só devolve o plano. `deps.pausa` é do script (dá tempo de Ctrl+C); a rota não passa. `aoPlanejar` recebe o
 * plano antes da pausa (o script imprime a lista ali, para dar tempo de ler).
 */
export async function apagarConta(deps: DependenciasDeApagar, conta: ContaAlvo, opcoes: { aplicar: boolean; incluirLegado?: boolean; aoPlanejar?: (plano: PlanoDeApagar) => void }): Promise<ResultadoDaConta> {
  const plano = await planejarApagar(deps, conta, { incluirLegado: opcoes.incluirLegado });
  opcoes.aoPlanejar?.(plano);
  if (!opcoes.aplicar) return { plano, resultado: null, falhou: false };
  const resultado = await aplicarApagar(deps, plano);
  const falhou = resultado.passos.some((p) => !p.ok) || resultado.restos.length > 0 || (!!conta.userId && !resultado.contaApagada);
  return { plano, resultado, falhou };
}
