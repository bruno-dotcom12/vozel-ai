// @vitest-environment jsdom
// Rodada 11, Onda C: o bloco "Material por DM" na revisão do post com item salvável. Palavra, texto da DM editável,
// contato, prévia do PDF e "Aprovar material". Sem aprovação, nada sai sozinho.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MaterialPorDm } from "@/components/estudio/MaterialPorDm";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SUGESTAO = { analise_id: "a1", post_id: "a1-p2", palavra: "PASSOS", texto_dm: "Oi! Que bom que você comentou. Aqui está o material do post \"3 passos\".", contato: { tipo: "whatsapp", valor: "" }, aprovado_em: null, atualizado_em: null, salvo: false, url: null };

function servidor(inicial: Record<string, unknown> = SUGESTAO) {
  const posts: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const corpo = JSON.parse(String(init.body));
        posts.push(corpo);
        return { ok: true, status: 200, json: async () => ({ material: { ...inicial, ...corpo, aprovado_em: "2026-10-02T10:00:00.000Z", salvo: true, url: "https://vozel.ai/m/abc.def" } }) };
      }
      return { ok: true, status: 200, json: async () => ({ material: inicial }) };
    }),
  );
  return posts;
}

async function abrir() {
  const botao = screen.getByRole("button", { name: /Material por DM/ });
  expect(botao.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(botao);
  return screen.findByLabelText("Palavra");
}

describe("Material por DM", () => {
  it("fechado, diz que nada sai sem aprovar; aberto, traz a sugestão do post", async () => {
    servidor();
    render(<MaterialPorDm postId="a1-p2" />);
    expect(screen.getByText(/nada sai sozinho/i)).toBeTruthy();
    expect(await abrir()).toHaveProperty("value", "PASSOS");
    expect((screen.getByLabelText("Texto da DM") as HTMLTextAreaElement).value).toContain("3 passos");
    expect(screen.getByText("Na legenda, termine com: Comenta PASSOS que eu te mando em PDF para salvar.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/—|grátis/i);
  });

  it("sem contato válido, nem prévia nem aprovar; com WhatsApp, a prévia abre o PDF e aprovar grava", async () => {
    const posts = servidor();
    render(<MaterialPorDm postId="a1-p2" />);
    await abrir();
    const aprovar = screen.getByRole("button", { name: "Aprovar material" }) as HTMLButtonElement;
    expect(aprovar.disabled).toBe(true);
    expect(screen.queryByRole("link", { name: /Ver a prévia do PDF/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("WhatsApp com DDD"), { target: { value: "(19) 99876-5432" } });
    const previa = screen.getByRole("link", { name: /Ver a prévia do PDF/ }) as HTMLAnchorElement;
    expect(previa.getAttribute("href")).toBe("/api/conta/material/a1-p2/previa?tipo=whatsapp&valor=%2819%29+99876-5432");
    expect(previa.getAttribute("target")).toBe("_blank");
    fireEvent.change(screen.getByLabelText("Palavra"), { target: { value: "lista boa" } });
    expect((screen.getByLabelText("Palavra") as HTMLInputElement).value).toBe("LISTABOA");
    fireEvent.click(aprovar);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ palavra: "LISTABOA", texto_dm: SUGESTAO.texto_dm, contato: { tipo: "whatsapp", valor: "(19) 99876-5432" } });
    expect((await screen.findByRole("status")).textContent).toMatch(/Quem comentar LISTABOA recebe/);
  });

  it("aprovado: mostra que está valendo; mudar algo pede aprovar de novo", async () => {
    servidor({ ...SUGESTAO, contato: { tipo: "site", valor: "pedalbom.com.br" }, aprovado_em: "2026-10-01T10:00:00.000Z", salvo: true, url: "https://vozel.ai/m/x.y" });
    render(<MaterialPorDm postId="a1-p2" />);
    expect(await screen.findByText(/Aprovado/)).toBeTruthy();
    await abrir();
    fireEvent.change(screen.getByLabelText("Texto da DM"), { target: { value: "Oi! Segue o material." } });
    expect(screen.getByText(/Aprove de novo para valer/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aprovar de novo" })).toBeTruthy();
  });

  it("escolhe agenda ou site no lugar do WhatsApp", async () => {
    servidor();
    render(<MaterialPorDm postId="a1-p2" />);
    await abrir();
    fireEvent.click(screen.getByRole("radio", { name: "Site" }));
    expect(screen.getByLabelText("Endereço do site")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Agenda" }));
    expect(screen.getByLabelText("Link da agenda")).toBeTruthy();
  });
});

describe("palavra aprovada diferente da sugerida", () => {
  const LEGENDA = "Três passos para fechar o caixa.\n\nComenta PASSOS que eu te mando os passos.";

  it("depois de aprovar com outra palavra: a linha da legenda e a palavra guardada para o card", async () => {
    const { lerPalavraAprovada } = await import("@/components/estudio/palavraMaterial");
    servidor({ ...SUGESTAO, contato: { tipo: "site", valor: "pedalbom.com.br" } });
    render(<MaterialPorDm postId="a1-p2" legenda={LEGENDA} />);
    await abrir();
    fireEvent.change(screen.getByLabelText("Palavra"), { target: { value: "checklist" } });
    fireEvent.click(screen.getByRole("button", { name: "Aprovar material" }));
    expect(await screen.findByText("A legenda vai sair com: Comenta CHECKLIST")).toBeTruthy();
    expect(lerPalavraAprovada("a1-p2")).toBe("CHECKLIST");
  });

  it("material aprovado ao abrir o card já guarda a palavra; com a mesma da legenda, sem a linha", async () => {
    const { lerPalavraAprovada } = await import("@/components/estudio/palavraMaterial");
    servidor({ ...SUGESTAO, palavra: "PASSOS", contato: { tipo: "site", valor: "pedalbom.com.br" }, aprovado_em: "2026-10-01T10:00:00.000Z", salvo: true, url: "https://vozel.ai/m/x.y" });
    render(<MaterialPorDm postId="a1-p9" legenda={LEGENDA} />);
    await screen.findByText(/Aprovado/);
    expect(lerPalavraAprovada("a1-p9")).toBe("PASSOS");
    expect(screen.queryByText(/A legenda vai sair com/)).toBeNull();
  });

  it("legendaParaMostrar troca só a palavra da chamada, e sem palavra aprovada fica igual", async () => {
    const { legendaParaMostrar } = await import("@/components/estudio/palavraMaterial");
    expect(legendaParaMostrar(LEGENDA, "CHECKLIST")).toBe("Três passos para fechar o caixa.\n\nComenta CHECKLIST que eu te mando os passos.");
    expect(legendaParaMostrar(LEGENDA, null)).toBe(LEGENDA);
    expect(legendaParaMostrar("Sem chamada.", "CHECKLIST")).toBe("Sem chamada.");
  });
});

describe("palavra da DM igual à da legenda (auditoria da noite, A3)", () => {
  it("sem material salvo, abre com a palavra que já está na legenda, não a sugestão do material", async () => {
    servidor({ ...SUGESTAO, palavra: "MATERIAL" });
    render(<MaterialPorDm postId="a1-p2" legenda={"Como escolher a bike.\n\nComenta ESCOLHER que eu te mando em PDF para salvar."} />);
    expect(await abrir()).toHaveProperty("value", "ESCOLHER");
    expect(screen.getByText("Na legenda, termine com: Comenta ESCOLHER que eu te mando em PDF para salvar.")).toBeTruthy();
  });

  it("legenda sem a chamada: fica a sugestão do material", async () => {
    servidor({ ...SUGESTAO, palavra: "MATERIAL" });
    render(<MaterialPorDm postId="a1-p2" legenda="Sem chamada nenhuma." />);
    expect(await abrir()).toHaveProperty("value", "MATERIAL");
  });

  it("material já salvo: vale a palavra salva, mesmo com outra na legenda", async () => {
    servidor({ ...SUGESTAO, palavra: "CHECKLIST", contato: { tipo: "site", valor: "pedalbom.com.br" }, aprovado_em: "2026-10-01T10:00:00.000Z", salvo: true, url: "https://vozel.ai/m/x.y" });
    render(<MaterialPorDm postId="a1-p2" legenda={"Texto.\n\nComenta ESCOLHER que eu te mando em PDF para salvar."} />);
    expect(await abrir()).toHaveProperty("value", "CHECKLIST");
  });

  it("a linha inteira do título abre, com 44 px ou mais", () => {
    servidor();
    render(<MaterialPorDm postId="a1-p2" />);
    const botao = screen.getByRole("button", { name: /Material por DM/ });
    expect(botao.className).toMatch(/\bw-full\b/);
    expect(botao.className).toMatch(/min-h-(11|12|14|16)/);
  });
});
