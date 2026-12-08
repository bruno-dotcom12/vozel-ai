// Base de conhecimento (Rodada 9): esquema dos dois arquivos, ids de nicho batendo com o motor, evitar_em válido e
// nenhum travessão.
import { describe, expect, it } from "vitest";
import canoneJson from "../data/conhecimento/canone.json";
import nichosJson from "../data/conhecimento/nichos.json";
import { canone, canoneSchema, idsDoCanone, mapaDoNicho, mapaDosNichos, nichosSchema, principioPorId, principioValido } from "@/lib/conhecimento";
import { IDS_NICHO } from "@/lib/types";


describe("base de conhecimento", () => {
  it("os dois arquivos passam no esquema, sem id repetido", () => {
    expect(canoneSchema.safeParse(canoneJson).success).toBe(true);
    expect(nichosSchema.safeParse(nichosJson).success).toBe(true);
    expect(canone()).toHaveLength(79);
    expect(mapaDosNichos()).toHaveLength(45);
    expect(new Set(idsDoCanone()).size).toBe(79);
  });

  it("os nichos do mapa e os do motor são os mesmos (45 = 45; os 10 que faltavam entraram na Rodada 9)", () => {
    const doMapa = mapaDosNichos().map((n) => n.nicho).sort();
    expect(doMapa).toEqual([...IDS_NICHO].sort());
    expect(IDS_NICHO).toHaveLength(45);
  });

  it("todo id de evitar_em é um nicho do mapa", () => {
    const nichos = new Set(mapaDosNichos().map((n) => n.nicho));
    for (const p of canone()) for (const n of p.etiquetas.evitar_em) expect(nichos.has(n), `${p.id}: ${n}`).toBe(true);
  });

  it("nenhum texto tem travessão", () => {
    expect(JSON.stringify(canoneJson)).not.toMatch(/[—–]/);
    expect(JSON.stringify(nichosJson)).not.toMatch(/[—–]/);
  });

  it("busca por id e por nicho; principio_aplicado fora do cânone ou do pedido vira null", () => {
    const id = idsDoCanone()[0];
    expect(principioPorId(id)?.id).toBe(id);
    expect(principioPorId("nao-existe")).toBeNull();
    expect(mapaDoNicho("odontologia")?.regras_e_riscos.proibido.length).toBeGreaterThan(0);
    expect(principioValido(id)).toBe(id);
    expect(principioValido(id, [id])).toBe(id);
    expect(principioValido(id, ["outro"])).toBeNull();
    expect(principioValido("inventado")).toBeNull();
    expect(principioValido(42)).toBeNull();
  });
});
