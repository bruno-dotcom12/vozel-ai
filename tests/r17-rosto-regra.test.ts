// Rodada 17, Frente C (Lente): a regra pura do rosto do founder na capa (src/lib/rosto/no-post.ts). Desenho em
// docs/rodada-17/desenho-rosto-no-post.md e decisões do Bruno em docs/rodada-17/decisoes-rosto-bruno.md.
import { describe, expect, it } from "vitest";
import { regraDoRosto, rostoNaCapaLigado, type PostParaRosto } from "@/lib/rosto/no-post";

const post = (p: Partial<PostParaRosto> = {}): PostParaRosto => ({ template: "capa-gancho", trilho: "founder", gancho: "Todo dono de empresa adia esta conversa", ...p });

describe("regraDoRosto: quando o rosto de quem conta entra na capa", () => {
  it("Automático, post do founder, carrossel de opinião, tutorial ou sem tipo: entra, com real ou IA", () => {
    for (const tipo_pauta of [undefined, "opiniao", "tutorial"]) {
      expect(regraDoRosto(post({ tipo_pauta }), "automatico", 0), String(tipo_pauta)).toEqual({ entra: true, soReal: false });
    }
  });

  it("sem a preferência na conta, vale o Automático", () => {
    expect(regraDoRosto(post(), undefined, 0).entra).toBe(true);
  });

  it("só o carrossel (capa-gancho) leva o rosto na capa: citação, dado, lista, checklist, print e bastidor ficam de fora", () => {
    for (const template of ["citacao", "dado-impacto", "lista", "checklist", "print-x", "bastidor", "antes-depois"]) {
      expect(regraDoRosto(post({ template }), "automatico", 0), template).toMatchObject({ entra: false, motivo: "template" });
    }
  });

  it("Automático: o post da empresa não leva; com `autor` (o founder fala em primeira pessoa), leva", () => {
    expect(regraDoRosto(post({ trilho: "empresa" }), "automatico", 0)).toMatchObject({ entra: false, motivo: "nao_e_o_founder" });
    expect(regraDoRosto(post({ trilho: "empresa", autor: { nome: "Bia" } }), "automatico", 0).entra).toBe(true);
    expect(regraDoRosto(post({ trilho: undefined }), "automatico", 0)).toMatchObject({ entra: false, motivo: "nao_e_o_founder" });
  });

  it("Eu: a pessoa pediu para aparecer, em todo carrossel e de qualquer trilho, sem o freio", () => {
    expect(regraDoRosto(post({ trilho: "empresa" }), "eu", 0).entra).toBe(true);
    expect(regraDoRosto(post(), "eu", 2).entra).toBe(true);
  });

  it("Pessoas genéricas e Só objetos: nunca o founder", () => {
    for (const pref of ["pessoas", "objetos"] as const) {
      expect(regraDoRosto(post(), pref, 0), pref).toMatchObject({ entra: false, motivo: "preferencia" });
    }
  });

  it("caso, prova e bastidor (tipo de pauta, formato ou template salvo): nenhum rosto novo", () => {
    for (const tipo_pauta of ["caso", "prova", "bastidor"]) {
      expect(regraDoRosto(post({ tipo_pauta }), "automatico", 0), tipo_pauta).toMatchObject({ entra: false, motivo: "prova" });
    }
    expect(regraDoRosto(post({ formato_motor: "bastidor" }), "eu", 0)).toMatchObject({ entra: false, motivo: "prova" });
    expect(regraDoRosto(post({ template_salvo: "bastidor" }), "eu", 0)).toMatchObject({ entra: false, motivo: "prova" });
    expect(regraDoRosto(post({ template_salvo: "antes-depois" }), "automatico", 0)).toMatchObject({ entra: false, motivo: "prova" });
  });

  it("gancho ou texto da capa de resultado, prova, cliente ou depoimento: entra só a foto real", () => {
    for (const gancho of ["O resultado do cliente depois de 30 dias", "Depoimento da Ana: mudou meu negócio", "Antes e depois da reforma do time", "A transformação que ninguém mostra"]) {
      expect(regraDoRosto(post({ gancho }), "automatico", 0), gancho).toEqual({ entra: true, soReal: true });
    }
    expect(regraDoRosto(post({ gancho: "Parece simples", slides: [{ titulo: "O resultado veio em 3 meses", texto: "" }] }), "automatico", 0).soReal).toBe(true);
  });

  it("saúde e conselho de classe seguem a regra de todos os nichos (decisão do Bruno, pergunta 4)", () => {
    expect(regraDoRosto(post({ gancho: "Seu paciente também cansa de esperar na recepção" }), "automatico", 0)).toEqual({ entra: true, soReal: false });
  });
});

describe("regraDoRosto: o freio de variedade (decisão do Bruno, pergunta 8)", () => {
  it("no Automático, a terceira capa de cada três do lote fica com a cena", () => {
    const entra = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => regraDoRosto(post(), "automatico", i).entra);
    expect(entra).toEqual([true, true, false, true, true, false, true, true, false]);
    expect(regraDoRosto(post(), "automatico", 2)).toMatchObject({ motivo: "freio" });
  });

  it("o freio vale só no Automático", () => {
    expect([0, 1, 2, 3, 4, 5].every((i) => regraDoRosto(post(), "eu", i).entra)).toBe(true);
  });

  it("o motivo mais forte aparece antes do freio (post de prova na 3ª posição é prova, não freio)", () => {
    expect(regraDoRosto(post({ tipo_pauta: "caso" }), "automatico", 2)).toMatchObject({ entra: false, motivo: "prova" });
  });
});

describe("rostoNaCapaLigado: a chave de ligar e desligar", () => {
  it("sem a variável vale o padrão ligado (decisão do Bruno, 07/10, depois da banca); ROSTO_NA_CAPA=0 desliga", () => {
    expect(rostoNaCapaLigado({})).toBe(true);
    expect(rostoNaCapaLigado({ ROSTO_NA_CAPA: "" })).toBe(true);
    expect(rostoNaCapaLigado({ ROSTO_NA_CAPA: "1" })).toBe(true);
    expect(rostoNaCapaLigado({ ROSTO_NA_CAPA: "0" })).toBe(false);
    expect(rostoNaCapaLigado({ ROSTO_NA_CAPA: " 0 " })).toBe(false);
  });
});
