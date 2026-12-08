// @vitest-environment jsdom
// R22 telas: na tela de envio do vídeo, o campo opcional "Clipes do seu negócio (loja, produto, rotina)": vários
// vídeos curtos que sobem para o R2 pelo mesmo caminho do vídeo principal (links assinados, em partes).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ClipesDoNegocio } from "@/components/estudio/video/ClipesDoNegocio";
import { EnviarVideo } from "@/components/estudio/video/EnviarVideo";

const envio = vi.hoisted(() => ({ enviar: vi.fn(), cancelar: vi.fn(async () => ({})), duracao: 20 as number | null }));
vi.mock("@/lib/client/video", async (original) => ({
  ...(await original<typeof import("@/lib/client/video")>()),
  lerMetadados: async () => ({ duracao_s: envio.duracao, largura: 1080, altura: 1920 }),
  enviarVideo: envio.enviar,
  cancelarVideo: envio.cancelar,
}));

describe("campo na tela", () => {
  const campo = () => document.querySelector('input[data-clipes="1"]') as HTMLInputElement;
  const clipes = (...nomes: string[]) => nomes.map((n) => new File(["x".repeat(10)], n, { type: "video/mp4" }));
  const escolher = (arquivos: File[]) => fireEvent.change(campo(), { target: { files: arquivos } });
  let contador = 0;

  beforeEach(() => {
    contador = 0;
    envio.duracao = 20;
    envio.enviar.mockReset();
    envio.cancelar.mockClear();
    envio.enviar.mockImplementation(async (_a: File, o: { onId: (id: string) => void; onProgresso: (b: number) => void }) => {
      const id = `c${++contador}`;
      o.onId(id);
      o.onProgresso(10);
      return { id, estado: "pronto" };
    });
  });
  afterEach(() => cleanup());

  it("é opcional, diz o que mandar e aceita vários vídeos", () => {
    render(<ClipesDoNegocio />);
    expect(screen.getByText("Clipes do seu negócio (loja, produto, rotina)")).toBeTruthy();
    expect(screen.getByText(/opcional/i)).toBeTruthy();
    expect(campo().multiple).toBe(true);
    expect(campo().accept).toContain("video/mp4");
    expect(campo().accept).toContain(".mov");
    expect(screen.getByText(/até 8 vídeos de até 1 min/)).toBeTruthy();
  });

  it("sobe um de cada vez, com o roteiro e o post, e marca cada um como enviado", async () => {
    render(<ClipesDoNegocio roteiroId="r1" postId="p1" />);
    escolher(clipes("loja.mp4", "balcao.mp4", "rotina.mp4"));
    await waitFor(() => expect(screen.getAllByText("Enviado")).toHaveLength(3));
    expect(envio.enviar).toHaveBeenCalledTimes(3);
    for (const chamada of envio.enviar.mock.calls) expect(chamada[1]).toMatchObject({ finalidade: "clipe", roteiro_id: "r1", post_id: "p1" });
    expect(envio.enviar.mock.calls.map((c) => (c[0] as File).name)).toEqual(["loja.mp4", "balcao.mp4", "rotina.mp4"]);
    expect(screen.getByText(/3 clipes enviados/)).toBeTruthy();
  });

  it("só começa o seguinte quando o anterior termina", async () => {
    const soltar: Array<() => void> = [];
    envio.enviar.mockImplementation(
      (_a: File, o: { onId: (id: string) => void }) =>
        new Promise((r) => {
          o.onId(`c${soltar.length + 1}`);
          soltar.push(() => r({ id: `c${soltar.length}`, estado: "pronto" }));
        }),
    );
    render(<ClipesDoNegocio />);
    escolher(clipes("a.mp4", "b.mp4"));
    await waitFor(() => expect(envio.enviar).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Na fila")).toBeTruthy();
    soltar[0]();
    await waitFor(() => expect(envio.enviar).toHaveBeenCalledTimes(2));
  });

  it("recusa o que não serve, com o motivo, e não envia", async () => {
    render(<ClipesDoNegocio />);
    escolher([new File(["x"], "foto.heic", { type: "image/heic" })]);
    expect((await screen.findByRole("alert")).textContent).toMatch(/foto\.heic.*mp4 ou mov/);
    expect(envio.enviar).not.toHaveBeenCalled();
    envio.duracao = 95;
    escolher(clipes("longo.mp4"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/longo\.mp4.*1 min/));
    expect(envio.enviar).not.toHaveBeenCalled();
  });

  it("passou de 8, fica com os 8 primeiros e avisa", async () => {
    render(<ClipesDoNegocio />);
    escolher(clipes(...Array.from({ length: 10 }, (_, i) => `c${i}.mp4`)));
    await waitFor(() => expect(screen.getAllByText("Enviado")).toHaveLength(8));
    expect(envio.enviar).toHaveBeenCalledTimes(8);
    expect(screen.getByRole("alert").textContent).toMatch(/até 8/);
    expect(campo().disabled).toBe(true);
  });

  it("falha de envio: explica e deixa tentar de novo", async () => {
    envio.enviar.mockRejectedValueOnce(new Error("rede"));
    render(<ClipesDoNegocio />);
    escolher(clipes("loja.mp4"));
    const tentar = await screen.findByRole("button", { name: /Tentar de novo: loja\.mp4/ });
    fireEvent.click(tentar);
    await waitFor(() => expect(screen.getByText("Enviado")).toBeTruthy());
    expect(envio.enviar).toHaveBeenCalledTimes(2);
  });

  it("remover um clipe enviado apaga no servidor", async () => {
    render(<ClipesDoNegocio />);
    escolher(clipes("loja.mp4"));
    await screen.findByText("Enviado");
    fireEvent.click(screen.getByRole("button", { name: "Remover loja.mp4" }));
    await waitFor(() => expect(envio.cancelar).toHaveBeenCalledWith("c1"));
    expect(screen.queryByText("loja.mp4")).toBeNull();
  });

  it("o texto da tela não tem travessão, 'grátis' nem 'free'", async () => {
    const { container } = render(<ClipesDoNegocio />);
    escolher(clipes("loja.mp4"));
    await screen.findByText("Enviado");
    expect(container.textContent ?? "").not.toMatch(/—|grátis|gratis|\bfree\b/i);
  });

  describe("dentro da tela de envio do vídeo", () => {
    it("aparece junto do vídeo principal, depois dele, e o vídeo principal segue igual", async () => {
      const onEnviado = vi.fn();
      render(<EnviarVideo onEnviado={onEnviado} roteiroId="r1" postId="p1" />);
      const entradas = [...document.querySelectorAll('input[type="file"]')];
      expect(entradas).toHaveLength(2);
      expect(entradas[0]).not.toBe(campo());
      expect(entradas[1]).toBe(campo());
      expect(screen.getByText("Escolher da galeria")).toBeTruthy();
      expect(within(screen.getByRole("group", { name: /Clipes do seu negócio/ })).getByText(/opcional/i)).toBeTruthy();
    });

    it("clipes não bloqueiam o principal nem somem quando o principal começa a subir", async () => {
      let terminar: (v: unknown) => void = () => {};
      envio.enviar.mockImplementation((a: File, o: { onId: (id: string) => void; onProgresso: (b: number) => void; finalidade?: string }) => {
        if (o.finalidade === "clipe") {
          o.onId("c1");
          return Promise.resolve({ id: "c1", estado: "pronto" });
        }
        o.onId("v1");
        o.onProgresso(5);
        return new Promise((r) => (terminar = r));
      });
      render(<EnviarVideo onEnviado={() => {}} />);
      escolher(clipes("loja.mp4"));
      await screen.findByText("Enviado");
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x".repeat(10)], "IMG.MOV", { type: "video/quicktime" })] } });
      await screen.findByRole("progressbar", { name: "Envio do vídeo" });
      expect(screen.getByText("loja.mp4")).toBeTruthy();
      terminar({ id: "v1", estado: "transcrevendo" });
    });
  });
});
