import { describe, expect, it } from "vitest";
import type { ViralOrigem } from "@/lib/motor/contrato";
import type { CapaReceita } from "@/lib/radar/analise-contrato";
import { mede } from "@/lib/render/mede";
import type { PostGerado } from "@/lib/types";

// Rodada 13: com viral de origem, o portão mede a capa que vai ser desenhada (o plano do viral), não a de sempre.
const capa = (c: Partial<CapaReceita>): CapaReceita => ({ layout: "so-tipografia", posicao_texto: "centro", tamanho_texto: "enorme", caixa_alta: true, destaque: "cor", fundo: "escuro", elementos: [], palavras: 6, ...c });
const origem = (c: Partial<CapaReceita>): ViralOrigem => ({ id: "v", nicho: "fintech", emprestado: false, formato: "carrossel", capa: capa(c), numero: null, miniatura: null, publicado_em: null });
const palavras = (n: number) => Array.from({ length: n }, (_, i) => `palavra${i}`).join(" ");
const post = (titulo: string, c: Partial<CapaReceita> | null): PostGerado =>
  ({
    rede_principal: "instagram",
    gancho: titulo,
    slides: [
      { titulo, texto: "" },
      { titulo: "Meio", texto: "Texto do meio." },
      { titulo: "Fim", texto: "" },
    ],
    ...(c ? { viral_origem: origem(c) } : {}),
  }) as unknown as PostGerado;

describe("mede com viral de origem", () => {
  it("título curto na capa de tipografia cabe", () => {
    expect(mede(post("R$ 3.500 na mão ou R$ 220 no recibo", {}), "capa-gancho").filter((e) => e.slide === 0)).toEqual([]);
  });

  it("título que não cabe na capa do viral nem na letra mínima estoura", () => {
    const longo = Array.from({ length: 15 }, () => "inconstitucionalissimamente").join(" ");
    expect(mede(post(longo, { layout: "foto-metade", posicao_texto: "base", tamanho_texto: "medio" }), "capa-gancho")).toContainEqual(expect.objectContaining({ slide: 0, campo: "titulo", motivo: "estoura" }));
  });

  it("título que estoura a metade de baixo da capa de sempre cabe na capa só de texto do viral", () => {
    const titulo = Array.from({ length: 16 }, (_, i) => `desproporcionalmente${i}`).join(" ");
    expect(mede(post(titulo, null), "capa-gancho")).toContainEqual(expect.objectContaining({ slide: 0, motivo: "estoura" }));
    expect(mede(post(titulo, { caixa_alta: false }), "capa-gancho").filter((e) => e.slide === 0)).toEqual([]);
  });

  it("parede de texto continua parede de texto", () => {
    expect(mede(post(palavras(30), {}), "capa-gancho")).toContainEqual(expect.objectContaining({ slide: 0, campo: "titulo", motivo: "parede-de-texto" }));
  });

  it("print pelo viral: tweet longo demais é parede de texto; curto cabe", () => {
    const p = (texto: string) => ({ ...post("x", { layout: "print", fundo: "claro" }), template: "print-x", slides: [{ titulo: "", texto }] }) as unknown as PostGerado;
    expect(mede(p(palavras(34)), "print-x", { nome: "Marca" })).toContainEqual(expect.objectContaining({ slide: 0, campo: "texto", motivo: "parede-de-texto" }));
    expect(mede(p("Em 2005, um técnico me ensinou: ninguém lembra do conserto."), "print-x", { nome: "Marca" })).toEqual([]);
  });

  it("print pelo viral que não cabe nem na letra mínima estoura", () => {
    const enorme = Array.from({ length: 30 }, () => "anticonstitucionalissimamente-desproporcionalmente").join(" ");
    const p = { ...post("x", { layout: "print", fundo: "cor-viva" }), template: "print-x", slides: [{ titulo: "", texto: enorme }] } as unknown as PostGerado;
    expect(mede(p, "print-x", { nome: "Marca" })).toContainEqual(expect.objectContaining({ slide: 0, campo: "texto", motivo: "estoura" }));
  });
});
