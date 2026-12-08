import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../infra/cron-worker/index.js";

afterEach(() => vi.unstubAllGlobals());

async function rodar(env: Record<string, string>) {
  const esperas: Promise<unknown>[] = [];
  await worker.scheduled({ cron: "*/10 * * * SUN,MON", scheduledTime: Date.now() }, env, { waitUntil: (p: Promise<unknown>) => esperas.push(p) });
  await Promise.all(esperas);
}

describe("Worker do cron da pauta de domingo", () => {
  it("chama a rota com o Bearer do segredo do Worker e loga só o status e as contagens", async () => {
    const fetch = vi.fn(async () => new Response('{"enviadas":1,"falhas":0,"puladas":0}', { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await rodar({ APP_URL: "https://social-ai-beige.vercel.app/", CRON_SECRET: "s3gredo" });
    expect(fetch).toHaveBeenCalledWith("https://social-ai-beige.vercel.app/api/cron/pauta-domingo", expect.objectContaining({
      method: "GET", headers: expect.objectContaining({ Authorization: "Bearer s3gredo" }),
    }));
    expect(log.mock.calls[0][0]).toMatch(/^\[cron\] 200 em \d+s: \{"enviadas":1/);
    expect(JSON.stringify(log.mock.calls)).not.toContain("s3gredo");
  });

  it("de hora em hora: radar, números dos posts e os Reels agendados que chegaram à véspera", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const esperas: Promise<unknown>[] = [];
    await worker.scheduled({ cron: "17 * * * *", scheduledTime: Date.now() }, { APP_URL: "https://x.app", CRON_SECRET: "s" }, { waitUntil: (p: Promise<unknown>) => esperas.push(p) });
    await Promise.all(esperas);
    expect(fetch.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(["https://x.app/api/cron/radar", "https://x.app/api/cron/metricas", "https://x.app/api/cron/reels-agendados"]);
  });

  it("de 10 em 10 minutos, todo dia: a caixa de entrada e os avisos", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const esperas: Promise<unknown>[] = [];
    await worker.scheduled({ cron: "*/10 * * * *", scheduledTime: Date.now() }, { APP_URL: "https://x.app", CRON_SECRET: "s" }, { waitUntil: (p: Promise<unknown>) => esperas.push(p) });
    await Promise.all(esperas);
    expect(fetch.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(["https://x.app/api/cron/caixa", "https://x.app/api/cron/avisos"]);
  });

  it("sem o segredo ou a URL, não chama nada", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await rodar({ APP_URL: "https://x.app" });
    expect(fetch).not.toHaveBeenCalled();
    expect(erro).toHaveBeenCalled();
  });

  it("a rota recusada (401) e a rede fora do ar ficam no log, sem derrubar o Worker", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Não autorizado.", { status: 401 })));
    await rodar({ APP_URL: "https://x.app", CRON_SECRET: "errado" });
    expect(log.mock.calls[0][0]).toContain("[cron] 401");
    vi.stubGlobal("fetch", vi.fn(async () => { throw Object.assign(new Error("x"), { name: "TypeError" }); }));
    await rodar({ APP_URL: "https://x.app", CRON_SECRET: "s" });
    expect(erro.mock.calls.at(-1)![0]).toContain("falhou");
  });
});
