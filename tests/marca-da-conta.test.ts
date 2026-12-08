import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { ehAMarcaDaConta, marcaDeclarada, preferenciasDeVisitante } from "@/lib/engine/conta";
import { checarNumeros, numerosDasFontes, trocarNumerosSemFonte } from "@/lib/motor/checar-numeros";
import { preferenciasSchema, type Preferencias } from "@/lib/motor/contrato";
import type { PostGerado } from "@/lib/types";

const analisar = vi.fn(async () => ({ id: "x", posts: [] }));
const carregarContexto = vi.fn();
vi.mock("@/lib/engine", async (orig) => ({ ...(await orig<typeof import("@/lib/engine")>()), analisar: (...a: unknown[]) => analisar(...(a as [])) }));
vi.mock("@/lib/auth/conta", () => ({ contaLigada: () => true }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: async () => ({ userId: "u1", workspaceId: "w1" }) }));
vi.mock("@/lib/workspace/contexto", () => ({ carregarContexto: (...a: unknown[]) => carregarContexto(...a) }));
vi.mock("@/lib/midias", async (orig) => ({ ...(await orig<typeof import("@/lib/midias")>()), importarDaMarcaEmSegundoPlano: () => undefined }));
vi.mock("@/lib/workspace/frequency", () => ({ reserveProviderFrequency: async () => undefined }));

// Preferências da conta da Método Claro, com fatos dela (resposta do founder, fala, pesquisa, concorrentes).
const daConta = (): Preferencias =>
  preferenciasSchema.parse({
    perfil_alvo: "founder",
    founder: { nome: "Bruno", transcricao_audio: "Metade dos nossos pedidos vem do boca a boca." },
    objetivos: ["autoridade_founder"],
    conhecimento_founder: { problema_cliente: "Mulheres na menopausa sem informação confiável." },
    concorrentes: ["https://concorrente.com.br"],
    link_destino: "https://metodo-claro.com/agenda",
    proibicoes: ["Não prometer cura"],
  });

const brand = DEMOS[0].brand;
const pedir = (body: object) =>
  new Request("http://localhost/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "1");
  analisar.mockClear();
  carregarContexto.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("memória só na marca da conta (B1)", () => {
  it("marca declarada vem do contexto salvo da conta; sem declarar, nenhuma", () => {
    const salvas = { contexto_empresa: { empresa: "metodo-claro.com" } } as unknown as Preferencias;
    expect(marcaDeclarada(salvas, null)).toBe("metodo-claro.com");
    expect(marcaDeclarada(null, { contexto_empresa: { empresa: "www.Loja.com.br" } } as unknown as Preferencias)).toBe("loja.com.br");
    expect(marcaDeclarada(null, null)).toBeNull();
    expect(ehAMarcaDaConta("www.metodo-claro.com", "metodo-claro.com")).toBe(true);
    expect(ehAMarcaDaConta("insider.com.br", "metodo-claro.com")).toBe(false);
    expect(ehAMarcaDaConta("metodo-claro.com", null)).toBe(false);
  });

  it("preferências de visitante guardam só o jeito de postar, nenhum fato da marca da conta", () => {
    const v = preferenciasDeVisitante(daConta());
    expect(v).toMatchObject({ perfil_alvo: "founder", objetivos: ["autoridade_founder"], proibicoes: ["Não prometer cura"], founder: {} });
    const texto = JSON.stringify(v);
    for (const vaza of ["Metade dos nossos pedidos", "menopausa", "concorrente.com.br", "metodo-claro.com/agenda", "Bruno"]) expect(texto).not.toContain(vaza);
  });

  it("outro site com a conta aberta roda como visitante: sem memória, sem regras e sem os fatos da conta", async () => {
    carregarContexto.mockResolvedValue({ dados: { contexto_empresa: { empresa: "metodo-claro.com" } }, versao: 1, atualizado_em: null });
    const { POST } = await import("@/app/api/analyze/route");
    const r = await POST(pedir({ brand, preferencias: daConta() }));
    expect(r.status).toBe(200);
    const [, opcoes] = analisar.mock.calls[0] as unknown as [unknown, Record<string, unknown>];
    expect(opcoes.memoria).toBeUndefined();
    expect(opcoes.aprendizado).toBeUndefined();
    expect(opcoes.midias).toBeUndefined();
    expect(JSON.stringify(opcoes.preferencias)).not.toContain("Metade dos nossos pedidos");
    expect(JSON.stringify(opcoes.preferencias)).not.toContain("menopausa");
    // Rodada 20: a sessão paga em créditos (sem limite do acesso) e a pauta entra na conta, sem nada da marca da conta.
    expect(opcoes.comCreditos).toBe(true);
    expect(typeof opcoes.registrarNaConta).toBe("function");
  });

  it("a marca da conta recebe a memória, as regras e as preferências inteiras", async () => {
    carregarContexto.mockResolvedValue({ dados: { contexto_empresa: { empresa: brand.dominio } }, versao: 1, atualizado_em: null });
    const { POST } = await import("@/app/api/analyze/route");
    await POST(pedir({ brand, preferencias: daConta() }));
    const [, opcoes] = analisar.mock.calls[0] as unknown as [unknown, Record<string, unknown>];
    expect(opcoes.memoria).toBeDefined();
    expect(opcoes.aprendizado).toBeDefined();
    expect(opcoes.comCreditos).toBe(true);
    expect(opcoes.registrarNaConta).toBeUndefined();
    expect(JSON.stringify(opcoes.preferencias)).toContain("menopausa");
  });
});

describe("quantidade por extenso sem fonte (B1)", () => {
  it("'metade dos nossos pedidos' sem fonte vira [PREENCHER]; com a fonte dizendo metade, fica", () => {
    const semFonte = trocarNumerosSemFonte("Você não imagina de onde vem metade dos nossos pedidos.", numerosDasFontes(["Somos uma loja de roupa básica."]));
    expect(semFonte.texto).toBe("Você não imagina de onde vem [PREENCHER: número real] dos nossos pedidos.");
    expect(semFonte.trocados).toBe(1);
    const comFonte = trocarNumerosSemFonte("Metade dos nossos pedidos vem do boca a boca.", numerosDasFontes(["Metade dos pedidos vem de indicação."]));
    expect(comFonte.trocados).toBe(0);
    expect(trocarNumerosSemFonte("As vendas triplicaram em um ano.", new Set()).texto).toBe("As vendas [PREENCHER: quanto cresceu] em um ano.");
    expect(trocarNumerosSemFonte("O dobro de clientes, 3x mais rápido e 40% menos custo.", new Set()).trocados).toBe(3);
  });

  it("o post com número inventado vai para revisão", () => {
    const post = { id: "p1", gancho: "Metade dos nossos pedidos vem de um canal só", slides: [{ titulo: "40% das vendas", texto: "" }], legendas: { instagram: "x" } } as unknown as PostGerado;
    const r = checarNumeros([post], undefined, numerosDasFontes(["Loja de roupa básica"]));
    expect(r.posts[0].gancho).toContain("[PREENCHER: número real]");
    expect(r.posts[0].slides[0].titulo).toContain("[PREENCHER: número real]");
    expect(r.posts[0].precisa_revisao?.length).toBeGreaterThan(0);
  });
});

describe("'Esta é a minha empresa' (POST /api/conta/marca)", () => {
  it("troca a marca pela pauta da conta, com o contexto dela, sem levar fatos da empresa anterior", async () => {
    const { createMarcaService, contextoDaPauta } = await import("@/lib/workspace/marca");
    const pauta = { ...DEMOS[0], id: "b1", nicho: "fintech", publico: "Donos de PME", posicionamento: "Conta PJ sem tarifa escondida", resumo_negocio: "Banco digital para PMEs" } as never;
    const salvar = vi.fn(async (_s: unknown, input: { versaoEsperada: number; dados: unknown; trocarMarca?: boolean }) => ({ dados: input.dados as Preferencias, versao: 8, atualizado_em: "x" }));
    const service = createMarcaService({
      temPauta: async (_s, id) => id === "b1",
      analise: async () => pauta,
      carregar: async () => ({ dados: daConta(), versao: 7, atualizado_em: null }),
      salvar,
    });
    const r = await service.tornarMinhaEmpresa({ userId: "u1", workspaceId: "w1" } as never, "b1");
    expect(r).toEqual({ ok: true, empresa: brand.dominio });
    const input = salvar.mock.calls[0][1];
    expect(input).toMatchObject({ versaoEsperada: 7, trocarMarca: true });
    const dados = input.dados as Preferencias;
    expect(dados.contexto_empresa).toMatchObject({ empresa: brand.dominio, entendimento: { nicho: "fintech", negocio: "Banco digital para PMEs", publico: "Donos de PME" } });
    expect(dados.perfil_alvo).toBe("founder");
    expect(JSON.stringify(dados)).not.toContain("menopausa");
    expect(JSON.stringify(dados)).not.toContain("concorrente.com.br");
    await expect(service.tornarMinhaEmpresa({ userId: "u1", workspaceId: "w1" } as never, "de-outra-conta")).rejects.toMatchObject({ status: 404 });
    expect(contextoDaPauta({ ...(pauta as object), nicho: "desconhecido" } as never).entendimento.nicho).toBe("outro");
  });
});
