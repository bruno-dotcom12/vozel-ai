// Cache do catálogo vivo por nicho no revalidarProvas (abrir a pauta): guarda até 3 horas e monta de novo quando o
// radar do nicho muda (conferido a cada 2 minutos, no máximo).
import { describe, expect, it, vi } from "vitest";
import { CONFERIR_RADAR_MS, criarCacheDoCatalogo, VALIDADE_CATALOGO_MS } from "@/lib/radar/catalogo-cache";
import type { ReferenciaNicho } from "@/lib/radar/contrato";

function montar(versaoInicial: string | null = "v1") {
  let relogio = 1_000_000;
  let versao: string | null = versaoInicial;
  let n = 0;
  const montarCatalogo = vi.fn(async () => [{ padrao: { id: `montagem-${++n}` } }] as unknown as ReferenciaNicho[]);
  const conferir = vi.fn(async () => versao);
  const cache = criarCacheDoCatalogo({ montar: montarCatalogo, versao: conferir, agora: () => relogio });
  return {
    cache, montarCatalogo, conferir,
    passar: (ms: number) => { relogio += ms; },
    mudarRadar: (v: string | null) => { versao = v; },
  };
}
const id = (refs: ReferenciaNicho[]) => refs[0].padrao.id;

describe("cache do catálogo do radar por nicho", () => {
  it("a segunda abertura não monta de novo nem vai ao banco (dentro de 2 minutos)", async () => {
    const t = montar();
    expect(id(await t.cache.catalogo("healthtech"))).toBe("montagem-1");
    t.passar(60_000);
    expect(id(await t.cache.catalogo("healthtech"))).toBe("montagem-1");
    expect(t.montarCatalogo).toHaveBeenCalledTimes(1);
    expect(t.conferir).toHaveBeenCalledTimes(1);
  });

  it("radar do nicho mudou: monta de novo; não mudou: fica o guardado", async () => {
    const t = montar();
    await t.cache.catalogo("healthtech");
    t.passar(CONFERIR_RADAR_MS + 1);
    expect(id(await t.cache.catalogo("healthtech"))).toBe("montagem-1");
    t.mudarRadar("v2");
    t.passar(CONFERIR_RADAR_MS + 1);
    expect(id(await t.cache.catalogo("healthtech"))).toBe("montagem-2");
    expect(t.montarCatalogo).toHaveBeenCalledTimes(2);
  });

  it("cada nicho tem o seu; depois de 3 horas monta de novo mesmo sem mudança", async () => {
    const t = montar();
    await t.cache.catalogo("healthtech");
    expect(id(await t.cache.catalogo("saas-b2b"))).toBe("montagem-2");
    t.passar(VALIDADE_CATALOGO_MS + 1);
    expect(id(await t.cache.catalogo("healthtech"))).toBe("montagem-3");
  });

  it("sem como saber a versão (sem banco, erro), fica o guardado até a validade", async () => {
    const t = montar(null);
    await t.cache.catalogo("healthtech");
    t.passar(CONFERIR_RADAR_MS + 1);
    t.conferir.mockRejectedValueOnce(new Error("rede"));
    expect(id(await t.cache.catalogo("healthtech"))).toBe("montagem-1");
    expect(t.montarCatalogo).toHaveBeenCalledTimes(1);
  });

  it("montagem que falha não fica guardada; pedidos ao mesmo tempo montam uma vez só", async () => {
    const t = montar();
    t.montarCatalogo.mockRejectedValueOnce(new Error("banco"));
    await expect(t.cache.catalogo("healthtech")).rejects.toThrow("banco");
    await Promise.resolve();
    const [a, b] = await Promise.all([t.cache.catalogo("healthtech"), t.cache.catalogo("healthtech")]);
    expect(id(a)).toBe(id(b));
    expect(t.montarCatalogo).toHaveBeenCalledTimes(2);
  });
});
