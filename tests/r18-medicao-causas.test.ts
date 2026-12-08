// Rodada 18, Fase 1 (Prisma): a classificação da causa de cada defeito na medição do cumprimento
// (scripts/r18-medicao-causas.ts). Só a decisão (pura, sem rede): o que o motor viu vem dos arquivos da medição.
import { describe, expect, it } from "vitest";
import { causaDoDefeito, chaveDaEpoca, existiaNaEpoca, registroDoCiclo, type CicloDaEpoca, type DefeitoParaClassificar, type ItensDesde } from "../scripts/r18-medicao-causas";

/** O instante em que o motor escreveu a leitura "v2" (15h35 de 06/10, fuso -03). */
const V2 = "2026-10-06T15:35:00-03:00";
const TEXTO = "2026-10-06T14:00:00-03:00";

const itens: ItensDesde = {
  V1: { desde: "2026-10-05T21:09:00-03:00" },
  voz_ia: { desde: "2026-10-05T21:09:00-03:00" },
  H11: { desde: "2026-10-06T10:36:00-03:00" },
  K1: { desde: "2026-10-06T15:02:00-03:00" },
  texto_confuso: { desde: "2026-10-06T15:02:00-03:00" },
  K4: { desde: "2026-10-06T20:00:00-03:00" },
  "gancho-abre-pelo-nome": { desde: "2026-10-06T00:44:00-03:00" },
};

const defeito = (parte: Partial<DefeitoParaClassificar>): DefeitoParaClassificar => ({ natureza: "texto", instante: V2, confere: ["K1"], viu_por: ["K1"], era_aponta: [], ...parte });

const cirurgia = (gatilhos: string[], abertos: string[] = gatilhos): CicloDaEpoca => ({ avaliou: true, voltas: 0, cirurgia: { gatilhos, abertos, trocou: false } });

describe("existiaNaEpoca", () => {
  it("vale quando o item entrou antes do instante em que o post foi escrito", () => {
    expect(existiaNaEpoca("K1", V2, itens)).toBe(true);
    expect(existiaNaEpoca("K4", V2, itens)).toBe(false);
  });

  it("compara os instantes de verdade, com o fuso (15h02 em -03 já é depois de 14h00 em -03, e 18h02 em UTC é o mesmo instante)", () => {
    expect(existiaNaEpoca("K1", TEXTO, itens)).toBe(false);
    expect(existiaNaEpoca("K1", "2026-10-06T18:02:00Z", itens)).toBe(true);
  });

  it("item que o git não conhece não vale como existente", () => {
    expect(existiaNaEpoca("INVENTADO", V2, itens)).toBe(false);
  });
});

describe("chaveDaEpoca", () => {
  it("V1 e V5 abrem o portão voz_ia e K1 e K2 abrem o texto_confuso (as chaves que o registro da época usa)", () => {
    expect(chaveDaEpoca("V1")).toBe("voz_ia");
    expect(chaveDaEpoca("V5")).toBe("voz_ia");
    expect(chaveDaEpoca("K1")).toBe("texto_confuso");
    expect(chaveDaEpoca("K2")).toBe("texto_confuso");
    expect(chaveDaEpoca("H11")).toBe("H11");
  });
});

describe("causaDoDefeito", () => {
  it("defeito de arte é arte, mesmo que o motor tivesse item para o texto", () => {
    expect(causaDoDefeito(defeito({ natureza: "arte", confere: ["V1"] }), itens, null).causa).toBe("arte");
  });

  it("elogio sem regra é gosto sem regra", () => {
    expect(causaDoDefeito(defeito({ natureza: "elogio", confere: [], viu_por: [] }), itens, null).causa).toBe("gosto_sem_regra");
  });

  it("o item só nasceu depois do post: a regra não existia, mesmo que o avaliador de hoje já veja o defeito", () => {
    const r = causaDoDefeito(defeito({ instante: V2, confere: ["K4"], viu_por: ["K4"], era_aponta: ["texto_confuso"] }), itens, cirurgia(["texto_confuso"]));
    expect(r.causa).toBe("regra_nao_existia");
  });

  it("o item valia na hora do post e o avaliador de hoje não vê, nem a época apontou: o avaliador não viu", () => {
    const r = causaDoDefeito(defeito({ confere: ["K1"], viu_por: [] }), itens, null);
    expect(r.causa).toBe("avaliador_nao_viu");
  });

  it("valia, a época apontou o defeito, a cirurgia tentou e o gatilho seguiu aberto: o ciclo não consertou", () => {
    const r = causaDoDefeito(defeito({ confere: ["K1"], viu_por: ["K1"], era_aponta: ["texto_confuso"] }), itens, cirurgia(["texto_confuso", "H11"], ["texto_confuso", "H11"]));
    expect(r.causa).toBe("ciclo_nao_consertou");
    expect(r.porque).toMatch(/seguiu aberto/);
  });

  it("a cirurgia consertou o gatilho mas a troca foi barrada por outro: continua sendo o ciclo que não consertou o post que saiu", () => {
    const r = causaDoDefeito(defeito({ confere: ["V1", "voz_ia"], viu_por: ["V1"], era_aponta: ["voz_ia"] }), itens, cirurgia(["voz_ia", "H11"], ["H11"]));
    expect(r.causa).toBe("ciclo_nao_consertou");
    expect(r.porque).toMatch(/fechou/);
  });

  it("o registro da época vale mais que a leitura de hoje: viu e tentou na época, ciclo não consertou, mesmo que hoje o avaliador não veja", () => {
    const r = causaDoDefeito(defeito({ confere: ["H11"], viu_por: [], era_aponta: ["H11"] }), itens, cirurgia(["H11"]));
    expect(r.causa).toBe("ciclo_nao_consertou");
  });

  it("hoje vê, mas a época não tinha esse gatilho (nada o consertava): o portão deixou passar", () => {
    const r = causaDoDefeito(defeito({ confere: ["gancho-abre-pelo-nome"], viu_por: ["gancho-abre-pelo-nome"] }), itens, cirurgia(["voz_ia", "texto_confuso"]));
    expect(r.causa).toBe("portao_deixou");
  });

  it("sem registro da época, o que valia e hoje se vê vira portão que deixou (nunca se afirma ciclo sem evidência)", () => {
    const r = causaDoDefeito(defeito({ confere: ["H11"], viu_por: ["H11"] }), itens, null);
    expect(r.causa).toBe("portao_deixou");
  });

  it("a época apontou o defeito mas a cirurgia nem tentou esse gatilho: a época não consertou, o que vira portão que deixou se hoje se vê", () => {
    const r = causaDoDefeito(defeito({ confere: ["H11"], viu_por: ["H11"], era_aponta: ["H11"] }), itens, cirurgia(["voz_ia"]));
    expect(r.causa).toBe("portao_deixou");
  });
});

describe("registroDoCiclo", () => {
  it("sem registro nenhum da época, diz sem registro", () => {
    expect(registroDoCiclo(["texto_confuso"], null)).toBe("sem_registro");
  });

  it("o ciclo avaliou a peça e não abriu cirurgia (nenhum gatilho): sem gatilho", () => {
    expect(registroDoCiclo(["texto_confuso"], { avaliou: true, voltas: 0, cirurgia: null })).toBe("sem_gatilho");
  });

  it("o item era gatilho da cirurgia: viu e não consertou", () => {
    expect(registroDoCiclo(["texto_confuso"], cirurgia(["texto_confuso"]))).toBe("viu_e_nao_consertou");
  });

  it("a cirurgia tentou outros gatilhos, não este: o ciclo não viu", () => {
    expect(registroDoCiclo(["texto_confuso"], cirurgia(["voz_ia"]))).toBe("nao_viu");
  });
});
