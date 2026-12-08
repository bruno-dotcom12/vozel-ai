// R20 (auditoria 08/10, frente B2): o "Veio de" mostra o viral de que o post nasceu (R13), em vez de cair em "padrão que
// funciona no seu nicho". Sem o @ do perfil nem link (decisão do Bruno na R13): o nicho e o múltiplo sobre o normal.
import { describe, expect, it } from "vitest";
import { origensDosPosts, veioDe, type InfoOrigens, type OrigensRepository } from "@/lib/origens";
import { comViral, origemDoViral } from "@/lib/origens/viral";

const vazio: InfoOrigens = { memoria: new Map(), midias: new Map() };
const viral = { id: "180", nicho: "cafeteria", emprestado: false, numero: "7x o normal do perfil" };
const MEM = "00000000-0000-4000-8000-0000000000a1";

describe("origem do viral", () => {
  it("o rótulo diz de onde veio e o múltiplo, nunca o @", () => {
    expect(origemDoViral(viral)).toEqual({ tipo: "viral", rotulo: "um viral do seu nicho (7x o normal do perfil)" });
    expect(origemDoViral({ ...viral, emprestado: true })!.rotulo).toBe("um viral de nicho vizinho (7x o normal do perfil)");
    expect(origemDoViral({ ...viral, so_forma: true })!.rotulo).toBe("a forma de um viral (7x o normal do perfil)");
    expect(origemDoViral({ ...viral, numero: null })!.rotulo).toBe("um viral do seu nicho");
    expect(origemDoViral(null)).toBeNull();
    expect(JSON.stringify(origemDoViral({ ...viral, perfil: "@alguem" } as never))).not.toMatch(/@/);
  });

  it("toma o lugar do padrão do nicho", () => {
    expect(veioDe({ id: "p", origem_tema: "nicho" }, vazio).map((v) => v.tipo)).toEqual(["nicho"]);
    expect(veioDe({ id: "p", origem_tema: "nicho", viral_origem: viral }, vazio)).toEqual([{ tipo: "viral", rotulo: "um viral do seu nicho (7x o normal do perfil)" }]);
  });

  it("soma ao tema que não é do nicho e à memória, e aparece entre as 3 primeiras", () => {
    expect(veioDe({ id: "p", origem_tema: "site", viral_origem: viral }, vazio).map((v) => v.tipo)).toEqual(["site", "viral"]);
    const memoria = new Map(["a1", "a2", "a3"].map((k, i) => [`${MEM.slice(0, -2)}${k}`, { fonte: (["entrevista", "fala", "site"] as const)[i], criado_em: "2026-10-01T12:00:00Z" }]));
    const lista = veioDe({ id: "p", memoria_usada: [...memoria.keys()], midia_id: "m1", viral_origem: viral }, { memoria, midias: new Map() });
    expect(lista.slice(0, 3).map((v) => v.tipo)).toEqual(["entrevista", "fala", "viral"]);
    expect(lista.length).toBeLessThanOrEqual(4);
  });

  it("posts salvos antes (veio_de sem o viral) ganham o viral na tela", () => {
    expect(comViral([{ tipo: "nicho", rotulo: "padrão que funciona no seu nicho" }], { viral_origem: viral })).toEqual([origemDoViral(viral)]);
    expect(comViral(null, { viral_origem: viral })).toEqual([origemDoViral(viral)]);
    expect(comViral(null, {})).toBeNull();
    const ja = [origemDoViral(viral)!, { tipo: "site" as const, rotulo: "seu site" }];
    expect(comViral(ja, { viral_origem: viral })).toEqual(ja);
  });

  it("a rota dos posts antigos devolve o viral", async () => {
    const repo: OrigensRepository = { memoria: async () => new Map(), midias: async () => new Map() };
    const scope = { userId: "00000000-0000-4000-8000-000000000001", workspaceId: "00000000-0000-4000-8000-000000000002", accessToken: "t" } as never;
    const r = await origensDosPosts(scope, [{ id: "p", origem_tema: "nicho", viral_origem: { numero: "12x o normal do perfil" } }], repo);
    expect(r.p).toEqual([{ tipo: "viral", rotulo: "um viral do seu nicho (12x o normal do perfil)" }]);
  });
});
