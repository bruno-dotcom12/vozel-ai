// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AvisosPorEmail } from "@/components/estudio/AvisosPorEmail";
import { DuracaoDosVideos } from "@/components/estudio/DuracaoDosVideos";
import { PerfisAlvo } from "@/components/estudio/PerfisAlvo";
import { avisoDeDuracao } from "@/components/estudio/duracao";
import { linkDoLinkedin } from "@/lib/client/avisos";
import { PublicarReels } from "@/components/estudio/video/PublicarReels";
import { BotaoComecar } from "@/components/landing/BotaoComecar";
import { Estudio } from "@/components/estudio/Estudio";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Rota = (init?: RequestInit) => { status?: number; corpo: unknown };
function servidor(rotas: Record<string, Rota>) {
  const chamadas: { chave: string; corpo: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const chave = `${init?.method ?? "GET"} ${url.split("?")[0]}`;
      chamadas.push({ chave, corpo: init?.body ? JSON.parse(String(init.body)) : null });
      const r = rotas[chave]?.(init) ?? { status: 404, corpo: { codigo: "nao_achou", erro: "x" } };
      return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
    }),
  );
  return chamadas;
}

describe("duração dos vídeos", () => {
  it("avisa acima de 3 minutos, sem barrar", () => {
    expect(avisoDeDuracao(180)).toBeNull();
    expect(avisoDeDuracao(null)).toBeNull();
    expect(avisoDeDuracao(250)).toBe(
      "Este vídeo tem 4min10s. Acima de 3 minutos, o Instagram não mostra o Reels para quem ainda não te segue. Corte para menos de 3 minutos se quiser chegar em gente nova.",
    );
  });

  it("Sobre você: escolher 'Curto' grava duracao_video no contexto da conta, sem perder o resto", async () => {
    const chamadas = servidor({
      "GET /api/conta/contexto": () => ({ corpo: { dados: { perfil_alvo: "founder", objetivos: ["autoridade"] }, versao: 3 } }),
      "PUT /api/conta/contexto": (init) => ({ corpo: { dados: JSON.parse(String(init?.body)).dados, versao: 4 } }),
    });
    await act(async () => {
      render(<DuracaoDosVideos />);
    });
    const padrao = await screen.findByRole("radio", { name: /Padrão/ });
    expect(padrao.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Curto/ }));
    await screen.findByText(/Os roteiros da próxima pauta saem com 30 a 45 s/);
    const put = chamadas.find((c) => c.chave === "PUT /api/conta/contexto")!.corpo as { versaoEsperada: number; dados: Record<string, unknown> };
    expect(put).toEqual({ versaoEsperada: 3, dados: { perfil_alvo: "founder", objetivos: ["autoridade"], duracao_video: "curto" } });
    expect(screen.getByRole("radio", { name: /Curto/ }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("avisos por e-mail", () => {
  it("liga e desliga cada aviso; erro volta ao estado de antes", async () => {
    const chamadas = servidor({
      "GET /api/conta/avisos": () => ({ corpo: { disponivel: true, reuniao: true, primeira_hora: true, linkedin_comentarios: false, perfis_alvo: false } }),
      "PATCH /api/conta/avisos": (init) => {
        const m = JSON.parse(String(init?.body));
        return "perfis_alvo" in m
          ? { status: 500, corpo: { codigo: "erro", erro: "x" } }
          : { corpo: { disponivel: true, reuniao: true, primeira_hora: true, linkedin_comentarios: true, perfis_alvo: false } };
      },
    });
    await act(async () => {
      render(<AvisosPorEmail />);
    });
    const linkedin = await screen.findByRole("switch", { name: "Comentários no LinkedIn" });
    fireEvent.click(linkedin);
    await waitFor(() => expect(linkedin.getAttribute("aria-checked")).toBe("true"));
    expect(chamadas.find((c) => c.chave === "PATCH /api/conta/avisos")!.corpo).toEqual({ linkedin_comentarios: true });
    const perfis = screen.getByRole("switch", { name: "Lembrete dos perfis do LinkedIn" });
    fireEvent.click(perfis);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(perfis.getAttribute("aria-checked")).toBe("false");
  });

  it("desligado no servidor, o bloco não aparece", async () => {
    servidor({ "GET /api/conta/avisos": () => ({ corpo: { disponivel: false, reuniao: false, primeira_hora: false, linkedin_comentarios: false, perfis_alvo: false } }) });
    await act(async () => {
      render(<AvisosPorEmail />);
    });
    expect(screen.queryByText("Avisos por e-mail")).toBeNull();
  });

  it("sem a rota, o bloco não aparece", async () => {
    servidor({});
    await act(async () => {
      render(<AvisosPorEmail />);
    });
    expect(screen.queryByText("Avisos por e-mail")).toBeNull();
  });
});

describe("perfis-alvo do LinkedIn", () => {
  it("só aceita link do LinkedIn", () => {
    expect(linkDoLinkedin("linkedin.com/in/ana")).toBe("https://linkedin.com/in/ana");
    expect(linkDoLinkedin("https://www.linkedin.com/posts/x")).toBe("https://www.linkedin.com/posts/x");
    expect(linkDoLinkedin("instagram.com/ana")).toBeNull();
  });

  it("o post colado vira rascunho com Copiar e Abrir o post; nunca Publicar", async () => {
    const chamadas = servidor({
      "GET /api/conta/perfis-alvo": () => ({
        corpo: { perfis: [{ id: "11111111-1111-4111-8111-111111111111", nome: "Ana Lima", url: "https://linkedin.com/in/ana", motivo: "cliente ideal", ativo: true, ultimo_lembrete: null, criado_em: "" }], rascunhos_hoje: 2, limite_dia: 10 },
      }),
      "POST /api/conta/perfis-alvo/rascunho": () => ({ corpo: { comentario: "Concordo com o ponto do prazo. Na contabilidade a gente vê o mesmo quando o cliente deixa a nota para o fim do mês.", rascunhos_hoje: 3, limite_dia: 10 } }),
    });
    await act(async () => {
      render(<PerfisAlvo />);
    });
    await screen.findByRole("link", { name: "Ana Lima" });
    expect(screen.getByText("2 de 10 hoje")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("De quem é o post"), { target: { value: "11111111-1111-4111-8111-111111111111" } });
    fireEvent.change(screen.getByLabelText("Link do post"), { target: { value: "linkedin.com/posts/ana-prazo" } });
    fireEvent.change(screen.getByLabelText("Texto do post"), { target: { value: "Prazo de imposto não é surpresa." } });
    fireEvent.click(screen.getByRole("button", { name: "Escrever o comentário" }));
    await screen.findByDisplayValue(/Concordo com o ponto do prazo/);
    expect(chamadas.find((c) => c.chave === "POST /api/conta/perfis-alvo/rascunho")!.corpo).toEqual({
      link: "https://linkedin.com/posts/ana-prazo",
      texto: "Prazo de imposto não é surpresa.",
      perfil_id: "11111111-1111-4111-8111-111111111111",
    });
    expect(screen.getByRole("button", { name: "Copiar" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir o post" }).getAttribute("href")).toBe("https://linkedin.com/posts/ana-prazo");
    expect(screen.queryByRole("button", { name: /publicar/i })).toBeNull();
    expect(screen.getByText("3 de 10 hoje")).toBeTruthy();
  });
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

describe("Rodada 8: aviso de 3 min no Publicar Reels e home de quem tem conta", () => {
  const acoes = { checar: () => new Promise<never>(() => {}), publicar: vi.fn(), cancelarAgendamento: vi.fn(), reagendar: vi.fn() };

  it("Publicar Reels avisa acima de 3 min e fica quieto abaixo", () => {
    const { rerender } = render(<PublicarReels legendaInicial="Legenda" acoes={acoes as never} duracaoS={195} />);
    expect(screen.getByText(/Este vídeo tem 3min15s\. Acima de 3 minutos/)).toBeTruthy();
    rerender(<PublicarReels legendaInicial="Legenda" acoes={acoes as never} duracaoS={58} />);
    expect(screen.queryByText(/Acima de 3 minutos/)).toBeNull();
  });

  it("logado: a home troca 'Começar agora' por 'Abrir meu painel', que vai para /app", async () => {
    servidor({ "GET /api/auth/session": () => ({ corpo: { enabled: true, authenticated: true, user: { email: "a@b.com" } } }) });
    await act(async () => {
      render(
        <>
          <BotaoComecar className="x" />
          <Estudio cabecalho={null} exemplos={[]} />
        </>,
      );
    });
    const links = await screen.findAllByRole("link", { name: "Abrir meu painel" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/app", "/app"]);
    expect(screen.queryByText("Começar agora")).toBeNull();
    expect(screen.getByRole("button", { name: "Começar por outro site" })).toBeTruthy();
  });

  it("visitante segue vendo 'Começar agora'", async () => {
    servidor({ "GET /api/auth/session": () => ({ corpo: { enabled: true, authenticated: false } }) });
    await act(async () => {
      render(<Estudio cabecalho={null} exemplos={[]} />);
    });
    expect(screen.getByRole("button", { name: "Começar agora" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Abrir meu painel" })).toBeNull();
  });
});
