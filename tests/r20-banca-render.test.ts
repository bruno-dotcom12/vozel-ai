import { describe, expect, it } from "vitest";
import { escaparBanca, obterPar, textoParticipante, type ParBanca } from "../scripts/r20-banca-render";
import type { PostGerado } from "@/lib/types";

describe("manifesto da banca R20", () => {
  it("persiste código e ordem por marca/post em reexecução", () => {
    const pares: ParBanca[] = [];
    const p = obterPar(pares, "marca", 0);
    expect(obterPar(JSON.parse(JSON.stringify(pares)), "marca", 0)).toEqual(p);
    expect(new Set(p.bracos)).toEqual(new Set(["A", "B"]));
    expect(p.codigo).toMatch(/^P-[A-F0-9]{8}$/);
  });
  it("não reaproveita o código de outro post", () => {
    const pares: ParBanca[] = [];
    expect(obterPar(pares, "marca", 0).codigo).not.toBe(obterPar(pares, "marca", 1).codigo);
  });
  it("só exporta texto permitido ao participante", () => {
    const post = { id: "privado", gancho: "Gancho", slides: [{ titulo: "Título", texto: "Texto", visual: "privado" }], legendas: { instagram: "Legenda" }, avaliacao: { portao: [{ regra: "fidelidade" }] }, fidelidade_publicacao: { estado: "bloqueado" }, modelo: "privado" } as unknown as PostGerado;
    const texto = textoParticipante(post);
    expect(texto.slides).toEqual([{ titulo: "Título", texto: "Texto" }]);
    expect(JSON.stringify(texto)).not.toMatch(/privado|bloqueado|fidelidade|portao|modelo/);
  });
  it("escapa texto HTML sem alterar o JSON", () => {
    expect(escaparBanca('<script>"&\'' )).toBe('&lt;script&gt;&quot;&amp;&#39;');
  });
});
