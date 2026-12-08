// Pauta de domingo por e-mail (Rodada 5, parte 2). No domingo, o cron gera a pauta da semana de cada conta com a
// opção ligada, com o contexto salvo (como "Gerar pauta nova"), e manda um e-mail com os posts (capa e gancho), o link
// para revisar e a pergunta da semana. Envio pelo Resend, descadastro em um clique (RFC 8058), uma pauta por semana por
// conta e a falha repete no máximo uma vez (migração 202609300041). A geração roda no contexto de servidor sem sessão
// (workspace/servidor.ts): leituras com a service role filtradas por workspace_id, RPCs com o dono como ator.
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Scope } from "@/lib/assinatura/contrato";
import { appOrigin } from "@/lib/assinatura/config";
import { contaLigada } from "@/lib/auth/conta";
import { aplicarContextoMarca } from "@/lib/contexto/revisao";
import { montarEmailDomingo, POSTS_NO_EMAIL, type EntradaEmailDomingo } from "@/lib/email/pauta-domingo";
import type { Cena } from "@/lib/editor/cena";
import type { MarcaCena } from "@/lib/editor/LaminaCena";
import { segundaDaSemana } from "@/lib/entrevista";
import type { Entrevista } from "@/lib/entrevista";
import type { Preferencias } from "@/lib/motor/contrato";
import type { Analise, BrandProfile } from "@/lib/types";
import { validScope, WorkspaceError } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { enviarEmail, remetente } from "./resend";

export const HORA_PADRAO = 9;
/** Contas por execução do cron (cada pauta leva de 1 a 2 minutos; o cron roda de 10 em 10 minutos no domingo). */
export const CONTAS_POR_EXECUCAO = 2;

// ---------- Disponibilidade e descadastro ----------

/** O e-mail de domingo depende da conta, da flag, da chave e do remetente. motivo explica em português. */
export function emailSemanalDisponivel(): { disponivel: boolean; motivo?: string } {
  if (!contaLigada()) return { disponivel: false, motivo: "Receber a pauta por e-mail precisa da sua conta ligada." };
  if (process.env.EMAIL_SEMANAL_ENABLED !== "1") return { disponivel: false, motivo: "A pauta por e-mail no domingo ainda não está ligada." };
  if (!process.env.RESEND_API_KEY?.trim() || !remetente()) return { disponivel: false, motivo: "O envio da pauta por e-mail está sendo configurado." };
  return { disponivel: true };
}

function segredoDoToken(): string {
  const s = process.env.EMAIL_SEMANAL_SEGREDO?.trim() || process.env.FREQUENCY_HMAC_KEY?.trim() || "";
  if (s.length < 32) throw new WorkspaceError(503, "dependency_unavailable", "Serviço temporariamente indisponível.");
  return s;
}

const assinar = (ws: string) => createHmac("sha256", segredoDoToken()).update(`descadastro:${ws}`).digest("base64url").slice(0, 32);

/** Token do descadastro (no link do e-mail): o workspace e a assinatura. Não expira. */
export function tokenDescadastro(workspaceId: string): string {
  return `${Buffer.from(workspaceId).toString("base64url")}.${assinar(workspaceId)}`;
}

/** O workspace do token, se a assinatura confere. */
export function workspaceDoToken(t: string | null | undefined): string | null {
  const [a, b] = (t ?? "").split(".");
  if (!a || !b || b.length !== 32) return null;
  const ws = Buffer.from(a, "base64url").toString("utf8");
  if (!/^[0-9a-f-]{36}$/i.test(ws)) return null;
  const esperada = Buffer.from(assinar(ws));
  const recebida = Buffer.from(b);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida) ? ws : null;
}

/** "bruno@gmail.com" vira "b***@gmail.com". */
export function mascararEmail(email: string): string {
  const [u, d] = email.split("@");
  return d ? `${u.slice(0, 1)}***@${d}` : "***";
}

/**
 * O nome para a saudação do e-mail: o da pessoa (perfil founder ou o nome do onboarding), só se parecer de gente. Se
 * alguma palavra dele aparece no site ou no nome da marca, é dado do site preenchido no lugar do nome (o caso do
 * "Protocolo Menopausa"): aí o e-mail não chama pelo nome.
 */
export function nomeConfiavel(pref: Pick<Preferencias, "founder" | "perfis" | "contexto_empresa">, brand: Pick<BrandProfile, "nome" | "dominio" | "title" | "description" | "headings">): string | null {
  const nome = (pref.perfis?.founder?.nome || pref.founder?.nome || "").trim();
  if (!nome || nome.length > 60 || /[\d@/:]/.test(nome) || nome.split(/\s+/).length > 4) return null;
  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const site = semAcento([brand.nome, brand.dominio, brand.title, brand.description, ...brand.headings.h1, ...brand.headings.h2, pref.contexto_empresa?.empresa, pref.contexto_empresa?.entendimento.negocio].filter(Boolean).join(" "));
  const palavras = semAcento(nome).split(/[^a-z]+/).filter((w) => w.length >= 4);
  // Contém (e não palavra exata): "Protocolo" também cai com "protocolos" no site. Na dúvida, sem nome.
  if (palavras.some((w) => site.includes(w))) return null;
  // Na saudação, só o primeiro nome.
  return nome.split(/\s+/)[0];
}

/** A semana da pauta que sai no domingo: a que começa na segunda seguinte (Brasília). */
export function semanaDaPauta(agora: Date): string {
  return segundaDaSemana(new Date(agora.getTime() + 36 * 3600e3));
}

/** Dia da semana (0 = domingo) e hora em Brasília. */
export function agoraEmBrasilia(agora: Date): { dia: number; hora: number } {
  const local = new Date(agora.getTime() - 3 * 3600e3);
  return { dia: local.getUTCDay(), hora: local.getUTCHours() };
}

// ---------- Repositórios ----------

export interface ConfigEmailSemanal {
  ligado: boolean;
  hora: number;
}

/** O que o cron lê e grava sem sessão (service role). */
export interface SemanalRepository {
  /** Contas que já geraram pauta (lotes_gerados) com a opção de cada uma (sem linha: ligada às 9h). */
  contas(): Promise<{ workspaceId: string; config: ConfigEmailSemanal }[]>;
  dono(workspaceId: string): Promise<{ userId: string; email: string } | null>;
  ultimaPauta(workspaceId: string): Promise<Analise | null>;
  reservar(workspaceId: string, semana: string): Promise<boolean>;
  concluir(workspaceId: string, semana: string, r: { status: "enviado" | "falhou"; analiseId?: string | null; emailId?: string | null; erro?: string | null; custo?: number | null }): Promise<void>;
  descadastrar(workspaceId: string): Promise<boolean>;
}

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const supabaseSemanalRepository: SemanalRepository = {
  async contas() {
    const c = admin();
    const [lotes, configs] = await Promise.all([
      c.from("lotes_gerados").select("workspace_id").order("criado_em", { ascending: false }).limit(5000),
      c.from("email_semanal").select("workspace_id, ligado, hora").limit(5000),
    ]);
    if (lotes.error || configs.error || !Array.isArray(lotes.data) || !Array.isArray(configs.data)) unavailable();
    const porWs = new Map(configs.data.map((l) => [(l as { workspace_id: string }).workspace_id, l as { ligado: boolean; hora: number }]));
    const ids = [...new Set(lotes.data.map((l) => (l as { workspace_id: string }).workspace_id))];
    return ids.map((workspaceId) => {
      const cfg = porWs.get(workspaceId);
      return { workspaceId, config: { ligado: cfg?.ligado ?? true, hora: cfg?.hora ?? HORA_PADRAO } };
    });
  },
  async dono(workspaceId) {
    const c = admin();
    const { data, error } = await c.from("workspaces").select("owner_user_id").eq("id", workspaceId).maybeSingle();
    const userId = (data as { owner_user_id?: unknown } | null)?.owner_user_id;
    if (error || typeof userId !== "string") return null;
    const u = await c.auth.admin.getUserById(userId);
    const email = u.data?.user?.email;
    return email ? { userId, email } : null;
  },
  async ultimaPauta(workspaceId) {
    const c = admin();
    const { data, error } = await c.from("lotes_gerados").select("analise_id").eq("workspace_id", workspaceId).order("criado_em", { ascending: false }).limit(5);
    if (error || !Array.isArray(data)) unavailable();
    const { store } = await import("@/lib/store");
    for (const l of data as { analise_id: string }[]) {
      const a = await store.buscarAnalise(l.analise_id).catch(() => null);
      if (a) return a;
    }
    return null;
  },
  async reservar(workspaceId, semana) {
    const { data, error } = await admin().rpc("reservar_envio_semanal", { p_workspace_id: workspaceId, p_semana: semana });
    if (error) unavailable();
    return data === true;
  },
  async concluir(workspaceId, semana, r) {
    const { error } = await admin().rpc("concluir_envio_semanal", {
      p_workspace_id: workspaceId, p_semana: semana, p_status: r.status, p_analise_id: r.analiseId ?? null,
      p_email_id: r.emailId ?? null, p_erro: r.erro ?? null, p_custo_usd: r.custo ?? null,
    });
    if (error) unavailable();
  },
  async descadastrar(workspaceId) {
    const { data, error } = await admin().rpc("descadastrar_email_semanal", { p_workspace_id: workspaceId });
    if (error) unavailable();
    return data === true;
  },
};

// ---------- Opção do founder (com sessão) ----------

export async function lerEmailSemanal(scope: Scope): Promise<ConfigEmailSemanal & { disponivel: boolean; motivo?: string }> {
  validScope(scope);
  const client = await clientFor(scope);
  const { data, error } = await client.from("email_semanal").select("ligado, hora").eq("workspace_id", scope.workspaceId).maybeSingle();
  // Migração ainda não aplicada: vale o padrão.
  const cfg = !error && data ? (data as ConfigEmailSemanal) : { ligado: true, hora: HORA_PADRAO };
  return { ligado: cfg.ligado, hora: cfg.hora, ...emailSemanalDisponivel() };
}

export async function salvarEmailSemanal(scope: Scope, e: { ligado?: boolean; hora?: number }): Promise<ConfigEmailSemanal & { disponivel: boolean; motivo?: string }> {
  validScope(scope);
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc("salvar_email_semanal", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_ligado: e.ligado ?? null, p_hora: e.hora ?? null });
  if (error || !data) unavailable();
  const d = data as ConfigEmailSemanal;
  return { ligado: d.ligado, hora: d.hora, ...emailSemanalDisponivel() };
}

// ---------- A pauta da semana ----------

export interface DependenciasSemanal {
  /** Roda como o servidor para a conta (sem sessão; RPCs com o dono como ator). */
  comoServidor: <T>(scope: Scope, fn: () => Promise<T>) => Promise<T>;
  preferencias: (scope: Scope) => Promise<Preferencias | null>;
  /** Gera a pauta nova com o contexto salvo; devolve a análise e o custo estimado (US$). */
  gerar: (scope: Scope, brand: BrandProfile, pref: Preferencias, quantidade: number) => Promise<{ analise: Analise; dolares: number }>;
  entrevista: (scope: Scope) => Promise<Entrevista | null>;
  /** A capa do post em PNG numa URL pública (ou null se não deu). */
  capa: (scope: Scope, analise: Analise, postId: string) => Promise<string | null>;
  enviar: typeof enviarEmail;
  agora?: () => Date;
}

export type ResultadoConta = { status: "enviado"; analiseId: string; emailId: string; custo: number } | { status: "pulado"; motivo: string } | { status: "falhou"; erro: string };

export function createSemanalService(repository: SemanalRepository, deps: DependenciasSemanal) {
  const agora = () => deps.agora?.() ?? new Date();

  /** Gera e manda a pauta de uma conta. forcar (admin): sem a trava da semana, para testar. Nunca lança. */
  async function processarConta(workspaceId: string, op: { forcar?: boolean } = {}): Promise<ResultadoConta> {
    const semana = semanaDaPauta(agora());
    if (!op.forcar && !(await repository.reservar(workspaceId, semana))) return { status: "pulado", motivo: "já enviada ou tentada nesta semana" };
    let custo = 0;
    const fechar = async (r: ResultadoConta) => {
      if (!op.forcar && r.status !== "pulado") {
        await repository.concluir(workspaceId, semana, r.status === "enviado"
          ? { status: "enviado", analiseId: r.analiseId, emailId: r.emailId, custo: r.custo }
          : { status: "falhou", erro: r.erro, custo }).catch((e: unknown) => console.error(`[semanal] não fechou o envio ${e instanceof Error ? e.name : "erro"}`));
      }
      return r;
    };
    try {
      const dono = await repository.dono(workspaceId);
      const ultima = await repository.ultimaPauta(workspaceId);
      if (!dono || !ultima) return fechar({ status: "falhou", erro: !dono ? "conta sem e-mail do dono" : "conta sem pauta anterior" });
      const scope = { userId: dono.userId, workspaceId } as Scope;
      return await deps.comoServidor(scope, async () => {
        const pref = await deps.preferencias(scope);
        if (!pref) return fechar({ status: "falhou", erro: "conta sem contexto salvo" });
        const brand = aplicarContextoMarca(ultima.brand, pref.contexto_empresa);
        const gerado = await deps.gerar(scope, brand, pref, ultima.posts.length || 6);
        custo = gerado.dolares;
        const analise = gerado.analise;
        const [entrevista, capas] = await Promise.all([
          deps.entrevista(scope).catch(() => null),
          // Capa só dos posts que o e-mail mostra; os outros entram na conta do "e mais N".
          Promise.all(analise.posts.map(async (p, i) => ({ p, url: i < POSTS_NO_EMAIL ? await deps.capa(scope, analise, p.id).catch(() => null) : null }))),
        ]);
        const origem = appOrigin();
        const site = encodeURIComponent(brand.url || brand.dominio);
        const pergunta = entrevista?.perguntas.find((p) => !(p.id in entrevista.respostas)) ?? null;
        const token = tokenDescadastro(workspaceId);
        const entrada: EntradaEmailDomingo = {
          nome: nomeConfiavel(pref, brand),
          marca: brand.nome,
          // Fundo do quadro de post sem capa.
          corMarca: brand.paleta?.primaria ?? null,
          semana,
          // Todos os posts da pauta (o e-mail conta o total e mostra os 6 primeiros); sem capa, capaUrl vazio.
          posts: capas.map(({ p, url }) => ({
            gancho: p.gancho,
            rede: p.rede_principal,
            dia: analise.calendario.find((s) => s.post_id === p.id)?.data ?? semana,
            capaUrl: url ?? "",
          })),
          linkRevisar: `${origem}/app?url=${site}&pauta=${encodeURIComponent(analise.id)}`,
          pergunta: pergunta ? { id: pergunta.id, texto: pergunta.texto } : null,
          linkResponder: `${origem}/app?url=${site}&aba=memoria${pergunta ? `&pergunta=${encodeURIComponent(pergunta.id)}` : ""}&gravar=1`,
          linkDescadastro: `${origem}/descadastro?t=${token}`,
          linkPreferencias: `${origem}/app?url=${site}&aba=memoria#pauta-domingo`,
        };
        const email = montarEmailDomingo(entrada);
        const emailId = await deps.enviar({
          para: dono.email,
          assunto: email.assunto,
          html: email.html,
          texto: email.texto,
          cabecalhos: { "List-Unsubscribe": `<${origem}/api/email/descadastro?t=${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          idempotencia: `pauta-domingo-${workspaceId}-${semana}${op.forcar ? `-${Date.now()}` : ""}`,
        });
        return fechar({ status: "enviado", analiseId: analise.id, emailId, custo });
      });
    } catch (e) {
      const erro = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : "erro";
      console.error(`[semanal] ${workspaceId.slice(0, 8)} falhou: ${e instanceof Error ? e.name : "erro"}`);
      return fechar({ status: "falhou", erro });
    }
  }

  return {
    processarConta,

    /**
     * Uma execução do cron: no domingo (Brasília), as contas com a opção ligada cuja hora já chegou, até
     * CONTAS_POR_EXECUCAO por vez (a trava da semana tira as que já foram).
     */
    async rodar(): Promise<{ processadas: { workspaceId: string; resultado: ResultadoConta }[]; motivo?: string }> {
      const d = emailSemanalDisponivel();
      if (!d.disponivel) return { processadas: [], motivo: d.motivo };
      const { dia, hora } = agoraEmBrasilia(agora());
      if (dia !== 0) return { processadas: [], motivo: "hoje não é domingo" };
      const contas = (await repository.contas()).filter((c) => c.config.ligado && c.config.hora <= hora);
      const processadas: { workspaceId: string; resultado: ResultadoConta }[] = [];
      for (const c of contas) {
        if (processadas.filter((p) => p.resultado.status !== "pulado").length >= CONTAS_POR_EXECUCAO) break;
        processadas.push({ workspaceId: c.workspaceId, resultado: await processarConta(c.workspaceId) });
      }
      return { processadas };
    },

    /** Descadastro pelo token do e-mail: { ok, email mascarado }. Token inválido: 404. */
    async descadastrar(token: string | null): Promise<{ ok: true; email: string | null }> {
      const ws = workspaceDoToken(token);
      if (!ws || !(await repository.descadastrar(ws))) throw new WorkspaceError(404, "link_invalido", "Este link de descadastro não vale mais.");
      const dono = await repository.dono(ws).catch(() => null);
      return { ok: true, email: dono ? mascararEmail(dono.email) : null };
    },
  };
}

// ---------- Produção ----------

// Carregado uma vez (as capas saem em paralelo): sem onde guardar a imagem, nem carrega o desenho.
let armazenamento: Promise<import("@/lib/imagem/armazenamento").Armazenamento | null> | null = null;

async function capaPublica(scope: Scope, analise: Analise, postId: string): Promise<string | null> {
  const post = analise.posts.find((p) => p.id === postId);
  armazenamento ??= import("@/lib/imagem/armazenamento").then((m) => m.armazenamentoSupabase());
  const arm = await armazenamento;
  if (!post || !arm) return null;
  const [{ cenaParaPublicar }, { pngDaLamina }, { marcaDoPost }, { dataUriDaMidia }] = await Promise.all([
    import("@/lib/publicacao/imagens"), import("@/lib/editor/desenhar"), import("@/lib/editor/cenas"), import("@/lib/midias"),
  ]);
  const cena: Cena = await cenaParaPublicar(scope, analise, post, null);
  const marca: MarcaCena = await marcaDoPost(analise.id, postId);
  const png = await pngDaLamina(cena, 0, marca, { largura: 600, midia: async (id) => (await dataUriDaMidia(scope, id))?.uri ?? null });
  // O id da pauta é aleatório: o caminho não se adivinha.
  const caminho = `semanal/${analise.id}/${postId}.png`;
  await arm.subir(caminho, Buffer.from(png), "image/png");
  return arm.urlPublica(caminho);
}

async function gerarPauta(scope: Scope, brand: BrandProfile, pref: Preferencias, quantidade: number) {
  const [{ analisar }, { ligacoesDaConta }, { medirCusto }] = await Promise.all([import("@/lib/engine"), import("@/lib/engine/conta"), import("@/lib/llm/medidor")]);
  // Créditos do piloto (Rodada 11): a pauta de domingo também é uma pauta nova. Sem crédito, não sai (o envio fica
  // como falhou, com o motivo); se não usar a IA (motor local), estorna.
  const { comCreditos } = await import("@/lib/creditos");
  const r = await comCreditos(scope, "pauta_nova", () => medirCusto(() => analisar(brand, {
    // Rodada 20: paga em créditos, sem o limite do acesso (antes, da 4ª semana em diante, saía sem IA em silêncio).
    quantidade, preferencias: pref, forcarNovo: true, identificadores: [`semanal:${scope.workspaceId}`], comCreditos: true, email: null, ...ligacoesDaConta(scope),
  })), { estornarSe: (x) => x.valor.origem !== "ia" });
  return { analise: r.valor, dolares: r.dolares };
}

const service = createSemanalService(supabaseSemanalRepository, {
  comoServidor: async (scope, fn) => (await import("@/lib/workspace/servidor")).comoServidor(scope, fn),
  preferencias: async (scope) => {
    const [{ carregarContexto }, { preferenciasSchema }] = await Promise.all([import("@/lib/workspace/contexto"), import("@/lib/motor/contrato")]);
    const r = preferenciasSchema.safeParse((await carregarContexto(scope)).dados);
    return r.success ? r.data : null;
  },
  gerar: gerarPauta,
  entrevista: async (scope) => (await import("@/lib/entrevista")).entrevistaDaSemana(scope),
  capa: capaPublica,
  enviar: enviarEmail,
});

export const rodarPautaDomingo = service.rodar.bind(service);
export const processarContaDomingo = service.processarConta.bind(service);
export const descadastrarEmailSemanal = service.descadastrar.bind(service);
