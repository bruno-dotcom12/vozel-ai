import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import type { Scope } from "@/lib/assinatura/contrato";
import { PrivateHttpError } from "@/lib/auth/http";
import {
  canvaLigado,
  cifrar,
  createCanvaService,
  decifrar,
  montarPdf,
  urlDaArte,
  type CanvaApi,
  type CanvaRepository,
  type ConexaoCanva,
  type PedidoCanva,
  type PedidoGuardado,
} from "@/lib/canva";
import { GET as getEstado } from "@/app/api/canva/estado/route";
import { POST as postAbrir } from "@/app/api/canva/abrir/route";

const scope: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const pedido: PedidoCanva = { analise_id: "L1", post_id: "L1-p1", artes: ["/api/render/L1-p1?s=1", "/api/render/L1-p1?s=2"], titulo: "Três clientes" };
const EDIT = "https://www.canva.com/design/DAF123/edit";

function repoFalso(conexao: ConexaoCanva | null = null) {
  const pedidos = new Map<string, PedidoGuardado>();
  const estado = { conexao };
  const repo: CanvaRepository = {
    conexao: vi.fn(async () => estado.conexao),
    salvarConexao: vi.fn(async (_s, c: ConexaoCanva) => { estado.conexao = c; return true; }),
    apagarConexao: vi.fn(async () => { const tinha = !!estado.conexao; estado.conexao = null; return tinha; }),
    criarPedido: vi.fn(async (s: Scope, id: string, verificador: string, p: PedidoCanva) => {
      pedidos.set(id, { workspace_id: s.workspaceId, user_id: s.userId, verificador, pedido: p });
      return true;
    }),
    consumirPedido: vi.fn(async (id: string) => { const p = pedidos.get(id) ?? null; pedidos.delete(id); return p; }),
  };
  return { repo, estado, pedidos };
}

function apiFalsa(extra: Partial<CanvaApi> = {}) {
  let consultas = 0;
  const api = {
    trocarCodigo: vi.fn(async () => ({ access_token: "acesso-novo", refresh_token: "refresh-novo", expira_em: new Date(Date.now() + 4 * 3600e3).toISOString(), escopos: "design:content:write" })),
    renovar: vi.fn(async () => ({ access_token: "acesso-renovado", refresh_token: "refresh-renovado", expira_em: new Date(Date.now() + 4 * 3600e3).toISOString(), escopos: "" })),
    importarPdf: vi.fn(async () => ({ job: "job-1" }) as { job: string } | "nao_autorizado"),
    // Na segunda consulta o design fica pronto.
    statusImport: vi.fn(async () => (++consultas >= 2 ? { status: "pronto" as const, edit_url: EDIT } : { status: "processando" as const })),
    ...extra,
  } satisfies CanvaApi;
  return api;
}

const conexao = (expiraEmMs: number, acesso = "acesso-atual"): ConexaoCanva => ({
  access_token: cifrar(acesso), refresh_token: cifrar("refresh-atual"), expira_em: new Date(Date.now() + expiraEmMs).toISOString(), escopos: "",
});

async function png(w: number, h: number) {
  return new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: "#123456" } }).png().toBuffer());
}
const baixar = vi.fn(async () => ({ bytes: await png(108, 135), tipo: "png" as const }));
const servico = (repo: CanvaRepository, api: CanvaApi) => createCanvaService(repo, { api, baixar, esperar: async () => {} });

beforeEach(() => {
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("CANVA_ENABLED", "1");
  vi.stubEnv("CANVA_CLIENT_ID", "OC-teste");
  vi.stubEnv("CANVA_CLIENT_SECRET", "segredo-de-teste-bem-comprido");
  vi.stubEnv("CANVA_TOKEN_KEY", "");
  vi.stubEnv("CANVA_REDIRECT_URI", "");
  vi.stubEnv("APP_ORIGIN", "https://app.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("configuração e cifra", () => {
  it("só liga com a conta, CANVA_ENABLED e as duas chaves", () => {
    expect(canvaLigado()).toBe(true);
    vi.stubEnv("CANVA_CLIENT_SECRET", "");
    expect(canvaLigado()).toBe(false);
    vi.stubEnv("CANVA_CLIENT_SECRET", "x");
    vi.stubEnv("CONTA_ENABLED", "");
    expect(canvaLigado()).toBe(false);
  });

  it("token cifrado volta igual; adulterado não abre", () => {
    const c = cifrar("meu-token");
    expect(c).not.toContain("meu-token");
    expect(decifrar(c)).toBe("meu-token");
    const [v, iv, tag, dados] = c.split(".");
    expect(() => decifrar([v, iv, tag, dados.slice(0, -2) + (dados.endsWith("A") ? "BB" : "AA")].join("."))).toThrow();
  });

  it("só baixa arte do próprio app (/api/render, /banca) ou do storage público do Supabase", () => {
    expect(urlDaArte("/api/render/L1-p1?s=1")?.toString()).toBe("https://app.test/api/render/L1-p1?s=1");
    expect(urlDaArte("https://app.test/banca/noz/noz-1.png")).not.toBeNull();
    expect(urlDaArte("https://exemplo.supabase.co/storage/v1/object/public/posts/ia/x.jpg")).not.toBeNull();
    for (const ruim of ["//evil.test/x.png", "https://evil.test/api/render/x", "https://app.test/api/conta/memoria", "https://exemplo.supabase.co/rest/v1/x", "http://169.254.169.254/latest", "https://user:pw@app.test/api/render/x"])
      expect(urlDaArte(ruim)).toBeNull();
  });

  it("PDF com uma página por lâmina, do tamanho da imagem", async () => {
    const pdf = await PDFDocument.load(await montarPdf([{ bytes: await png(108, 135), tipo: "png" }, { bytes: await png(108, 108), tipo: "png" }]));
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 108, height: 135 });
    expect(pdf.getPage(1).getSize()).toEqual({ width: 108, height: 108 });
  });
});

describe("abrir no Canva", () => {
  it("sem conexão: guarda o pedido com o verificador cifrado e devolve o login com PKCE", async () => {
    const { repo, pedidos } = repoFalso();
    const r = await servico(repo, apiFalsa()).abrir(scope, pedido);
    expect(r.status).toBe("login");
    if (r.status !== "login") return;
    const u = new URL(r.auth_url);
    expect(u.origin + u.pathname).toBe("https://www.canva.com/api/oauth/authorize");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      code_challenge_method: "s256", response_type: "code", client_id: "OC-teste",
      scope: "design:content:read design:content:write design:meta:read", redirect_uri: "https://app.test/api/canva/retorno",
    });
    const guardado = pedidos.get(u.searchParams.get("state")!)!;
    expect(guardado.pedido).toEqual(pedido);
    const verificador = decifrar(guardado.verificador);
    expect(verificador.length).toBeGreaterThanOrEqual(43);
    expect(u.searchParams.get("code_challenge")).toBe(createHash("sha256").update(verificador).digest("base64url"));
  });

  it("com conexão: monta o PDF, importa, espera o job e abre o design com o correlation_state", async () => {
    const { repo } = repoFalso(conexao(3600e3));
    const api = apiFalsa();
    const r = await servico(repo, api).abrir(scope, pedido);
    expect(r).toEqual({ status: "ok", edit_url: `${EDIT}?correlation_state=L1-p1` });
    expect(baixar).toHaveBeenCalledWith("/api/render/L1-p1?s=1");
    expect(api.importarPdf).toHaveBeenCalledWith("acesso-atual", expect.any(Uint8Array), "Três clientes");
    expect(api.statusImport).toHaveBeenCalledTimes(2);
    expect(api.renovar).not.toHaveBeenCalled();
  });

  it("token vencendo: renova, guarda o novo cifrado e importa com ele", async () => {
    const { repo, estado } = repoFalso(conexao(10_000));
    const api = apiFalsa();
    expect((await servico(repo, api).abrir(scope, pedido)).status).toBe("ok");
    expect(api.renovar).toHaveBeenCalledWith("refresh-atual");
    expect(decifrar(estado.conexao!.refresh_token)).toBe("refresh-renovado");
    expect(api.importarPdf).toHaveBeenCalledWith("acesso-renovado", expect.any(Uint8Array), "Três clientes");
  });

  it("401 no import renova e tenta de novo; refresh recusado desconecta e pede login", async () => {
    const { repo } = repoFalso(conexao(3600e3));
    let primeira = true;
    const api = apiFalsa({ importarPdf: vi.fn(async () => { if (primeira) { primeira = false; return "nao_autorizado" as const; } return { job: "job-2" }; }) });
    expect((await servico(repo, api).abrir(scope, pedido)).status).toBe("ok");
    expect(api.renovar).toHaveBeenCalledTimes(1);

    const outro = repoFalso(conexao(10_000));
    const recusa = apiFalsa({ renovar: vi.fn(async () => { throw new PrivateHttpError(401, "canva_token", "x"); }) });
    const r = await servico(outro.repo, recusa).abrir(scope, pedido);
    expect(r.status).toBe("login");
    expect(outro.estado.conexao).toBeNull();
  });

  it("import que falha ou demora vira erro com código", async () => {
    const { repo } = repoFalso(conexao(3600e3));
    await expect(servico(repo, apiFalsa({ statusImport: vi.fn(async () => ({ status: "falhou" as const, codigo: "invalid_file" })) })).abrir(scope, pedido))
      .rejects.toMatchObject({ status: 502, code: "canva_import" });
    let t = 0;
    const lento = createCanvaService(repo, { api: apiFalsa({ statusImport: vi.fn(async () => ({ status: "processando" as const })) }), baixar, esperar: async () => {}, agora: () => (t += 5_000) });
    await expect(lento.abrir(scope, pedido)).rejects.toMatchObject({ status: 504, code: "canva_demorou" });
  });
});

describe("retorno do OAuth", () => {
  it("troca o código com o verificador, guarda a conexão e cai direto no design", async () => {
    const { repo, estado } = repoFalso();
    const api = apiFalsa();
    const s = servico(repo, api);
    const login = await s.abrir(scope, pedido);
    const state = new URL((login as { auth_url: string }).auth_url).searchParams.get("state")!;
    const destino = await s.retorno({ code: "codigo-1", state });
    expect(destino).toBe(`${EDIT}?correlation_state=L1-p1`);
    expect(api.trocarCodigo).toHaveBeenCalledWith("codigo-1", expect.any(String));
    expect(decifrar(estado.conexao!.access_token)).toBe("acesso-novo");
    // O pedido é de uso único.
    expect(await s.retorno({ code: "codigo-1", state })).toBe("https://app.test/?canva=expirou");
  });

  it("state desconhecido, login cancelado ou falha no Canva voltam para o app com o motivo", async () => {
    const { repo } = repoFalso();
    const s = servico(repo, apiFalsa({ trocarCodigo: vi.fn(async () => { throw new PrivateHttpError(401, "canva_token", "x"); }) }));
    expect(await s.retorno({ code: "x", state: "nao-existe-nao-existe-nao-existe-00" })).toBe("https://app.test/?canva=expirou");
    const estadoDe = async () => new URL(((await s.abrir(scope, pedido)) as { auth_url: string }).auth_url).searchParams.get("state")!;
    expect(await s.retorno({ state: await estadoDe(), error: "access_denied" })).toBe("https://app.test/?canva=cancelado");
    expect(await s.retorno({ code: "x", state: await estadoDe() })).toBe("https://app.test/?canva=erro");
  });
});

describe("rotas do Canva desligadas", () => {
  it("estado diz desligado e abrir responde 404, sem tocar em nada", async () => {
    vi.stubEnv("CANVA_ENABLED", "");
    expect(await (await getEstado()).json()).toEqual({ ligado: false, conectado: false });
    const r = await postAbrir(new Request("https://app.test/api/canva/abrir", { method: "POST", headers: { origin: "https://app.test", "content-type": "application/json" }, body: JSON.stringify(pedido) }));
    expect(r.status).toBe(404);
    expect(await r.json()).toMatchObject({ codigo: "canva_disabled" });
  });
});
