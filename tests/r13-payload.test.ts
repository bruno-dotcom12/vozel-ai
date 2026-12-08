import { describe, expect, it } from "vitest";
import { doPayload, payloadSchema } from "@/lib/render/payload";

// Rodada 13: a arte desenhada por ?d= (post montado na hora, editado ou da conta) também segue o viral de origem.
const base = {
  post: { id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Gancho", slides: [{ titulo: "Gancho", texto: "" }] },
  brand: { nome: "Marca", paleta: { primaria: "#0B5C8A", secundaria: "#F2A900", destaque: "#F4F7F9", fundo: "#f7f6f2", texto: "#16130f" } },
};
const capa = { layout: "foto-cheia", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "cor", fundo: "foto", elementos: [], palavras: 6 };
const viral = { id: "v1", nicho: "fintech", emprestado: false, formato: "carrossel", capa, numero: "7x o normal do perfil", miniatura: "fintech/abc.webp", publicado_em: null };

describe("payload da arte com viral de origem", () => {
  it("leva o desenho da capa do viral até a arte", () => {
    const r = payloadSchema.safeParse({ ...base, post: { ...base.post, viral_origem: viral } });
    expect(r.success).toBe(true);
    expect(doPayload(r.data!).post.viral_origem?.capa).toEqual(capa);
  });

  it("viral de origem quebrado não derruba a arte: sai sem ele", () => {
    const r = payloadSchema.safeParse({ ...base, post: { ...base.post, viral_origem: { capa: { layout: "inventado" } } } });
    expect(r.success).toBe(true);
    expect(doPayload(r.data!).post.viral_origem).toBeUndefined();
  });
});
