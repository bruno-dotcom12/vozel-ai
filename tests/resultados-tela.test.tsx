// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FolhaChegouAlgo } from "@/components/estudio/ChegouAlgo";
import { CampoAdmirados } from "@/components/estudio/PerfisAdmirados";
import { MinhaEmpresa } from "@/components/estudio/MinhaEmpresa";
import type { RespostaResultados } from "@/lib/resultados/contrato";

const RESULTADOS: RespostaResultados = {
  posts: [
    {
      analise_id: "a1", post_id: "p1", gancho: "Três erros no fluxo de caixa", formato: "carrossel", padrao_id: null, rede: "instagram",
      publicado_em: "2026-09-20T12:00:00Z", link: null, miniatura: null, fonte: "zernio", janela: "7d",
      numeros: { alcance: 1000, visualizacoes: null, curtidas: 10, comentarios: 1, salvamentos: 30, compartilhamentos: 10, seguidores_ganhos: null, cliques_site: null },
      taxa_guardar: 0.04, sinais: 0,
    },
  ],
  o_que_funcionou: [],
  falta_para_aprender: null,
  sinais: [],
  nicho: null,
};

function servidor(opcoes: { falharPost?: number } = {}) {
  const posts: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/conta/resultados") return { ok: true, status: 200, json: async () => RESULTADOS };
      if (url === "/api/conta/sinais" && init?.method === "POST") {
        const corpo = JSON.parse(String(init.body));
        posts.push(corpo);
        if (opcoes.falharPost) return { ok: false, status: opcoes.falharPost, json: async () => ({ erro: "Workspace temporariamente indisponível.", codigo: "dependency_unavailable" }) };
        return { ok: true, status: 201, json: async () => ({ sinal: { id: "s1", texto: null, analise_id: null, post_id: null, publicacao_id: null, criado_em: "2026-09-30T12:00:00Z", ...corpo } }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }),
  );
  return { posts };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Chegou algo por causa de um post?", () => {
  it("pede o tipo, registra com o post escolhido e confirma", async () => {
    const s = servidor();
    const fechar = vi.fn();
    render(<FolhaChegouAlgo onFechar={fechar} />);
    expect(screen.getByRole("dialog", { name: "Chegou algo por causa de um post?" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Escolha o que chegou para registrar.");

    fireEvent.click(screen.getByRole("radio", { name: /Lead/ }));
    fireEvent.change(screen.getByLabelText(/Conte em uma linha/), { target: { value: "  dona de clínica pediu orçamento " } });
    fireEvent.click(await screen.findByRole("radio", { name: "Três erros no fluxo de caixa" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    expect(await screen.findByText("Chegou um lead")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("por causa de “Três erros no fluxo de caixa”. Um lead vale mais que mil curtidas");
    expect(screen.getByRole("heading", { name: "Registrado" })).toBeTruthy();
    expect(s.posts).toEqual([{ tipo: "lead", texto: "dona de clínica pediu orçamento", analise_id: "a1", post_id: "p1" }]);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(fechar).toHaveBeenCalled();
  });

  it("falha nossa vira mensagem clara, sem jargão", async () => {
    servidor({ falharPost: 503 });
    render(<FolhaChegouAlgo onFechar={() => undefined} />);
    fireEvent.click(screen.getByRole("radio", { name: /Convite/ }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para registrar agora. Tente de novo em instantes.");
  });
});

describe("Perfis que você admira", () => {
  function Campo() {
    const [v, setV] = useState<string[]>(["calm"]);
    return <CampoAdmirados valor={v} onChange={setV} titulo="" />;
  }

  it("aceita @ e link, junta vários colados, recusa o que não é perfil e para em 5", async () => {
    render(<Campo />);
    const campo = screen.getByLabelText("@ ou link do perfil no Instagram");
    fireEvent.change(campo, { target: { value: "https://www.instagram.com/NathFinancas/" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(screen.getByRole("link", { name: "@nathfinancas" })).toBeTruthy();

    fireEvent.change(campo, { target: { value: "fulano de tal" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Esse não parece um perfil do Instagram/);

    fireEvent.paste(campo, { clipboardData: { getData: () => "@a1, @b2 @c3 @d4" } });
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Tirar @/ })).toHaveLength(5));
    expect(screen.getByRole("alert").textContent).toBe("Cabem 5 perfis. Tire um para trocar.");
    expect((campo as HTMLInputElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Tirar @calm" }));
    expect(screen.queryByRole("link", { name: "@calm" })).toBeNull();
    // Desfazer devolve o perfil ao mesmo lugar.
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(screen.getAllByRole("link").map((a) => a.textContent)[0]).toBe("@calm");
  });

  it("mostra o estado de cada perfil com palavras, sem dizer que o perfil não existe", () => {
    render(
      <CampoAdmirados
        valor={["calm", "novo", "sumido"]}
        onChange={() => undefined}
        titulo=""
        estados={{ calm: "acompanhando", novo: "a_conferir", sumido: "nao_encontrado" }}
      />,
    );
    expect(screen.getByText("Acompanhando")).toBeTruthy();
    expect(screen.getByText("Vamos conferir este perfil")).toBeTruthy();
    expect(screen.getByText("Não achamos como conta profissional do Instagram")).toBeTruthy();
    expect(screen.getByText("@ ou link do perfil no Instagram")).toBeTruthy();
  });
});

describe("Sobre você: Esta é a minha empresa", () => {
  function servidorEmpresa(empresa: string | null) {
    const chamadas: { url: string; corpo?: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        chamadas.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url === "/api/conta/contexto") return { ok: true, status: 200, json: async () => ({ dados: { objetivos: [], contexto_empresa: empresa ? { empresa } : undefined }, versao: 3 }) };
        if (url === "/api/conta/marca") return { ok: true, status: 200, json: async () => ({ ok: true, empresa: "insiderstore.com.br" }) };
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );
    return chamadas;
  }
  const pauta = { analiseId: "MNflzQIJ", dominio: "www.insiderstore.com.br", nome: "Insider" };

  it("pauta de outro site: explica e troca só depois de confirmar", async () => {
    const chamadas = servidorEmpresa("metodo-claro.com");
    render(<MinhaEmpresa pauta={pauta} />);
    expect(await screen.findByRole("heading", { name: "Esta pauta é uma análise avulsa" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Esta é a minha empresa" }));
    expect(chamadas.some((c) => c.url === "/api/conta/marca")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Trocar para Insider" }));
    expect(await screen.findByText(/a sua empresa agora é/)).toBeTruthy();
    expect(chamadas.find((c) => c.url === "/api/conta/marca")?.corpo).toEqual({ analise_id: "MNflzQIJ" });
  });

  it("mesma empresa ou conta sem empresa: não aparece", async () => {
    servidorEmpresa("insiderstore.com.br");
    const { container } = render(<MinhaEmpresa pauta={pauta} />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
