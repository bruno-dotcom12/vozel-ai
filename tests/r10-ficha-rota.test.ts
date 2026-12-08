import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// /api/conta/ficha (Rodada 10): o founder lê e edita a ficha fixa (nome, ano em que começou, como começou). Grava pela
// RPC salvar_ficha_founder com p_so_vazios = false (fonte "founder"), que o motor nunca sobrescreve.
const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  return {
    ...criarContaFalsa(),
    ficha: null as Record<string, unknown> | null,
    gravacoes: [] as unknown[][],
    contexto: null as Record<string, unknown> | null,
    perfis: [] as unknown[],
    falhaContexto: false,
  };
});
// A6 da auditoria: o nome que o onboarding pediu ("Seu nome") vem do contexto da conta e do perfil do founder.
vi.mock("@/lib/workspace/contexto", async (original) => ({
  ...(await original<typeof import("@/lib/workspace/contexto")>()),
  carregarContexto: vi.fn(async () => {
    if (db.falhaContexto) throw new Error("fora do ar");
    return { dados: db.contexto, versao: db.contexto ? 3 : 0, atualizado_em: null };
  }),
}));
vi.mock("@/lib/workspace/perfis", async (original) => ({
  ...(await original<typeof import("@/lib/workspace/perfis")>()),
  listarPerfis: vi.fn(async () => db.perfis),
}));
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage, from: db.sessao.from })) }));
vi.mock("@/lib/memoria", async (original) => {
  const o = await original<typeof import("@/lib/memoria")>();
  return {
    ...o,
    supabaseMemoriaRepository: {
      ...o.supabaseMemoriaRepository,
      carregarFicha: vi.fn(async () => db.ficha),
      salvarFicha: vi.fn(async (...args: unknown[]) => {
        db.gravacoes.push(args);
        const f = args[1] as Record<string, unknown>;
        const soVazios = args[2] === true;
        const atual = db.ficha;
        // Como a RPC: só os vazios mantém o que já existe e a fonte "memoria"; senão, grava tudo como "founder".
        db.ficha = soVazios
          ? { nome: atual?.nome ?? f.nome ?? null, ano_inicio: atual?.ano_inicio ?? f.ano_inicio ?? null, origem: atual?.origem ?? f.origem ?? null, fonte: "memoria" }
          : { nome: f.nome ?? null, ano_inicio: f.ano_inicio ?? null, origem: f.origem ?? null, fonte: "founder" };
        return db.ficha;
      }),
    },
  };
});

import { GET, PUT } from "@/app/api/conta/ficha/route";
import { ENV_CONTA } from "./helpers/conta-falsa";

const ORIGEM = "https://example.test";
const pedido = (metodo: string, corpo?: unknown, origem: string | null = ORIGEM) =>
  new Request(`${ORIGEM}/api/conta/ficha`, {
    method: metodo,
    headers: { "content-type": "application/json", ...(origem ? { origin: origem } : {}) },
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.ficha = null;
  db.gravacoes.length = 0;
  db.contexto = null;
  db.perfis = [];
  db.falhaContexto = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/api/conta/ficha", () => {
  it("GET sem ficha devolve null; com ficha, os campos e a fonte", async () => {
    expect(await (await GET()).json()).toEqual({ ficha: null });
    db.ficha = { nome: "Jairo", ano_inicio: 2019, origem: "Comecei no quarto de casa.", fonte: "memoria" };
    expect(await (await GET()).json()).toEqual({ ficha: db.ficha });
  });

  it("PUT grava como founder (nunca só os vazios) e devolve a ficha", async () => {
    const r = await PUT(pedido("PUT", { nome: " Jairo Souza ", ano_inicio: 2019, origem: "Abri a oficina com o meu pai." }));
    expect(r.status).toBe(200);
    expect(db.gravacoes[0][1]).toEqual({ nome: "Jairo Souza", ano_inicio: 2019, origem: "Abri a oficina com o meu pai." });
    expect(db.gravacoes[0][2]).toBe(false);
    expect((await r.json()).ficha.fonte).toBe("founder");
  });

  it("campo vazio vai como apagado", async () => {
    await PUT(pedido("PUT", { nome: "", ano_inicio: null, origem: "  " }));
    expect(db.gravacoes[0][1]).toEqual({});
  });

  it("recusa ano fora da faixa, história longa e campo desconhecido", async () => {
    for (const corpo of [{ ano_inicio: 1850 }, { ano_inicio: new Date().getFullYear() + 1 }, { origem: "x".repeat(601) }, { nome: "y".repeat(121) }, { cor: "azul" }]) {
      expect((await PUT(pedido("PUT", corpo))).status, JSON.stringify(corpo).slice(0, 40)).toBe(400);
    }
    expect(db.gravacoes).toHaveLength(0);
  });

  it("PUT sem a origem do app é recusado", async () => {
    expect((await PUT(pedido("PUT", { nome: "Jairo" }, null))).status).toBe(403);
    expect((await PUT(pedido("PUT", { nome: "Jairo" }, "https://outro.site"))).status).toBe(403);
  });

  it("sem sessão: não lê nem grava", async () => {
    db.estado.user = null as never;
    expect((await GET()).status).toBe(401);
    expect((await PUT(pedido("PUT", { nome: "Jairo" }))).status).toBe(401);
    expect(db.gravacoes).toHaveLength(0);
  });

  describe("A6: o nome do onboarding entra na ficha", () => {
    it("sem ficha: GET grava o 'Seu nome' do onboarding só nos vazios (fonte memoria)", async () => {
      db.contexto = { founder: { nome: " Jéssica Arruda Campos " }, objetivos: [] };
      const r = await (await GET()).json();
      expect(r.ficha).toEqual({ nome: "Jéssica Arruda Campos", ano_inicio: null, origem: null, fonte: "memoria" });
      expect(db.gravacoes).toHaveLength(1);
      expect(db.gravacoes[0][1]).toEqual({ nome: "Jéssica Arruda Campos" });
      expect(db.gravacoes[0][2]).toBe(true);
    });

    it("ficha da memória sem nome: completa com o nome do perfil do founder e guarda o ano e a origem", async () => {
      db.ficha = { nome: null, ano_inicio: 2019, origem: "Comecei no quarto de casa.", fonte: "memoria" };
      db.perfis = [{ tipo: "founder", perfil: { nome: "Jairo Souza" }, atualizado_em: "2026-10-02T00:00:00Z" }];
      const r = await (await GET()).json();
      expect(r.ficha).toEqual({ nome: "Jairo Souza", ano_inicio: 2019, origem: "Comecei no quarto de casa.", fonte: "memoria" });
      expect(db.gravacoes[0][2]).toBe(true);
    });

    it("o nome do perfil escolhido no 'Para quem' também vale (contexto.perfis.founder)", async () => {
      db.contexto = { founder: {}, perfis: { founder: { nome: "Ana Lima" } } };
      expect((await (await GET()).json()).ficha.nome).toBe("Ana Lima");
    });

    it("ficha que o founder editou (mesmo sem nome) e ficha com nome ficam como estão", async () => {
      db.contexto = { founder: { nome: "Jéssica Arruda Campos" } };
      db.ficha = { nome: null, ano_inicio: 2020, origem: null, fonte: "founder" };
      expect((await (await GET()).json()).ficha.nome).toBeNull();
      db.ficha = { nome: "Jéssica", ano_inicio: null, origem: null, fonte: "memoria" };
      expect((await (await GET()).json()).ficha.nome).toBe("Jéssica");
      expect(db.gravacoes).toHaveLength(0);
    });

    it("sem nome no onboarding ou com o contexto fora do ar: devolve a ficha como está", async () => {
      db.contexto = { founder: { nome: "  " } };
      expect(await (await GET()).json()).toEqual({ ficha: null });
      db.falhaContexto = true;
      const r = await GET();
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ ficha: null });
      expect(db.gravacoes).toHaveLength(0);
    });
  });
});
