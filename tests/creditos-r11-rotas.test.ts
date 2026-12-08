// Rodada 11 (Forja): créditos ligados nas rotas, de ponta a ponta até a RPC (banco falso). Análise do site: sem
// crédito responde 402 com a frase e o contato e não chama a IA; falha da IA estorna. Pesquisa de concorrentes: sem
// crédito, 402 sem buscar; pesquisa que volta vazia estorna.
import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ saldo: 10, custo: 1, chamadas: [] as { fn: string; args: Record<string, unknown> }[], lerResposta: null as unknown }));
const llm = vi.hoisted(() => ({ gerar: vi.fn(), pesquisar: vi.fn() }));

vi.mock("@/lib/auth/acesso-sessao", () => ({ criacaoLiberada: async () => true }));
vi.mock("@/lib/auth/conta", () => ({ contaLigada: () => true }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: async () => ({ userId: "u1", workspaceId: "w1" }) }));
vi.mock("@/lib/llm", async (orig) => ({ ...(await orig<typeof import("@/lib/llm")>()), provedorConfigurado: () => ({ nome: "teste", gerar: llm.gerar, pesquisar: llm.pesquisar }) }));
vi.mock("@/lib/store", () => ({ store: { buscarPesquisa: async () => null, salvarPesquisa: async () => undefined } }));
vi.mock("@/lib/workspace/repository", () => ({
  serviceFor: async () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      banco.chamadas.push({ fn, args });
      if (fn === "creditos_debitar") {
        if (banco.saldo < banco.custo) return { data: { status: "sem_credito", custo: banco.custo, saldo: banco.saldo }, error: null };
        banco.saldo -= banco.custo;
        return { data: { status: "ok", custo: banco.custo, saldo: banco.saldo }, error: null };
      }
      if (fn === "creditos_ler") return { data: banco.lerResposta, error: null };
      if (fn === "creditos_estornar") {
        banco.saldo += banco.custo;
        return { data: true, error: null };
      }
      return { data: null, error: { message: "não existe" } };
    },
  }),
}));

import { POST as contexto } from "@/app/api/contexto/route";
import { POST as concorrentes } from "@/app/api/concorrentes/route";
import { CONTATO_CREDITOS } from "@/lib/creditos";

const brand = {
  url: "https://padaria-teste.com.br/", dominio: "padaria-teste.com.br", nome: "Padaria Teste", title: "Padaria Teste", description: "Pães de fermentação natural feitos todo dia.",
  og: { title: null, description: null, image: null }, headings: { h1: ["Pão de verdade"], h2: [] }, paragrafos: [], handles: {}, redesEncontradas: {},
  paleta: { primaria: "#aa5500", secundaria: "#333333", destaque: "#ffcc00", fundo: "#ffffff", texto: "#111111", todas: [] }, fontes: { titulo: "Inter", corpo: "Inter", encontradas: [], sugeridas: true }, avisos: [], lidoEm: "2026-10-01T00:00:00Z",
};
const pedir = (rota: string, body: object) => new Request(`http://localhost/api/${rota}`, { method: "POST", headers: { "content-type": "application/json", host: "localhost" }, body: JSON.stringify(body) });
const entendimento = JSON.stringify({ negocio: "Padaria de fermentação natural", segmento: "Padaria", publico: "Vizinhos", nicho: "alimentacao", evidencias: [], duvidas: [], fonte: "ia" });

beforeEach(() => {
  banco.saldo = 10;
  banco.custo = 1;
  banco.chamadas = [];
  llm.gerar.mockReset();
  llm.pesquisar.mockReset();
});

// Auditoria da noite (A1): ler o negócio e a pesquisa saíam no resumo sem aviso. O onboarding tem um custo só, a
// primeira pauta, anunciado no começo e cobrado no Gerar: estas duas não cobram mais à parte.
describe("onboarding: ler o negócio (/api/contexto) não cobra à parte", () => {
  it("com conta e saldo zero: entende do mesmo jeito, sem débito", async () => {
    banco.saldo = 0;
    llm.gerar.mockResolvedValue(entendimento);
    const r = await contexto(pedir("contexto", { brand }));
    expect(r.status).toBe(200);
    expect(banco.chamadas.filter((c) => c.fn === "creditos_debitar")).toEqual([]);
  });
});

describe("onboarding: pesquisa de concorrentes (/api/concorrentes) não cobra à parte", () => {
  it("com conta e saldo zero: pesquisa do mesmo jeito, sem débito", async () => {
    banco.saldo = 0;
    llm.pesquisar.mockResolvedValue(JSON.stringify({ mercado: "Padarias", concorrentes: [], em_alta: [], virais_ao_vivo: [] }));
    const r = await concorrentes(pedir("concorrentes", { brand }));
    expect(r.status).toBe(200);
    expect(llm.pesquisar).toHaveBeenCalled();
    expect(banco.chamadas.filter((c) => c.fn === "creditos_debitar")).toEqual([]);
  });
});

describe("saldo para o founder (GET /api/conta/creditos)", () => {
  it("devolve saldo, preços, contato e, com ?acao=, o custo e se cabe", async () => {
    const { GET } = await import("@/app/api/conta/creditos/route");
    banco.chamadas = [];
    const ler = { status: "ok", saldo: 7, mensal: 100, renova_em: "2026-10-31T03:00:00Z", ciclo_desde: "2026-10-01T03:00:00Z", consumo: 93 };
    const antes = banco.chamadas.length;
    banco.lerResposta = ler;
    const r = await GET(new Request("http://localhost/api/conta/creditos?acao=pauta_nova"));
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.saldo).toEqual({ saldo: 7, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 93 });
    expect(corpo.precos.pauta_nova.creditos).toBe(10);
    expect(corpo.acao).toEqual({ acao: "pauta_nova", creditos: 10, cabe: false });
    expect(corpo.contato).toBe(CONTATO_CREDITOS);
    expect(banco.chamadas.slice(antes).map((c) => c.fn)).toEqual(["creditos_ler"]);
  });

  it("ação que não existe: 400", async () => {
    const { GET } = await import("@/app/api/conta/creditos/route");
    expect((await GET(new Request("http://localhost/api/conta/creditos?acao=qualquer"))).status).toBe(400);
  });
});
