import { describe, expect, it } from "vitest";
import { linkDoContato, palavraSugerida, temItemSalvavel, textoDmPadrao } from "@/lib/material/dm";
import { lerTokenMaterial, tokenMaterial, urlDoMaterial } from "@/lib/material/token";
import type { PostGerado } from "@/lib/types";

// Rodada 11, Onda C: o material que vai por DM a quem comenta a palavra do post. Sem IA.
const post = (x: Partial<PostGerado>): PostGerado =>
  ({ id: "a1-p2", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "3 perguntas antes de assinar", slides: [], legendas: { instagram: "", linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "", por_que: "", ...x }) as PostGerado;

describe("contato com a origem do post", () => {
  it("site e agenda levam ?origem=post-<id>, sem perder o que a URL já tinha", () => {
    expect(linkDoContato({ tipo: "site", valor: "https://pedalbom.com.br/servicos" }, post({}))).toBe("https://pedalbom.com.br/servicos?origem=post-a1-p2");
    expect(linkDoContato({ tipo: "agenda", valor: "https://cal.com/jairo?tz=BRT" }, post({}))).toBe("https://cal.com/jairo?tz=BRT&origem=post-a1-p2");
    expect(linkDoContato({ tipo: "site", valor: "pedalbom.com.br" }, post({}))).toBe("https://pedalbom.com.br/?origem=post-a1-p2");
  });

  it("WhatsApp vira wa.me com a mensagem pronta que diz de qual post veio", () => {
    const l = linkDoContato({ tipo: "whatsapp", valor: "(19) 99876-5432" }, post({}));
    expect(l.startsWith("https://wa.me/5519998765432?text=")).toBe(true);
    expect(decodeURIComponent(l.split("text=")[1])).toBe("Oi! Vim pelo post: 3 perguntas antes de assinar");
  });

  it("contato inválido não vira link", () => {
    expect(() => linkDoContato({ tipo: "site", valor: "javascript:alert(1)" }, post({}))).toThrow();
    expect(() => linkDoContato({ tipo: "whatsapp", valor: "123" }, post({}))).toThrow();
  });
});

describe("token do link público do material", () => {
  it("assina a chave do arquivo e recusa token mexido ou de outro segredo", () => {
    const t = tokenMaterial("materiais/ws1/a1-p2.pdf", "segredo-1");
    expect(lerTokenMaterial(t, "segredo-1")).toBe("materiais/ws1/a1-p2.pdf");
    expect(lerTokenMaterial(t, "segredo-2")).toBeNull();
    expect(lerTokenMaterial(t.slice(0, -2) + "xx", "segredo-1")).toBeNull();
    expect(lerTokenMaterial("lixo", "segredo-1")).toBeNull();
  });

  it("só aceita chave da pasta de materiais", () => {
    expect(lerTokenMaterial(tokenMaterial("midias/ws1/foto.jpg", "s"), "s")).toBeNull();
  });

  it("urlDoMaterial é pura: a página pública /m/<token> no endereço do app", () => {
    expect(urlDoMaterial("abc.def", "https://vozel.ai")).toBe("https://vozel.ai/m/abc.def");
  });
});

describe("palavra e texto da DM", () => {
  it("o post com item salvável ganha a palavra pelo que entrega", () => {
    expect(palavraSugerida(post({ slides: [{ titulo: "x", texto: "" }, { titulo: "1. a", texto: "", visual: { tipo: "checklist", itens: ["a", "b"] } }, { titulo: "fim", texto: "" }] }))).toBe("CHECKLIST");
    expect(palavraSugerida(post({ slides: [{ titulo: "x", texto: "" }, { titulo: "Passo 1: ache", texto: "" }, { titulo: "fim", texto: "" }] }))).toBe("PASSOS");
    expect(palavraSugerida(post({ slides: [{ titulo: "x", texto: "" }, { titulo: "Pergunta 1: quanto?", texto: "" }, { titulo: "fim", texto: "" }] }))).toBe("PERGUNTAS");
    expect(palavraSugerida(post({ template: "checklist" }))).toBe("CHECKLIST");
  });

  it("só carrossel com item salvável recebe o bloco do material", () => {
    expect(temItemSalvavel(post({ slides: [{ titulo: "x", texto: "" }, { titulo: "1. a", texto: "" }, { titulo: "fim", texto: "" }] }))).toBe(true);
    expect(temItemSalvavel(post({ slides: [{ titulo: "x", texto: "" }, { titulo: "Era uma terça", texto: "" }, { titulo: "fim", texto: "" }] }))).toBe(false);
    expect(temItemSalvavel(post({ template: "print-x", formato: "print-tweet" }))).toBe(false);
  });

  it("texto padrão curto e simpático, sem promessa, sem travessão", () => {
    const t = textoDmPadrao(post({}));
    expect(t).toContain("3 perguntas antes de assinar");
    expect(t.length).toBeLessThanOrEqual(280);
    expect(t).not.toMatch(/—|garant|grátis|gratis|free|100%/i);
  });
});
