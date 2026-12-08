// @vitest-environment jsdom
// Pôr uma foto numa lâmina sem imagem não cobre o texto: a lâmina é recomposta como o modelo com foto (laminaComFoto,
// da Forja), com a foto selecionada para o Recortar. Foto criada com IA em bastidor ou resultado: um aviso de uma linha, sem bloquear.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PainelFotos } from "@/components/editor/PaineisPost";
import type { Cena } from "@/lib/editor/cena";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { DEMOS } from "@/lib/engine/demo";
import type { PostGerado } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const analise = DEMOS[0];
const bastidor = { ...analise.posts[0], template: "bastidor", formato: "bastidor-founder" } as PostGerado;

describe("painel Fotos", () => {
  const criada = { id: "g1", origem: "gerada_ia", url: "https://x.supabase.co/g1.jpg", largura: 1024, altura: 1280, status: "analisada", erro: null, analise: null, marcacao: null, pessoas: "founder", usada_em: 0, criado_em: "2026-09-29T10:00:00.000Z" };
  function abrir(post: PostGerado) {
    vi.stubGlobal("fetch", vi.fn(async (e: string) => (String(e).startsWith("/api/conta/midias?") ? { ok: true, status: 200, json: async () => ({ midias: [criada] }) } : new Promise(() => {}))));
    const cena = cenaDoModelo(post, analise.brand, post.template, "feed", null);
    const api = { cena, lamina: 0, selecao: null, trocarCena: vi.fn(), acrescentar: vi.fn(), mudarSelecao: vi.fn(), mudarFundo: vi.fn(), trocarLamina: vi.fn(), fecharPainel: vi.fn(), abrirPainel: vi.fn(), recortar: vi.fn() };
    render(<PainelFotos api={api} analise={analise} post={post} pers={{}} conta />);
    return api;
  }

  it("Pôr na lâmina num bastidor recompõe com a faixa, liga o Recortar e avisa que a foto real passa mais verdade", async () => {
    const api = abrir(bastidor);
    const grade = await screen.findByRole("list", { name: "Suas fotos" });
    fireEvent.click(within(grade).getAllByRole("button", { name: /^Pôr na lâmina a foto/ })[0]);
    expect(api.acrescentar).not.toHaveBeenCalled();
    const nova = api.trocarCena.mock.calls[0][0] as Cena;
    const foto = nova.laminas[0].camadas.find((c) => c.tipo === "imagem" && !c.logo)!;
    expect(foto).toMatchObject({ y: 0, w: 1, src: "midia:g1" });
    // Nenhum texto fica por baixo da foto.
    for (const c of nova.laminas[0].camadas.filter((c) => c.tipo === "texto")) expect(c.y).toBeGreaterThanOrEqual(foto.y + foto.h - 0.001);
    expect(api.recortar).toHaveBeenCalledWith(foto.id);
    expect(screen.getByRole("status").textContent).toBe("Em bastidor, a foto real passa mais verdade.");
  });

  it("fora de bastidor e resultado, a foto criada com IA entra sem aviso", async () => {
    const outro = { ...analise.posts[0], template: "citacao", formato: "citacao" } as PostGerado;
    abrir(outro);
    const grade = await screen.findByRole("list", { name: "Suas fotos" });
    fireEvent.click(within(grade).getAllByRole("button", { name: /^Pôr na lâmina a foto/ })[0]);
    expect(screen.queryByText(/passa mais verdade/)).toBeNull();
  });

  it("numa lâmina que já tem foto, troca a foto dela (não empilha) e liga o Recortar", async () => {
    const outro = { ...analise.posts[0], template: "citacao", formato: "citacao" } as PostGerado;
    vi.stubGlobal("fetch", vi.fn(async (e: string) => (String(e).startsWith("/api/conta/midias?") ? { ok: true, status: 200, json: async () => ({ midias: [criada] }) } : new Promise(() => {}))));
    const base = cenaDoModelo({ ...outro, template: "capa-gancho" } as PostGerado, analise.brand, "capa-gancho", "feed", "midia:11111111-1111-4111-8111-111111111111");
    const l0 = base.laminas[0];
    const comFoto = l0.fundo.tipo === "imagem" || l0.camadas.some((c) => c.tipo === "imagem" && !c.logo);
    expect(comFoto).toBe(true);
    const api = { cena: base, lamina: 0, selecao: null, trocarCena: vi.fn(), acrescentar: vi.fn(), mudarSelecao: vi.fn(), mudarFundo: vi.fn(), trocarLamina: vi.fn(), fecharPainel: vi.fn(), abrirPainel: vi.fn(), recortar: vi.fn() };
    render(<PainelFotos api={api} analise={analise} post={outro} pers={{}} conta />);
    const grade = await screen.findByRole("list", { name: "Suas fotos" });
    fireEvent.click(within(grade).getByRole("button", { name: /^Trocar a foto da lâmina pela foto/ }));
    expect(api.acrescentar).not.toHaveBeenCalled();
    const nova = api.trocarCena.mock.calls[0][0] as Cena;
    const l = nova.laminas[0];
    const imagens = l.camadas.filter((c) => c.tipo === "imagem" && !c.logo);
    // O mesmo número de fotos de antes: a antiga saiu, a nova entrou no lugar dela.
    expect(imagens.length).toBe(l0.camadas.filter((c) => c.tipo === "imagem" && !c.logo).length);
    expect(JSON.stringify(l)).toContain("midia:g1");
    expect(JSON.stringify(l)).not.toContain("midia:11111111-1111-4111-8111-111111111111");
    expect(api.recortar).toHaveBeenCalled();
  });
});
