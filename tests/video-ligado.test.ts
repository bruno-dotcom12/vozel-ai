// Deploy da Rodada 7 com o envio de vídeo escondido: sem VIDEO_ENABLED, toda rota de vídeo responde 404 antes de ler
// a sessão ou tocar no banco; com a flag, segue para o serviço.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const requireConta = vi.hoisted(() => vi.fn(async () => ({ userId: "11111111-1111-4111-8111-111111111111", workspaceId: "22222222-2222-4222-8222-222222222222" })));
vi.mock("@/lib/auth/scope", () => ({ requireConta }));
vi.mock("@/lib/video", async (original) => ({ ...(await original<typeof import("@/lib/video")>()), listarVideos: vi.fn(async () => []) }));

import { GET as listar } from "@/app/api/conta/videos/route";
import { POST as envio } from "@/app/api/conta/videos/envio/route";
import { videoLigado } from "@/lib/video/ligado";

afterEach(() => {
  vi.unstubAllEnvs();
  requireConta.mockClear();
});

describe("vídeo escondido (VIDEO_ENABLED)", () => {
  it("desligado por padrão; 1 ou true liga", () => {
    expect(videoLigado({})).toBe(false);
    expect(videoLigado({ VIDEO_ENABLED: "0" })).toBe(false);
    expect(videoLigado({ VIDEO_ENABLED: "1" })).toBe(true);
    expect(videoLigado({ VIDEO_ENABLED: " TRUE " })).toBe(true);
  });

  it("desligado: as rotas respondem 404 video_desligado sem ler a sessão", async () => {
    vi.stubEnv("VIDEO_ENABLED", "");
    const r1 = await listar();
    expect(r1.status).toBe(404);
    expect(await r1.json()).toMatchObject({ codigo: "video_desligado" });
    const r2 = await envio(new Request("https://app.teste/api/conta/videos/envio", { method: "POST", body: "{}" }));
    expect(r2.status).toBe(404);
    expect(requireConta).not.toHaveBeenCalled();
  });

  it("ligado: segue para a sessão e o serviço", async () => {
    vi.stubEnv("VIDEO_ENABLED", "1");
    expect((await listar()).status).toBe(200);
    expect(requireConta).toHaveBeenCalled();
  });

  it("toda rota em /api/conta/videos começa pela guarda", () => {
    const raiz = path.join(process.cwd(), "src/app/api/conta/videos");
    const rotas: string[] = [];
    const andar = (d: string) => readdirSync(d).forEach((n) => { const p = path.join(d, n); if (statSync(p).isDirectory()) andar(p); else if (n === "route.ts") rotas.push(p); });
    andar(raiz);
    expect(rotas.length).toBeGreaterThanOrEqual(10);
    for (const r of rotas) {
      const fonte = readFileSync(r, "utf8");
      const handlers = (fonte.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) ?? []).length;
      expect((fonte.match(/try \{\n\s+exigirVideo\(\);/g) ?? []).length, r).toBe(handlers);
    }
  });
});
