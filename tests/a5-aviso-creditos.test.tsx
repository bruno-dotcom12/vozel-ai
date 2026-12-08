// @vitest-environment jsdom
// Auditoria da noite (A1 e A5): créditos honestos na tela. O onboarding é um custo só (a primeira pauta, 15), anunciado
// no topo do primeiro passo; sem saldo para ela, o aviso aparece ali, antes de a pessoa preencher tudo (e não só no
// passo 5 de 6). "Gerar pauta nova" usa o preço da pauta nova (10) e avisa quando o saldo não cobre.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import { AppMvp } from "@/components/app/AppMvp";
import { avisarCreditosMudaram as zerarCreditos } from "@/lib/client/creditos";
import { URL_SEM_SITE } from "@/lib/client/parametros";
import { CONTATO_CREDITOS, PRECOS_PADRAO } from "@/lib/creditos/contrato";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const DADOS = { url: "recallo.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };
const creditos = (saldo: number) => ({ saldo: { saldo, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 100 - saldo }, precos: PRECOS_PADRAO, contato: CONTATO_CREDITOS });
const salvas = { founder: {}, objetivos: ["gerar_clientes"], formatos_permitidos: ["carrossel"], proibicoes: [], inspiracoes: [], concorrentes: [], noticias: [], conhecimento_founder: { problema_cliente: "Paciente esquece consulta" } };

function rotas(saldo: number | null, extra: Record<string, unknown> = {}) {
  const respostas: Record<string, unknown> = {
    "/api/brand": recallo as BrandProfile,
    "/api/inferir": {},
    "/api/concorrentes": { sugestoes: [] },
    "/api/contexto": { entendimento: { negocio: "Lembretes", segmento: "Saúde", publico: "Clínicas", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" } },
    ...extra,
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/conta/creditos")) return new Response(JSON.stringify(saldo === null ? { saldo: null, precos: PRECOS_PADRAO, contato: CONTATO_CREDITOS } : creditos(saldo)), { status: 200 });
    const r = respostas[u];
    if (typeof r === "function") return (r as () => Response)();
    return new Response(JSON.stringify(r ?? { erro: "não achei" }), { status: r ? 200 : 404 });
  }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  zerarCreditos();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("onboarding: um custo só, anunciado no primeiro passo", () => {
  it("com saldo: o primeiro passo anuncia o custo da primeira pauta, com a leitura e a pesquisa incluídas", async () => {
    rotas(100);
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} />);
    const anuncio = await screen.findByText(/A primeira pauta usa 15 créditos/);
    expect(anuncio.textContent).toMatch(/leitura do seu negócio, a pesquisa do seu mercado e as capas/);
    expect(anuncio.textContent).not.toMatch(/—|grátis/i);
  });

  it("sem saldo para a primeira pauta: o aviso com o saldo e o contato fica no topo do primeiro passo", async () => {
    rotas(12);
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} />);
    const aviso = await screen.findByText(/A primeira pauta usa 15 créditos e você tem 12/);
    expect(aviso.closest("[role=status]")?.textContent).toContain(CONTATO_CREDITOS);
  });

  it("sem site: o anúncio também abre o primeiro passo (a tela da empresa)", async () => {
    rotas(100);
    render(<TelaAjustes dados={{ ...DADOS, url: URL_SEM_SITE, semSite: true }} onGerar={vi.fn()} />);
    expect(await screen.findByText(/A primeira pauta usa 15 créditos/)).toBeTruthy();
  });

  it("créditos fora do ar (sem conta): nada aparece", async () => {
    rotas(null);
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} />);
    await screen.findByRole("heading", { level: 1 });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/primeira pauta usa/)).toBeNull();
  });

  it("pauta nova (resumo rápido): cobra e mostra o preço da pauta nova, sem o anúncio do onboarding", async () => {
    localStorage.setItem("socialai:preferencias:recallo.com.br", JSON.stringify(salvas));
    rotas(50);
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} rapido nova />);
    expect(await screen.findByText("Esta pauta usa 10 créditos.")).toBeTruthy();
    expect(screen.queryByText(/primeira pauta usa/)).toBeNull();
  });
});

describe("'Gerar pauta nova' sem saldo", () => {
  const pauta = { ...DEMOS[0], id: "p-1", origem: "ia", criadoEm: "2026-10-02T04:38:20.000Z" } as Analise;
  function abrir(saldo: number) {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
    rotas(saldo, {
      "/api/auth/session": { enabled: true, authenticated: true, user: { email: "a@b.com" } },
      "/api/conta/pautas/p-1": { analise: pauta, decisoes: [], cenas: [], personalizacoes: {} },
    });
    window.history.replaceState(null, "", "/app?pauta=p-1");
    render(<AppMvp dados={null} totalVirais={10} exemplos={[]} conta pauta="p-1" />);
  }

  it("saldo abaixo do preço da pauta nova: o aviso aparece junto do botão", async () => {
    abrir(5);
    await screen.findByRole("button", { name: "Gerar pauta nova" });
    const aviso = await screen.findByText(/Uma pauta nova usa 10 créditos e você tem 5/);
    expect(aviso.closest("[role=status]")?.textContent).toContain(CONTATO_CREDITOS);
  });

  it("com saldo: nenhum aviso", async () => {
    abrir(40);
    await screen.findByRole("button", { name: "Gerar pauta nova" });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/Uma pauta nova usa/)).toBeNull();
  });
});
