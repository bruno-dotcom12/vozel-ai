// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CartaoMensagem, Conversas, useCaixa } from "@/components/estudio/Conversas";
import { abasDoPainel } from "@/components/estudio/abas";
import { ErroConta } from "@/lib/client/conta";
import { esperaVoce, haQuanto, mensagemDaCaixa, ordenarFila, type MensagemDaCaixa } from "@/lib/client/caixa";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const msg = (over: Partial<MensagemDaCaixa> = {}): MensagemDaCaixa => ({
  id: "m1",
  rede: "instagram",
  tipo: "comentario",
  texto: "Quanto custa a consultoria?",
  autor: { nome: "Ana", usuario: "ana.lima" },
  recebida_em: new Date(Date.now() - 25 * 60_000).toISOString(),
  estado: "classificada",
  classe: "possivel_cliente",
  confianca: 0.9,
  rascunho: "Oi, Ana! Te mando os detalhes por mensagem.",
  modo: "aprovar",
  avisos: [],
  post: { link: "https://www.instagram.com/p/x/", legenda: "Três erros de quem começa\n#negocios", publicacao_id: "pub1" },
  conta: { id: "c1", papel: "empresa", usuario: "metodoclaro" },
  resposta: null,
  ...over,
});

/** fetch simulado pelo contrato da Forja: responde por caminho e método. */
function servidor(rotas: Record<string, (init?: RequestInit) => { status?: number; corpo: unknown }>) {
  const chamadas: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, init });
      const chave = `${init?.method ?? "GET"} ${url.split("?")[0]}`;
      const r = rotas[chave]?.(init) ?? { status: 404, corpo: { codigo: "nao_achou", erro: "x" } };
      return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
    }),
  );
  return chamadas;
}

describe("caixa: regras puras", () => {
  it("espera o founder só o que não tem resposta ativa nem foi dispensado", () => {
    expect(esperaVoce(msg())).toBe(true);
    expect(esperaVoce(msg({ estado: "ignorada" }))).toBe(false);
    expect(esperaVoce(msg({ classe: "spam" }))).toBe(false);
    const r = { id: "r", texto: "x", origem: "aprovada" as const, enviar_em: null, enviada_em: null, motivo: null, pode_desfazer: true };
    expect(esperaVoce(msg({ resposta: { ...r, estado: "agendada" } }))).toBe(false);
    expect(esperaVoce(msg({ resposta: { ...r, estado: "desfeita" } }))).toBe(true);
  });

  it("a fila põe possível cliente e pergunta na frente, e a mais antiga primeiro", () => {
    const l = ordenarFila([
      msg({ id: "elogio", classe: "elogio", recebida_em: "2026-10-01T10:00:00Z" }),
      msg({ id: "pergunta", classe: "pergunta", recebida_em: "2026-10-01T11:00:00Z" }),
      msg({ id: "cliente-novo", recebida_em: "2026-10-01T12:00:00Z" }),
      msg({ id: "cliente-velho", recebida_em: "2026-10-01T09:00:00Z" }),
    ]);
    expect(l.map((m) => m.id)).toEqual(["cliente-velho", "cliente-novo", "pergunta", "elogio"]);
  });

  it("erros em português, sem código", () => {
    expect(mensagemDaCaixa(new ErroConta(429, "limite_hora", "x"))).toContain("última hora");
    expect(mensagemDaCaixa(new ErroConta(409, "dm_nao_apaga", "x"))).toContain("não deixa apagar");
    expect(mensagemDaCaixa(new ErroConta(409, "repetido", "x"))).toContain("mesma resposta");
    expect(haQuanto(new Date(Date.now() - 3 * 3600_000).toISOString())).toBe("há 3 h");
  });

  it("a aba Conversas só entra com a caixa ligada, depois do Calendário", () => {
    expect(abasDoPainel(true, true).map((a) => a.id)).toEqual(["hoje", "calendario", "conversas", "resultados", "memoria"]);
    expect(abasDoPainel(true).map((a) => a.id)).toEqual(["hoje", "calendario", "resultados", "memoria"]);
  });
});

describe("cartão da mensagem", () => {
  it("Responder manda o rascunho (editado) na hora; comentário enviado ainda pode ser apagado", async () => {
    const chamadas = servidor({
      "POST /api/conta/caixa/m1/responder": (init) => ({
        status: 201,
        corpo: { resposta: { id: "r1", texto: JSON.parse(String(init?.body)).texto, estado: "enviada", origem: "aprovada", enviar_em: null, enviada_em: new Date().toISOString(), motivo: null, pode_desfazer: true } },
      }),
      "DELETE /api/conta/caixa/respostas/r1": () => ({ corpo: { resposta: { id: "r1", texto: "x", estado: "desfeita", origem: "aprovada", enviar_em: null, enviada_em: null, motivo: null, pode_desfazer: false } } }),
    });
    let atual = msg();
    const { rerender } = render(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    expect(screen.getByText("Possível cliente")).toBeTruthy();
    expect(screen.getByText("Três erros de quem começa")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Rascunho na sua voz/), { target: { value: "Oi, Ana! Te chamo no direct." } });
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    await waitFor(() => expect(atual.resposta?.estado).toBe("enviada"));
    expect(atual.estado).toBe("respondida");
    expect(JSON.parse(String(chamadas.find((c) => c.url.endsWith("/responder"))!.init!.body))).toEqual({ texto: "Oi, Ana! Te chamo no direct." });
    rerender(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    expect(screen.getByRole("status").textContent).toContain("Respondida agora.");
    fireEvent.click(screen.getByRole("button", { name: "desfazer" }));
    await waitFor(() => expect(atual.resposta?.estado).toBe("desfeita"));
    expect(atual.estado).toBe("classificada");
  });

  it("DM: o aviso de que sai na hora aparece antes do Responder; resposta que falhou volta ao campo com o motivo", async () => {
    servidor({
      "POST /api/conta/caixa/m1/responder": () => ({
        status: 201,
        corpo: { resposta: { id: "r1", texto: "x", estado: "falhou", origem: "aprovada", enviar_em: null, enviada_em: null, motivo: "a conversa fechou", pode_desfazer: false } },
      }),
    });
    let atual = msg({ tipo: "dm", aviso_envio: "DM sai na hora e não dá para desfazer depois." });
    const { rerender } = render(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    expect(screen.getByText("DM sai na hora e não dá para desfazer depois.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não saiu: a conversa fechou");
    rerender(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    expect(screen.getByRole("button", { name: "Responder" })).toBeTruthy();
  });

  it("erro do servidor vira frase em português no cartão", async () => {
    servidor({ "POST /api/conta/caixa/m1/responder": () => ({ status: 429, corpo: { codigo: "limite_dia", erro: "x" } }) });
    render(<CartaoMensagem m={msg()} onMudou={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    expect((await screen.findByRole("alert")).textContent).toContain("limite de respostas de hoje");
  });

  it("a memória não sabe: pergunta para a founder; Enviar manda a fala dela pela rota da pergunta", async () => {
    const chamadas = servidor({
      "POST /api/conta/caixa/m1/pergunta": (init) => {
        const corpo = JSON.parse(String(init?.body));
        return {
          status: 200,
          corpo: {
            mensagem: { ...msg({ estado: "respondida", rascunho: corpo.resposta, pergunta_founder: null }) },
            resposta: { id: "r1", texto: corpo.resposta, estado: "enviada", origem: "aprovada", enviar_em: null, enviada_em: new Date().toISOString(), motivo: null, pode_desfazer: true },
            avisos: ["Tem um preço na resposta. Confira se é o que você quer dizer em público."],
          },
        };
      },
    });
    let atual = msg({ estado: "precisa_de_voce", classe: "pergunta", rascunho: null, pergunta_founder: "Você atende online, fora do Brasil?" });
    render(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    expect(esperaVoce(atual)).toBe(true);
    expect(screen.getByText("Precisa de você")).toBeTruthy();
    expect(screen.getByText("Você atende online, fora do Brasil?")).toBeTruthy();
    const campo = screen.getByLabelText("Sua resposta, com as suas palavras") as HTMLTextAreaElement;
    expect(campo.maxLength).toBe(600);
    fireEvent.change(campo, { target: { value: "Atendo sim, por videochamada, a partir de R$ 300." } });
    fireEvent.blur(campo);
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(atual.resposta?.estado).toBe("enviada"));
    expect(chamadas.map((c) => [c.url, c.init?.body])).toEqual([["/api/conta/caixa/m1/pergunta", JSON.stringify({ resposta: "Atendo sim, por videochamada, a partir de R$ 300.", enviar: true })]]);
    expect(screen.getByText(/Tem um preço na resposta/)).toBeTruthy();
  });

  it("'Ver antes de mandar' transforma a fala em rascunho, sem enviar", async () => {
    const chamadas = servidor({
      "POST /api/conta/caixa/m1/pergunta": (init) => ({
        corpo: { mensagem: msg({ estado: "classificada", rascunho: JSON.parse(String(init?.body)).resposta, pergunta_founder: null }), resposta: null, avisos: [] },
      }),
    });
    let atual = msg({ estado: "precisa_de_voce", rascunho: null, pergunta_founder: "Você atende online?" });
    const { rerender } = render(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    fireEvent.change(screen.getByLabelText("Sua resposta, com as suas palavras"), { target: { value: "Atendo, sim." } });
    fireEvent.click(screen.getByRole("button", { name: "Ver antes de mandar" }));
    await waitFor(() => expect(atual.estado).toBe("classificada"));
    expect(JSON.parse(String(chamadas[0].init?.body))).toEqual({ resposta: "Atendo, sim." });
    rerender(<CartaoMensagem m={atual} onMudou={(m) => (atual = m)} />);
    expect((screen.getByLabelText("Rascunho na sua voz. Mude o que quiser.") as HTMLTextAreaElement).value).toBe("Atendo, sim.");
    expect(screen.getByRole("button", { name: "Responder" })).toBeTruthy();
  });

  it("ainda classificando: diz que está lendo e deixa escrever", () => {
    render(<CartaoMensagem m={msg({ classe: null, estado: "nova", rascunho: null })} onMudou={() => {}} />);
    expect(screen.getByText("Lendo")).toBeTruthy();
    expect(screen.getByLabelText("O rascunho chega em instantes. Pode escrever a sua.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Responder" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

function Tela() {
  const caixa = useCaixa(true);
  return caixa.caixa ? <Conversas estado={caixa} /> : null;
}

describe("aba Conversas", () => {
  beforeEach(() => vi.useRealTimers());

  it("sincroniza ao abrir, conta o que espera e mostra a fila", async () => {
    const chamadas = servidor({
      "GET /api/conta/caixa": () => ({ corpo: { disponivel: true, mensagens: [msg(), msg({ id: "m2", classe: "elogio", autor: { nome: null, usuario: "joao" }, rascunho: "Valeu, João!" })] } }),
      "POST /api/conta/caixa/sincronizar": () => ({ corpo: { lidas: 2, novas: 0 } }),
    });
    await act(async () => {
      render(<Tela />);
    });
    await screen.findByText("Ana");
    expect(screen.getByText("@joao")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("2 esperando você");
    expect(chamadas.some((c) => c.url === "/api/conta/caixa/sincronizar" && c.init?.method === "POST")).toBe(true);
    expect(chamadas.find((c) => c.url.startsWith("/api/conta/caixa?"))!.url).toContain("abertas=1");
  });

  it("caixa desligada no servidor: explica, sem lista", async () => {
    servidor({
      "GET /api/conta/caixa": () => ({ corpo: { disponivel: false, motivo: "Conecte o Instagram para ver os comentários aqui.", mensagens: [] } }),
      "POST /api/conta/caixa/sincronizar": () => ({ status: 503, corpo: { codigo: "caixa_indisponivel", erro: "x" } }),
    });
    await act(async () => {
      render(<Tela />);
    });
    expect(await screen.findByText("Conecte o Instagram para ver os comentários aqui.")).toBeTruthy();
  });
});
