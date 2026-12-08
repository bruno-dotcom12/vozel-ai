// @vitest-environment jsdom
// Rodada 17, Fase 2 (Vitral): "Próximas histórias" no resumo de "Gerar pauta nova". São as outras histórias que ficaram
// fora dos posts (o motor guarda `outra_historia`): cada uma com "Fazer um post sobre isso" (a pauta nova leva a história
// no pedido, em `historia_pedida`) e "Descartar" (a rota guarda, e o motor para de usá-la). Formato da rota combinado
// com a Forja: GET /api/conta/historias → { historias: [{ id, texto }] }; POST { id, acao: "descartar" } → { ok: true }.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import type { ControleConta } from "@/components/onboarding/useConta";
import { avisarCreditosMudaram as zerarCreditos } from "@/lib/client/creditos";
import { CONTATO_CREDITOS, PRECOS_PADRAO } from "@/lib/creditos/contrato";
import type { BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const DADOS = { url: "recallo.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [], perfil: "empresa" as const };
const H1 = { id: "h-aaaaaaaaaa", texto: "A recepcionista que pediu o documento errado e o cliente voltou três vezes." };
const H2 = { id: "h-bbbbbbbbbb", texto: "O mês em que a agenda lotou por causa de uma indicação." };

// O que a conta já guarda: o resumo confirmado da última vez (a pauta nova gera sem refazer a leitura do negócio).
const salvas = {
  founder: {},
  perfil_alvo: "empresa",
  objetivos: ["gerar_clientes"],
  formatos_permitidos: ["carrossel"],
  proibicoes: [],
  inspiracoes: [],
  concorrentes: [],
  noticias: [],
  conhecimento_founder: { problema_cliente: "Paciente esquece consulta" },
  contexto_empresa: {
    versao: 1,
    empresa: "recallo.com.br",
    revisao: 1,
    materiais: [],
    entendimento: { negocio: "Lembretes", segmento: "Saúde", publico: "Clínicas", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" },
  },
};

function contaFalsa(): ControleConta {
  return { fase: "dentro", email: "a@b.com", entrou: vi.fn(), sair: vi.fn(async () => {}), esperarConta: async () => ({ contexto: null, perfis: {} }), salvar: vi.fn(), salvarAgora: vi.fn(async () => {}), salvarPerfis: vi.fn() };
}

type Resposta = { status?: number; corpo: unknown };
/** O servidor de mentira: créditos, marca e /api/conta/historias; guarda o que a tela mandou. */
function servidor(opcoes: { historias?: { id: string; texto: string }[]; get?: Resposta; post?: Resposta } = {}) {
  let historias = [...(opcoes.historias ?? [H1, H2])];
  const chamadas: { metodo: string; caminho: string; corpo?: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const caminho = String(url);
      const metodo = init?.method ?? "GET";
      const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      chamadas.push({ metodo, caminho, corpo });
      const responde = (r: Resposta) => new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
      if (caminho.startsWith("/api/conta/creditos")) return responde({ corpo: { saldo: { saldo: 50, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 50 }, precos: PRECOS_PADRAO, contato: CONTATO_CREDITOS } });
      if (caminho === "/api/brand") return responde({ corpo: recallo as BrandProfile });
      if (caminho === "/api/conta/historias") {
        if (metodo === "POST") {
          if (opcoes.post) return responde(opcoes.post);
          historias = historias.filter((h) => h.id !== corpo?.id);
          return responde({ corpo: { ok: true } });
        }
        return responde(opcoes.get ?? { corpo: { historias } });
      }
      return responde({ status: 404, corpo: { erro: "não achei" } });
    }),
  );
  return chamadas;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("socialai:preferencias:recallo.com.br", JSON.stringify(salvas));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  zerarCreditos();
  vi.unstubAllGlobals();
});

function abrir(onGerar = vi.fn(), conta: ControleConta | undefined = contaFalsa()) {
  const r = render(<TelaAjustes dados={DADOS} onGerar={onGerar} rapido nova conta={conta} />);
  return { onGerar, ...r };
}
const secao = async () => (await screen.findByRole("heading", { name: "Próximas histórias" })).closest("section") as HTMLElement;
const linha = (s: HTMLElement, h: { texto: string }) => within(s).getByText(h.texto).closest("li") as HTMLElement;
const preferenciasEnviadas = (onGerar: ReturnType<typeof vi.fn>) => onGerar.mock.calls[0][0] as Record<string, unknown>;

describe("Próximas histórias", () => {
  it("lista as histórias guardadas, cada uma com 'Fazer um post sobre isso' e 'Descartar'", async () => {
    servidor();
    abrir();
    const s = await secao();
    expect(within(s).getAllByRole("listitem")).toHaveLength(2);
    for (const h of [H1, H2]) {
      const li = linha(s, h);
      expect(within(li).getByRole("button", { name: "Fazer um post sobre isso" })).toBeTruthy();
      expect(within(li).getByRole("button", { name: "Descartar" })).toBeTruthy();
    }
    expect(s.textContent).not.toMatch(/—|grátis|outra_historia|historias_guardadas/i);
  });

  it("sem histórias, ou sem a rota no ar, a seção não aparece", async () => {
    servidor({ historias: [] });
    const { unmount } = abrir();
    await screen.findByText("Esta pauta usa 10 créditos.");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Próximas histórias" })).toBeNull());
    unmount();
    servidor({ get: { status: 404, corpo: { erro: "não achei" } } });
    abrir();
    await screen.findByText("Esta pauta usa 10 créditos.");
    expect(screen.queryByRole("heading", { name: "Próximas histórias" })).toBeNull();
  });

  it("sem conta, nem pergunta pela rota", async () => {
    const chamadas = servidor();
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} rapido nova />);
    await screen.findByText("Esta pauta usa 10 créditos.");
    expect(chamadas.some((c) => c.caminho === "/api/conta/historias")).toBe(false);
    expect(screen.queryByRole("heading", { name: "Próximas histórias" })).toBeNull();
  });

  it("Descartar pergunta antes (não volta para as próximas pautas); Voltar não descarta", async () => {
    const chamadas = servidor();
    abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Descartar" }));
    expect(within(linha(s, H1)).getByText("Descartar esta história? Ela deixa de aparecer nas próximas pautas.")).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/api/conta/historias")).toBe(false);
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Voltar" }));
    expect(within(linha(s, H1)).getByRole("button", { name: "Fazer um post sobre isso" })).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/api/conta/historias")).toBe(false);
  });

  it("depois de confirmar, Descartar manda o pedido e tira a história da lista", async () => {
    const chamadas = servidor();
    abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Descartar" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Sim, descartar" }));
    await waitFor(() => expect(within(s).queryByText(H1.texto)).toBeNull());
    expect(chamadas.filter((c) => c.metodo === "POST" && c.caminho === "/api/conta/historias")).toEqual([{ metodo: "POST", caminho: "/api/conta/historias", corpo: { id: H1.id, acao: "descartar" } }]);
    expect(within(s).getByText(H2.texto)).toBeTruthy();
  });

  it("se não deu para descartar, a história volta e a tela avisa", async () => {
    servidor({ post: { status: 500, corpo: { erro: "Não deu para guardar agora." } } });
    abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Descartar" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Sim, descartar" }));
    expect((await within(s).findByRole("alert")).textContent).toContain("Não deu para descartar agora. Tente de novo.");
    expect(within(s).getByText(H1.texto)).toBeTruthy();
  });

  it("história que já saiu da lista (404, por exemplo já virou pauta): some da tela, sem alarme", async () => {
    servidor({ post: { status: 404, corpo: { codigo: "not_found", erro: "Essa história não está mais na lista." } } });
    abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Descartar" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Sim, descartar" }));
    await waitFor(() => expect(within(s).queryByText(H1.texto)).toBeNull());
    expect(within(s).queryByRole("alert")).toBeNull();
    expect(within(s).getByText(H2.texto)).toBeTruthy();
  });

  it("descartar ainda sem a migração no banco (503): a história fica e a tela diz que ainda não dá", async () => {
    servidor({ post: { status: 503, corpo: { codigo: "dependency_unavailable", erro: "Serviço indisponível." } } });
    abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Descartar" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Sim, descartar" }));
    expect((await within(s).findByRole("alert")).textContent).toBe("Ainda não dá para descartar histórias aqui. Tente mais tarde.");
    expect(within(s).getByText(H1.texto)).toBeTruthy();
  });

  it("'Fazer um post sobre isso' marca uma história só; 'Gerar a pauta' leva a escolhida em historia_pedida", async () => {
    servidor();
    const { onGerar } = abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Fazer um post sobre isso" }));
    expect(within(linha(s, H1)).getByText("Entra na pauta nova.")).toBeTruthy();
    // escolher outra troca a marca: só uma entra
    fireEvent.click(within(linha(s, H2)).getByRole("button", { name: "Fazer um post sobre isso" }));
    expect(within(linha(s, H2)).getByText("Entra na pauta nova.")).toBeTruthy();
    expect(within(linha(s, H1)).queryByText("Entra na pauta nova.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await waitFor(() => expect(onGerar).toHaveBeenCalledTimes(1));
    expect(preferenciasEnviadas(onGerar).historia_pedida).toBe(H2.texto);
  });

  it("a história pedida vale só para aquela pauta: não vai para as preferências guardadas (aparelho e conta)", async () => {
    servidor();
    const conta = contaFalsa();
    const { onGerar } = abrir(vi.fn(), conta);
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Fazer um post sobre isso" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await waitFor(() => expect(onGerar).toHaveBeenCalledTimes(1));
    expect(preferenciasEnviadas(onGerar).historia_pedida).toBe(H1.texto);
    expect(localStorage.getItem("socialai:preferencias:recallo.com.br")).not.toContain("historia_pedida");
    const salvas = (conta.salvar as ReturnType<typeof vi.fn>).mock.calls;
    expect(salvas.length).toBeGreaterThan(0);
    for (const [p] of salvas) expect("historia_pedida" in p).toBe(false);
  });

  it("a história escolhida vai ao pedido com no máximo 300 caracteres (o limite do campo)", async () => {
    const longa = { id: "h-cccccccccc", texto: `${"Uma história comprida. ".repeat(30)}Fim.` };
    servidor({ historias: [longa] });
    const { onGerar } = abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, longa)).getByRole("button", { name: "Fazer um post sobre isso" }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await waitFor(() => expect(onGerar).toHaveBeenCalledTimes(1));
    expect(longa.texto.length).toBeGreaterThan(300);
    expect(preferenciasEnviadas(onGerar).historia_pedida).toBe(longa.texto.slice(0, 300));
  });

  it("'Tirar' desfaz a escolha, e sem escolha o pedido não leva historia_pedida", async () => {
    servidor();
    const { onGerar } = abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Fazer um post sobre isso" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Tirar" }));
    expect(within(linha(s, H1)).queryByText("Entra na pauta nova.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await waitFor(() => expect(onGerar).toHaveBeenCalledTimes(1));
    expect("historia_pedida" in preferenciasEnviadas(onGerar)).toBe(false);
  });

  it("descartar a história que estava escolhida tira a escolha do pedido", async () => {
    servidor();
    const { onGerar } = abrir();
    const s = await secao();
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Fazer um post sobre isso" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Descartar" }));
    fireEvent.click(within(linha(s, H1)).getByRole("button", { name: "Sim, descartar" }));
    await waitFor(() => expect(within(s).queryByText(H1.texto)).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await waitFor(() => expect(onGerar).toHaveBeenCalledTimes(1));
    expect("historia_pedida" in preferenciasEnviadas(onGerar)).toBe(false);
  });
});
