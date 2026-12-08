// @vitest-environment jsdom
// Rodada 11 (Forja): créditos na foto do founder por IA. O custo é por foto ("as 2 fotos usam 4 créditos"); sem saldo
// para o pedido, o botão de criar vira o aviso com o contato. Com os dados de exemplo do rosto (?rosto=exemplo).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FotosComIA } from "@/components/estudio/FotosComIA";
import { reiniciarExemploRosto } from "@/lib/client/rosto";

const PRECOS = { pauta_nova: { nome: "Pauta nova", creditos: 10 }, capa_ia: { nome: "Capa por IA", creditos: 2 }, foto_founder_ia: { nome: "Foto sua por IA", creditos: 2 }, pesquisa_concorrentes: { nome: "Pesquisa de concorrentes", creditos: 4 }, ajuste_post: { nome: "Ajuste", creditos: 1 }, video: { nome: "Vídeo", creditos: 3 }, analise_site: { nome: "Análise", creditos: 1 } };
import { avisarCreditosMudaram as zerarCreditos } from "@/lib/client/creditos";
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS } from "@/lib/creditos/contrato";

function saldo(n: number) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    String(url).startsWith("/api/conta/creditos")
      ? new Response(JSON.stringify({ saldo: { saldo: n, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 0 }, precos: PRECOS, contato: CONTATO_CREDITOS, acao: { acao: "foto_founder_ia", creditos: 2, cabe: n >= 2 } }), { status: 200 })
      : new Response("{}", { status: 404 })));
}

beforeEach(() => {
  reiniciarExemploRosto();
  window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria&rosto=exemplo");
});
afterEach(() => {
  cleanup();
  // A busca do saldo é dividida pela tela (cache curto): cada teste começa do zero.
  zerarCreditos();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function abrirEAutorizar() {
  render(<FotosComIA />);
  fireEvent.click(await screen.findByRole("button", { name: /^Crie fotos novas suas com IA/ }));
  fireEvent.click(await screen.findByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Autorizar e continuar" }));
  await screen.findByText(/Autorizado em/);
  return screen.getByRole("group", { name: "Estilos" });
}

describe("custo das fotos com IA", () => {
  it("1 foto: 'usa 2 créditos'; 2 fotos: 'usam 4 créditos'", async () => {
    saldo(50);
    const estilos = await abrirEAutorizar();
    const chips = within(estilos).getAllByRole("button");
    fireEvent.click(chips[0]);
    expect(await screen.findByText("A foto usa 2 créditos.")).toBeTruthy();
    fireEvent.click(chips[1]);
    expect(await screen.findByText("As 2 fotos usam 4 créditos.")).toBeTruthy();
  });

  it("sem saldo para o pedido: o botão vira o aviso com o contato", async () => {
    saldo(3);
    const estilos = await abrirEAutorizar();
    const chips = within(estilos).getAllByRole("button");
    fireEvent.click(chips[0]);
    expect(await screen.findByRole("button", { name: "Criar foto" })).toBeTruthy();
    fireEvent.click(chips[1]);
    expect((await screen.findAllByText(new RegExp(MSG_SEM_CREDITOS))).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Criar 2 fotos/ })).toBeNull();
  });
});

describe("no editor, imagem ilustrativa (capa por IA)", () => {
  async function painel(n: number) {
    const { PainelFotos } = await import("@/components/editor/PaineisPost");
    const { cenaDeExemplo } = await import("@/components/editor/cena-exemplo");
    const { DEMOS } = await import("@/lib/engine/demo");
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).startsWith("/api/conta/creditos")
        ? new Response(JSON.stringify({ saldo: { saldo: n, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 0 }, precos: PRECOS, contato: CONTATO_CREDITOS, acao: { acao: "capa_ia", creditos: 2, cabe: n >= 2 } }), { status: 200 })
        : new Response(JSON.stringify({ midias: [] }), { status: 200 })));
    const api = { cena: cenaDeExemplo(), lamina: 0, selecao: null, trocarCena: vi.fn(), acrescentar: vi.fn(), mudarSelecao: vi.fn(), mudarFundo: vi.fn(), trocarLamina: vi.fn(), fecharPainel: vi.fn(), abrirPainel: vi.fn() };
    render(<PainelFotos api={api} analise={DEMOS[0]} post={DEMOS[0].posts[0]} pers={{}} conta />);
  }

  it("com saldo: o botão e o custo", async () => {
    await painel(10);
    expect(await screen.findByText(/usa 2 créditos/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /criar imagem ilustrativa/i })).toBeTruthy();
  });

  it("sem saldo: o botão vira o aviso com o contato", async () => {
    await painel(1);
    expect((await screen.findAllByText(new RegExp(MSG_SEM_CREDITOS))).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /criar imagem ilustrativa/i })).toBeNull();
  });
});

describe("no card do post, Criar imagem com IA", () => {
  async function card(n: number) {
    const { PostCard } = await import("@/components/estudio/PostCard");
    const { DEMOS } = await import("@/lib/engine/demo");
    const analise = DEMOS[0];
    const post = analise.posts[0];
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).startsWith("/api/conta/creditos")
        ? new Response(JSON.stringify({ saldo: { saldo: n, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 0 }, precos: PRECOS, contato: CONTATO_CREDITOS }), { status: 200 })
        : new Promise(() => {})));
    render(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));
  }

  it("com saldo: o custo junto do botão", async () => {
    await card(10);
    expect(await screen.findByText(/usa 2 créditos/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /imagem com IA|Gerar outra imagem/ })).toBeTruthy();
  });

  it("sem saldo: o botão vira o aviso com o contato", async () => {
    await card(1);
    expect((await screen.findAllByText(new RegExp(MSG_SEM_CREDITOS))).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /imagem com IA|Gerar outra imagem/ })).toBeNull();
  });
});
