// @vitest-environment jsdom
// R22 telas: confirmar a cor da marca. Cor estimada (nem declarada pelo founder nem de um brand book) aparece como amostra
// com "É essa a cor da sua marca?", [Sim] e [Trocar]. Ao confirmar, a origem vira "confirmada". Enquanto não confirma, o
// motor usa a cor mas a marca carrega origem_cor "estimada" (o relatório e o vídeo sabem que é provisória).
import React, { useEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ResumoNegocio, useResumoNegocio } from "@/components/onboarding/ResumoNegocio";
import { contextoConfirmadoSchema, type Material } from "@/lib/contexto/contrato";
import { corEhProvisoria, origemDaCor } from "@/lib/contexto/cor";
import { aplicarContextoMarca } from "@/lib/contexto/revisao";
import { brandSemSite } from "@/lib/brand/sem-site";
import type { BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

const brand = recallo as BrandProfile;
const logo = (hex: string, origem: "declarada" | "estimada"): Material =>
  ({ id: "logo", nome: "Logo", origem: "logo", fatos: [], cores: [{ hex, origem, evidencia: "x" }], avisos: [] }) as Material;

let ultimo: ReturnType<typeof useResumoNegocio>;
function Tela({ materiais = [] }: { materiais?: Material[] }) {
  const controle = useResumoNegocio({ entrada: { brand, founder: {}, materiais }, revisao: 1, chaveEntrada: "k", pendente: false, ativo: false });
  useEffect(() => {
    ultimo = controle;
  });
  return <ResumoNegocio controle={controle} />;
}
const confirmado = () => {
  const c = ultimo.montar();
  if (typeof c === "string") throw new Error(c);
  return c;
};
afterEach(cleanup);

describe("origem da cor", () => {
  const paleta = { primaria: "#0055aa", secundaria: "#113355", destaque: "#bb7700" };

  it("sem nada declarado, a cor é estimada", () => {
    expect(origemDaCor({ paleta, materiais: [] })).toBe("estimada");
    expect(origemDaCor({ paleta, materiais: [logo("#0055aa", "estimada")] })).toBe("estimada");
  });
  it("a cor principal declarada num material (brand book) vale como declarada, em maiúscula ou minúscula", () => {
    expect(origemDaCor({ paleta, materiais: [logo("#0055AA", "declarada")] })).toBe("declarada");
    expect(origemDaCor({ paleta, materiais: [logo("#999999", "declarada")] })).toBe("estimada");
  });
  it("escolhida ou confirmada pelo founder vale como confirmada, mesmo havendo cor declarada", () => {
    expect(origemDaCor({ paleta, materiais: [], escolhida: true })).toBe("confirmada");
    expect(origemDaCor({ paleta, materiais: [], confirmou: true })).toBe("confirmada");
  });
  it("só a estimada é provisória", () => {
    expect(corEhProvisoria({ origem_cor: "estimada" })).toBe(true);
    expect(corEhProvisoria({ origem_cor: "confirmada" })).toBe(false);
    expect(corEhProvisoria({ origem_cor: "declarada" })).toBe(false);
    expect(corEhProvisoria({})).toBe(false);
  });
});

describe("contexto e marca", () => {
  const entendimento = { negocio: "Ensino de inglês", segmento: "Idiomas", publico: "Adultos", nicho: "edtech", evidencias: [], duvidas: [], fonte: "manual" };
  const marca = () => brandSemSite({ nome: "Teste", descricao: "Ensino de inglês" });
  const contexto = (extra: object) => contextoConfirmadoSchema.parse({ versao: 1, empresa: marca().dominio, revisao: 1, entendimento, materiais: [], ...extra });

  it("a origem viaja no contexto e chega à marca; a cor continua sendo usada", () => {
    const out = aplicarContextoMarca(marca(), contexto({ origem_cor: "estimada", paleta: { primaria: "#0055AA", secundaria: "#113355", destaque: "#BB7700" } }));
    expect(out.origem_cor).toBe("estimada");
    expect(out.paleta.primaria).toBe("#0055AA");
    expect(corEhProvisoria(out)).toBe(true);
  });
  it("sem origem, a marca segue como estava", () => {
    expect(aplicarContextoMarca(marca(), contexto({})).origem_cor).toBeUndefined();
  });
  it("recusa origem fora da lista", () => {
    expect(contextoConfirmadoSchema.safeParse({ versao: 1, empresa: "x.com", revisao: 1, entendimento, materiais: [], origem_cor: "talvez" }).success).toBe(false);
  });
});

describe("tela", () => {
  it("cor estimada: amostra, pergunta, [Sim] e [Trocar]; o contexto sai com origem estimada", () => {
    render(<Tela />);
    expect(screen.getByText("É essa a cor da sua marca?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sim" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Trocar" })).toBeTruthy();
    expect(screen.getByText(/provisória/i)).toBeTruthy();
    expect(confirmado().origem_cor).toBe("estimada");
  });

  it("[Sim] confirma: a pergunta some e a origem vira confirmada, sem mudar a cor", () => {
    render(<Tela />);
    const antes = confirmado().paleta;
    fireEvent.click(screen.getByRole("button", { name: "Sim" }));
    expect(screen.queryByText("É essa a cor da sua marca?")).toBeNull();
    expect(confirmado().origem_cor).toBe("confirmada");
    expect(confirmado().paleta).toEqual(antes);
    expect(screen.getByText(/confirmada por você/i)).toBeTruthy();
  });

  it("[Trocar] abre o seletor e o campo de cor; uma cor válida vira a principal e confirmada", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    fireEvent.change(screen.getByLabelText("Cor da marca em hexadecimal"), { target: { value: "0055aa" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar esta cor" }));
    const c = confirmado();
    expect(c.paleta?.primaria).toBe("#0055aa");
    expect(c.origem_cor).toBe("confirmada");
  });

  it("cor inválida: avisa e não muda nada", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    fireEvent.change(screen.getByLabelText("Cor da marca em hexadecimal"), { target: { value: "azul" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar esta cor" }));
    expect(screen.getByRole("alert").textContent).toMatch(/#0055AA/);
    expect(confirmado().origem_cor).toBe("estimada");
  });

  it("escolher uma cor da lista também confirma", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    const bolinha = screen.getAllByRole("button", { name: /^Secundária: #/ })[0];
    fireEvent.click(bolinha);
    expect(confirmado().origem_cor).toBe("confirmada");
  });

  it("cor declarada num brand book: sem pergunta e origem declarada", () => {
    render(<Tela materiais={[logo("#0055aa", "declarada")]} />);
    expect(screen.queryByText("É essa a cor da sua marca?")).toBeNull();
    expect(confirmado().origem_cor).toBe("declarada");
  });

  it("o texto não tem travessão, 'grátis' nem 'free'", () => {
    const { container } = render(<Tela />);
    expect(container.textContent ?? "").not.toMatch(/—|grátis|gratis|\bfree\b/i);
  });
});
