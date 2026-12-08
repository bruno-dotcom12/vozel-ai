// @vitest-environment jsdom
// Recarregar a página ou voltar outro dia abre a última pauta do site (conta ou aparelho), com as decisões já feitas,
// e "Gerar pauta nova" leva às perguntas. O id da pauta vai na URL.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppMvp } from "@/components/app/AppMvp";
import { Painel } from "@/components/estudio/Painel";
import { guardarPautaLocal, lerPautaLocal, marcarPautaNaUrl, MAX_PAUTAS_LOCAIS, pautaDaUrl, pautasLocais } from "@/lib/client/pautas";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const base = DEMOS[0];
const pautaDe = (id: string, criadoEm = "2026-09-28T10:00:00.000Z"): Analise => ({ ...base, id, origem: "ia", criadoEm, brand: { ...base.brand, dominio: "cora.com.br" } }) as Analise;

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/app?url=cora.com.br");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("pautas no aparelho e na URL", () => {
  it("guarda a mais nova primeiro e para no limite, tirando as velhas", () => {
    for (let i = 0; i < MAX_PAUTAS_LOCAIS + 3; i++) guardarPautaLocal(pautaDe(`p${i}`));
    const ids = pautasLocais().map((p) => p.id);
    expect(ids).toHaveLength(MAX_PAUTAS_LOCAIS);
    expect(ids[0]).toBe(`p${MAX_PAUTAS_LOCAIS + 2}`);
    expect(lerPautaLocal("p0")).toBeNull();
    expect(lerPautaLocal(`p${MAX_PAUTAS_LOCAIS + 2}`)?.posts.length).toBe(base.posts.length);
    expect(pautasLocais("outro.com")).toEqual([]);
    expect(guardarPautaLocal({ ...pautaDe("demo"), origem: "demo" })).toBe(false);
  });

  it("marca a pauta na URL sem perder o site nem a aba", () => {
    window.history.replaceState(null, "", "/app?url=cora.com.br&aba=calendario");
    marcarPautaNaUrl("abc-123");
    expect(window.location.search).toBe("?url=cora.com.br&aba=calendario&pauta=abc-123");
    expect(pautaDaUrl()).toBe("abc-123");
    marcarPautaNaUrl(null);
    expect(pautaDaUrl()).toBeNull();
  });
});

const DADOS = { url: "cora.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };

function abrirApp(props: Partial<React.ComponentProps<typeof AppMvp>> = {}) {
  return render(<AppMvp dados={DADOS} totalVirais={10} exemplos={[]} {...props} />);
}

describe("/app abre a pauta guardada", () => {
  it("sem conta: abre a última pauta do site guardada no aparelho e põe o id na URL; Gerar pauta nova leva às perguntas", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    guardarPautaLocal(pautaDe("velha", "2026-09-20T10:00:00.000Z"));
    guardarPautaLocal(pautaDe("ultima"));
    abrirApp();
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(pautaDaUrl()).toBe("ultima");
    expect(screen.getByText(/a última que você fez/)).toBeTruthy();
    expect(document.title).toBe(`Pauta da ${base.brand.nome} · vozel.ai`);
    fireEvent.click(screen.getByRole("button", { name: "Gerar pauta nova" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Gerar pauta nova" })).toBeNull());
    expect(pautaDaUrl()).toBeNull();
  });

  it("sem conta e sem pauta guardada: segue para as perguntas como sempre", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    abrirApp();
    await waitFor(() => expect(screen.queryByText("Abrindo sua última pauta…")).toBeNull());
    expect(screen.queryByRole("button", { name: "Gerar pauta nova" })).toBeNull();
  });

  it("com conta: abre a última pauta do site pela rota, com as decisões que já estavam feitas", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    const analise = pautaDe("da-conta");
    const pedidos: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => {
        const caminho = String(entrada);
        pedidos.push(caminho);
        const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
        if (caminho === "/api/auth/session") return ok({ enabled: true, authenticated: true, user: { email: "a@b.com" } });
        if (caminho.startsWith("/api/conta/pautas?")) return ok({ pautas: [{ id: "da-conta", site: "cora.com.br", nome: "Cora", criado_em: analise.criadoEm, posts: 6, capa: null, aprovados: 1, recusados: 0, editados: 0 }] });
        if (caminho === "/api/conta/pautas/da-conta")
          return ok({ analise, decisoes: [{ tipo: "post", post_id: analise.posts[0].id, decisao: "aprovado", motivos: [], motivo_livre: null, edicao: null, atualizado_em: "x" }], cenas: [], personalizacoes: {} });
        return new Promise(() => {});
      }),
    );
    abrirApp({ conta: true });
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(pedidos.some((p) => p.startsWith("/api/conta/pautas?") && p.includes("site=cora.com.br"))).toBe(true);
    expect(pautaDaUrl()).toBe("da-conta");
    expect(await screen.findByText(/1 de \d+ decididos/)).toBeTruthy();
  });

  it("com conta e ?aba=memoria sem pauta: reabre a última pauta e fica em Sobre você", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria");
    const analise = pautaDe("da-conta");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => {
        const caminho = String(entrada);
        const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
        if (caminho === "/api/auth/session") return ok({ enabled: true, authenticated: true, user: { email: "a@b.com" } });
        if (caminho.startsWith("/api/conta/pautas?")) return ok({ pautas: [{ id: "da-conta", site: "cora.com.br", nome: "Cora", criado_em: analise.criadoEm, posts: 6, capa: null, aprovados: 0, recusados: 0, editados: 0 }] });
        if (caminho === "/api/conta/pautas/da-conta") return ok({ analise, decisoes: [], cenas: [], personalizacoes: {} });
        return new Promise(() => {});
      }),
    );
    abrirApp({ conta: true });
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(window.location.search).toContain("aba=memoria");
    expect(await screen.findByRole("heading", { name: "O que sabemos sobre você" })).toBeTruthy();
  });

  it("com ?pauta= na URL abre essa pauta, não a última", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    const analise = pautaDe("antiga");
    const pedidos: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => {
        const caminho = String(entrada);
        pedidos.push(caminho);
        const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
        if (caminho === "/api/auth/session") return ok({ enabled: true, authenticated: true, user: { email: "a@b.com" } });
        if (caminho === "/api/conta/pautas/antiga") return ok({ analise, decisoes: [], cenas: [], personalizacoes: {} });
        return new Promise(() => {});
      }),
    );
    abrirApp({ conta: true, pauta: "antiga" });
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(pedidos.some((p) => p.startsWith("/api/conta/pautas?"))).toBe(false);
  });

  it("com conta, a pauta é pedida junto com a sessão, sem esperar a resposta dela; e só uma vez", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    const analise = pautaDe("antiga");
    const pedidos: string[] = [];
    let soltarSessao: () => void = () => {};
    const sessao = new Promise<void>((r) => (soltarSessao = r));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => {
        const caminho = String(entrada);
        pedidos.push(caminho);
        const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
        if (caminho === "/api/auth/session") return sessao.then(() => ok({ enabled: true, authenticated: true, user: { email: "a@b.com" } }));
        if (caminho === "/api/conta/pautas/antiga") return ok({ analise, decisoes: [], cenas: [], personalizacoes: {} });
        return new Promise(() => {});
      }),
    );
    abrirApp({ conta: true, pauta: "antiga" });
    // A sessão ainda não respondeu e a pauta já foi pedida.
    await waitFor(() => expect(pedidos).toContain("/api/conta/pautas/antiga"));
    expect(screen.getByRole("status").textContent).toMatch(/Abrindo sua última pauta/);
    soltarSessao();
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(pedidos.filter((p) => p === "/api/conta/pautas/antiga")).toHaveLength(1);
  });

  it("com conta e sem login, a busca adiantada é descartada: nada da conta abre", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => {
        const caminho = String(entrada);
        if (caminho === "/api/auth/session") return { ok: true, status: 200, json: async () => ({ enabled: true, authenticated: false }) };
        if (caminho.startsWith("/api/conta/")) return { ok: false, status: 401, json: async () => ({ erro: "Sessão inválida ou expirada.", codigo: "unauthorized" }) };
        return new Promise(() => {});
      }),
    );
    abrirApp({ conta: true, pauta: "antiga" });
    expect(await screen.findByRole("heading", { name: "Entre para guardar suas respostas" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gerar pauta nova" })).toBeNull();
  });
});

describe("personalizações do cartão guardadas na conta", () => {
  it("a pauta reaberta traz o texto editado; mudar a cor grava na conta", async () => {
    const analise = pautaDe("com-pers");
    const post = analise.posts[0];
    const puts: { caminho: string; corpo: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          puts.push({ caminho: String(entrada), corpo: JSON.parse(String(init.body)) });
          return { ok: false, status: 503, json: async () => ({ codigo: "indisponivel" }) }; // sem a migração: segue sem erro
        }
        return new Promise(() => {});
      }),
    );
    render(
      <Painel
        analise={analise}
        aba="calendario"
        onAba={() => {}}
        aprender
        daConta={{ analise, decisoes: [], cenas: [], personalizacoes: { [post.id]: { edicao: { gancho: "Gancho que o founder escreveu" } } } }}
      />,
    );
    // Rodada 8: o calendário mostra a semana em linhas (com o gancho editado); o cartão inteiro abre ao tocar.
    fireEvent.click(screen.getByRole("button", { name: /^Post 1, postar às 19:00 no Instagram: Gancho que o founder escreveu/ }));
    expect(screen.getAllByRole("heading", { name: "Gancho que o founder escreveu" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Mais opções" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Editar texto" })[0]);
    fireEvent.click(screen.getAllByRole("radio", { name: /Usar a cor/ })[1]);
    await waitFor(() => expect(puts).toHaveLength(1), { timeout: 3000 });
    expect(puts[0]).toMatchObject({ caminho: `/api/conta/pautas/com-pers/personalizacoes`, corpo: { post_id: post.id, personalizacao: { edicao: { gancho: "Gancho que o founder escreveu" } } } });
    expect((puts[0].corpo as { personalizacao: { cor: string } }).personalizacao.cor).toMatch(/^#/);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
