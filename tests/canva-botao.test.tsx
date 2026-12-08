// @vitest-environment jsdom
// "Editar no Canva": com a integração ligada no servidor, o botão abre o design do post no Canva (ou o login);
// desligada, faz o de antes (baixa a arte e abre o Canva vazio).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PostCard } from "@/components/estudio/PostCard";
import { AvisoCanva } from "@/components/estudio/AvisoCanva";
import { esquecerEstadoCanva, estadoCanva, linkDoCanva, mensagemRetornoCanva } from "@/lib/client/canva";
import { DEMOS } from "@/lib/engine/demo";

const analise = DEMOS[0];
const post = analise.posts[0];

type Resp = { status?: number; corpo: unknown };
function servidor(estado: Resp, abrir?: Resp) {
  const pedidos: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (caminho: string, init?: RequestInit) => {
      const r = caminho === "/api/canva/estado" ? estado : caminho === "/api/canva/abrir" ? abrir : null;
      if (!r) return new Promise(() => {}); // artes
      if (caminho === "/api/canva/abrir") pedidos.push(JSON.parse(String(init?.body)));
      const status = r.status ?? 200;
      return { ok: status < 300, status, json: async () => r.corpo };
    }),
  );
  return pedidos;
}

function abaFalsa() {
  const aba = { opener: {} as unknown, location: { href: "" }, close: vi.fn(), document: document.implementation.createHTMLDocument("") };
  const open = vi.fn(() => aba as unknown as Window);
  vi.stubGlobal("open", open);
  return { aba, open };
}

beforeEach(() => esquecerEstadoCanva());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("links do Canva", () => {
  it("aceita só o Canva ou o próprio site", () => {
    expect(linkDoCanva("https://www.canva.com/design/abc/edit", "https://app.vozel.ai")).toBe("https://www.canva.com/design/abc/edit");
    expect(linkDoCanva("/api/canva/conectar?x=1", "https://app.vozel.ai")).toBe("https://app.vozel.ai/api/canva/conectar?x=1");
    expect(linkDoCanva("https://canva.com.golpe.io/x", "https://app.vozel.ai")).toBeNull();
    expect(linkDoCanva("http://www.canva.com/x", "https://app.vozel.ai")).toBeNull();
    expect(linkDoCanva("javascript:alert(1)", "https://app.vozel.ai")).toBeNull();
  });

  it("sem a rota, o Canva fica desligado", async () => {
    servidor({ status: 404, corpo: {} });
    expect(await estadoCanva()).toEqual({ ligado: false, conectado: false });
  });
});

describe("botão Editar no Canva", () => {
  it("ligado: abre a aba no clique e manda para o design com as artes do post", async () => {
    const pedidos = servidor({ corpo: { ligado: true, conectado: true } }, { corpo: { status: "ok", edit_url: "https://www.canva.com/design/D1/edit" } });
    const { aba, open } = abaFalsa();
    render(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Editar no Canva" }).getAttribute("title")).toMatch(/pronto para editar/));
    fireEvent.click(screen.getByRole("button", { name: "Editar no Canva" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(await screen.findByText(/abriu no Canva/)).toBeTruthy();
    expect(aba.location.href).toBe("https://www.canva.com/design/D1/edit");
    expect(aba.opener).toBeNull();
    expect(pedidos[0]).toMatchObject({ analise_id: analise.id, post_id: post.id, titulo: post.gancho });
    // Caminhos relativos, como a urlArte monta: o servidor recusa outra origem.
    expect((pedidos[0].artes as string[])[0]).toMatch(/^\//);
    expect(aba.document.body.textContent).toBe("Abrindo o seu post no Canva…");
  });

  it("sem login no Canva: a aba vai para o login e o aviso explica", async () => {
    servidor({ corpo: { ligado: true, conectado: false } }, { corpo: { status: "login", auth_url: "https://www.canva.com/api/oauth/authorize?x=1" } });
    const { aba } = abaFalsa();
    render(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Editar no Canva" }).getAttribute("title")).toMatch(/pronto para editar/));
    fireEvent.click(screen.getByRole("button", { name: "Editar no Canva" }));
    expect(await screen.findByText(/Entre no Canva na outra aba/)).toBeTruthy();
    expect(aba.location.href).toMatch(/^https:\/\/www\.canva\.com\/api\/oauth/);
  });

  it("falhou: fecha a aba vazia e sugere baixar a arte", async () => {
    servidor({ corpo: { ligado: true, conectado: true } }, { status: 502, corpo: { erro: "O Canva não respondeu agora." } });
    const { aba } = abaFalsa();
    render(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Editar no Canva" }).getAttribute("title")).toMatch(/pronto para editar/));
    fireEvent.click(screen.getByRole("button", { name: "Editar no Canva" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/O Canva não respondeu agora\. Se preferir, baixe a arte/);
    expect(aba.close).toHaveBeenCalled();
  });

  it("desligado: o botão do Canva some e fica o Editar arte", async () => {
    servidor({ corpo: { ligado: false, conectado: false } });
    render(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("button", { name: "Editar no Canva" })).toBeNull();
    expect(screen.getByRole("button", { name: "Editar arte" })).toBeTruthy();
  });
});

describe("volta do Canva para o app", () => {
  it("cada retorno tem uma frase; valor desconhecido não mostra nada", () => {
    for (const v of ["voltou", "cancelado", "expirou", "desligado", "erro"]) expect(mensagemRetornoCanva(v)?.texto).toBeTruthy();
    expect(mensagemRetornoCanva("voltou")?.tipo).toBe("ok");
    expect(mensagemRetornoCanva("qualquer")).toBeNull();
    expect(mensagemRetornoCanva(null)).toBeNull();
  });

  it("mostra o aviso do ?canva= e fechar tira o parâmetro da URL", () => {
    window.history.replaceState(null, "", "/app?url=cora.com.br&canva=expirou");
    render(<AvisoCanva />);
    expect(screen.getByRole("alert").textContent).toMatch(/expirou/);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(window.location.search).toBe("?url=cora.com.br");
  });
});
