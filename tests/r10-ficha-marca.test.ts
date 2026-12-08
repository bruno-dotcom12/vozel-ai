import { describe, expect, it } from "vitest";
import { aplicarEdicao, comFichaDoFounder } from "@/lib/client/ficha-marca";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";

const ctx = (empresa: string, ficha: Record<string, unknown> | undefined): ContextoConfirmado =>
  ({ versao: 1, empresa, revisao: 1, materiais: [], entendimento: { negocio: "x", segmento: "", publico: "", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia", ...(ficha ? { ficha } : {}) } }) as unknown as ContextoConfirmado;

describe("aplicarEdicao", () => {
  it("marca a edição, deixa o interruptor explícito e tira texto e lista vazios", () => {
    expect(aplicarEdicao({ posicionamento: "Velho", porte: "pequena empresa", concorrentes: ["X"] }, { posicionamento: " ", tom: "Calmo", nunca_faria: ["", " a "], cita_concorrente: undefined })).toEqual({
      porte: "pequena empresa", concorrentes: ["X"], tom: "Calmo", nunca_faria: ["a"], cita_concorrente: false, editada_pelo_founder: true,
    });
  });
});

describe("comFichaDoFounder: refazer o onboarding não apaga o que o founder editou", () => {
  it("mesma empresa com ficha editada: fica a do founder, o interruptor não liga sozinho", () => {
    const salvo = ctx("pedalbom.com.br", { tom: "Calmo", nunca_faria: ["Prometer prazo"], cita_concorrente: false, editada_pelo_founder: true });
    const novo = ctx("www.pedalbom.com.br", { tom: "Agressivo", nunca_faria: ["Outro"], cita_concorrente: true, porte: "média empresa" });
    const f = comFichaDoFounder(novo, salvo).entendimento.ficha!;
    expect(f).toMatchObject({ tom: "Calmo", nunca_faria: ["Prometer prazo"], cita_concorrente: false, porte: "média empresa" });
  });

  it("sem edição do founder ou outra empresa: vale a ficha nova", () => {
    const novo = ctx("pedalbom.com.br", { tom: "Agressivo" });
    expect(comFichaDoFounder(novo, ctx("pedalbom.com.br", { tom: "Calmo" })).entendimento.ficha).toEqual({ tom: "Agressivo" });
    expect(comFichaDoFounder(novo, ctx("outra.com.br", { tom: "Calmo", editada_pelo_founder: true })).entendimento.ficha).toEqual({ tom: "Agressivo" });
    expect(comFichaDoFounder(novo, null)).toBe(novo);
  });
});
