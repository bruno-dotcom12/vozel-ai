// @vitest-environment jsdom
// A página recarregou enquanto uma resposta da entrevista ainda era guardada no servidor (gravação "pendente"):
// a pergunta mostra "Estamos guardando a sua resposta" em vez de pedir de novo, e segue quando o servidor termina.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EntrevistaSemana } from "@/components/gravacao/EntrevistaSemana";
import { respostasGuardando, type EntrevistaDaSemana, type GravacaoListada } from "@/lib/client/gravacao";

vi.mock("@/components/gravacao/Gravador", () => ({
  Gravador: ({ pergunta }: { pergunta: string }) => (
    <button type="button" data-gravar>
      Gravar: {pergunta}
    </button>
  ),
}));

const ENTREVISTA_ID = "11111111-1111-4111-8111-111111111111";
const G1 = "22222222-2222-4222-8222-222222222222";
const AGORA = Date.parse("2026-09-28T12:00:00.000Z");

const entrevista = (respostas: EntrevistaDaSemana["respostas"] = {}): EntrevistaDaSemana => ({
  id: ENTREVISTA_ID,
  semana: "2026-09-28",
  perguntas: [
    { id: "historia", texto: "Conte um cliente que quase desistiu.", motivo: "" },
    { id: "opiniao", texto: "O que o seu mercado entende errado?", motivo: "" },
  ],
  respostas,
  status: "aberta",
});

const gravacao = (extra: Partial<GravacaoListada>): GravacaoListada => ({
  id: G1,
  status: "pendente",
  pergunta: "Conte um cliente que quase desistiu.",
  entrevista_id: ENTREVISTA_ID,
  criado_em: new Date(AGORA - 60_000).toISOString(),
  ...extra,
});

describe("respostas que ainda estão sendo guardadas", () => {
  it("liga a gravação pendente à pergunta pelo texto", () => {
    expect(respostasGuardando(entrevista(), [gravacao({})], AGORA)).toEqual({ historia: G1 });
  });

  it("vale só a gravação mais nova da pergunta", () => {
    const antiga = gravacao({ id: "g-antiga", criado_em: new Date(AGORA - 120_000).toISOString() });
    const nova = gravacao({ id: "g-nova", status: "erro", criado_em: new Date(AGORA - 30_000).toISOString() });
    expect(respostasGuardando(entrevista(), [antiga, nova], AGORA)).toEqual({});
  });

  it("ignora pergunta já respondida, gravação parada há mais de 10 min e de outra entrevista", () => {
    const respondida = entrevista({ historia: { tipo: "texto", texto: "x", em: "2026-09-28T11:00:00.000Z" } });
    expect(respostasGuardando(respondida, [gravacao({})], AGORA)).toEqual({});
    expect(respostasGuardando(entrevista(), [gravacao({ criado_em: new Date(AGORA - 11 * 60_000).toISOString() })], AGORA)).toEqual({});
    expect(respostasGuardando(entrevista(), [gravacao({ entrevista_id: "outra" })], AGORA)).toEqual({});
  });
});

type Situacao = { status: "pendente" | "transcrita" | "erro"; erro?: string | null };
/** Servidor de mentira: entrevista, lista de gravações e a situação da gravação, que o teste muda no meio. */
function servidor(opcoes: { gravacoes: GravacaoListada[]; situacao: Situacao; registradaAoTerminar?: boolean }) {
  const estado = { situacao: opcoes.situacao, respostas: {} as EntrevistaDaSemana["respostas"] };
  const chamadas: string[] = [];
  const ok = (corpo: unknown) => ({ ok: true, status: 200, json: async () => corpo });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: string, init?: RequestInit) => {
      const caminho = String(entrada);
      chamadas.push(`${init?.method ?? "GET"} ${caminho}`);
      if (caminho === "/api/conta/entrevista" && init?.method === "POST") {
        const c = JSON.parse(String(init.body));
        estado.respostas = { ...estado.respostas, [c.pergunta_id]: { tipo: "gravacao", gravacao_id: c.gravacao_id, em: "agora" } };
        return ok({ entrevista: entrevista(estado.respostas) });
      }
      if (caminho === "/api/conta/entrevista") return ok({ entrevista: entrevista(estado.respostas) });
      if (caminho.startsWith("/api/conta/gravacoes?")) return ok({ gravacoes: opcoes.gravacoes });
      if (caminho === `/api/conta/gravacoes/${G1}`) {
        const s = estado.situacao;
        if (s.status === "transcrita" && opcoes.registradaAoTerminar)
          estado.respostas = { ...estado.respostas, historia: { tipo: "gravacao", gravacao_id: G1, em: "agora" } };
        return ok({ gravacao: { id: G1, status: s.status, erro: s.erro ?? null, duracao_s: 40, transcricao: null } });
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }),
  );
  return { estado, chamadas };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("EntrevistaSemana depois de recarregar a página", () => {
  it("mostra que está guardando e segue para a próxima quando o servidor termina", async () => {
    const s = servidor({ gravacoes: [gravacao({ criado_em: new Date().toISOString() })], situacao: { status: "pendente" }, registradaAoTerminar: true });
    render(<EntrevistaSemana />);
    expect(await screen.findByText(/Estamos guardando a sua resposta/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Conte um cliente que quase desistiu." })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gravar:/ })).toBeNull();
    expect(s.chamadas).toContain(`GET /api/conta/gravacoes?fonte=entrevista&entrevista_id=${ENTREVISTA_ID}&limite=30`);

    s.estado.situacao = { status: "transcrita" };
    expect(await screen.findByRole("heading", { name: "O que o seu mercado entende errado?" }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("1 de 2 respondidas")).toBeTruthy();
    // O servidor já tinha registrado a resposta: nada é mandado de novo.
    expect(s.chamadas.some((c) => c.startsWith("POST /api/conta/entrevista"))).toBe(false);
  });

  it("dá para responder a próxima enquanto isso, sem perder o lugar quando a primeira termina", async () => {
    const s = servidor({ gravacoes: [gravacao({ criado_em: new Date().toISOString() })], situacao: { status: "pendente" } });
    render(<EntrevistaSemana />);
    await screen.findByText(/Estamos guardando a sua resposta/);
    fireEvent.click(screen.getByRole("button", { name: "Responder a próxima enquanto isso" }));
    expect(screen.getByRole("button", { name: "Gravar: O que o seu mercado entende errado?" })).toBeTruthy();

    s.estado.situacao = { status: "transcrita" };
    // Sem registro do servidor, a tela registra a resposta da gravação ela mesma.
    await waitFor(() => expect(s.chamadas.some((c) => c.startsWith("POST /api/conta/entrevista"))).toBe(true), { timeout: 4000 });
    await waitFor(() => expect(screen.getByText("1 de 2 respondidas")).toBeTruthy());
    expect(screen.getByRole("heading", { name: "O que o seu mercado entende errado?" })).toBeTruthy();
  });

  it("se a gravação falhou no servidor, a pergunta volta a pedir a resposta com o motivo", async () => {
    servidor({ gravacoes: [gravacao({ criado_em: new Date().toISOString() })], situacao: { status: "erro", erro: "qualidade:pouca_fala" } });
    render(<EntrevistaSemana />);
    expect(await screen.findByText(/Não conseguimos entender bem esse áudio/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gravar: Conte um cliente que quase desistiu." })).toBeTruthy();
    expect(screen.queryByText(/Estamos guardando a sua resposta/)).toBeNull();
  });

  it("sem gravação pendente (ou sem a lista), pede a resposta como sempre", async () => {
    servidor({ gravacoes: [], situacao: { status: "pendente" } });
    render(<EntrevistaSemana />);
    expect(await screen.findByRole("button", { name: "Gravar: Conte um cliente que quase desistiu." })).toBeTruthy();
    expect(screen.queryByText(/Estamos guardando a sua resposta/)).toBeNull();
  });
});

describe("EntrevistaSemana sempre viva", () => {
  const respondidas = {
    historia: { tipo: "texto" as const, texto: "x", em: "2026-09-28T11:00:00.000Z" },
    opiniao: { tipo: "texto" as const, texto: "y", em: "2026-09-28T11:00:00.000Z" },
  };
  function servidorMais(mais: { status: number; corpo: unknown }) {
    const chamadas: { caminho: string; corpo?: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (caminho: string, init?: RequestInit) => {
        chamadas.push({ caminho, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (caminho === "/api/conta/entrevista/mais") return { ok: mais.status < 300, status: mais.status, json: async () => mais.corpo };
        if (caminho === "/api/conta/entrevista") return { ok: true, status: 200, json: async () => ({ entrevista: { ...entrevista(respondidas), status: "respondida" } }) };
        return { ok: true, status: 200, json: async () => ({ gravacoes: [] }) };
      }),
    );
    return chamadas;
  }

  it("com tudo respondido, 'Quero mais perguntas' traz novas e volta a perguntar", async () => {
    const nova = { ...entrevista(respondidas), perguntas: [...entrevista().perguntas, { id: "bastidor", texto: "Qual bastidor ninguém vê?", motivo: "" }], status: "aberta" };
    const chamadas = servidorMais({ status: 200, corpo: { entrevista: nova } });
    render(<EntrevistaSemana />);
    expect(await screen.findByRole("heading", { name: "Pronto, isso vai para a sua memória." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quero mais perguntas" }));
    expect(await screen.findByRole("heading", { name: "Qual bastidor ninguém vê?" })).toBeTruthy();
    expect(screen.getByText("2 de 3 respondidas")).toBeTruthy();
    expect(chamadas.find((c) => c.caminho === "/api/conta/entrevista/mais")?.corpo).toEqual({ entrevista_id: ENTREVISTA_ID });
  });

  it("servidor sem a rota: o botão some sem erro na tela", async () => {
    servidorMais({ status: 404, corpo: {} });
    render(<EntrevistaSemana />);
    fireEvent.click(await screen.findByRole("button", { name: "Quero mais perguntas" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Quero mais perguntas" })).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("limite do dia: explica e aponta para gravar o que quiser", async () => {
    servidorMais({ status: 429, corpo: { codigo: "limite_perguntas", erro: "Limite." } });
    render(<EntrevistaSemana />);
    fireEvent.click(await screen.findByRole("button", { name: "Quero mais perguntas" }));
    expect(await screen.findByText(/Por hoje chega de perguntas novas/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quero mais perguntas" })).toBeNull();
  });
});

describe("vindo do e-mail de domingo (Responder com um áudio)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("abre na pergunta do e-mail, põe o foco no Gravar e limpa o endereço", async () => {
    window.history.replaceState(null, "", "/app?url=metodo-claro.com&aba=memoria&pergunta=opiniao&gravar=1");
    servidor({ gravacoes: [], situacao: { status: "pendente" } });
    render(<EntrevistaSemana />);
    const gravar = await screen.findByRole("button", { name: "Gravar: O que o seu mercado entende errado?" });
    expect(screen.getByText("Toque em Gravar e fale do seu jeito. Um minuto basta.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(gravar));
    expect(window.location.search).toBe("?url=metodo-claro.com&aba=memoria");
  });

  it("pergunta que não existe mais: abre na primeira sem resposta, sem aviso", async () => {
    window.history.replaceState(null, "", "/app?aba=memoria&pergunta=sumiu&gravar=1");
    servidor({ gravacoes: [], situacao: { status: "pendente" } });
    render(<EntrevistaSemana />);
    expect(await screen.findByRole("button", { name: "Gravar: Conte um cliente que quase desistiu." })).toBeTruthy();
    expect(screen.queryByText(/Toque em Gravar/)).toBeNull();
  });
});
