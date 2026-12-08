import { describe, expect, it } from "vitest";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { fotoDeIAPodeIr } from "@/lib/rosto/uso";

// Foto do founder criada com IA (Rodada 10): só em opinião, tutorial e capa genérica. Caso, prova e bastidor contam
// um fato real: ali vale só foto real (docs/rodada-5-rosto-do-founder.md e o plano das fotos por IA).
describe("fotoDeIAPodeIr", () => {
  it("opinião, tutorial e capa sem tipo de pauta: pode", () => {
    expect(fotoDeIAPodeIr({ template: "capa-gancho", tipo_pauta: "opiniao" })).toBe(true);
    expect(fotoDeIAPodeIr({ template: "capa-gancho", tipo_pauta: "tutorial" })).toBe(true);
    expect(fotoDeIAPodeIr({ template: "citacao" })).toBe(true);
  });

  it("caso, prova e bastidor: nunca, pelo tipo de pauta, pelo modelo ou pelo formato", () => {
    for (const tipo_pauta of ["caso", "prova", "bastidor"]) expect(fotoDeIAPodeIr({ template: "capa-gancho", tipo_pauta }), tipo_pauta).toBe(false);
    expect(fotoDeIAPodeIr({ template: "bastidor" })).toBe(false);
    expect(fotoDeIAPodeIr({ template: "capa-gancho", formato_motor: "bastidor" })).toBe(false);
  });

  it("antes e depois nunca leva foto criada com IA (seria resultado inventado)", () => {
    expect(fotoDeIAPodeIr({ template: "antes-depois", tipo_pauta: "tutorial" })).toBe(false);
  });
});

describe("escolha da capa respeita a regra", () => {
  it("foto criada com IA não entra em caso nem prova; em opinião, entra quando é a que combina", async () => {
    const { escolherMidias } = await import("@/lib/midias/escolha");
    const ia: MidiaGuardada = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", origem: "gerada_ia", caminho: "midias/w/x.jpg", url_origem: null, largura: 800, altura: 1000, status: "analisada", erro: null,
      analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: null, foco: { x: 0.5, y: 0.5 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
      marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: new Date().toISOString(),
    };
    const sim = new Map([["p", new Map([[ia.id, 0.5]])]]);
    for (const tipo_pauta of ["caso", "prova"]) {
      expect(escolherMidias([{ id: "p", template: "capa-gancho", trilho: "founder", tipo_pauta }], [ia], sim).size, tipo_pauta).toBe(0);
    }
    expect(escolherMidias([{ id: "p", template: "capa-gancho", trilho: "founder", tipo_pauta: "opiniao" }], [ia], sim).get("p")?.id).toBe(ia.id);
  });
});
