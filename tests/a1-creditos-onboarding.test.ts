// Auditoria da noite (A1): créditos honestos. O onboarding tem um custo só, a primeira pauta (primeira_pauta),
// anunciado no começo e cobrado no Gerar; "Gerar pauta nova" cobra pauta_nova. A capa cobra uma vez por capa: a
// mesma capa pedida de novo (a tela ao vivo e o painel pedem juntas) não cobra outra vez, e o débito só vem depois das
// travas (limite por IP), para o estorno ficar só para falha de verdade.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACOES_CREDITADAS, PRECOS_PADRAO } from "@/lib/creditos/contrato";
import { DEMOS } from "@/lib/engine/demo";

const banco = vi.hoisted(() => ({
  saldo: 100,
  /** lotes_gerados da conta, do mais antigo ao mais novo. */
  lotes: [] as string[],
  chamadas: [] as { fn: string; args: Record<string, unknown> }[],
  debitos: new Set<string>(),
}));
const usoImagem = vi.hoisted(() => ({ ok: true, falhar: false, pintadas: 0 }));

vi.mock("@/lib/auth/acesso-sessao", () => ({ criacaoLiberada: async () => true }));
vi.mock("@/lib/auth/conta", () => ({ contaLigada: () => true }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: async () => ({ userId: "u1", workspaceId: "w1" }) }));
vi.mock("@/lib/workspace/contexto", () => ({ carregarContexto: async () => ({ dados: { contexto_empresa: { empresa: DEMOS[0].brand.dominio } }, versao: 1 }) }));
vi.mock("@/lib/midias", async (orig) => ({ ...(await orig<typeof import("@/lib/midias")>()), importarDaMarcaEmSegundoPlano: () => undefined }));
vi.mock("@/lib/workspace/frequency", async (orig) => ({ ...(await orig<typeof import("@/lib/workspace/frequency")>()), reserveProviderFrequency: async () => undefined, cabeNoLimite: async () => true }));
vi.mock("@/lib/engine", async (orig) => ({ ...(await orig<typeof import("@/lib/engine")>()), analisar: async () => ({ id: "pauta-1", posts: [], origem: "ia" }) }));
vi.mock("@/lib/engine/antecipada", async (orig) => ({ ...(await orig<typeof import("@/lib/engine/antecipada")>()), confirmarPauta: async () => ({ status: "confirmada" }) }));
vi.mock("@/lib/imagem", async (orig) => ({
  ...(await orig<typeof import("@/lib/imagem")>()),
  reservarUsoImagem: () => usoImagem.ok,
  // Como a geração de verdade: reserva (limite e crédito) antes de pintar.
  criarImagemDoPost: async (_e: unknown, deps: { reservar?: () => Promise<boolean> }) => {
    const { ErroImagem } = await import("@/lib/imagem");
    if (deps.reservar && !(await deps.reservar())) throw new ErroImagem("Você chegou ao limite de imagens com IA por hoje. Amanhã libera de novo.", 429);
    usoImagem.pintadas++;
    // A conferência recusou as duas tentativas: falha de verdade.
    if (usoImagem.falhar) throw new ErroImagem("Não deu para criar a imagem agora. Tente de novo.", 502);
    return { url: "https://cdn/capa.webp", direcao: { cena: "x", estilo: "y", origem: "ia" }, modelo: "gpt-image-2", cache: false };
  },
  // R15C: o carrossel sem DNA vai pelo caminho por lâmina (capa e meio numa ação só); aqui, só a capa, como acima.
  criarImagensDoPost: async (e: unknown, deps: { reservar?: () => Promise<boolean> }) => {
    const { criarImagemDoPost } = await import("@/lib/imagem");
    const capa = await criarImagemDoPost(e as never, deps as never);
    return { capa, fotos_laminas: {}, plano: null, pedirFoto: false, novas: capa.cache ? 0 : 1 };
  },
}));
vi.mock("@/lib/workspace/repository", async (orig) => ({
  ...(await orig<typeof import("@/lib/workspace/repository")>()),
  // lotes_gerados pelo RLS do dono: a pauta mais antiga da conta.
  clientFor: async () => ({
    from: (tabela: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        limit: async (n: number) => (tabela === "lotes_gerados" ? { data: banco.lotes.slice(0, n).map((analise_id) => ({ analise_id })), error: null } : { data: null, error: { message: "tabela" } }),
      };
      return q;
    },
  }),
  serviceFor: async () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      banco.chamadas.push({ fn, args });
      if (fn === "creditos_ler") return { data: { status: "ok", saldo: banco.saldo, mensal: 100, renova_em: "2026-10-31T03:00:00Z", ciclo_desde: "2026-10-01T03:00:00Z", consumo: 0 }, error: null };
      if (fn === "creditos_debitar") {
        const ref = String(args.p_referencia);
        if (banco.debitos.has(ref)) return { data: { status: "ok", repetido: true, custo: 2, saldo: banco.saldo }, error: null };
        banco.debitos.add(ref);
        return { data: { status: "ok", custo: 2, saldo: banco.saldo }, error: null };
      }
      return { data: true, error: null };
    },
  }),
}));

const debitos = () => banco.chamadas.filter((c) => c.fn === "creditos_debitar").map((c) => c.args);
const estornos = () => banco.chamadas.filter((c) => c.fn === "creditos_estornar");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "1");
  banco.saldo = 100;
  banco.chamadas = [];
  banco.debitos = new Set();
  banco.lotes = [];
  usoImagem.ok = true;
  usoImagem.falhar = false;
  usoImagem.pintadas = 0;
});

describe("preço da primeira pauta", () => {
  it("existe, é maior que o de uma pauta nova e entra no banco por migração aditiva", () => {
    expect(ACOES_CREDITADAS).toContain("primeira_pauta");
    expect(PRECOS_PADRAO.primeira_pauta.creditos).toBe(15);
    const sql = readFileSync("supabase/migrations/202610020170_rodada11_creditos_primeira_pauta.sql", "utf8");
    expect(sql).toMatch(/insert into public\.creditos_precos\(acao, nome, creditos\) values\s*\('primeira_pauta', 'Primeira pauta', 15\)\s*on conflict \(acao\) do nothing/);
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b|\bupdate\b|truncate/i);
  });
});

describe("pauta: onboarding cobra a primeira pauta; 'Gerar pauta nova' cobra a pauta nova", () => {
  const pedir = (body: object) => new Request("http://localhost/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const preferencias = { objetivos: ["gerar_clientes"] };

  it("onboarding (sem nova): debita primeira_pauta", async () => {
    const { POST } = await import("@/app/api/analyze/route");
    expect((await POST(pedir({ brand: DEMOS[0].brand, preferencias }))).status).toBe(200);
    expect(debitos().map((d) => d.p_acao)).toEqual(["primeira_pauta"]);
  });

  it("Gerar pauta nova: debita pauta_nova", async () => {
    const { POST } = await import("@/app/api/analyze/route");
    await POST(pedir({ brand: DEMOS[0].brand, preferencias, nova: true }));
    expect(debitos().map((d) => d.p_acao)).toEqual(["pauta_nova"]);
  });

  it("antecipada do onboarding confere o saldo pelo preço da primeira pauta (15), sem debitar", async () => {
    banco.saldo = 12;
    const { POST } = await import("@/app/api/analyze/route");
    expect((await POST(pedir({ brand: DEMOS[0].brand, preferencias, antecipada: true }))).status).toBe(402);
    expect(debitos()).toEqual([]);
    banco.chamadas = [];
    expect((await POST(pedir({ brand: DEMOS[0].brand, preferencias, antecipada: true, nova: true }))).status).toBe(200);
  });

  it("confirmar a antecipada: primeira pauta no onboarding, pauta nova com nova", async () => {
    const { POST } = await import("@/app/api/analyze/confirmar/route");
    const confirmar = (body: object) => POST(new Request("http://localhost/api/analyze/confirmar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    await confirmar({ analise_id: "pauta-1" });
    await confirmar({ analise_id: "pauta-2", nova: true });
    expect(debitos().map((d) => [d.p_acao, d.p_referencia])).toEqual([["primeira_pauta", "pauta:pauta-1"], ["pauta_nova", "pauta:pauta-2"]]);
  });
});

describe("capa: uma cobrança por capa", () => {
  const cora = DEMOS.find((d) => d.id === "cora")!;
  const capa = cora.posts.find((p) => p.template === "capa-gancho")!;
  const corpo = (extra: object = {}) => ({ post: { ...capa, id: "pauta-1-p1" }, brand: { nome: cora.brand.nome, dominio: cora.brand.dominio, paleta: cora.brand.paleta }, contexto: { nicho: cora.nicho }, ...extra });
  const pedir = async (body: object) => (await import("@/app/api/imagem/route")).POST(new Request("http://x/api/imagem", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "9.9.9.9" }, body: JSON.stringify(body) }));

  it("a mesma capa pedida duas vezes (tela ao vivo e painel) cobra uma vez", async () => {
    await Promise.all([pedir(corpo()), pedir(corpo())]);
    const refs = debitos().map((d) => d.p_referencia);
    expect(new Set(refs).size).toBe(1);
    expect(refs[0]).toBe("capa:pauta-1-p1:0");
    expect(estornos()).toEqual([]);
  });

  it("outra imagem (variação) é outra capa: cobra de novo", async () => {
    await pedir(corpo());
    await pedir(corpo({ variacao: 7 }));
    expect(debitos().map((d) => d.p_referencia)).toEqual(["capa:pauta-1-p1:0", "capa:pauta-1-p1:7"]);
  });

  it("cobra só a capa entregue: a que falha (a conferência recusou as duas) não vira débito e estorno", async () => {
    usoImagem.falhar = true;
    const r = await pedir(corpo());
    expect(r.status).toBe(502);
    expect(debitos()).toEqual([]);
    expect(estornos()).toEqual([]);
  });

  it("sem saldo: 402 antes de pintar", async () => {
    banco.saldo = 1;
    const r = await pedir(corpo());
    expect(r.status).toBe(402);
    expect(usoImagem.pintadas).toBe(0);
    expect(debitos()).toEqual([]);
  });

  it("R20: com conta, só o teto global de imagens para (503 com o motivo); nem debita, então nada a estornar", async () => {
    usoImagem.ok = false;
    const r = await pedir(corpo());
    expect(r.status).toBe(503);
    expect((await r.json()).erro).toMatch(/Muita gente criando imagens agora/);
    expect(debitos()).toEqual([]);
    expect(estornos()).toEqual([]);
  });
});

describe("capas automáticas da primeira pauta entram nos 15 (reauditoria, A1)", () => {
  const cora = DEMOS.find((d) => d.id === "cora")!;
  const capa = cora.posts.find((p) => p.template === "capa-gancho")!;
  const corpo = (extra: object = {}) => ({ post: { ...capa, id: "pauta-1-p1" }, brand: { nome: cora.brand.nome, dominio: cora.brand.dominio, paleta: cora.brand.paleta }, contexto: { nicho: cora.nicho }, ...extra });
  const pedir = async (body: object) => (await import("@/app/api/imagem/route")).POST(new Request("http://x/api/imagem", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "9.9.9.9" }, body: JSON.stringify(body) }));

  it("a primeira pauta ainda sendo escrita (a conta sem pauta gravada): a capa automática não cobra", async () => {
    expect((await pedir(corpo({ automatica: true }))).status).toBe(200);
    expect(debitos()).toEqual([]);
    expect(estornos()).toEqual([]);
  });

  it("a primeira pauta gravada (a mais antiga da conta): a capa automática e a refeita pela checagem não cobram", async () => {
    banco.lotes = ["pauta-1", "pauta-2"];
    await pedir(corpo({ automatica: true }));
    await pedir(corpo({ automatica: true, variacao: 1 }));
    expect(debitos()).toEqual([]);
  });

  it("pauta nova (já existe uma pauta mais antiga): a capa automática cobra 2", async () => {
    banco.lotes = ["pauta-0", "pauta-1"];
    await pedir(corpo({ automatica: true }));
    expect(debitos().map((d) => [d.p_acao, d.p_referencia])).toEqual([["capa_ia", "capa:pauta-1-p1:0"]]);
  });

  it("a capa pedida pelo founder segue cobrando, mesmo na primeira pauta (sem 'automatica', ou outra cena)", async () => {
    await pedir(corpo());
    await pedir(corpo({ automatica: true, variacao: 7 }));
    expect(debitos().map((d) => d.p_referencia)).toEqual(["capa:pauta-1-p1:0", "capa:pauta-1-p1:7"]);
  });
});
