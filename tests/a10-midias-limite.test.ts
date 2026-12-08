// Auditoria da noite (A10): GET /api/conta/midias?limite=500 respondia 400 (a rota aceita até 200), e "Suas fotos"
// podia mostrar "Nenhuma foto ainda" por causa do erro. A tela e a rota usam o mesmo teto.
import { afterEach, describe, expect, it, vi } from "vitest";
import { listarMidias } from "@/lib/client/midias";
import { MAX_LISTAR_MIDIAS } from "@/lib/midias/contrato";

afterEach(() => vi.unstubAllGlobals());

describe("A10: limite das mídias", () => {
  it("a tela nunca pede mais que a rota aceita", async () => {
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (pedidos.push(String(url)), new Response(JSON.stringify({ midias: [] }), { status: 200 }))));
    await listarMidias({ limite: 500 });
    await listarMidias({ limite: 60 });
    expect(MAX_LISTAR_MIDIAS).toBe(200);
    expect(pedidos).toEqual(["/api/conta/midias?limite=200", "/api/conta/midias?limite=60"]);
  });
});
