import { beforeEach, describe, expect, it, vi } from "vitest";

const origens = vi.hoisted(() => ({ origensDosPosts: vi.fn() }));
vi.mock("@/lib/origens", () => origens);
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => ({ userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" })) }));

import { POST } from "@/app/api/conta/origens/route";

const ORIGEM = "https://example.test";
const pedir = (corpo: unknown, origem = ORIGEM) =>
  POST(new Request(`${ORIGEM}/api/conta/origens`, { method: "POST", headers: { origin: origem, "content-type": "application/json" }, body: JSON.stringify(corpo) }));

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", ORIGEM);
  origens.origensDosPosts.mockReset();
});

describe("POST /api/conta/origens", () => {
  it("devolve as origens dos posts; corpo inválido é 400; outra origem é 403", async () => {
    origens.origensDosPosts.mockResolvedValue({ p1: [{ tipo: "site", rotulo: "seu site" }] });
    const r = await pedir({ posts: [{ id: "p1", origem_tema: "site" }] });
    expect(await r.json()).toEqual({ origens: { p1: [{ tipo: "site", rotulo: "seu site" }] } });
    expect((await pedir({ posts: [] })).status).toBe(400);
    expect((await pedir({ posts: [{ id: "p1", origem_tema: "inventada" }] })).status).toBe(400);
    expect((await pedir({ posts: [{ id: "p1" }] }, "https://outro.test")).status).toBe(403);
  });
});
