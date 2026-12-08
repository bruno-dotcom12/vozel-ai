// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ViralDeOrigem, viralDaNota } from "@/app/admin/notas/VerPost";
import type { ItemNota } from "@/lib/qualidade/notas";

// Rodada 13: em /admin/notas, a peça aparece com o post real que a originou, para o Bruno julgar a adaptação.
const capa = { layout: "numero-gigante", posicao_texto: "centro", tamanho_texto: "enorme", caixa_alta: true, destaque: "cor", fundo: "escuro", elementos: ["seta"], palavras: 5 };
const item = {
  id: "r13-abc",
  tipo: "post",
  nicho: "fintech",
  marca: "Cobra Fácil",
  rede: "instagram",
  formato: "carrossel",
  post: { gancho: "R$ 11 mil parados", slides: [], legenda: "", hashtags: [] },
  arte: {
    origem: "ia",
    post: { id: "p", template: "capa-gancho", viral_origem: { id: "v1", nicho: "fintech", emprestado: true, formato: "carrossel", capa, numero: "7x o normal do perfil", miniatura: "fintech/v1.webp", publicado_em: null } },
    brand: {},
  },
  viral_receita: {
    texto_gancho: "Quanto custa um cliente que paga atrasado?",
    mecanismo: "Pergunta que o dono não sabe responder, e a conta.",
    laminas: [
      { funcao: "abre a ferida", texto: "a pergunta", ponte: "promete a conta" },
      { funcao: "mostra a conta", texto: "o número", ponte: "" },
    ],
  },
} as unknown as ItemNota;

describe("viral de origem nas notas", () => {
  it("item sem viral de origem (peças antigas): nada aparece", () => {
    const antigo = { ...item, arte: { ...item.arte!, post: { id: "p", template: "capa-gancho" } }, viral_receita: undefined } as unknown as ItemNota;
    expect(viralDaNota(antigo)).toBeNull();
    const { container } = render(<ViralDeOrigem item={antigo} />);
    expect(container.textContent).toBe("");
  });

  it("mostra miniatura, número, gancho, mecanismo, capa e lâminas da receita", () => {
    render(<ViralDeOrigem item={item} />);
    expect(screen.getByRole("img").getAttribute("src")).toBe("/api/virais/miniatura?caminho=fintech%2Fv1.webp");
    expect(screen.getByText(/7x o normal do perfil/)).toBeTruthy();
    expect(screen.getByText(/emprestado/i)).toBeTruthy();
    expect(screen.getByText("Quanto custa um cliente que paga atrasado?")).toBeTruthy();
    expect(screen.getByText(/Pergunta que o dono não sabe responder/)).toBeTruthy();
    expect(screen.getByText(/número gigante/i)).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
