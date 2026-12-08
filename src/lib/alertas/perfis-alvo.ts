// Perfis-alvo do LinkedIn (Rodada 8, onda B; decisão do Bruno em 01/10). O founder escolhe até 15 perfis; todo dia útil,
// a partir das 8h de Brasília, um e-mail lembra 2 deles (rodízio) com o link da atividade recente. Ele abre, escolhe um
// post, cola o link e o texto no vozel e recebe um rascunho de comentário de 150 caracteres ou mais, na voz dele, para
// publicar à mão nos primeiros 30 minutos. Só API oficial: nada é lido do LinkedIn por nós, e nada é publicado por
// automação (proibido). O rascunho sai no Sonnet 5.5 (é público, com o nome do founder); 10 por conta por dia.
// Tabelas e funções na migração 202610010086.
import type { Scope } from "@/lib/assinatura/contrato";
import type { LLM } from "@/lib/llm";
import { extrairJson } from "@/lib/engine/schema";
import { montarEmailPerfisAlvo } from "@/lib/email/avisos";
import type { EmailParaEnviar } from "@/lib/semanal/resend";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";

export const MAX_PERFIS = 15;
export const PERFIS_POR_DIA = 2;
export const RASCUNHOS_POR_DIA = 10;
export const MIN_COMENTARIO = 150;
export const MAX_COMENTARIO = 700;
export const HORA_LEMBRETE = 8;

export interface PerfilAlvo {
  id: string;
  nome: string;
  url: string;
  motivo: string | null;
  ativo: boolean;
  ultimo_lembrete: string | null;
  criado_em: string;
}

// ---------- Puro ----------

/**
 * Link de perfil ou página do LinkedIn, limpo ("https://www.linkedin.com/in/fulana"), ou null. Aceita sem https e
 * com "pt.linkedin.com"; tira parâmetros e barra no fim.
 */
export function urlDoPerfil(entrada: string): string | null {
  const t = entrada.trim().replace(/^(?!https?:\/\/)/i, "https://");
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (!/^([a-z]{2,3}\.|www\.)?linkedin\.com$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/(in|company)\/([^/?#\s]+)/i);
  return m ? `https://www.linkedin.com/${m[1].toLowerCase()}/${decodeURIComponent(m[2]).toLowerCase()}` : null;
}

/** Link de um post do LinkedIn (o que o founder cola), ou null. */
export function urlDoPost(entrada: string): string | null {
  try {
    const u = new URL(entrada.trim());
    return u.protocol === "https:" && /^([a-z]{2,3}\.|www\.)?linkedin\.com$/i.test(u.hostname) && u.pathname.length > 1 ? `https://www.linkedin.com${u.pathname}` : null;
  } catch { return null; }
}

/** Os perfis do lembrete de hoje: os ativos que estão há mais tempo sem aparecer (nunca lembrados primeiro). */
export function perfisDoDia(perfis: PerfilAlvo[], n = PERFIS_POR_DIA): PerfilAlvo[] {
  return perfis
    .filter((p) => p.ativo)
    .sort((a, b) => (a.ultimo_lembrete ?? "").localeCompare(b.ultimo_lembrete ?? "") || a.criado_em.localeCompare(b.criado_em))
    .slice(0, n);
}

const ISCA = /\b(comente|comenta|curta|curtam|compartilhe|me segue|siga|link na bio|dm|direct)\b/i;
const ELOGIO_VAZIO = /^(ótimo|excelente|incrível|parabéns|que post|adorei|muito bom|top)\b/i;
// Teste real de 01/10: o primeiro rascunho trouxe "a maior objeção", "dor muito latente" e "Enfim," (jargão de venda e
// muleta que a memória da founder carrega). Comentário público não pode soar como reunião de vendas.
const JARGAO = /\b(obje[cç](ão|ões|ao|oes)|dor (muito )?latente|funil|leads?|engajamento|cta|público-alvo|persona)\b/i;
const MULETA = /(^|[.!?…]\s+)(enfim|então|olha|bom|aí|na real),/i;

/** O rascunho serve? Tamanho, sem travessão, sem link, sem hashtag, sem isca e sem abrir com elogio vazio. */
export function problemaDoComentario(t: string): string | null {
  const c = t.trim();
  if (c.length < MIN_COMENTARIO) return "curto";
  if (c.length > MAX_COMENTARIO) return "longo";
  if (/[—–]/.test(c)) return "travessão";
  if (/https?:\/\/|www\./i.test(c)) return "link";
  if (/#\p{L}/u.test(c)) return "hashtag";
  if (ISCA.test(c)) return "isca";
  if (ELOGIO_VAZIO.test(c)) return "elogio vazio";
  if (JARGAO.test(c)) return "jargão de venda (objeção, dor latente, funil, lead)";
  if (MULETA.test(c)) return "frase começando com muleta (Enfim, Então, Olha)";
  if (/grát|gratuit|viral/i.test(c)) return "palavra proibida";
  return null;
}

const SISTEMA = `Você escreve, em português do Brasil, um comentário que um founder vai publicar com o próprio nome num post de outra pessoa no LinkedIn.
O comentário soma à conversa: concorda ou discorda com um motivo, e traz um ponto concreto da experiência do founder (um caso, um número ou uma lição que esteja na memória dele). Nunca invente fato, número, cliente ou resultado que não esteja na memória.
Regras:
- De ${MIN_COMENTARIO} a 500 caracteres, em 2 a 4 frases, como o founder fala (use o tom e as expressões dele, se vierem).
- Não abra com elogio vazio ("Ótimo post", "Parabéns", "Excelente"). Comece pelo ponto.
- Não venda, não fale do produto do founder, não ponha link, hashtag, emoji em fila nem travessão.
- Nada de jargão de vendas ou marketing (objeção, dor latente, funil, lead, público-alvo) mesmo que apareça na memória: diga com palavras de conversa. Nenhuma frase começa com muleta (Enfim, Então, Olha, Bom).
- Não peça curtida, comentário ou que sigam. Pode terminar com uma pergunta de verdade para quem escreveu o post.
- Sem promessa de resultado. Em saúde e direito, nada de garantia.
Devolva só este JSON: {"comentario": ""}.`;

/** Pedido do rascunho: o post colado, quem é o founder e o que ele já viveu (itens da memória ligados ao post). */
export function pedidoDoRascunho(e: { texto_post: string; autor?: string | null; founder: { nome: string | null; negocio: string | null; tom: string | null; expressoes: string[] }; memoria: string[] }): string {
  return [
    `POST (de ${e.autor?.trim() || "outra pessoa"}):`,
    e.texto_post.trim().slice(0, 3000),
    "",
    "FOUNDER QUE VAI COMENTAR:",
    `- nome: ${e.founder.nome ?? "(não informado)"}`,
    e.founder.negocio ? `- negócio: ${e.founder.negocio}` : "",
    e.founder.tom ? `- tom: ${e.founder.tom}` : "",
    e.founder.expressoes.length ? `- expressões que ele usa (no máximo uma): ${e.founder.expressoes.slice(0, 6).map((x) => `"${x}"`).join(", ")}` : "",
    "",
    "MEMÓRIA DO FOUNDER (fatos que ele contou; use no máximo um, e só se combinar com o post):",
    ...(e.memoria.length ? e.memoria.slice(0, 8).map((m) => `- ${m}`) : ["- (vazia: comente pelo raciocínio, sem fato inventado)"]),
  ].filter((l) => l !== "").join("\n");
}

/** Escreve o rascunho e confere; uma segunda tentativa diz o que falhou. null se as duas falharem. */
export async function escreverRascunho(llm: LLM, pedido: string): Promise<string | null> {
  let erro = "";
  for (let t = 0; t < 2; t++) {
    const txt = await llm.gerar(SISTEMA, erro ? `${pedido}\n\nA versão anterior falhou (${erro}). Corrija.` : pedido);
    const c = (extrairJson(txt) as { comentario?: unknown } | null)?.comentario;
    if (typeof c === "string") {
      const limpo = c.trim().replace(/\s+\n/g, "\n");
      const p = problemaDoComentario(limpo);
      if (!p) return limpo;
      erro = p === "curto" ? `ficou com menos de ${MIN_COMENTARIO} caracteres` : `teve ${p}`;
    } else erro = "a resposta não veio no JSON pedido";
  }
  return null;
}

// ---------- Com sessão (a tela) ----------

const COLUNAS = "id, nome, url, motivo, ativo, ultimo_lembrete, criado_em";

export async function listarPerfisAlvo(scope: Scope): Promise<{ perfis: PerfilAlvo[]; rascunhos_hoje: number; limite_dia: number }> {
  validScope(scope);
  const c = await clientFor(scope);
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const [p, r] = await Promise.all([
    c.from("perfis_alvo").select(COLUNAS).eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: true }).limit(MAX_PERFIS),
    c.from("rascunhos_comentario").select("id", { count: "exact", head: true }).eq("workspace_id", scope.workspaceId).gte("criado_em", `${hoje}T03:00:00Z`),
  ]);
  if (p.error) unavailable();
  return { perfis: (p.data ?? []) as PerfilAlvo[], rascunhos_hoje: r.count ?? 0, limite_dia: RASCUNHOS_POR_DIA };
}

export async function salvarPerfilAlvo(scope: Scope, e: { nome: string; url: string; motivo?: string | null; ativo?: boolean }): Promise<PerfilAlvo> {
  validScope(scope);
  const url = urlDoPerfil(e.url);
  if (!url) throw new WorkspaceError(400, "link_invalido", "Use o link do perfil no LinkedIn (linkedin.com/in/... ou linkedin.com/company/...).");
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc("salvar_perfil_alvo", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_nome: e.nome.trim().slice(0, 120), p_url: url, p_motivo: e.motivo?.trim().slice(0, 200) ?? null, p_ativo: e.ativo ?? null });
  if (error?.code === "23514") throw new WorkspaceError(409, "limite_perfis", `Você já tem ${MAX_PERFIS} perfis. Tire um para pôr outro.`);
  if (error || !data) unavailable();
  return data as PerfilAlvo;
}

export async function apagarPerfilAlvo(scope: Scope, id: string): Promise<{ ok: boolean }> {
  validScope(scope);
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc("apagar_perfil_alvo", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id });
  if (error) unavailable();
  return { ok: data === true };
}

/** O rascunho do comentário (Sonnet 5.5), dentro do limite do dia. */
export async function rascunharComentario(scope: Scope, e: { perfil_id?: string | null; link: string; texto: string; autor?: string | null }): Promise<{ comentario: string; rascunhos_hoje: number; limite_dia: number }> {
  validScope(scope);
  const link = urlDoPost(e.link);
  if (!link) throw new WorkspaceError(400, "link_invalido", "Cole o link do post do LinkedIn.");
  const texto = e.texto.trim();
  if (texto.length < 20) throw new WorkspaceError(400, "texto_curto", "Cole o texto do post: sem ele não dá para escrever um comentário que converse com o post.");
  const { provedorConfigurado } = await import("@/lib/llm");
  const llm = provedorConfigurado("editor");
  if (!llm) throw new WorkspaceError(503, "dependency_unavailable", "O rascunho está indisponível agora. Tente de novo em alguns minutos.");
  const client = await serviceFor(scope);
  const { data: id, error } = await client.rpc("reservar_rascunho_comentario", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_perfil_id: e.perfil_id ?? null, p_link: link, p_texto: texto.slice(0, 3000), p_limite: RASCUNHOS_POR_DIA });
  if (error) unavailable();
  if (id == null) throw new WorkspaceError(429, "limite_dia", `Você já pediu ${RASCUNHOS_POR_DIA} rascunhos hoje. Amanhã tem mais.`);
  const [{ carregarContexto }, { preferenciasSchema }, mem, { comTarefa }] = await Promise.all([
    import("@/lib/workspace/contexto"), import("@/lib/motor/contrato"), import("@/lib/memoria"), import("@/lib/llm/medidor"),
  ]);
  const pref = preferenciasSchema.safeParse((await carregarContexto(scope).catch(() => ({ dados: null }))).dados);
  const p = pref.success ? pref.data : null;
  const [itens, estilo] = await Promise.all([
    mem.buscarMemoria(scope, { consulta: texto.slice(0, 1000), perfil: "founder", limite: 8 }).catch(() => []),
    mem.lerEstiloMemoria(scope).catch(() => ({})),
  ]);
  const est = (estilo as unknown as { founder?: { palavras_que_usa?: string[]; tom?: string } }).founder;
  const pedido = pedidoDoRascunho({
    texto_post: texto,
    autor: e.autor ?? null,
    founder: {
      nome: p?.perfis?.founder?.nome || p?.founder?.nome || null,
      negocio: p?.contexto_empresa?.entendimento.negocio ?? null,
      tom: est?.tom ?? null,
      expressoes: est?.palavras_que_usa ?? [],
    },
    memoria: (itens as unknown as { texto: string }[]).map((i) => i.texto),
  });
  const comentario = await comTarefa("perfis_alvo", () => escreverRascunho(llm, pedido));
  if (!comentario) throw new WorkspaceError(502, "rascunho_falhou", "Não saiu um rascunho bom desta vez. Tente de novo; não conta no limite do dia.");
  await client.rpc("concluir_rascunho_comentario", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_id: id, p_rascunho: comentario });
  const { rascunhos_hoje } = await listarPerfisAlvo(scope).catch(() => ({ rascunhos_hoje: 0 }));
  return { comentario, rascunhos_hoje, limite_dia: RASCUNHOS_POR_DIA };
}

// ---------- Cron: o lembrete do dia ----------

export interface DependenciasLembrete {
  disponivel(): boolean;
  /** Contas com perfil ativo, com os perfis delas. */
  contas(): Promise<{ workspace_id: string; perfis: PerfilAlvo[] }[]>;
  ligado(workspaceId: string): Promise<boolean>;
  dono(workspaceId: string): Promise<{ email: string } | null>;
  reservar(workspaceId: string, dia: string): Promise<boolean>;
  concluir(workspaceId: string, dia: string, r: { emailId?: string | null; erro?: string | null }): Promise<void>;
  marcar(workspaceId: string, ids: string[], dia: string): Promise<void>;
  links(workspaceId: string): { linkDescadastro: string; linkPreferencias: string; linkRascunho: string; cabecalhos: Record<string, string> };
  enviar(e: EmailParaEnviar): Promise<string>;
  agora?: () => Date;
}

export function createLembretePerfis(d: DependenciasLembrete) {
  return async function rodar(): Promise<{ enviados: number; pulados: number; falhas: number; motivo?: string }> {
    const r = { enviados: 0, pulados: 0, falhas: 0 };
    if (!d.disponivel()) return { ...r, motivo: "avisos por e-mail desligados" };
    const local = new Date((d.agora?.() ?? new Date()).getTime() - 3 * 3600e3);
    const diaSemana = local.getUTCDay();
    if (diaSemana === 0 || diaSemana === 6 || local.getUTCHours() < HORA_LEMBRETE) return { ...r, motivo: "fora da hora do lembrete" };
    const dia = local.toISOString().slice(0, 10);
    for (const c of await d.contas()) {
      try {
        const hoje = perfisDoDia(c.perfis);
        if (!hoje.length || !(await d.ligado(c.workspace_id)) || !(await d.reservar(c.workspace_id, dia))) { r.pulados++; continue; }
        const dono = await d.dono(c.workspace_id);
        if (!dono) { await d.concluir(c.workspace_id, dia, { erro: "conta sem e-mail do dono" }); r.falhas++; continue; }
        const l = d.links(c.workspace_id);
        const email = montarEmailPerfisAlvo({ perfis: hoje.map((p) => ({ nome: p.nome, url: p.url })), linkRascunho: l.linkRascunho, linkDescadastro: l.linkDescadastro, linkPreferencias: l.linkPreferencias });
        const emailId = await d.enviar({ para: dono.email, assunto: email.assunto, html: email.html, texto: email.texto, cabecalhos: l.cabecalhos, idempotencia: `perfis-${c.workspace_id}-${dia}` });
        await d.concluir(c.workspace_id, dia, { emailId });
        await d.marcar(c.workspace_id, hoje.map((p) => p.id), dia);
        r.enviados++;
      } catch (e) {
        console.error(`[perfis-alvo] ${e instanceof Error ? e.name : "erro"}`);
        await d.concluir(c.workspace_id, dia, { erro: e instanceof Error ? e.message.slice(0, 200) : "erro" }).catch(() => undefined);
        r.falhas++;
      }
    }
    return r;
  };
}

let lembrete: ReturnType<typeof createLembretePerfis> | null = null;
export async function rodarLembretePerfisAlvo() {
  if (!lembrete) {
    const c = await import("./comum");
    const { appOrigin } = await import("@/lib/assinatura/config");
    lembrete = createLembretePerfis({
      disponivel: () => c.avisosDisponiveis().disponivel,
      async contas() {
        const { data } = await c.admin().from("perfis_alvo").select(`workspace_id, ${COLUNAS}`).eq("ativo", true).limit(5000);
        const por = new Map<string, PerfilAlvo[]>();
        for (const p of (data ?? []) as (PerfilAlvo & { workspace_id: string })[]) por.set(p.workspace_id, [...(por.get(p.workspace_id) ?? []), p]);
        return [...por].map(([workspace_id, perfis]) => ({ workspace_id, perfis }));
      },
      ligado: async (ws) => (await c.avisosDaConta(ws)).perfis_alvo,
      dono: c.donoDaConta,
      reservar: (ws, dia) => c.reservarAviso(ws, "perfis_alvo", dia),
      concluir: (ws, dia, r) => c.concluirAviso(ws, "perfis_alvo", dia, r),
      async marcar(ws, ids, dia) {
        await c.admin().rpc("marcar_lembrete_perfis", { p_workspace_id: ws, p_ids: ids, p_dia: dia });
      },
      links: (ws) => ({ ...c.linksDoAviso(ws, "perfis_alvo"), linkRascunho: `${appOrigin()}/app?aba=resultados#perfis-alvo` }),
      enviar: c.enviarPadrao,
    });
  }
  return lembrete();
}
