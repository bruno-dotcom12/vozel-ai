// @vitest-environment jsdom
// Auditoria da noite (B2): sem site, o link da pauta tem que abrir a pauta. O endereço de quem não tem site leva
// semsite=1 (ou o url do perfil montado, sem-site.social.ai/<slug>, nos links de "Suas pautas" e do e-mail de domingo);
// com pauta= junto, a pauta da conta (ou do aparelho) abre antes de qualquer formulário.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AppMvp } from "@/components/app/AppMvp";
import { dadosDaBusca } from "@/lib/client/parametros";
import { guardarPautaLocal, pautaDaUrl } from "@/lib/client/pautas";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const SLUG = "sem-site.social.ai/pata-mansa-creche-e-banho-h27ivm";
const pauta = (id: string): Analise =>
  ({ ...DEMOS[0], id, origem: "ia", criadoEm: "2026-10-02T04:38:20.000Z", brand: { ...DEMOS[0].brand, dominio: SLUG, url: `https://${SLUG}`, sem_site: true } }) as Analise;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function contaCom(pautas: Record<string, Analise>) {
  vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
  vi.stubGlobal("fetch", vi.fn(async (entrada: string) => {
    const caminho = String(entrada);
    const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
    if (caminho === "/api/auth/session") return ok({ enabled: true, authenticated: true, user: { email: "a@b.com" } });
    const id = caminho.match(/^\/api\/conta\/pautas\/([^?/]+)$/)?.[1];
    if (id) return pautas[id] ? ok({ analise: pautas[id], decisoes: [], cenas: [], personalizacoes: {} }) : { ok: false, status: 404, json: async () => ({ erro: "Pauta não encontrada." }) };
    if (caminho.startsWith("/api/conta/pautas?")) return ok({ pautas: [] });
    return new Promise(() => {});
  }));
}

describe("B2: sem site, o link abre a pauta", () => {
  it("semsite=1 com pauta= e conta: abre a pauta da conta, não o formulário da empresa", async () => {
    contaCom({ "PO64-D5h": pauta("PO64-D5h") });
    window.history.replaceState(null, "", "/app?semsite=1&pauta=PO64-D5h");
    render(<AppMvp dados={dadosDaBusca({ semsite: "1", pauta: "PO64-D5h" })} totalVirais={10} exemplos={[]} conta pauta="PO64-D5h" />);
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(screen.queryByText("Conta sobre a sua empresa")).toBeNull();
    expect(pautaDaUrl()).toBe("PO64-D5h");
  });

  it("semsite=1 com pauta= e sem conta: abre a pauta guardada no aparelho", async () => {
    guardarPautaLocal(pauta("local-1"));
    window.history.replaceState(null, "", "/app?semsite=1&pauta=local-1");
    render(<AppMvp dados={dadosDaBusca({ semsite: "1", pauta: "local-1" })} totalVirais={10} exemplos={[]} pauta="local-1" />);
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
  });

  it("o link de 'Suas pautas' e do e-mail (url do perfil sem site) é caminho sem site, nunca um site para ler", () => {
    const d = dadosDaBusca({ url: SLUG, pauta: "PO64-D5h" });
    expect(d?.semSite).toBe(true);
    expect(dadosDaBusca({ url: `https://${SLUG}` })?.semSite).toBe(true);
    expect(dadosDaBusca({ url: "cora.com.br" })?.semSite).toBeFalsy();
  });

  it("link de 'Suas pautas' (url do perfil sem site) com conta: abre a pauta, sem 'Análise avulsa'", async () => {
    contaCom({ "PO64-D5h": pauta("PO64-D5h") });
    window.history.replaceState(null, "", `/app?url=${SLUG}&pauta=PO64-D5h`);
    render(<AppMvp dados={dadosDaBusca({ url: SLUG, pauta: "PO64-D5h" })} totalVirais={10} exemplos={[]} conta pauta="PO64-D5h" />);
    expect(await screen.findByRole("button", { name: "Gerar pauta nova" })).toBeTruthy();
    expect(screen.queryByText(/Análise avulsa/)).toBeNull();
  });
});
