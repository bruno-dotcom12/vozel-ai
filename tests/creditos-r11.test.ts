// Rodada 11 (Forja): créditos do piloto. A camada do servidor sobre as RPCs da migração 202610020120: débito antes da
// ação, estorno quando ela falha, leitura do saldo e dos preços. O SQL foi testado num Postgres embutido (pglite).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  ACOES_CREDITADAS,
  comCreditos,
  comEstorno,
  conferirSaldo,
  CONTATO_CREDITOS,
  voltouPergunta,
  extrasSemCreditos,
  debitarCreditos,
  estornarCreditos,
  lerCreditos,
  MSG_SEM_CREDITOS,
  PRECOS_PADRAO,
  SemCreditos,
  type RpcCreditos,
} from "@/lib/creditos";

const scope = { userId: "11111111-1111-1111-1111-111111111111", workspaceId: "22222222-2222-2222-2222-222222222222" };

function rpcFalso(respostas: Record<string, unknown>) {
  const chamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc: RpcCreditos = async (fn, args) => {
    chamadas.push({ fn, args });
    const r = respostas[fn];
    if (r instanceof Error) return { data: null, error: { message: r.message } };
    return { data: typeof r === "function" ? (r as (a: unknown) => unknown)(args) : r, error: null };
  };
  return { rpc, chamadas };
}

describe("débito", () => {
  it("cobra pela RPC com o dono, a conta, a ação e uma referência", async () => {
    const { rpc, chamadas } = rpcFalso({ creditos_debitar: { status: "ok", custo: 10, saldo: 90 } });
    const d = await debitarCreditos(scope, "pauta_nova", { rpc });
    expect(d).toMatchObject({ cobrado: true, custo: 10, saldo: 90 });
    expect(chamadas[0]).toMatchObject({ fn: "creditos_debitar", args: { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_acao: "pauta_nova" } });
    expect(String(chamadas[0].args.p_referencia)).toMatch(/^pauta_nova:/);
  });

  it("sem crédito: a ação não roda e o founder lê a frase com o contato", async () => {
    const { rpc } = rpcFalso({ creditos_debitar: { status: "sem_credito", custo: 10, saldo: 4 } });
    const e = await debitarCreditos(scope, "pauta_nova", { rpc }).catch((x) => x);
    expect(e).toBeInstanceOf(SemCreditos);
    expect(e.status).toBe(402);
    expect(e.code).toBe("sem_creditos");
    expect(e.message).toContain(MSG_SEM_CREDITOS);
    expect(e.message).toContain(CONTATO_CREDITOS);
    expect(MSG_SEM_CREDITOS).toBe("Seus créditos deste mês acabaram. Fale com a gente para liberar mais.");
    expect(e.message).not.toMatch(/—|grátis|free/i);
  });

  it("banco fora ou migração não aplicada: deixa seguir e registra no log (o limite do dia segue de fusível)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rpc } = rpcFalso({ creditos_debitar: new Error("Could not find the function public.creditos_debitar") });
    const d = await debitarCreditos(scope, "capa_ia", { rpc });
    expect(d.cobrado).toBe(false);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("referência repetida não cobra de novo", async () => {
    const { rpc } = rpcFalso({ creditos_debitar: { status: "ok", repetido: true, custo: 10, saldo: 90 } });
    expect((await debitarCreditos(scope, "pauta_nova", { rpc, referencia: "pauta:abc" })).cobrado).toBe(false);
  });
});

describe("estorno e ação com créditos", () => {
  it("a ação que lança é estornada e o erro segue", async () => {
    const { rpc, chamadas } = rpcFalso({ creditos_debitar: { status: "ok", custo: 2, saldo: 8 }, creditos_estornar: true });
    await expect(comCreditos(scope, "capa_ia", async () => { throw new Error("provedor caiu"); }, { rpc })).rejects.toThrow("provedor caiu");
    expect(chamadas.map((c) => c.fn)).toEqual(["creditos_debitar", "creditos_estornar"]);
    expect(chamadas[1].args.p_referencia).toBe(chamadas[0].args.p_referencia);
  });

  it("estorna quando o resultado mostra que a IA não rodou (pauta do cache ou do motor local)", async () => {
    const { rpc, chamadas } = rpcFalso({ creditos_debitar: { status: "ok", custo: 10, saldo: 0 }, creditos_estornar: true });
    const r = await comCreditos(scope, "pauta_nova", async () => ({ origem: "cache" }), { rpc, estornarSe: (a) => a.origem !== "ia" });
    expect(r.origem).toBe("cache");
    expect(chamadas.map((c) => c.fn)).toEqual(["creditos_debitar", "creditos_estornar"]);
  });

  it("sem crédito a ação nem começa", async () => {
    const { rpc } = rpcFalso({ creditos_debitar: { status: "sem_credito", custo: 10, saldo: 0 } });
    const fn = vi.fn(async () => 1);
    await expect(comCreditos(scope, "pauta_nova", fn, { rpc })).rejects.toBeInstanceOf(SemCreditos);
    expect(fn).not.toHaveBeenCalled();
  });

  it("visitante sem conta (criação aberta) roda sem cobrar", async () => {
    const { rpc, chamadas } = rpcFalso({});
    expect(await comCreditos(null, "analise_site", async () => "ok", { rpc })).toBe("ok");
    expect(chamadas).toEqual([]);
  });

  it("estorno nunca lança", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rpc } = rpcFalso({ creditos_estornar: new Error("fora do ar") });
    expect(await estornarCreditos(scope, "x:1", "falhou", { rpc })).toBe(false);
    log.mockRestore();
  });
});

describe("leitura e preços", () => {
  it("saldo para o founder", async () => {
    const { rpc } = rpcFalso({ creditos_ler: { status: "ok", saldo: 42, mensal: 100, renova_em: "2026-10-31T03:00:00Z", ciclo_desde: "2026-10-01T03:00:00Z", consumo: 58 } });
    expect(await lerCreditos(scope, { rpc })).toEqual({ saldo: 42, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 58 });
  });

  it("os preços padrão batem com a migração", () => {
    // A primeira pauta entrou depois, numa migração própria (auditoria da noite, A1).
    const sql = ["202610020120_rodada11_creditos.sql", "202610020170_rodada11_creditos_primeira_pauta.sql"].map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
    for (const acao of ACOES_CREDITADAS) expect(sql).toContain(`('${acao}', '${PRECOS_PADRAO[acao].nome}', ${PRECOS_PADRAO[acao].creditos})`);
    expect(sql).not.toMatch(/\bdrop\b|\bdelete from\b|\btruncate\b/i);
  });
});

describe("peças para as rotas", () => {
  it("corpo da resposta sem crédito: código, contato, custo e saldo", () => {
    expect(extrasSemCreditos(new SemCreditos(10, 4))).toEqual({ codigo: "sem_creditos", contato: CONTATO_CREDITOS, custo: 10, saldo: 4 });
  });

  it("comEstorno: o débito feito antes (stream da pauta) é devolvido se a pauta falhar dentro", async () => {
    const { rpc, chamadas } = rpcFalso({ creditos_estornar: true });
    const debito = { cobrado: true, custo: 10, saldo: 90, referencia: "pauta_nova:1" };
    await expect(comEstorno(scope, debito, async () => { throw new Error("pauta abortada"); }, { rpc })).rejects.toThrow("pauta abortada");
    expect(chamadas).toEqual([{ fn: "creditos_estornar", args: expect.objectContaining({ p_referencia: "pauta_nova:1" }) }]);
  });

  it("comEstorno sem débito cobrado não chama o banco", async () => {
    const { rpc, chamadas } = rpcFalso({});
    expect(await comEstorno(scope, { cobrado: false, custo: 0, saldo: null, referencia: "x" }, async () => 7, { rpc, estornarSe: () => true })).toBe(7);
    expect(await comEstorno(null, null, async () => 8, { rpc })).toBe(8);
    expect(chamadas).toEqual([]);
  });
});

describe("conferir o saldo sem debitar (pauta antecipada)", () => {
  const ler = { status: "ok", saldo: 5, mensal: 100, renova_em: "2026-10-31T03:00:00Z", ciclo_desde: "2026-10-01T03:00:00Z", consumo: 95 };
  it("saldo menor que o preço: sem crédito, sem debitar", async () => {
    const { rpc, chamadas } = rpcFalso({ creditos_ler: ler });
    await expect(conferirSaldo(scope, "pauta_nova", { rpc, precos: async () => ({ ...PRECOS_PADRAO }) })).rejects.toBeInstanceOf(SemCreditos);
    expect(chamadas.map((c) => c.fn)).toEqual(["creditos_ler"]);
  });
  it("saldo cobre, ou créditos fora do ar: segue", async () => {
    const { rpc } = rpcFalso({ creditos_ler: { ...ler, saldo: 10 } });
    await expect(conferirSaldo(scope, "pauta_nova", { rpc, precos: async () => ({ ...PRECOS_PADRAO }) })).resolves.toBeUndefined();
    const fora = rpcFalso({ creditos_ler: new Error("fora") });
    await expect(conferirSaldo(scope, "pauta_nova", { rpc: fora.rpc, precos: async () => ({ ...PRECOS_PADRAO }) })).resolves.toBeUndefined();
  });
});

describe("ajuste que volta com pergunta (decisão do Maestro, 01/10)", () => {
  it("não cobra: o founder não recebeu nada", async () => {
    expect(voltouPergunta({ status: "pergunta", pergunta: "Qual slide?" })).toBe(true);
    expect(voltouPergunta({ status: "ok" })).toBe(false);
    const { rpc, chamadas } = rpcFalso({ creditos_debitar: { status: "ok", custo: 1, saldo: 9 }, creditos_estornar: true });
    await comCreditos(scope, "ajuste_post", async () => ({ status: "pergunta" as const, pergunta: "Qual slide?" }), { rpc, estornarSe: voltouPergunta });
    expect(chamadas.map((c) => c.fn)).toEqual(["creditos_debitar", "creditos_estornar"]);
  });
});
