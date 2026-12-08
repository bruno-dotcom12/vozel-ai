// Rodada 17, Frente C (Lente): "Sem rosto neste post" (Vitral grava pers.rosto_midia_id = null) chega ao pedido de imagem.
import { describe, expect, it } from "vitest";
import { postEditado } from "@/lib/client/artes";
import type { PostGerado } from "@/lib/types";

const post = { id: "p1", gancho: "g", slides: [{ titulo: "a", texto: "b" }], legendas: { instagram: "l", linkedin: "", x: "", facebook: "" }, rosto_midia_id: "00000000-0000-4000-8000-0000000000aa" } as unknown as PostGerado;

describe("postEditado repassa a escolha do rosto", () => {
  it("sem personalização, o post fica como veio (com o rosto do engine)", () => {
    expect(postEditado(post, undefined)).toBe(post);
    expect(postEditado(post, {})).toBe(post);
  });

  it("rosto_midia_id null na personalização: o pedido leva null, mesmo sem edição de texto", () => {
    expect(postEditado(post, { rosto_midia_id: null }).rosto_midia_id).toBeNull();
  });

  it("outro id na personalização vale mais que o do engine; a edição de texto continua valendo junto", () => {
    const outro = "00000000-0000-4000-8000-0000000000bb";
    const p = postEditado(post, { rosto_midia_id: outro, edicao: { gancho: "novo gancho" } });
    expect(p.rosto_midia_id).toBe(outro);
    expect(p.gancho).toBe("novo gancho");
  });
});
