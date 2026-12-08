// Rodada 19, Onda 5 (Vitral, A2): a cor da capa e do fecho. Serviços locais no B1: o fecho saiu em amarelo-âmbar inteiro e o Bruno disse que
// "amarelo e vermelho passam desconfiança" e que descaracterizou a paleta. A secundária só vira capa (fundo inteiro) quando a paleta é da marca
// (site ou feed, não a sugerida do nicho) e não é um quente saturado; e a lista de capas não repete mais a secundária.
import React, { type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { gerarIdentidade, quenteSaturado } from "@/lib/render/identidade";
import { Arte, type ArteProps } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import type { BrandProfile, PostGerado } from "@/lib/types";

describe("quenteSaturado: amarelo, laranja e vermelho vivos", () => {
  it.each(["#F2A900", "#F2B84B", "#FB923C", "#D9822B", "#C9A227", "#E63946"])("%s é quente e saturado", (hex) => expect(quenteSaturado(hex)).toBe(true));
  it.each(["#0B5C8A", "#1F6F78", "#2F6F5E", "#16A085", "#F4EDE4", "#16130F", "#8A8F98"])("%s não é", (hex) => expect(quenteSaturado(hex)).toBe(false));
});

const marca = (nome: string, paleta: { primaria: string; secundaria: string }, todas?: unknown[]) => ({ nome, dominio: `${nome}.com.br`, paleta: { ...paleta, destaque: "#f4f7f9", ...(todas ? { todas } : {}) } });
const capas = (paleta: { primaria: string; secundaria: string }, todas?: unknown[], n = 80) =>
  Array.from({ length: n }, (_, k) => gerarIdentidade(marca(`marca-${k}`, paleta, todas) as never, "servicos-locais").capa);

describe("gerarIdentidade: a secundária só vira capa quando é da marca e não é quente saturada", () => {
  it("paleta sugerida do nicho (todas vazia) com secundária âmbar: nunca capa 'secundaria'", () => {
    expect(capas({ primaria: "#0b5c8a", secundaria: "#f2a900" }, []).filter((c) => c === "secundaria")).toEqual([]);
  });
  it("paleta do site (todas com cores) mas a secundária é um quente saturado: também não", () => {
    expect(capas({ primaria: "#0b5c8a", secundaria: "#f2a900" }, [{ hex: "#0b5c8a", peso: 1 }]).filter((c) => c === "secundaria")).toEqual([]);
  });
  it("paleta do site com secundária que não é quente (turquesa): continua podendo ser capa", () => {
    expect(capas({ primaria: "#7a1f3d", secundaria: "#2ec4b6" }, [{ hex: "#7a1f3d", peso: 1 }]).filter((c) => c === "secundaria").length).toBeGreaterThan(0);
  });
  it("sem a informação de onde veio a paleta (marca sem o campo), vale como antes", () => {
    expect(capas({ primaria: "#7a1f3d", secundaria: "#2ec4b6" }).filter((c) => c === "secundaria").length).toBeGreaterThan(0);
  });
});

// ---- o desenho: identidade já gravada com capa 'secundaria' (a das marcas que já têm identidade) também não pinta o fundo de âmbar
type El = ReactElement<Record<string, unknown>>;
function nativos(no: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(no)) no.forEach((n) => nativos(n, out));
  else if (React.isValidElement(no)) {
    const el = no as El;
    if (typeof el.type === "function") nativos((el.type as (p: unknown) => ReactNode)(el.props), out);
    else {
      out.push(el);
      nativos(el.props.children as ReactNode, out);
    }
  }
  return out;
}
const fundos = (p: ArteProps) => nativos(<Arte {...p} />).map((e) => String(((e.props.style ?? {}) as React.CSSProperties).background ?? "").toLowerCase());

const paleta = { primaria: "#0b5c8a", secundaria: "#f2a900", destaque: "#f4f7f9", fundo: "#f7f6f2", texto: "#16130f", todas: [] };
const brandBase = { nome: "Clima Certo", dominio: "climacerto.com.br", url: "https://climacerto.com.br", logo: null, handles: { instagram: "@climacerto" }, paleta, fontes: { titulo: "Inter", corpo: "Inter", encontradas: [], sugeridas: true } };
const identidade = { ...gerarIdentidade({ ...brandBase, paleta } as never, "servicos-locais"), capa: "secundaria" as const, base: "claro" as const };
const brand = { ...brandBase, identidade } as unknown as BrandProfile;
const post = {
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Peça cara?", hashtags: [], padrao_inspirador: "", por_que: "", legendas: {},
  slides: [
    { titulo: "O ar parou e falaram em peça cara", texto: "Foi assim." },
    { titulo: "O dreno estava entupido", texto: "Vinte minutos e a conta fechou." },
    { titulo: "Peça ao técnico que mostre o defeito antes de trocar", texto: "Me chama no direct para a gente ver o seu caso." },
  ],
} as unknown as PostGerado;
const fim = (): ArteProps => {
  const { w, h } = TAMANHOS.feed;
  return { post, template: "capa-gancho", slide: 2, brand, tema: temaDaMarca(brand), w, h, logo: null, foto: null };
};

describe("o fecho com a identidade gravada em 'secundaria'", () => {
  it("não pinta o fundo inteiro no âmbar da secundária: usa a cor primária da marca", () => {
    const f = fundos(fim());
    expect(f.some((b) => b.includes("#f2a900") && !b.includes("gradient")), "algum fundo cheio no âmbar").toBe(false);
    expect(f.some((b) => b.includes("#0b5c8a")), "o fundo é a primária da marca").toBe(true);
  });
});
