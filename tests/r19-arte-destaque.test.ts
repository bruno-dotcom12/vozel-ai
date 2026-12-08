// Rodada 19, Onda 5 (Vitral, A3): o destaque (grifo) no que pesa. O Bruno na fintech: "grifaria algumas palavras e partes dos textos"; só 2 de 8
// tweets tinham grifo, e o trecho era a frase mais curta, não a que pesa. Princípio geral: o valor ou o número com a unidade, depois a virada da
// frase, depois a frase curta de antes; e toda lâmina longa (20 palavras ou mais) leva um grifo.
import { describe, expect, it } from "vitest";
import { DNA_FIO, plantaDoPost, type PostDaPlanta } from "@/lib/render/planta";
import { planoDoCarrossel, trechoParaGrifo, trechoQuePesa } from "@/lib/render/visual";

describe("trechoQuePesa: o que pesa numa lâmina", () => {
  it("o valor em reais, com a unidade", () => {
    expect(trechoQuePesa("Ele perdeu uns R$ 6 mil por erro de conferência no extrato.")).toBe("R$ 6 mil");
  });
  it("o número com a unidade (mil, %, palavra seguinte)", () => {
    expect(trechoQuePesa("Hoje são mais de 40 mil cobranças por mês, todas conferidas.")).toBe("40 mil");
    expect(trechoQuePesa("O atraso caiu de forma clara, para 4%, sem conversa difícil nenhuma.")).toBe("4%");
  });
  it("sem número, a virada: a parte depois da última vírgula ou dois-pontos, em 3 a 8 palavras", () => {
    const t = trechoQuePesa("Doido nada. Depois de horas no extrato, o olho cansado marca o nome errado como pago.");
    expect(t).toBeTruthy();
    expect(t!.split(/\s+/).length).toBeGreaterThanOrEqual(3);
    expect(t!.split(/\s+/).length).toBeLessThanOrEqual(8);
    expect(t).toMatch(/pago$/);
  });
  it("texto curto demais não ganha grifo", () => {
    expect(trechoQuePesa("Foi assim.")).toBeNull();
  });
});

describe("trechoParaGrifo (desenho clássico) prefere o número à frase mais curta", () => {
  it("'O dono não sabia' era o trecho; agora é o valor", () => {
    expect(trechoParaGrifo("O dono não sabia. Perdeu R$ 312 em dois dias de trabalho no fim do mês.")).toBe("R$ 312");
  });
  it("sem número nem virada, a frase curta de sempre", () => {
    expect(trechoParaGrifo("A cliente ficou olhando antes de decidir. Ela esperou em silêncio por muito tempo antes de responder.")).toBe("A cliente ficou olhando antes de decidir");
  });
});

describe("toda lâmina longa tem grifo (fio e carrossel)", () => {
  const marca = { nome: "Cobra Fácil", paleta: { primaria: "#0B3C49", secundaria: "#F2A541", destaque: "#F7F3EA", fundo: "#f7f6f2", texto: "#16130f" }, fontes: { titulo: "Bebas Neue", corpo: "Inter" }, arroba: "@c" };
  const longo = "Meu cunhado conferiu o extrato o dia inteiro e viu três clientes marcados como pagos que nunca pagaram, uns R$ 6 mil perdidos no mês";
  const curto = "Ele me disse que devia estar ficando doido.";
  const fio = { template: "print-x", fio: true, gancho: "g", rede_principal: "instagram", slides: [{ titulo: "", texto: curto }, { titulo: "", texto: longo }, { titulo: "", texto: curto }] } as unknown as PostDaPlanta;

  it("no fio, o tweet de 20 palavras ou mais ganha o grifo no valor; o curto fica sem", () => {
    const pl = plantaDoPost(fio, DNA_FIO, marca, { temFoto: () => true });
    // A planta junta o valor com espaço que não quebra (R$ 6 mil na mesma linha).
    expect(pl.laminas[1].texto.grifo?.trecho.replace(/\u00a0/g, " ")).toBe("R$ 6 mil");
    expect(pl.laminas[0].texto.grifo).toBeNull();
    expect(pl.laminas[2].texto.grifo).toBeNull();
  });

  it("no carrossel, a lâmina lisa de 20 palavras ou mais vira 'grifo' mesmo sem duas lisas seguidas", () => {
    const slides = [
      { titulo: "Um gancho", texto: "Foi assim." },
      { titulo: "O que aconteceu", texto: longo + "." },
      { titulo: "Fim", texto: "Me chama no direct." },
    ];
    const plano = planoDoCarrossel({ slides } as never);
    expect(plano[1].tipo).toBe("grifo");
  });
});
