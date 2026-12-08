import { describe, expect, it } from "vitest";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import type { CamadaTexto } from "@/lib/editor/cena";
import { caixasDaCapa, caixasDoMeio, geometria } from "@/lib/render/caixas";
import type { BrandProfile, PostGerado } from "@/lib/types";

// Rodada 13, guardas no desenho (notas do Bruno na r10): rótulo que repete o número e rodapé longo na capa.
const g = geometria(1080, 1350);
const brand = {
  nome: "Conciliaí",
  dominio: "conciliai.com.br",
  url: "https://conciliai.com.br",
  logo: null,
  handles: { instagram: "@conciliai" },
  paleta: { primaria: "#1F4B3F", secundaria: "#F2B84B", destaque: "#F7F5EF", fundo: "#f7f6f2", texto: "#16130f", todas: [] },
  fontes: { titulo: "Inter", corpo: "Inter" },
} as unknown as BrandProfile;
const post = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "8 dias úteis para fechar o mês. Depois, 3.",
  slides: [
    { titulo: "R$ 3.500 na mão ou R$ 220 no recibo", texto: "Dona Marlene tem consultório de psicologia no Setor Bueno. O aparelho pingava na parede e ela já ia comprar um novo." },
    { titulo: "O mês fechava em 8 dias úteis", texto: "O Rogério virava madrugada na planilha.", visual: { tipo: "numero", destaque: "8 dias úteis", legenda: "para fechar o mês na planilha" } },
    { titulo: "Salve e mande", texto: "" },
  ],
  hashtags: [],
  legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
  padrao_inspirador: "",
  por_que: "",
} as unknown as PostGerado;

describe("rótulo repetido no slide de número", () => {
  it("o título que repete o número não vira a frase de entrada", () => {
    const cx = caixasDoMeio(g, post.slides[1].visual!, post.slides[1]) as Record<string, { texto: string }>;
    expect(cx.entrada.texto).toBe("");
    expect(cx.destaque.texto).toBe("8 dias úteis");
    expect(cx.forte.texto).toBe("para fechar o mês na planilha");
  });

  it("o editor também não desenha o rótulo repetido", () => {
    const cena = cenaDoModelo(post, brand, "capa-gancho", "feed");
    const textos = cena.laminas[1].camadas.filter((c): c is CamadaTexto => c.tipo === "texto").map((t) => t.texto);
    expect(textos.some((t) => /fechava em/.test(t))).toBe(false);
  });
});

describe("rodapé da capa", () => {
  it("história longa não vai para o texto pequeno da capa", () => {
    expect(caixasDaCapa(g, post, true).sub.texto).toBe("");
  });

  it("o editor também esconde o rodapé longo", () => {
    const cena = cenaDoModelo(post, brand, "capa-gancho", "feed");
    const textos = cena.laminas[0].camadas.filter((c): c is CamadaTexto => c.tipo === "texto").map((t) => t.texto);
    expect(textos.some((t) => /Marlene/.test(t))).toBe(false);
  });
});
