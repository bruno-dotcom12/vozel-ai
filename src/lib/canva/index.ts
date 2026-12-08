// Editar no Canva de verdade (Canva REST APIs, antes "Connect API"): o founder conecta a conta dele uma vez (OAuth
// com PKCE), e "Editar no Canva" monta um PDF com uma página por lâmina, importa no Canva (POST /v1/imports, com
// polling) e abre o design pelo edit_url. Sem conexão, o pedido fica guardado e o retorno do OAuth faz o import e
// cai direto no design. Tudo atrás de CANVA_ENABLED, com CANVA_CLIENT_ID e CANVA_CLIENT_SECRET.
// Doc: canva.dev/docs/apps/rest-apis (authentication, reference/design-imports, return-navigation-guide).
// Limite de hoje: a arte vem desenhada como imagem, então cada lâmina chega como uma página com a arte inteira;
// dá para editar por cima, trocar e redimensionar, mas o texto da arte não vira caixa de texto.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import type { Scope } from "@/lib/assinatura/contrato";
import { contaLigada } from "@/lib/auth/conta";
import { PrivateHttpError } from "@/lib/auth/http";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor, unavailable } from "@/lib/workspace/repository";

export const URL_AUTORIZACAO = "https://www.canva.com/api/oauth/authorize";
export const URL_API = "https://api.canva.com/rest/v1";
/** Importar o design (e ler o job) e ler o design. Os mesmos têm de estar marcados no portal do Canva. */
export const ESCOPOS = "design:content:read design:content:write design:meta:read";
export const MAX_ARTES = 10;
const MAX_BYTES_ARTE = 8_000_000;
/** Quanto a rota espera o import terminar antes de desistir (a rota tem 60 s). */
export const PRAZO_IMPORT_MS = 30_000;

/** Ligado: a conta ligada, CANVA_ENABLED e as duas chaves do Canva. */
export function canvaLigado(): boolean {
  const v = process.env.CANVA_ENABLED?.trim().toLowerCase();
  return contaLigada() && (v === "1" || v === "true") && !!process.env.CANVA_CLIENT_ID?.trim() && !!process.env.CANVA_CLIENT_SECRET?.trim();
}

function credenciais() {
  const id = process.env.CANVA_CLIENT_ID?.trim();
  const segredo = process.env.CANVA_CLIENT_SECRET?.trim();
  if (!id || !segredo) throw new PrivateHttpError(503, "canva_disabled", "Editar no Canva não está disponível agora.");
  return { id, segredo };
}

/** URL de retorno do OAuth, igual à cadastrada no portal do Canva. CANVA_REDIRECT_URI troca (ex.: 127.0.0.1 no dev). */
export function urlDeRetorno(): string {
  return process.env.CANVA_REDIRECT_URI?.trim() || `${appOrigin()}/api/canva/retorno`;
}

// ---------- Cifra dos tokens ----------

/** Chave AES-256: CANVA_TOKEN_KEY (32 bytes em base64) ou, sem ela, derivada do client secret (trocar o secret desconecta todo mundo). */
function chave(): Buffer {
  const propria = process.env.CANVA_TOKEN_KEY?.trim();
  if (propria) {
    const k = Buffer.from(propria, "base64");
    if (k.length === 32) return k;
  }
  return Buffer.from(hkdfSync("sha256", credenciais().segredo, "vozel-canva", "tokens", 32));
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), dados.toString("base64url")].join(".");
}

export function decifrar(cifrado: string): string {
  const [v, iv, tag, dados] = cifrado.split(".");
  if (v !== "v1" || !iv || !tag || !dados) throw new Error("token cifrado inválido");
  const d = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(dados, "base64url")), d.final()]).toString("utf8");
}

// ---------- PKCE ----------

export function novoPkce() {
  const verificador = randomBytes(48).toString("base64url"); // 64 caracteres (a doc pede de 43 a 128)
  const desafio = createHash("sha256").update(verificador).digest("base64url");
  const estado = randomBytes(32).toString("base64url"); // 43 caracteres
  return { verificador, desafio, estado };
}

export function urlDeAutorizacao(desafio: string, estado: string): string {
  const q = new URLSearchParams({
    code_challenge: desafio,
    code_challenge_method: "s256",
    scope: ESCOPOS,
    response_type: "code",
    client_id: credenciais().id,
    state: estado,
    redirect_uri: urlDeRetorno(),
  });
  return `${URL_AUTORIZACAO}?${q.toString()}`;
}

// ---------- Pedido de abrir ----------

export const pedidoCanvaSchema = z.object({
  analise_id: z.string().trim().min(1).max(80),
  post_id: z.string().trim().min(1).max(80),
  /** URL de cada lâmina já renderizada, na ordem: /api/render/... do próprio app, /banca/... ou o bucket público. */
  artes: z.array(z.string().trim().min(2).max(6000)).min(1).max(MAX_ARTES),
  /** Nome do design no Canva (o gancho do post, por exemplo). */
  titulo: z.string().trim().max(200).optional(),
}).strict();
export type PedidoCanva = z.infer<typeof pedidoCanvaSchema>;

/** Só baixa arte do próprio app (caminho relativo ou mesma origem) ou do Supabase: nada de URL qualquer (SSRF). */
export function urlDaArte(arte: string): URL | null {
  let origem: string;
  try {
    origem = appOrigin();
  } catch {
    return null;
  }
  try {
    const u = arte.startsWith("/") && !arte.startsWith("//") ? new URL(arte, origem) : new URL(arte);
    const permitidas = [origem];
    const supa = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (supa) permitidas.push(new URL(supa).origin);
    if (!permitidas.includes(u.origin) || u.username || u.password) return null;
    // No próprio app, só as artes; no Supabase, só o storage público.
    if (u.origin === origem && !/^\/(api\/render\/|banca\/)/.test(u.pathname)) return null;
    if (u.origin !== origem && !u.pathname.startsWith("/storage/v1/object/public/")) return null;
    return u;
  } catch {
    return null;
  }
}

export interface ArteBaixada {
  bytes: Uint8Array;
  tipo: "png" | "jpg";
}

export async function baixarArte(arte: string): Promise<ArteBaixada> {
  const u = urlDaArte(arte);
  if (!u) throw new PrivateHttpError(400, "invalid_art", "Arte inválida.");
  const res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new PrivateHttpError(502, "art_unavailable", "Não deu para preparar a arte agora. Tente de novo.");
  const tipo = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (tipo !== "image/png" && tipo !== "image/jpeg") throw new PrivateHttpError(502, "art_unavailable", "Não deu para preparar a arte agora. Tente de novo.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES_ARTE) throw new PrivateHttpError(413, "art_too_large", "Arte grande demais.");
  return { bytes, tipo: tipo === "image/png" ? "png" : "jpg" };
}

/** Uma página por lâmina, do tamanho da imagem (1 px = 1 pt). */
export async function montarPdf(artes: ArteBaixada[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const a of artes) {
    const img = a.tipo === "png" ? await pdf.embedPng(a.bytes) : await pdf.embedJpg(a.bytes);
    const pagina = pdf.addPage([img.width, img.height]);
    pagina.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  return pdf.save();
}

// ---------- API do Canva ----------

export interface TokensCanva {
  access_token: string;
  refresh_token: string;
  expira_em: string;
  escopos: string;
}

export type ResultadoImport = { status: "pronto"; edit_url: string } | { status: "processando" } | { status: "falhou"; codigo: string };

export interface CanvaApi {
  trocarCodigo(codigo: string, verificador: string): Promise<TokensCanva>;
  renovar(refresh: string): Promise<TokensCanva>;
  /** Cria o job de import. "nao_autorizado" quando o token não vale (401). */
  importarPdf(token: string, pdf: Uint8Array, titulo: string): Promise<{ job: string } | "nao_autorizado">;
  statusImport(token: string, job: string): Promise<ResultadoImport | "nao_autorizado">;
}

const tokenSchema = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1), expires_in: z.number().positive(), scope: z.string().optional() });

async function pedirToken(corpo: Record<string, string>): Promise<TokensCanva> {
  const { id, segredo } = credenciais();
  const res = await fetch(`${URL_API}/oauth/token`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${id}:${segredo}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(corpo).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error(`[canva] token HTTP ${res.status} (${corpo.grant_type})`);
    throw new PrivateHttpError(res.status === 400 || res.status === 401 ? 401 : 503, "canva_token", "O Canva não aceitou a conexão. Conecte de novo.");
  }
  const t = tokenSchema.parse(await res.json());
  return { access_token: t.access_token, refresh_token: t.refresh_token, expira_em: new Date(Date.now() + t.expires_in * 1000).toISOString(), escopos: t.scope ?? "" };
}

const jobSchema = z.object({
  job: z.object({
    id: z.string(),
    status: z.enum(["in_progress", "success", "failed"]),
    result: z.object({ designs: z.array(z.object({ urls: z.object({ edit_url: z.string().url() }) })).min(1) }).optional(),
    error: z.object({ code: z.string() }).optional(),
  }),
});

function lerJob(dados: unknown): ResultadoImport & { job?: string } {
  const j = jobSchema.parse(dados).job;
  if (j.status === "success" && j.result) return { status: "pronto", edit_url: j.result.designs[0].urls.edit_url, job: j.id };
  if (j.status === "failed") return { status: "falhou", codigo: j.error?.code ?? "desconhecido", job: j.id };
  return { status: "processando", job: j.id };
}

export const canvaApiHttp: CanvaApi = {
  trocarCodigo: (codigo, verificador) =>
    pedirToken({ grant_type: "authorization_code", code_verifier: verificador, code: codigo, redirect_uri: urlDeRetorno() }),
  renovar: (refresh) => pedirToken({ grant_type: "refresh_token", refresh_token: refresh }),
  async importarPdf(token, pdf, titulo) {
    const metadados = { title_base64: Buffer.from(titulo.slice(0, 50) || "Post").toString("base64"), mime_type: "application/pdf" };
    const res = await fetch(`${URL_API}/imports`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "import-metadata": JSON.stringify(metadados) },
      body: Buffer.from(pdf),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401) return "nao_autorizado";
    if (!res.ok) {
      console.error(`[canva] import HTTP ${res.status}`);
      throw new PrivateHttpError(res.status === 429 ? 429 : 502, "canva_import", "O Canva não recebeu o post agora. Tente de novo em instantes.");
    }
    const r = lerJob(await res.json());
    return { job: r.job! };
  },
  async statusImport(token, job) {
    const res = await fetch(`${URL_API}/imports/${encodeURIComponent(job)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
    if (res.status === 401) return "nao_autorizado";
    if (!res.ok) throw new PrivateHttpError(502, "canva_import", "O Canva não respondeu agora. Tente de novo em instantes.");
    const { job: _j, ...r } = lerJob(await res.json());
    void _j;
    return r;
  },
};

// ---------- Repositório ----------

export interface ConexaoCanva {
  access_token: string;
  refresh_token: string;
  expira_em: string;
  escopos: string;
}

export interface PedidoGuardado {
  workspace_id: string;
  user_id: string;
  verificador: string;
  pedido: PedidoCanva;
}

export interface CanvaRepository {
  /** Tokens cifrados do workspace, ou null. */
  conexao(scope: Scope): Promise<ConexaoCanva | null>;
  salvarConexao(scope: Scope, c: ConexaoCanva): Promise<boolean>;
  apagarConexao(scope: Scope): Promise<boolean>;
  criarPedido(scope: Scope, estado: string, verificadorCifrado: string, pedido: PedidoCanva): Promise<boolean>;
  consumirPedido(estado: string): Promise<PedidoGuardado | null>;
}

/** Service role direto: o retorno do OAuth chega sem sessão (e às vezes em outro host, 127.0.0.1 no dev). */
function servico() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const conexaoSchema = z.object({ access_token: z.string(), refresh_token: z.string(), expira_em: z.string(), escopos: z.string() });
const pedidoGuardadoSchema = z.object({ status: z.literal("ok"), workspace_id: z.uuid(), user_id: z.uuid(), verificador: z.string(), pedido: pedidoCanvaSchema });

export const supabaseCanvaRepository: CanvaRepository = {
  async conexao(scope) {
    await clientFor(scope);
    const { data, error } = await servico().from("canva_conexoes").select("access_token, refresh_token, expira_em, escopos").eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    if (!data) return null;
    const r = conexaoSchema.safeParse(data);
    return r.success ? r.data : null;
  },
  async salvarConexao(scope, c) {
    const { data, error } = await servico().rpc("salvar_canva_conexao", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_dados: c });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async apagarConexao(scope) {
    const { data, error } = await servico().rpc("apagar_canva_conexao", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async criarPedido(scope, estado, verificadorCifrado, pedido) {
    await clientFor(scope);
    const { data, error } = await servico().rpc("criar_canva_pedido", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_estado: estado, p_verificador: verificadorCifrado, p_pedido: pedido,
    });
    if (error || typeof data !== "boolean") unavailable();
    return data;
  },
  async consumirPedido(estado) {
    const { data, error } = await servico().rpc("consumir_canva_pedido", { p_estado: estado });
    if (error || !data || typeof data !== "object") unavailable();
    const r = pedidoGuardadoSchema.safeParse(data);
    return r.success ? { workspace_id: r.data.workspace_id, user_id: r.data.user_id, verificador: r.data.verificador, pedido: r.data.pedido } : null;
  },
};

// ---------- Serviço ----------

export type ResultadoAbrir = { status: "ok"; edit_url: string } | { status: "login"; auth_url: string };

export interface DependenciasCanva {
  api: CanvaApi;
  baixar: (arte: string) => Promise<ArteBaixada>;
  agora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}

/** O edit_url com o correlation_state (volta ao app, se a "Return navigation" estiver ligada no portal). */
export function comRetorno(editUrl: string, postId: string): string {
  const u = new URL(editUrl);
  u.searchParams.set("correlation_state", postId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 50) || "post");
  return u.toString();
}

export function createCanvaService(repository: CanvaRepository, deps: DependenciasCanva) {
  const agora = () => deps.agora?.() ?? Date.now();
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  /** Tokens em claro, renovados se vencem em menos de 1 minuto. null: sem conexão ou o Canva não renovou (desconecta). */
  async function tokenValido(scope: Scope, forcarRenovar = false): Promise<string | null> {
    const c = await repository.conexao(scope);
    if (!c) return null;
    let acesso: string;
    let refresh: string;
    try {
      acesso = decifrar(c.access_token);
      refresh = decifrar(c.refresh_token);
    } catch {
      await repository.apagarConexao(scope);
      return null;
    }
    if (!forcarRenovar && Date.parse(c.expira_em) - agora() > 60_000) return acesso;
    try {
      const novo = await deps.api.renovar(refresh);
      await repository.salvarConexao(scope, { ...novo, access_token: cifrar(novo.access_token), refresh_token: cifrar(novo.refresh_token) });
      return novo.access_token;
    } catch (e) {
      // Refresh token de uso único: se outra aba renovou antes, ou a pessoa revogou, conecta de novo.
      if (e instanceof PrivateHttpError && e.status === 401) {
        await repository.apagarConexao(scope);
        return null;
      }
      throw e;
    }
  }

  async function login(scope: Scope, pedido: PedidoCanva): Promise<ResultadoAbrir> {
    const { verificador, desafio, estado } = novoPkce();
    if (!(await repository.criarPedido(scope, estado, cifrar(verificador), pedido))) throw new PrivateHttpError(404, "not_found", "Workspace não encontrado.");
    return { status: "login", auth_url: urlDeAutorizacao(desafio, estado) };
  }

  /** Monta o PDF, importa e espera o design. "login" quando a conexão não vale mais. */
  async function importar(scope: Scope, pedido: PedidoCanva, token: string): Promise<ResultadoAbrir | "login"> {
    const pdf = await montarPdf(await Promise.all(pedido.artes.map((a) => deps.baixar(a))));
    let t = token;
    let criado = await deps.api.importarPdf(t, pdf, pedido.titulo || "Post do vozel.ai");
    if (criado === "nao_autorizado") {
      const renovado = await tokenValido(scope, true);
      if (!renovado) return "login";
      t = renovado;
      criado = await deps.api.importarPdf(t, pdf, pedido.titulo || "Post do vozel.ai");
      if (criado === "nao_autorizado") return "login";
    }
    const fim = agora() + PRAZO_IMPORT_MS;
    for (let espera = 800; agora() < fim; espera = Math.min(4000, Math.round(espera * 1.6))) {
      await esperar(espera);
      const r = await deps.api.statusImport(t, criado.job);
      if (r === "nao_autorizado") return "login";
      if (r.status === "pronto") return { status: "ok", edit_url: comRetorno(r.edit_url, pedido.post_id) };
      if (r.status === "falhou") {
        console.error(`[canva] import falhou: ${r.codigo}`);
        throw new PrivateHttpError(502, "canva_import", "O Canva não conseguiu abrir este post. Tente de novo.");
      }
    }
    throw new PrivateHttpError(504, "canva_demorou", "O Canva está demorando para preparar o post. Tente de novo em instantes.");
  }

  return {
    async estado(scope: Scope): Promise<{ ligado: boolean; conectado: boolean }> {
      if (!canvaLigado()) return { ligado: false, conectado: false };
      validScope(scope);
      return { ligado: true, conectado: !!(await repository.conexao(scope)) };
    },

    /** Abre o post no Canva: com conexão, importa e devolve o edit_url; sem, devolve a URL do login do Canva. */
    async abrir(scope: Scope, pedido: PedidoCanva): Promise<ResultadoAbrir> {
      validScope(scope);
      const token = await tokenValido(scope);
      if (!token) return login(scope, pedido);
      const r = await importar(scope, pedido, token);
      return r === "login" ? login(scope, pedido) : r;
    },

    /**
     * Retorno do OAuth: troca o código, guarda a conexão e faz o import que esperava. Devolve para onde mandar a
     * pessoa: o design no Canva ou o app com ?canva=erro.
     */
    async retorno(params: { code?: string | null; state?: string | null; error?: string | null }): Promise<string> {
      const app = (() => {
        try {
          return appOrigin();
        } catch {
          return "";
        }
      })();
      const erro = (motivo: string) => `${app}/?canva=${motivo}`;
      if (!params.state) return erro("erro");
      const guardado = await repository.consumirPedido(params.state);
      if (!guardado) return erro("expirou");
      if (params.error || !params.code) return erro("cancelado");
      const scope: Scope = { userId: guardado.user_id, workspaceId: guardado.workspace_id };
      try {
        const tokens = await deps.api.trocarCodigo(params.code, decifrar(guardado.verificador));
        await repository.salvarConexao(scope, { ...tokens, access_token: cifrar(tokens.access_token), refresh_token: cifrar(tokens.refresh_token) });
        const r = await importar(scope, guardado.pedido, tokens.access_token);
        return r !== "login" && r.status === "ok" ? r.edit_url : erro("erro");
      } catch (e) {
        console.error(`[canva] retorno falhou ${e instanceof Error ? e.name : "erro"}`);
        return erro("erro");
      }
    },

    async desconectar(scope: Scope): Promise<void> {
      validScope(scope);
      await repository.apagarConexao(scope);
    },
  };
}

const service = createCanvaService(supabaseCanvaRepository, { api: canvaApiHttp, baixar: baixarArte });

export const estadoCanva = service.estado.bind(service);
export const abrirNoCanva = service.abrir.bind(service);
export const retornoCanva = service.retorno.bind(service);
export const desconectarCanva = service.desconectar.bind(service);
