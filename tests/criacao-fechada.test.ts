import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { MSG_CRIACAO_FECHADA } from "@/lib/criacao";
import { POST as analyzePOST } from "@/app/api/analyze/route";
import { POST as concorrentesPOST } from "@/app/api/concorrentes/route";
import { POST as imagemPOST } from "@/app/api/imagem/route";
import { POST as contextoPOST } from "@/app/api/contexto/route";
import { POST as materiaisPOST } from "@/app/api/materiais/route";

const pedir = (rota: string, body: object) =>
  new Request(`http://localhost/api/${rota}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("criação pausada", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "0"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("site novo é recusado antes de ler o site", async () => {
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    const r = await analyzePOST(pedir("analyze", { url: "empresa-qualquer.com.br" }));
    expect(r.status).toBe(503);
    expect((await r.json()).erro).toBe(MSG_CRIACAO_FECHADA);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("brand montado à mão com url de exemplo e domínio de outro site não passa", async () => {
    const brand = { ...DEMOS[0].brand, dominio: "empresa-qualquer.com.br" };
    const r = await analyzePOST(pedir("analyze", { brand }));
    expect(r.status).toBe(503);
  });

  it("exemplo pronto continua respondendo", async () => {
    const r = await analyzePOST(pedir("analyze", { brand: DEMOS[0].brand }));
    expect(r.status).toBe(200);
    expect((await r.json()).origem).toBe("demo");
  });

  it("rotas que gastam IA ou crédito ficam fechadas", async () => {
    for (const [rota, post] of [
      ["concorrentes", concorrentesPOST],
      ["imagem", imagemPOST],
      ["contexto", contextoPOST],
      ["materiais", materiaisPOST],
    ] as const) {
      const r = await post(pedir(rota, {}));
      expect(r.status, rota).toBe(503);
    }
  });
});
