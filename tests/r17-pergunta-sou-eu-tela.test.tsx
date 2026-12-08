// @vitest-environment jsdom
// Rodada 17, Fase 2b (Vitral), Frente C: a pergunta "são você?" para as fotos do Instagram do founder em Suas fotos. A
// foto que a leitura achou parecida com as fotos Sou eu chega com `pergunta_founder`; a tela mostra uma por vez e manda
// PATCH /api/conta/midias/<id> com { sou_eu: true } (vira Sou eu) ou { sou_eu: false } (fecha a pergunta, a foto não é
// marcada nem vira "não usar"). A foto nunca entra como rosto antes da resposta (isso é do servidor, da Lente).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SuasFotos } from "@/components/estudio/SuasFotos";
import { selosDaMidia, type Midia } from "@/lib/client/midias";
import { esquecerCacheDoRosto, midiasDoRosto } from "@/lib/client/rosto-no-cartao";

const midia = (n: number, extra: Partial<Midia> = {}): Midia => ({
  id: `m${n}`,
  origem: "instagram",
  url: `https://exemplo.supabase.co/m${n}.jpg`,
  largura: 1080,
  altura: 1350,
  status: "analisada",
  erro: null,
  analise: { pessoas: "desconhecido", quantas_pessoas: 1, ambiente: "escritório", marca_visivel: false, clima: "calmo", descricao: `Pessoa no escritório ${n}`, rosto: { x: 0.4, y: 0.2, w: 0.2, h: 0.2 }, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
  marcacao: null,
  pessoas: "desconhecido",
  usada_em: 0,
  criado_em: "2026-10-06T10:00:00.000Z",
  ...extra,
});
const pergunta = (n: number) => midia(n, { pergunta_founder: true });

type Resposta = { status?: number; corpo: unknown };
type Chamada = { metodo: string; caminho: string; corpo?: Record<string, unknown> };
/** /api/conta/midias de mentira: a lista, e o PATCH com { sou_eu } como a Lente combinou. */
function servidor(inicial: Midia[], opcoes: { patch?: Resposta; esperar?: Promise<void> } = {}) {
  let atuais = [...inicial];
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const caminho = String(url);
      const metodo = init?.method ?? "GET";
      const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      chamadas.push({ metodo, caminho, corpo });
      const responde = (r: Resposta) => new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
      if (caminho.startsWith("/api/conta/midias?")) return responde({ corpo: { midias: atuais } });
      if (metodo === "PATCH" && caminho.startsWith("/api/conta/midias/")) {
        await opcoes.esperar;
        if (opcoes.patch) return responde(opcoes.patch);
        const id = decodeURIComponent(caminho.split("/").pop()!);
        const nova: Midia = { ...atuais.find((m) => m.id === id)! };
        delete nova.pergunta_founder;
        if (corpo?.sou_eu) Object.assign(nova, { marcacao: "founder", pessoas: "founder" });
        atuais = atuais.map((m) => (m.id === id ? nova : m));
        return responde({ corpo: { midia: nova } });
      }
      return new Promise<Response>(() => {}); // fotos com IA, créditos...
    }),
  );
  return chamadas;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  esquecerCacheDoRosto();
});
const faixa = () => screen.findByRole("group", { name: "Confirmar foto do Instagram" });
const patches = (c: Chamada[]) => c.filter((x) => x.metodo === "PATCH");

describe("pergunta 'são você?' nas fotos do Instagram", () => {
  it("mostra uma foto por vez, com a pergunta, as duas respostas e o aviso de que só as confirmadas entram nos posts", async () => {
    servidor([midia(9, { origem: "upload" }), pergunta(1), pergunta(2), pergunta(3)]);
    const { container } = render(<SuasFotos />);
    const f = await faixa();
    expect(within(f).getByText("Esta foto do seu Instagram parece ser você. É você?")).toBeTruthy();
    expect(within(f).getByText("Foto 1 de 3")).toBeTruthy();
    expect((within(f).getByRole("img") as HTMLImageElement).src).toBe("https://exemplo.supabase.co/m1.jpg");
    expect(within(f).getByRole("button", { name: "Sim, sou eu" })).toBeTruthy();
    expect(within(f).getByRole("button", { name: "Não sou eu" })).toBeTruthy();
    expect(within(f).getByText("Só as fotos que você confirmar entram nos posts. As outras nunca são usadas como rosto.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/—|pergunta_founder|sou_eu|grátis/i);
  });

  it("Sim, sou eu manda { sou_eu: true }, a foto vira Sou eu e a próxima aparece", async () => {
    const c = servidor([pergunta(1), pergunta(2)]);
    render(<SuasFotos />);
    fireEvent.click(within(await faixa()).getByRole("button", { name: "Sim, sou eu" }));
    await waitFor(() => expect((within(screen.getByRole("group", { name: "Confirmar foto do Instagram" })).getByRole("img") as HTMLImageElement).src).toBe("https://exemplo.supabase.co/m2.jpg"));
    // só resta uma: sem contador
    expect(within(screen.getByRole("group", { name: "Confirmar foto do Instagram" })).queryByText(/^Foto \d+ de \d+$/)).toBeNull();
    expect(patches(c)).toEqual([{ metodo: "PATCH", caminho: "/api/conta/midias/m1", corpo: { sou_eu: true } }]);
  });

  it("Não sou eu manda { sou_eu: false }, fecha a pergunta e a foto segue na biblioteca, sem marcar nem virar 'não usar'", async () => {
    const c = servidor([pergunta(1)]);
    render(<SuasFotos />);
    fireEvent.click(within(await faixa()).getByRole("button", { name: "Não sou eu" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Confirmar foto do Instagram" })).toBeNull());
    expect(patches(c)).toEqual([{ metodo: "PATCH", caminho: "/api/conta/midias/m1", corpo: { sou_eu: false } }]);
    const grade = screen.getByRole("list", { name: "Fotos guardadas" });
    expect(within(grade).getAllByRole("listitem")).toHaveLength(1);
    expect(within(grade).queryByText("Não usar")).toBeNull();
    expect(within(grade).queryByText("Você")).toBeNull();
  });

  it("sem foto com pergunta pendente, a faixa não existe", async () => {
    servidor([midia(1), midia(2, { marcacao: "founder", pessoas: "founder" })]);
    render(<SuasFotos />);
    await screen.findByRole("list", { name: "Fotos guardadas" });
    expect(screen.queryByRole("group", { name: "Confirmar foto do Instagram" })).toBeNull();
  });

  it("a miniatura da foto com pergunta leva o selo 'Confirme: é você?'", async () => {
    expect(selosDaMidia(pergunta(1)).map((s) => s.texto)).toContain("Confirme: é você?");
    expect(selosDaMidia(midia(1)).map((s) => s.texto)).not.toContain("Confirme: é você?");
    servidor([pergunta(1)]);
    render(<SuasFotos />);
    const grade = await screen.findByRole("list", { name: "Fotos guardadas" });
    expect(within(grade).getByText("Confirme: é você?")).toBeTruthy();
  });
});

describe("pergunta 'são você?' e o aviso do lote", () => {
  it("responder faz o aviso do lote ler a biblioteca de novo (não fica com a leitura de antes)", async () => {
    const c = servidor([pergunta(1)]);
    await midiasDoRosto(); // o aviso do lote já tinha lido a biblioteca (e guardou por um tempo)
    const lidas = () => c.filter((x) => x.caminho === "/api/conta/midias?limite=60").length;
    expect(lidas()).toBe(1);
    await midiasDoRosto();
    expect(lidas()).toBe(1);
    render(<SuasFotos />);
    fireEvent.click(within(await faixa()).getByRole("button", { name: "Não sou eu" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Confirmar foto do Instagram" })).toBeNull());
    await midiasDoRosto();
    expect(lidas()).toBe(2);
  });

  it("a faixa tem a âncora que o aviso do lote usa para levar até ela", async () => {
    servidor([pergunta(1)]);
    render(<SuasFotos />);
    expect((await faixa()).id).toBe("confirmar-foto-instagram");
  });
});

describe("pergunta 'são você?' enquanto a resposta está a caminho", () => {
  it("os dois botões esperam, e um segundo toque não manda a resposta de novo", async () => {
    let liberar: () => void = () => {};
    const c = servidor([pergunta(1), pergunta(2)], { esperar: new Promise<void>((ok) => (liberar = ok)) });
    render(<SuasFotos />);
    const f = await faixa();
    fireEvent.click(within(f).getByRole("button", { name: "Sim, sou eu" }));
    await waitFor(() => expect(within(f).getByRole("button", { name: "Não sou eu" })).toHaveProperty("disabled", true));
    expect(within(f).getByRole("button", { name: "Sim, sou eu" })).toHaveProperty("disabled", true);
    fireEvent.click(within(f).getByRole("button", { name: "Não sou eu" }));
    liberar();
    await waitFor(() => expect(screen.queryByText("Foto 1 de 2")).toBeNull());
    expect(patches(c)).toHaveLength(1);
  });
});

describe("pergunta 'são você?' quando algo dá errado", () => {
  it("409 (já respondida em outro lugar): recarrega a lista e avisa", async () => {
    const c = servidor([pergunta(1)], { patch: { status: 409, corpo: { codigo: "conflict", erro: "Não há pergunta pendente nesta foto." } } });
    render(<SuasFotos />);
    const antes = c.filter((x) => x.metodo === "GET").length;
    fireEvent.click(within(await faixa()).getByRole("button", { name: "Sim, sou eu" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Essa pergunta já foi respondida em outro lugar.");
    await waitFor(() => expect(c.filter((x) => x.metodo === "GET").length).toBeGreaterThan(antes));
  });

  it("falha do servidor: a pergunta fica, com a mensagem, e dá para tentar de novo", async () => {
    servidor([pergunta(1)], { patch: { status: 500, corpo: { erro: "Não deu para guardar agora." } } });
    render(<SuasFotos />);
    const f = await faixa();
    fireEvent.click(within(f).getByRole("button", { name: "Não sou eu" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não deu certo agora. Tente de novo em instantes.");
    expect(within(screen.getByRole("group", { name: "Confirmar foto do Instagram" })).getByRole("button", { name: "Não sou eu" })).toHaveProperty("disabled", false);
  });
});
