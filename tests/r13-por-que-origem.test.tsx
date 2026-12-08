// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { origemDoPost, PorQueEste } from "@/components/estudio/PorQueEste";
import type { ViralOrigem } from "@/lib/motor/contrato";
import type { PostGerado } from "@/lib/types";

vi.mock("@/lib/radar/miniaturas", () => ({
  urlsDasMiniaturas: vi.fn(async (caminhos: string[]) => Object.fromEntries(caminhos.map((c) => [c, `https://assinado.exemplo/${c}?token=1`]))),
}));

// Rodada 13: "Por que este post" mostra direto o post real de que este nasceu: a miniatura e o número, nunca o @.
const viral: ViralOrigem = {
  id: "abc",
  nicho: "fintech",
  emprestado: false,
  formato: "carrossel",
  capa: { layout: "foto-cheia", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "cor", fundo: "foto", elementos: [], palavras: 7 },
  numero: "7x o normal do perfil",
  miniatura: "fintech/abc_123.webp",
  publicado_em: "2026-09-20",
};
const post = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "Gancho",
  slides: [{ titulo: "Gancho", texto: "" }],
  hashtags: [],
  legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
  padrao_inspirador: "",
  por_que: "",
  por_que_este: { frase: "O formato que mais salva no seu nicho, com o seu caso." },
} as unknown as PostGerado;

describe("origemDoPost", () => {
  it("peça antiga (sem viral de origem): null", () => {
    expect(origemDoPost(post)).toBeNull();
  });

  it("miniatura pela rota que assina o link, número em português simples", () => {
    const o = origemDoPost({ ...post, viral_origem: viral })!;
    expect(o.miniatura).toBe("/api/virais/miniatura?caminho=fintech%2Fabc_123.webp");
    expect(o.frase).toBe("Nasceu de um post real do seu nicho que teve 7x o normal do perfil.");
    expect(o.nota).toBeNull();
  });

  it("emprestado: diz que veio de um negócio parecido", () => {
    const o = origemDoPost({ ...post, viral_origem: { ...viral, emprestado: true } })!;
    expect(o.frase).toMatch(/negócio parecido/);
    expect(o.nota).toMatch(/Fintech/);
  });

  it("sem número e sem miniatura: só a frase", () => {
    const o = origemDoPost({ ...post, viral_origem: { ...viral, numero: null, miniatura: null } })!;
    expect(o.miniatura).toBeNull();
    expect(o.frase).toBe("Nasceu de um post real do seu nicho que foi muito salvo e compartilhado.");
  });
});

describe("PorQueEste com viral de origem", () => {
  it("mostra a miniatura e o número sem abrir nada, e nunca jargão nem @", () => {
    render(<PorQueEste post={{ ...post, viral_origem: viral }} nicho="fintech" />);
    const img = screen.getByRole("img", { name: /post real que inspirou este/i });
    expect(img.getAttribute("src")).toBe("/api/virais/miniatura?caminho=fintech%2Fabc_123.webp");
    expect(screen.getByText(/teve 7x o normal do perfil/)).toBeTruthy();
    const visivel = screen.getByRole("group", { name: "De onde veio este post" }).textContent ?? "";
    expect(visivel).not.toMatch(/viral|engajamento|hook|@/i);
  });
});

describe("rota da miniatura", () => {
  it("troca o caminho pelo link assinado; caminho inválido é recusado", async () => {
    const { GET } = await import("@/app/api/virais/miniatura/route");
    const ok = await GET(new Request("http://x/api/virais/miniatura?caminho=fintech%2Fabc_123.webp"));
    expect(ok.status).toBe(307);
    expect(ok.headers.get("location")).toBe("https://assinado.exemplo/fintech/abc_123.webp?token=1");
    const ruim = await GET(new Request("http://x/api/virais/miniatura?caminho=..%2Fsegredo"));
    expect(ruim.status).toBe(400);
  });
});
