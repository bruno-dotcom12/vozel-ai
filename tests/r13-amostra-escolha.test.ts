import { describe, expect, it } from "vitest";
import { escolherVariado } from "../scripts/r13-amostra";

// A escolha das 20 peças da amostra r13: 3 roteiros, print se houver, 8 carrosséis (a mistura da r10) com capas
// variadas, no máximo 2 por founder.

const LAYOUTS = ["foto-cheia", "colagem", "so-tipografia", "print", "foto-metade", "objeto"];
function pauta(nicho: string, kit: boolean, formatos: string[]) {
  return formatos.map((formato, k) => ({
    item: { id: `${nicho}-${k}`, formato },
    nicho,
    kit,
    layout: formato === "roteiro" ? "roteiro" : LAYOUTS[(nicho.length + k) % LAYOUTS.length],
    temOrigem: true,
  }));
}
const todos = Array.from({ length: 12 }, (_, i) =>
  pauta(`founder${String.fromCharCode(97 + i)}`, i < 6, i === 3 ? ["carrossel", "print-tweet", "citacao", "carrossel", "roteiro", "roteiro"] : ["carrossel", "carrossel", "imagem-unica", "dado-impacto", "roteiro", "roteiro"]),
).flat();

describe("escolherVariado", () => {
  const r = escolherVariado(todos);
  const conta = (f: string) => r.filter((x) => x.item.formato === f).length;
  it("20 peças, no máximo 2 por founder", () => {
    expect(r).toHaveLength(20);
    const por = new Map<string, number>();
    for (const x of r) por.set(x.nicho, (por.get(x.nicho) ?? 0) + 1);
    expect(Math.max(...por.values())).toBeLessThanOrEqual(2);
  });
  it("3 roteiros e o print que houver", () => {
    expect(conta("roteiro")).toBe(3);
    expect(conta("print-tweet")).toBe(1);
  });
  it("8 carrosséis, como a mistura da r10", () => expect(conta("carrossel")).toBe(8));
  it("capas variadas: nenhum layout em mais da metade dos posts", () => {
    const posts = r.filter((x) => x.item.formato !== "roteiro");
    const porLayout = new Map<string, number>();
    for (const x of posts) porLayout.set(x.layout, (porLayout.get(x.layout) ?? 0) + 1);
    expect(Math.max(...porLayout.values())).toBeLessThanOrEqual(Math.ceil(posts.length / 2));
    expect(porLayout.size).toBeGreaterThanOrEqual(4);
  });
  it("metade com kit e metade sem", () => expect(r.filter((x) => x.kit).length).toBe(10));
});
