// @vitest-environment jsdom
// Rodada 18 (Vitral, pedido do Maestro; decisão do Bruno de 07/10, "trava B"): a trava dos estilos sérios e de perfil virou
// aviso de idade. A tela mostra TODOS os estilos; ao escolher um que pede foto séria ou de perfil que ainda não há, mostra o
// aviso (texto pronto do servidor, em `avisos_de_estilo`) embaixo dos chips; na foto criada que espera a aprovação, mostra o
// aviso (`Gerada.aviso`) junto ao botão Aprovar; o erro de uma foto aparece como frase (`erro_texto`), nunca como código. O
// servidor é de mentira; nenhuma foto é criada de verdade e nenhuma IA é chamada.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FotosComIA } from "@/components/estudio/FotosComIA";
import { reiniciarExemploRosto } from "@/lib/client/rosto";
import { ESTILOS_ROSTO, textoDoErroDaFoto, type EstadoRosto, type Gerada } from "@/lib/rosto/estilos";

// Frases neutras, sem gênero, as mesmas do servidor (commit b60c3ded da Lente). O servidor manda o texto pronto; a tela só mostra.
const AVISO_SERIA = "Pode parecer que você tem mais idade, porque você ainda não mandou uma foto sua séria. Você aprova ou recusa cada foto.";
const AVISO_PERFIL = "Pode parecer que você tem mais idade, porque você ainda não mandou uma foto sua de perfil. Você aprova ou recusa cada foto.";
const AVISO_FOTO = "Pode parecer que você tem mais idade. Confira antes de aprovar.";
const ERRO_IDADE = "A foto saiu com mais idade do que a sua, mesmo depois de tentar de novo. Seus créditos voltaram. Tente de novo ou mande uma foto sua séria.";
const ERRO_PARECIDA = "A foto não ficou parecida com você, mesmo depois de tentar de novo. Seus créditos voltaram. Tente outro estilo.";
const FALTA = "Para fotos sérias e de perfil mais parecidas com você, mande 1 foto sua sem sorrir e 1 de lado.";

const gerada = (id: string, extra: Partial<Gerada> = {}): Gerada => ({
  id, url: `https://exemplo.test/${id}.jpg`, referencia_url: null, estilo: "fundo-liso-serio", estado: "pendente", erro: null, base_midia_id: null, largura: 1024, altura: 1280, criado_em: "2026-10-07T12:00:00Z", ...extra,
});
const estadoBase = (extra: Partial<EstadoRosto> = {}): EstadoRosto => ({
  consentimento: { dado: true, em: "2026-10-01T12:00:00Z", versao: "2026-09-29" },
  preparo: null,
  referencias: 2,
  estilos_liberados: ESTILOS_ROSTO.map((e) => e.id),
  avisos_de_estilo: { "fundo-liso-serio": AVISO_SERIA, "bracos-cruzados-rua": AVISO_SERIA, "perfil-janela": AVISO_PERFIL },
  falta_para_liberar: FALTA,
  limites: { por_hora: 8, por_mes: 40, usados_mes: 0 },
  geradas: [],
  ...extra,
});

let pedidos: { estilos?: string[] }[] = [];
function servidor(estado: EstadoRosto) {
  pedidos = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/api/conta/rosto") && (init?.method ?? "GET") === "GET") return new Response(JSON.stringify(estado), { status: 200, headers: { "content-type": "application/json" } });
      if (u.endsWith("/api/conta/rosto/gerar")) {
        pedidos.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ geradas: [] }), { status: 202, headers: { "content-type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    }),
  );
}
async function abrir() {
  render(<FotosComIA />);
  fireEvent.click(await screen.findByRole("button", { name: /^Crie fotos novas suas com IA/ }));
  return screen.findByRole("group", { name: "Estilos" });
}
const chip = (estilos: HTMLElement, nome: RegExp) => within(estilos).getByRole("button", { name: nome });

beforeEach(() => {
  reiniciarExemploRosto();
  window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("os estilos sérios e de perfil não são mais escondidos", () => {
  it("o servidor manda todos: todos os chips aparecem, nos três grupos", async () => {
    servidor(estadoBase());
    const estilos = await abrir();
    expect(within(estilos).getAllByRole("button")).toHaveLength(ESTILOS_ROSTO.length);
    for (const nome of [/Sério, fundo liso/, /Olhando a janela/, /Na rua/, /Sorriso leve/]) expect(chip(estilos, nome)).toBeTruthy();
    for (const t of ["Para opinião", "Para tutorial", "Para capa"]) expect(within(estilos).getByText(t)).toBeTruthy();
  });

  it("servidor sem a lista (o de antes): todos também", async () => {
    const { estilos_liberados: _, ...semLista } = estadoBase();
    void _;
    servidor(semLista as EstadoRosto);
    const estilos = await abrir();
    expect(within(estilos).getAllByRole("button")).toHaveLength(ESTILOS_ROSTO.length);
  });

  it("o pedido leva o estilo escolhido mesmo que ele não esteja na lista do servidor (a tela não corta nada)", async () => {
    servidor(estadoBase({ estilos_liberados: ["retrato-sorrindo"] }));
    const estilos = await abrir();
    fireEvent.click(chip(estilos, /Sério, fundo liso/));
    fireEvent.click(screen.getByRole("button", { name: "Criar foto" }));
    await screen.findByText(/Pedimos/);
    expect(pedidos).toEqual([{ estilos: ["fundo-liso-serio"] }]);
  });
});

describe("o aviso de idade embaixo dos chips", () => {
  it("só aparece quando o estilo que pede foto séria ou de perfil está escolhido, e some ao tirar a escolha", async () => {
    servidor(estadoBase());
    const estilos = await abrir();
    expect(screen.queryByText(AVISO_SERIA)).toBeNull();
    fireEvent.click(chip(estilos, /Sério, fundo liso/));
    expect(screen.getByText(AVISO_SERIA)).toBeTruthy();
    fireEvent.click(chip(estilos, /Sério, fundo liso/));
    expect(screen.queryByText(AVISO_SERIA)).toBeNull();
  });

  it("estilo sem aviso (o que já tem foto de referência) não mostra nada", async () => {
    servidor(estadoBase());
    const estilos = await abrir();
    fireEvent.click(chip(estilos, /Sorriso leve/));
    expect(screen.queryByText(AVISO_SERIA)).toBeNull();
    expect(screen.queryByText(AVISO_PERFIL)).toBeNull();
  });

  it("dois estilos com o mesmo aviso mostram o texto uma vez; com avisos diferentes, os dois", async () => {
    servidor(estadoBase());
    const estilos = await abrir();
    fireEvent.click(chip(estilos, /Sério, fundo liso/));
    fireEvent.click(chip(estilos, /Na rua/));
    expect(screen.getAllByText(AVISO_SERIA)).toHaveLength(1);
    fireEvent.click(chip(estilos, /Olhando a janela/));
    expect(screen.getAllByText(AVISO_SERIA)).toHaveLength(1);
    expect(screen.getAllByText(AVISO_PERFIL)).toHaveLength(1);
  });

  it("o aviso fica numa região que o leitor de tela anuncia quando muda", async () => {
    servidor(estadoBase());
    const estilos = await abrir();
    fireEvent.click(chip(estilos, /Sério, fundo liso/));
    const regiao = screen.getByText(AVISO_SERIA).closest("[aria-live]");
    expect(regiao?.getAttribute("aria-live")).toBe("polite");
  });

  it("a linha do que mandar diz 'melhorar' (mais parecidas com você), não 'liberar'", async () => {
    servidor(estadoBase());
    await abrir();
    expect(screen.getByText(FALTA)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/liber/i);
  });
});

describe("o aviso de idade na foto que espera a aprovação", () => {
  it("fica junto ao Aprovar: no mesmo cartão, antes dos botões, ligado a eles pela descrição", async () => {
    servidor(estadoBase({ geradas: [gerada("g1", { aviso: AVISO_FOTO })] }));
    await abrir();
    const aviso = await screen.findByText(AVISO_FOTO);
    const cartao = aviso.closest("li")!;
    const aprovar = within(cartao).getByRole("button", { name: "Aprovar" });
    expect(aviso.compareDocumentPosition(aprovar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(aprovar.getAttribute("aria-describedby")).toBe(aviso.id);
    expect(aviso.id).not.toBe("");
  });

  it("foto pendente sem aviso (estilo que já tinha referência) não mostra nada", async () => {
    servidor(estadoBase({ geradas: [gerada("g2", { estilo: "retrato-sorrindo" })] }));
    await abrir();
    const aprovar = await screen.findByRole("button", { name: "Aprovar" });
    expect(aprovar.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText(AVISO_FOTO)).toBeNull();
  });

  it("depois de aprovada ou recusada, o aviso não aparece mais (já decidiu)", async () => {
    servidor(estadoBase({ geradas: [gerada("g3", { estado: "aprovada", aviso: AVISO_FOTO }), gerada("g4", { estado: "recusada", aviso: AVISO_FOTO })] }));
    await abrir();
    await screen.findAllByText("Apagar");
    expect(screen.queryByText(AVISO_FOTO)).toBeNull();
  });
});

describe("o erro da foto aparece como frase", () => {
  const erros = (...gs: Gerada[]) => servidor(estadoBase({ geradas: gs }));

  it("mostra erro_texto quando o servidor manda (envelheceu e nao_parecida, do portão)", async () => {
    erros(gerada("e1", { estado: "erro", erro: "envelheceu", erro_texto: ERRO_IDADE }), gerada("e2", { estado: "erro", erro: "nao_parecida", erro_texto: ERRO_PARECIDA }));
    await abrir();
    expect(await screen.findByText(ERRO_IDADE)).toBeTruthy();
    expect(screen.getByText(ERRO_PARECIDA)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/envelheceu|nao_parecida/);
  });

  it("servidor antigo, só com o código: a tela traduz pelo mapa de frases, nunca mostra o código cru", async () => {
    erros(gerada("e3", { estado: "erro", erro: "fila_cheia" }));
    await abrir();
    expect(await screen.findByText(textoDoErroDaFoto("fila_cheia")!)).toBeTruthy();
    expect(document.body.textContent).not.toContain("fila_cheia");
  });

  it("código que a tela não conhece: a frase de sempre, sem o código", async () => {
    erros(gerada("e4", { estado: "erro", erro: "codigo_novo_qualquer" }));
    await abrir();
    expect(await screen.findByText(textoDoErroDaFoto("falhou")!)).toBeTruthy();
    expect(document.body.textContent).not.toContain("codigo_novo_qualquer");
  });

  it("erro sem código nem texto: 'Não deu para criar esta foto.'", async () => {
    erros(gerada("e5", { estado: "erro", erro: null }));
    await abrir();
    expect(await screen.findByText("Não deu para criar esta foto.")).toBeTruthy();
  });
});

describe("texto da tela", () => {
  it("o que a tela mostra de tudo isso não tem travessão nem 'grátis'", async () => {
    servidor(estadoBase({ geradas: [gerada("t1", { aviso: AVISO_FOTO }), gerada("t2", { estado: "erro", erro: "envelheceu", erro_texto: ERRO_IDADE })] }));
    const estilos = await abrir();
    fireEvent.click(chip(estilos, /Olhando a janela/));
    const texto = document.body.textContent ?? "";
    expect(texto).not.toContain("—");
    expect(texto).not.toMatch(/gr[aá]tis|\bfree\b|gratuit/i);
  });
});
