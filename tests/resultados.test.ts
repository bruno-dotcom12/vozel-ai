import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const falsos = vi.hoisted(() => ({
  listarSinais: vi.fn(async () => [] as unknown[]),
  criarSinal: vi.fn(async (_s: unknown, d: Record<string, unknown>) => ({ id: "11111111-1111-4111-8111-111111111111", texto: null, analise_id: null, post_id: null, publicacao_id: null, criado_em: "2026-09-30T12:00:00Z", ...d })),
  apagarSinal: vi.fn(async () => true),
}));
vi.mock("@/lib/resultados/sinais", async (original) => ({ ...(await original<typeof import("@/lib/resultados/sinais")>()), ...falsos }));
const sugerir = vi.hoisted(() => vi.fn(async (op: unknown) => { void op; return { sugeridos: [], ignorados: [] }; }));
vi.mock("@/lib/radar/perfis", () => ({ sugerirPerfisDoFounder: sugerir }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => ({ userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" })) }));

import { GET as listar, POST as criar } from "@/app/api/conta/sinais/route";
import { DELETE as apagar } from "@/app/api/conta/sinais/[id]/route";
import { novoSinalSchema, usuarioInstagram, type PostResultado, type SinalNegocio } from "@/lib/resultados/contrato";
import { aCada100, descreverSinais, oQueFuncionou, ordenarPosts, taxaGuardar } from "@/lib/resultados/ranking";
import { createSinaisService, sinalDaLinha, type SinaisRepository } from "@/lib/resultados/sinais";
import { createResultadosService, type DependenciasResultados } from "@/lib/resultados";
import { nichoDasPreferencias } from "@/lib/resultados/admirados";
import { filaDePosts } from "@/components/estudio/Hoje";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { Analise } from "@/lib/types";

const SCOPE = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };

function post(id: string, p: Partial<PostResultado> & { alcance?: number | null; salvos?: number | null; envios?: number | null } = {}): PostResultado {
  const numeros = {
    alcance: p.alcance ?? null, visualizacoes: null, curtidas: null, comentarios: null,
    salvamentos: p.salvos ?? null, compartilhamentos: p.envios ?? null, seguidores_ganhos: null, cliques_site: null,
  };
  return {
    analise_id: "a1", post_id: id, gancho: `Gancho ${id}`, formato: "carrossel", padrao_id: null, rede: "instagram", publicado_em: null,
    link: null, miniatura: null, fonte: "manual", janela: null, numeros, taxa_guardar: taxaGuardar(numeros), sinais: 0, ...p,
  } as PostResultado;
}
const sinal = (tipo: SinalNegocio["tipo"], postId: string | null, id = `s-${Math.random()}`): SinalNegocio => ({
  id, tipo, texto: null, analise_id: postId ? "a1" : null, post_id: postId, publicacao_id: null, criado_em: "2026-09-29T12:00:00Z",
});

describe("ranking de Resultados", () => {
  it("taxa: (salvos + envios) / alcance; sem alcance ou sem os dois, null", () => {
    expect(taxaGuardar({ alcance: 1000, salvamentos: 30, compartilhamentos: 12 })).toBeCloseTo(0.042);
    expect(taxaGuardar({ alcance: 1000, salvamentos: 30, compartilhamentos: null })).toBeCloseTo(0.03);
    expect(taxaGuardar({ alcance: 0, salvamentos: 30, compartilhamentos: 1 })).toBeNull();
    expect(taxaGuardar({ alcance: 1000, salvamentos: null, compartilhamentos: null })).toBeNull();
    expect(aCada100(0.042)).toBe("4,2");
    expect(aCada100(0.1234)).toBe("12");
  });

  it("ordena por salvos e envios por alcance; sem número vai para o fim; empate desfeito pelo sinal", () => {
    const ordem = ordenarPosts(
      [post("sem"), post("fraco", { alcance: 1000, salvos: 5 }), post("forte", { alcance: 500, salvos: 20, envios: 5 }), post("empate", { alcance: 1000, salvos: 5 })],
      [sinal("lead", "empate")],
    ).map((p) => p.post_id);
    expect(ordem).toEqual(["forte", "empate", "fraco", "sem"]);
  });

  it("com menos de 3 posts medidos, diz que é cedo (sem inventar frase)", () => {
    const r = oQueFuncionou([post("a", { alcance: 100, salvos: 3 }), post("b")]);
    expect(r.frases).toEqual([]);
    expect(r.falta).toMatch(/Com 1 post medido, ainda é cedo/);
    expect(oQueFuncionou([]).falta).toMatch(/Assim que você publicar/);
  });

  it("frases com o número: negócio primeiro, o post mais salvo, o formato que rende e o jeito do público", () => {
    const posts = [
      post("c1", { alcance: 1000, salvos: 40, envios: 10, formato: "carrossel" }),
      post("c2", { alcance: 1000, salvos: 30, envios: 10, formato: "carrossel" }),
      post("f1", { alcance: 1000, salvos: 5, envios: 2, formato: "citacao" }),
      post("f2", { alcance: 1000, salvos: 4, envios: 1, formato: "citacao" }),
    ];
    const r = oQueFuncionou(posts, [sinal("lead", "f1"), sinal("convite", "f1")]);
    expect(r.falta).toBeNull();
    expect(r.frases[0]).toBe("“Gancho f1” trouxe 1 lead e 1 convite. É o post que mais rendeu para o negócio.");
    expect(r.frases[1]).toBe("“Gancho c1” foi o mais salvo e compartilhado: 5 a cada 100 pessoas que viram.");
    expect(r.frases[2]).toMatch(/^Carrossel é o que mais rende para você: 4,5 salvamentos e envios a cada 100 pessoas, contra 0,6 nos outros formatos\.$/);
    expect(r.frases).toHaveLength(3);
  });

  it("público que manda mais do que salva, só com diferença clara", () => {
    const posts = [post("a", { alcance: 1000, salvos: 2, envios: 20, formato: "lista" }), post("b", { alcance: 1000, salvos: 3, envios: 15, formato: "lista" }), post("c", { alcance: 500, salvos: 1, envios: 9, formato: "lista" })];
    expect(oQueFuncionou(posts).frases.at(-1)).toBe("Seu público manda mais para os outros do que salva: 44 envios contra 6 salvamentos.");
  });

  it("descreve os sinais do que mais pesa ao que menos", () => {
    expect(descreverSinais(["mensagem", "lead", "lead", "imprensa"])).toBe("2 leads, 1 contato da imprensa e 1 mensagem");
  });
});

describe("perfis admirados", () => {
  it("lê @, link e usuário; recusa o que não é perfil", () => {
    expect(usuarioInstagram("@Fulano.Silva")).toBe("fulano.silva");
    expect(usuarioInstagram("https://www.instagram.com/fulano_1/?igsh=abc")).toBe("fulano_1");
    expect(usuarioInstagram("instagram.com/fulano")).toBe("fulano");
    expect(usuarioInstagram("https://instagram.com/p/Cxyz")).toBeNull();
    expect(usuarioInstagram("fulano de tal")).toBeNull();
    expect(usuarioInstagram("site.com/fulano")).toBeNull();
    expect(usuarioInstagram(".fulano")).toBeNull();
  });

  it("preferências aceitam até 5, em minúsculas", () => {
    expect(preferenciasSchema.parse({ perfis_admirados: ["Fulano"] }).perfis_admirados).toEqual(["fulano"]);
    expect(preferenciasSchema.safeParse({ perfis_admirados: ["a", "b", "c", "d", "e", "f"] }).success).toBe(false);
    expect(preferenciasSchema.safeParse({ perfis_admirados: ["com espaço"] }).success).toBe(false);
  });

  it("nicho: o do resumo confirmado, senão o da pesquisa; 'outro' não vale", () => {
    expect(nichoDasPreferencias({ pesquisa_mercado: { nicho: "fintech" } } as never)).toBe("fintech");
    expect(nichoDasPreferencias({ contexto_empresa: { entendimento: { nicho: "healthtech" } }, pesquisa_mercado: { nicho: "fintech" } } as never)).toBe("healthtech");
    expect(nichoDasPreferencias({ contexto_empresa: { entendimento: { nicho: "outro" } } } as never)).toBeNull();
  });
});

describe("sinais de negócio", () => {
  it("contrato: post é analise_id e post_id juntos; texto vazio some", () => {
    expect(novoSinalSchema.safeParse({ tipo: "lead" }).success).toBe(true);
    expect(novoSinalSchema.safeParse({ tipo: "lead", post_id: "p1" }).success).toBe(false);
    expect(novoSinalSchema.safeParse({ tipo: "venda" }).success).toBe(false);
    expect(novoSinalSchema.safeParse({ tipo: "lead", texto: "x".repeat(281) }).success).toBe(false);
    expect(novoSinalSchema.parse({ tipo: "lead", texto: "  " }).texto).toBe("");
    expect(novoSinalSchema.safeParse({ tipo: "lead", extra: 1 }).success).toBe(false);
  });

  it("linha estranha do banco fica de fora", () => {
    expect(sinalDaLinha({ id: "x", tipo: "lead", criado_em: "2026" })).toMatchObject({ id: "x", texto: null, post_id: null });
    expect(sinalDaLinha({ id: "x", tipo: "venda", criado_em: "2026" })).toBeNull();
    expect(sinalDaLinha(null)).toBeNull();
  });

  it("serviço: lista desde N dias, cria e apaga só com escopo válido", async () => {
    const repo: SinaisRepository = { listar: vi.fn(async () => []), criar: vi.fn(async () => null), apagar: vi.fn(async () => true) };
    const s = createSinaisService(repo, () => new Date("2026-09-30T00:00:00Z"));
    await s.listar(SCOPE, { dias: 10 });
    expect(repo.listar).toHaveBeenCalledWith(SCOPE, "2026-09-20T00:00:00.000Z");
    await s.listar(SCOPE, { dias: 0 });
    expect(repo.listar).toHaveBeenLastCalledWith(SCOPE, null);
    await expect(s.criar(SCOPE, { tipo: "lead" })).rejects.toMatchObject({ status: 404 });
    await expect(s.listar({ userId: "x", workspaceId: "y" })).rejects.toMatchObject({ status: 503 });
  });
});

describe("rotas de sinais", () => {
  beforeEach(() => vi.stubEnv("APP_ORIGIN", "https://app.teste"));
  afterEach(() => vi.unstubAllEnvs());
  const pedido = (corpo: unknown, origin = "https://app.teste") =>
    new Request("https://app.teste/api/conta/sinais", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(corpo) });

  it("POST valida, confere a origem e devolve 201", async () => {
    expect((await criar(pedido({ tipo: "lead" }, "https://outro.site"))).status).toBe(403);
    expect((await criar(pedido({ tipo: "venda" }))).status).toBe(400);
    const ok = await criar(pedido({ tipo: "lead", texto: "pediu orçamento", analise_id: "a1", post_id: "p1" }));
    expect(ok.status).toBe(201);
    expect((await ok.json()).sinal).toMatchObject({ tipo: "lead", texto: "pediu orçamento", post_id: "p1" });
    expect(ok.headers.get("cache-control")).toContain("no-store");
  });

  it("GET lista com filtro de dias; filtro ruim dá 400", async () => {
    expect((await listar(new Request("https://app.teste/api/conta/sinais?dias=30"))).status).toBe(200);
    expect(falsos.listarSinais).toHaveBeenLastCalledWith(SCOPE, { dias: 30 });
    expect((await listar(new Request("https://app.teste/api/conta/sinais?dias=abc"))).status).toBe(400);
  });

  it("DELETE: id que não é uuid ou não é da conta, 404", async () => {
    const del = (id: string) => apagar(new Request(`https://app.teste/api/conta/sinais/${id}`, { method: "DELETE", headers: { origin: "https://app.teste" } }), { params: Promise.resolve({ id }) });
    expect((await del("nao-e-uuid")).status).toBe(404);
    expect((await del("11111111-1111-4111-8111-111111111111")).status).toBe(200);
    falsos.apagarSinal.mockResolvedValueOnce(false);
    expect((await del("11111111-1111-4111-8111-111111111111")).status).toBe(404);
  });
});

describe("montar Resultados", () => {
  const analise = {
    id: "a1",
    nicho: "fintech",
    posts: [
      { id: "p1", gancho: "Três erros no fluxo de caixa", formato: "carrossel", padrao_inspirador: "carrossel--erro-comum", rede_principal: "instagram" },
      { id: "p2", gancho: "O dia em que quase quebramos", formato: "citacao", padrao_inspirador: "", rede_principal: "linkedin" },
      { id: "p3", gancho: "Não publicado", formato: "lista", padrao_inspirador: "", rede_principal: "instagram" },
    ],
  } as unknown as Analise;

  function deps(extra: Partial<DependenciasResultados> = {}): DependenciasResultados {
    return {
      pautas: async () => [{ id: "a1", site: "cora.com.br", criado_em: "2026-09-28" }],
      publicadas: async () => [
        { id: "pub1", analise_id: "a1", post_id: "p1", rede: "instagram", publicado_em: "2026-09-20T12:00:00Z", link: "https://instagram.com/p/1" },
        { id: "pub2", analise_id: "a1", post_id: "p2", rede: "linkedin", publicado_em: "2026-09-21T12:00:00Z", link: "javascript:alert(1)" },
      ],
      metricas: async () => [
        {
          publicacao_id: "pub1", analise_id: "a1", post_id: "p1", rede: "instagram", publicado_em: "2026-09-20T12:00:00Z", link: "https://instagram.com/p/1",
          miniatura: "https://cdn.zernio/1.jpg", janela: "7d", coletado_em: "2026-09-27", alcance: 2000, visualizacoes: 3000, curtidas: 90, comentarios: 4,
          salvamentos: 60, compartilhamentos: 20, seguidores_ganhos: 3, cliques_site: null,
        },
      ],
      manuais: async () => [
        { analise_id: "a1", post_id: "p2", dominio: "cora.com.br", formato: "citacao", alcance: 1000, curtidas: 10, comentarios: 1, salvamentos: 2, compartilhamentos: 1 },
        { analise_id: "outra-conta", post_id: "p9", dominio: "cora.com.br", formato: "citacao", alcance: 1, curtidas: 1, comentarios: 1, salvamentos: 1 },
      ],
      analise: async (id) => (id === "a1" ? analise : null),
      sinais: async () => [sinal("lead", "p2", "s1")],
      virais: async () => ({ virais: [], origem: "curadoria", radar_ligado: false, frase_nicho: null }),
      personalizacoes: async () => ({ "a1|p2": { cor: "#112233", edicao: { gancho: "O dia em que quase quebramos (editado)" } } }),
      ...extra,
    };
  }

  it("junta leitura da Zernio, 'Já postei' e sinais; ignora pauta de outra conta e link que não é https", async () => {
    const r = await createResultadosService(deps()).montar(SCOPE);
    expect(r.posts.map((p) => p.post_id)).toEqual(["p1", "p2"]);
    const [p1, p2] = r.posts;
    expect(p1).toMatchObject({ fonte: "zernio", janela: "7d", miniatura: "https://cdn.zernio/1.jpg", gancho: "Três erros no fluxo de caixa", padrao_id: "carrossel--erro-comum" });
    expect(p1.taxa_guardar).toBeCloseTo(0.04);
    expect(p2).toMatchObject({ fonte: "manual", link: null, sinais: 1, rede: "linkedin", gancho: "O dia em que quase quebramos (editado)" });
    expect(p2.capa).toBe("/api/render/p2?tamanho=feed&cor=%23112233");
    expect(p1.capa).toBe("/api/render/p1?tamanho=feed");
    expect(r.sinais).toHaveLength(1);
    expect(r.nicho).toMatchObject({ nicho: "fintech", nome: expect.any(String), origem: "curadoria" });
    expect(r.falta_para_aprender).toBeNull();
    expect(r.o_que_funcionou[0]).toMatch(/^“O dia em que quase quebramos \(editado\)” trouxe 1 lead/);
  });

  it("o nicho é o da marca da conta, não o da última pauta (que pode ser de 'Outro site')", async () => {
    const outra = { ...analise, id: "b1", nicho: "ecommerce-dtc" } as unknown as Analise;
    const pedidos: string[] = [];
    const base = deps({
      pautas: async () => [{ id: "b1", site: "insider.com.br", criado_em: "2026-09-29" }, { id: "a1", site: "cora.com.br", criado_em: "2026-09-28" }],
      analise: async (id) => (id === "a1" ? analise : id === "b1" ? outra : null),
      virais: async (n) => {
        pedidos.push(n);
        return { virais: [], origem: "curadoria", radar_ligado: false, frase_nicho: null };
      },
    });
    // Nicho confirmado no contexto da conta.
    const r1 = await createResultadosService({ ...base, marca: async () => ({ dominio: "cora.com.br", nicho: "healthtech" }) }).montar(SCOPE);
    expect(r1.nicho?.nicho).toBe("healthtech");
    // Sem nicho confirmado: o da pauta mais recente da marca da conta, não o da Insider.
    const r2 = await createResultadosService({ ...base, marca: async () => ({ dominio: "cora.com.br", nicho: null }) }).montar(SCOPE);
    expect(r2.nicho?.nicho).toBe("fintech");
    expect(pedidos).toEqual(["healthtech", "fintech"]);
  });

  it("a pauta aberta na tela manda no nicho, mesmo com o contexto da conta em outra marca; pauta de outra conta não", async () => {
    const outra = { ...analise, id: "b1", nicho: "ecommerce-dtc" } as unknown as Analise;
    const base = deps({
      pautas: async () => [{ id: "b1", site: "insider.com.br", criado_em: "2026-09-29" }, { id: "a1", site: "cora.com.br", criado_em: "2026-09-28" }],
      analise: async (id) => (id === "a1" ? analise : id === "b1" ? outra : null),
      marca: async () => ({ dominio: "insider.com.br", nicho: "ecommerce-dtc" }),
    });
    expect((await createResultadosService(base).montar(SCOPE, { analiseId: "a1" })).nicho?.nicho).toBe("fintech");
    expect((await createResultadosService(base).montar(SCOPE, { analiseId: "de-outra-conta" })).nicho?.nicho).toBe("ecommerce-dtc");
  });

  it("pauta avulsa de outro site mostra só os posts e sinais dela; a da empresa, só os da empresa", async () => {
    const insider = { ...analise, id: "b1", nicho: "ecommerce-dtc", posts: [{ id: "q1", gancho: "Camiseta que não amassa", formato: "carrossel", padrao_inspirador: "", rede_principal: "instagram" }] } as unknown as Analise;
    const base = deps({
      pautas: async () => [{ id: "b1", site: "insiderstore.com.br", criado_em: "2026-09-29" }, { id: "a1", site: "www.cora.com.br", criado_em: "2026-09-28" }],
      publicadas: async () => [
        { id: "pub1", analise_id: "a1", post_id: "p1", rede: "instagram", publicado_em: "2026-09-20T12:00:00Z", link: null },
        { id: "pubq", analise_id: "b1", post_id: "q1", rede: "instagram", publicado_em: "2026-09-29T12:00:00Z", link: null },
      ],
      analise: async (id) => (id === "a1" ? analise : id === "b1" ? insider : null),
      sinais: async () => [sinal("lead", "p2", "s1"), { ...sinal("mensagem", null, "s2") }],
      marca: async () => ({ dominio: "cora.com.br", nicho: "fintech" }),
    });
    const avulsa = await createResultadosService(base).montar(SCOPE, { analiseId: "b1" });
    expect(avulsa.posts.map((p) => p.post_id)).toEqual(["q1"]);
    expect(avulsa.sinais).toEqual([]);
    const daEmpresa = await createResultadosService(base).montar(SCOPE, { analiseId: "a1" });
    expect(daEmpresa.posts.map((p) => p.post_id).sort()).toEqual(["p1", "p2"]);
    expect(daEmpresa.sinais.map((s) => s.id).sort()).toEqual(["s1", "s2"]);
  });

  it("uma fonte fora do ar não derruba as outras", async () => {
    const r = await createResultadosService(deps({ metricas: async () => Promise.reject(new Error("zernio")), virais: async () => Promise.reject(new Error("radar")) })).montar(SCOPE);
    expect(r.posts.map((p) => [p.post_id, p.fonte])).toEqual([
      ["p2", "manual"],
      ["p1", "sem_numeros"],
    ]);
    expect(r.nicho).toBeNull();
  });
});

describe("admirados vão ao radar só quando entram", () => {
  const pref = (nicho: string | null, perfis: string[]) => ({ pesquisa_mercado: nicho ? { nicho } : undefined, perfis_admirados: perfis }) as never;

  it("manda a diferença; com nicho novo, manda todos; sem nicho, nada", async () => {
    const { sugerirAdmirados } = await import("@/lib/resultados/admirados");
    sugerir.mockClear();
    await sugerirAdmirados(SCOPE, pref("fintech", ["a", "b", "c"]), pref("fintech", ["a"]));
    expect(sugerir).toHaveBeenLastCalledWith({ workspaceId: SCOPE.workspaceId, nicho: "fintech", usuarios: ["b", "c"] });
    await sugerirAdmirados(SCOPE, pref("fintech", ["a", "b"]), pref(null, ["a", "b"]));
    expect(sugerir).toHaveBeenLastCalledWith({ workspaceId: SCOPE.workspaceId, nicho: "fintech", usuarios: ["a", "b"] });
    sugerir.mockClear();
    await sugerirAdmirados(SCOPE, pref("fintech", ["a"]), pref("fintech", ["a", "b"]));
    await sugerirAdmirados(SCOPE, pref(null, ["z"]), null);
    expect(sugerir).not.toHaveBeenCalled();
  });
});

describe("Hoje: a fila vai pela data, de hoje em diante primeiro", () => {
  it("o mais próximo a partir de hoje vem antes; datas passadas depois; sem data no fim", async () => {
    const a = {
      posts: ["p1", "p2", "p3", "p4"].map((id) => ({ id })),
      calendario: [
        { post_id: "p1", data: "2026-10-05", horario: "11:00" },
        { post_id: "p2", data: "2026-09-20", horario: "11:00" },
        { post_id: "p3", data: "2026-09-30", horario: "11:00" },
      ],
    } as unknown as Analise;
    expect(filaDePosts(a, "2026-09-29").map((p) => p.id)).toEqual(["p3", "p1", "p2", "p4"]);
  });
});

describe("O que está rendendo no nicho: só sinal honesto", () => {
  it("entra com múltiplo ou compartilhamentos que valem; curtidas e visualizações soltas ficam de fora", async () => {
    const { temSinalHonesto } = await import("@/components/estudio/NichoAgora");
    expect(temSinalHonesto({ multiplo: 6.2, numero: null })).toBe(true);
    expect(temSinalHonesto({ multiplo: null, numero: { rotulo: "compartilhamentos", valor: 4800 } })).toBe(true);
    expect(temSinalHonesto({ multiplo: null, numero: { rotulo: "compartilhamentos", valor: 12 } })).toBe(false);
    expect(temSinalHonesto({ multiplo: null, numero: { rotulo: "curtidas", valor: 27900 } })).toBe(false);
    expect(temSinalHonesto({ multiplo: null, numero: { rotulo: "visualizações", valor: 893900 } })).toBe(false);
  });
});

describe("emVoo: um pedido por vez para a mesma leitura", () => {
  it("quem pede no meio recebe a mesma promessa; depois de terminar, pede de novo", async () => {
    const { emVoo } = await import("@/lib/client/em-voo");
    let n = 0;
    const pedir = () => new Promise<number>((r) => setTimeout(() => r(++n), 5));
    const [a, b] = await Promise.all([emVoo("x", pedir), emVoo("x", pedir)]);
    expect([a, b]).toEqual([1, 1]);
    expect(await emVoo("x", pedir)).toBe(2);
    expect(await emVoo("y", pedir)).toBe(3);
  });
});

describe("Por que este post: pontuação", () => {
  it("frase que termina em reticências não ganha ponto; longa corta na palavra com reticências", async () => {
    const { fraseLimpa } = await import("@/lib/radar/motor");
    expect(fraseLimpa("É o tipo de post que quem conhece alguém no perfil certo manda direto…")).toBe("É o tipo de post que quem conhece alguém no perfil certo manda direto…");
    const longa = fraseLimpa(`${"Um carrossel que mostra passo a passo como a clínica organiza a agenda, ".repeat(3)}fim`);
    expect(longa.length).toBeLessThanOrEqual(140);
    expect(longa).toMatch(/[a-zà-ú]…$/u);
    expect(longa).not.toMatch(/[.,]…$/);
  });
});
