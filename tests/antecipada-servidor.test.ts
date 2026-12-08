import { describe, expect, it, vi } from "vitest";
import { confirmarPauta, criarFreioAntecipadas, JANELA_ANTECIPADAS_MS, MAX_ANTECIPADAS } from "@/lib/engine/antecipada";
import type { Analise } from "@/lib/types";

const pauta = (extra: Partial<Analise> = {}) =>
  ({ id: "abc123", brand: { dominio: "metodo-claro.com", url: "https://metodo-claro.com" }, posts: [{ memoria_usada: ["m1", "m2"] }, { memoria_usada: ["m2"] }, {}], antecipada: { regras: 2, exemplos: 1 }, ...extra }) as unknown as Analise;

const deps = (a: Analise | null, conta?: { dominio: string }) => {
  const usos = new Map<string, number>();
  const d = {
    buscarAnalise: vi.fn(async () => a),
    contarUso: vi.fn(async (k: string) => usos.get(k) ?? 0),
    registrarUso: vi.fn(async (k: string) => void usos.set(k, (usos.get(k) ?? 0) + 1)),
    conta: conta
      ? { ehDaMarca: (dominio: string) => dominio === conta.dominio, registrarLote: vi.fn(async () => undefined), marcarUsados: vi.fn(async () => undefined) }
      : null,
  };
  return { d, usos };
};

describe("pauta antecipada no servidor", () => {
  it("freio: 3 antecipadas por ip e domínio na janela de 15 min", () => {
    let t = 0;
    const freio = criarFreioAntecipadas(() => t);
    for (let i = 0; i < MAX_ANTECIPADAS; i++) expect(freio("ip|x.com")).toBe(true);
    expect(freio("ip|x.com")).toBe(false);
    expect(freio("ip|outro.com")).toBe(true);
    t += JANELA_ANTECIPADAS_MS + 1;
    expect(freio("ip|x.com")).toBe(true);
  });

  it("confirmar: conta no uso, registra o lote como normal e marca a memória, uma vez só", async () => {
    const { d, usos } = deps(pauta(), { dominio: "metodo-claro.com" });
    expect(await confirmarPauta("abc123", ["ip:1", "a@b.com"], d)).toEqual({ status: "confirmada" });
    expect(usos.get("ip:1")).toBe(1);
    expect(usos.get("a@b.com")).toBe(1);
    expect(d.conta!.registrarLote).toHaveBeenCalledWith("abc123", { controle: false, regras: 2, exemplos: 1 });
    expect(d.conta!.marcarUsados).toHaveBeenCalledWith(["m1", "m2"]);
    expect(await confirmarPauta("abc123", ["ip:1", "a@b.com"], d)).toEqual({ status: "ja_confirmada" });
    expect(usos.get("ip:1")).toBe(1);
    expect(d.conta!.marcarUsados).toHaveBeenCalledTimes(1);
  });

  it("pauta que não existe: não encontrada, sem contar nada", async () => {
    const vazio = deps(null);
    expect(await confirmarPauta("abc123", ["ip:1"], vazio.d)).toEqual({ status: "nao_encontrada" });
    expect(vazio.usos.size).toBe(0);
    // Visitante (sem conta): só o uso.
    const visitante = deps(pauta());
    expect(await confirmarPauta("abc123", ["ip:1"], visitante.d)).toEqual({ status: "confirmada" });
    expect(visitante.usos.get("ip:1")).toBe(1);
  });

  it("R20: pauta de outro site com a sessão aberta entra na conta (lote), sem marcar a memória da marca da conta", async () => {
    const { d, usos } = deps(pauta({ antecipada: undefined }), { dominio: "outra.com" });
    expect(await confirmarPauta("abc123", ["ip:1"], d)).toEqual({ status: "confirmada" });
    expect(d.conta!.registrarLote).toHaveBeenCalledWith("abc123", { controle: false, regras: 0, exemplos: 0 });
    expect(d.conta!.marcarUsados).not.toHaveBeenCalled();
    expect(usos.get("pauta:abc123")).toBe(1);
  });

  it("R20: o registro do lote que falha sobe (sem marcar confirmada) e a nova tentativa registra", async () => {
    const { d, usos } = deps(pauta(), { dominio: "metodo-claro.com" });
    d.conta!.registrarLote.mockRejectedValueOnce(new Error("banco fora"));
    await expect(confirmarPauta("abc123", ["ip:1"], d)).rejects.toThrow("banco fora");
    expect(usos.size).toBe(0);
    expect(await confirmarPauta("abc123", ["ip:1"], d)).toEqual({ status: "confirmada" });
    expect(d.conta!.registrarLote).toHaveBeenCalledTimes(2);
  });

  it("R20: pauta já confirmada sem lote (falha antiga) ganha o lote de novo na confirmação repetida", async () => {
    const { d, usos } = deps(pauta(), { dominio: "metodo-claro.com" });
    usos.set("pauta:abc123", 1);
    expect(await confirmarPauta("abc123", ["ip:1"], d)).toEqual({ status: "ja_confirmada" });
    expect(d.conta!.registrarLote).toHaveBeenCalledWith("abc123", { controle: false, regras: 2, exemplos: 1 });
    expect(usos.get("ip:1")).toBeUndefined();
  });

  it("auditoria final (B1): a confirmação que chega antes da gravação espera e procura de novo antes do 404", async () => {
    const { d } = deps(pauta(), { dominio: "metodo-claro.com" });
    let vezes = 0;
    d.buscarAnalise = vi.fn(async () => (++vezes < 3 ? null : pauta()));
    const esperas: number[] = [];
    const r = await confirmarPauta("abc123", ["ip:1"], { ...d, esperar: async (ms: number) => void esperas.push(ms) });
    expect(r).toEqual({ status: "confirmada" });
    expect(d.buscarAnalise).toHaveBeenCalledTimes(3);
    expect(esperas.length).toBe(2);
    // Sem a pauta depois das esperas: não encontrada, sem contar nada.
    const vazio = deps(null);
    const esperas2: number[] = [];
    expect(await confirmarPauta("abc123", ["ip:1"], { ...vazio.d, esperar: async (ms: number) => void esperas2.push(ms) })).toEqual({ status: "nao_encontrada" });
    expect(esperas2.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(15_000);
    expect(vazio.usos.size).toBe(0);
  });
});
