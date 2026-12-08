// @vitest-environment jsdom
// Fotos novas do founder criadas por IA (Rodada 5, telas): consentimento, estilos, acompanhar, aprovar e recusar,
// desligar; e no editor, as aprovadas com o selo e "Criar variação desta". Com os dados de exemplo (?rosto=exemplo).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FotosComIA } from "@/components/estudio/FotosComIA";
import { PainelFotos } from "@/components/editor/PaineisPost";
import { cenaDeExemplo } from "@/components/editor/cena-exemplo";
import { clienteRosto, reiniciarExemploRosto } from "@/lib/client/rosto";
import { DEMOS } from "@/lib/engine/demo";
import { ESTILOS_ROSTO, MAX_ESTILOS_POR_PEDIDO, estilosPara } from "@/lib/rosto/estilos";

beforeEach(() => {
  reiniciarExemploRosto();
  window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria&rosto=exemplo");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

/** O bloco começa recolhido na aba "Sobre você": um toque no título abre. */
async function abrirBloco() {
  const titulo = await screen.findByRole("button", { name: /^Crie fotos novas suas com IA/ });
  expect(titulo.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(titulo);
}

async function autorizar() {
  render(<FotosComIA />);
  await abrirBloco();
  const botao = (await screen.findByRole("button", { name: "Autorizar e continuar" })) as HTMLButtonElement;
  expect(botao.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(botao);
  await screen.findByText(/Autorizado em/);
}

describe("Crie fotos novas suas com IA", () => {
  it("o combinado mostra o que fazemos, o que nunca fazemos e como desligar, e só libera com o aceite", async () => {
    render(<FotosComIA />);
    await abrirBloco();
    expect(await screen.findByText("O que a gente nunca faz")).toBeTruthy();
    expect(screen.getByText(/Criar o rosto de outra pessoa/)).toBeTruthy();
    expect(screen.getByText(/Você pode desligar quando quiser/)).toBeTruthy();
    expect(screen.getByText("Dados de exemplo")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/grátis|—/i);
    expect((screen.getByRole("button", { name: "Autorizar e continuar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("o combinado oferece marcar a publicação como feita com IA, sem dizer que o Instagram exige (a regra da Meta é para vídeo e áudio realistas) nem prometer marca no arquivo", async () => {
    render(<FotosComIA />);
    await abrirBloco();
    const aviso = (await screen.findByText(/Você pode desligar quando quiser/)).textContent ?? "";
    expect(aviso.replace(/\s+/g, " ")).toContain("Se quiser, marque a publicação como feita com IA no Instagram.");
    expect(aviso).not.toMatch(/pede isso|obrig|arquivo baixado|já leva essa informação/);
  });

  it("escolhe 1 a 3 estilos pensando no post, cria, acompanha e aprova lado a lado com a original", async () => {
    const onAprovada = vi.fn();
    render(<FotosComIA onAprovada={onAprovada} />);
    await abrirBloco();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Autorizar e continuar" }));
    await screen.findByText(/Autorizado em/);
    const estilos = screen.getByRole("group", { name: "Estilos" });
    // Agrupados pelo tipo de post, cada estilo uma vez só.
    for (const t of ["Para opinião", "Para tutorial", "Para capa"]) expect(within(estilos).getByText(t)).toBeTruthy();
    for (const e of ESTILOS_ROSTO) expect(within(estilos).getAllByRole("button", { name: e.nome })).toHaveLength(1);
    const [a, b, c] = [estilosPara("opiniao")[0], estilosPara("opiniao")[1], estilosPara("capa")[0]];
    const d = estilosPara("tutorial").find((e) => ![a, b, c].includes(e))!;
    for (const e of [a, b, c]) fireEvent.click(within(estilos).getByRole("button", { name: e.nome }));
    expect(MAX_ESTILOS_POR_PEDIDO).toBe(3);
    expect((within(estilos).getByRole("button", { name: d.nome }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(estilos).getByRole("button", { name: c.nome }));
    fireEvent.click(screen.getByRole("button", { name: "Criar 2 fotos" }));
    expect(await screen.findByText(/Pedimos 2 fotos/)).toBeTruthy();
    const grade = screen.getByRole("list", { name: "Fotos criadas com IA" });
    expect(within(grade).getAllByRole("status").length).toBe(2);
    // Termina sozinho (no exemplo, alguns segundos) e as novas vão para "Para aprovar", ao lado da original.
    const paraAprovar = await screen.findByRole("list", { name: "Para aprovar" }, { timeout: 8000 });
    await waitFor(() => expect(within(paraAprovar).getAllByRole("listitem")).toHaveLength(3), { timeout: 8000 });
    expect(within(paraAprovar).getAllByAltText("Sua foto original")).toHaveLength(3);
    expect(within(paraAprovar).getAllByAltText(/^Foto criada com IA/)).toHaveLength(3);
    expect(within(paraAprovar).getAllByText("Criada com IA").length).toBe(3);
    fireEvent.click(within(paraAprovar).getAllByRole("button", { name: "Aprovar" })[0]);
    await waitFor(() => expect(within(grade).getAllByText("Aprovada")).toHaveLength(2));
    expect(onAprovada).toHaveBeenCalledTimes(1);
    fireEvent.click(within(paraAprovar).getAllByRole("button", { name: "Descartar" })[0]);
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Para aprovar" })).getAllByRole("listitem")).toHaveLength(1));
  }, 15000);

  it("desligar pede confirmação, apaga as não aprovadas e volta ao combinado", async () => {
    await autorizar();
    fireEvent.click(screen.getByRole("button", { name: "Desligar" }));
    expect(screen.getByText(/As aprovadas deixam de entrar nos posts/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/apagamos as fotos de referência/i);
    fireEvent.click(screen.getByRole("button", { name: "Sim, desligar" }));
    expect(await screen.findByRole("button", { name: "Autorizar e continuar" })).toBeTruthy();
  });

  it("sem o modo de exemplo e sem a rota no servidor, o bloco não aparece", async () => {
    window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    const { container } = render(<FotosComIA />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("no editor, painel Fotos", () => {
  it("as aprovadas aparecem com o selo e as fotos do founder têm Criar variação desta", async () => {
    const analise = DEMOS[0];
    const doFounder = {
      id: "m-real",
      origem: "upload",
      url: "https://exemplo.supabase.co/m.jpg",
      largura: 1600,
      altura: 2000,
      status: "analisada",
      erro: null,
      analise: null,
      marcacao: "founder",
      pessoas: "founder",
      usada_em: 0,
      criado_em: "2026-09-29T10:00:00.000Z",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => (String(entrada).startsWith("/api/conta/midias?") ? { ok: true, status: 200, json: async () => ({ midias: [doFounder] }) } : new Promise(() => {}))),
    );
    // Consentimento dado no exemplo, para a variação poder ser pedida.
    await clienteRosto().consentir();
    const api = { cena: cenaDeExemplo(), lamina: 0, selecao: null, trocarCena: vi.fn(), acrescentar: vi.fn(), mudarSelecao: vi.fn(), mudarFundo: vi.fn(), trocarLamina: vi.fn(), fecharPainel: vi.fn(), abrirPainel: vi.fn() };
    render(<PainelFotos api={api} analise={analise} post={analise.posts[0]} pers={{}} conta />);
    const grade = await screen.findByRole("list", { name: "Suas fotos" });
    expect(within(grade).getByText("Criada com IA")).toBeTruthy();
    // A criada de exemplo vai pela URL pública (não é mídia da conta).
    fireEvent.click(within(grade).getAllByRole("button", { name: /^Pôr na lâmina a foto/ })[0]);
    const posta = [...api.acrescentar.mock.calls.map((c) => c[0]), ...api.trocarCena.mock.calls.flatMap((c) => c[0].laminas[0].camadas)];
    expect(posta).toContainEqual(expect.objectContaining({ tipo: "imagem", src: "/exemplos/rosto/retrato-sorrindo.svg" }));
    // Só a foto real do founder oferece variação.
    const variar = within(grade).getAllByRole("button", { name: "Criar variação desta" });
    expect(variar).toHaveLength(1);
    fireEvent.click(variar[0]);
    expect(await screen.findByText(/Pedimos 2 variações desta foto/)).toBeTruthy();
  });
});

describe("estilos pelas fotos de referência (Rodada 10, banca 3 do Prisma; R18: a trava virou aviso)", () => {
  it("só fotos sorrindo: todos os estilos aparecem (nenhum escondido, mesmo que o servidor mande uma lista menor) e a linha diz o que mandar para melhorar", async () => {
    window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria");
    const estado = {
      consentimento: { dado: true, em: "2026-10-01T12:00:00Z", versao: "2026-09-29" }, preparo: null, referencias: 2,
      estilos_liberados: ["retrato-sorrindo", "rindo", "caminhando-rua"],
      falta_para_liberar: "Para fotos sérias e de perfil mais parecidas com você, mande 1 foto sua sem sorrir e 1 de lado.",
      limites: { por_hora: 8, por_mes: 40, usados_mes: 0 }, geradas: [],
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).endsWith("/api/conta/rosto") ? new Response(JSON.stringify(estado), { status: 200, headers: { "content-type": "application/json" } }) : new Response("{}", { status: 404 })));
    render(<FotosComIA />);
    await abrirBloco();
    const estilos = await screen.findByRole("group", { name: "Estilos" });
    expect(within(estilos).getByRole("button", { name: /Sorriso leve/ })).toBeTruthy();
    expect(within(estilos).getByRole("button", { name: /Rindo de verdade/ })).toBeTruthy();
    expect(within(estilos).getByRole("button", { name: /Sério, fundo liso/ })).toBeTruthy();
    expect(within(estilos).getByRole("button", { name: /Olhando a janela/ })).toBeTruthy();
    for (const t of ["Para opinião", "Para tutorial", "Para capa"]) expect(within(estilos).getByText(t)).toBeTruthy();
    expect(within(estilos).getAllByRole("button")).toHaveLength(ESTILOS_ROSTO.length);
    expect(screen.getByText("Para fotos sérias e de perfil mais parecidas com você, mande 1 foto sua sem sorrir e 1 de lado.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/—/);
  });
});
