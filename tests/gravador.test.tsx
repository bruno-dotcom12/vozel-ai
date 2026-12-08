// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Gravador } from "@/components/gravacao/Gravador";
import { EntrevistaSemana } from "@/components/gravacao/EntrevistaSemana";
import { RespostaComGravacao } from "@/components/onboarding/RespostaComGravacao";

/** MediaRecorder de mentira: guarda a última instância e entrega um pedaço de WebM ao parar. */
class RecorderFalso {
  static ultimo: RecorderFalso | null = null;
  static opcoes: unknown = null;
  static isTypeSupported = (t: string) => t.startsWith("audio/webm");
  state: "inactive" | "recording" | "paused" = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_stream: unknown, op?: { mimeType?: string }) {
    this.mimeType = op?.mimeType ?? "audio/webm";
    RecorderFalso.ultimo = this;
    RecorderFalso.opcoes = op;
  }
  start() { this.state = "recording"; }
  pause() { this.state = "paused"; }
  resume() { this.state = "recording"; }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])], { type: this.mimeType }) });
    this.onstop?.();
  }
}

const trilha = { stop: vi.fn() };
let getUserMedia: ReturnType<typeof vi.fn>;

type Resposta = { status?: number; corpo: unknown };
/** Rotas de mentira. Uma lista responde em sequência (a última se repete): serve para o polling do status. */
function rotas(mapa: Record<string, Resposta | Resposta[]>) {
  const vezes = new Map<string, number>();
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    void init;
    const chave = String(entrada);
    const n = vezes.get(chave) ?? 0;
    vezes.set(chave, n + 1);
    const m = mapa[chave];
    const r = (Array.isArray(m) ? m[Math.min(n, m.length - 1)] : m) ?? { status: 404, corpo: { erro: "não achei" } };
    const status = r.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => r.corpo };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
  RecorderFalso.ultimo = null;
  trilha.stop.mockClear();
  getUserMedia = vi.fn(async () => ({ getTracks: () => [trilha] }));
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  vi.stubGlobal("MediaRecorder", RecorderFalso);
  URL.createObjectURL = vi.fn(() => "blob:gravacao");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function gravarEParar() {
  fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
  await screen.findByRole("button", { name: "Parar" });
  // O leitor de tela ouve "Gravando" uma vez; o relógio fica num role="timer", fora da região que se anuncia.
  expect(screen.getByRole("status").textContent).toBe("Gravando. Você tem até 3:00.");
  expect(screen.getByRole("timer").getAttribute("aria-label")).toMatch(/^Tempo gravado: 0:0\d de 3:00$/);
  fireEvent.click(screen.getByRole("button", { name: "Parar" }));
  await screen.findByRole("button", { name: "Enviar" });
}

describe("Gravador", () => {
  it("microfone negado: explica como liberar e oferece escrever", async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error("negado"), { name: "NotAllowedError" }));
    render(<Gravador fonte="fala" onTranscrito={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("bloqueou o microfone");
    fireEvent.click(screen.getByRole("button", { name: "Escrever em vez de gravar" }));
    expect(screen.getByRole("textbox")).toBeTruthy();
  });

  it("grava em webm/opus a 32 kbps, deixa ouvir, envia, acompanha o status e nunca mostra o texto", async () => {
    const texto = "Quase fechei a empresa.";
    const fetch = rotas({
      "/api/conta/gravacoes": { status: 202, corpo: { id: "g1", status: "pendente", duracao_s: 3.2 } },
      "/api/conta/gravacoes/g1": [
        { corpo: { gravacao: { id: "g1", status: "pendente", erro: null, duracao_s: 3.2, transcricao: null } } },
        { corpo: { gravacao: { id: "g1", status: "transcrita", erro: null, duracao_s: 3.2, transcricao: texto } } },
      ],
    });
    const onTranscrito = vi.fn();
    render(<Gravador fonte="entrevista" perfil="founder" pergunta="Qual foi o pior momento?" entrevistaId="e1" perguntaId="p1" onTranscrito={onTranscrito} />);
    await gravarEParar();
    expect(RecorderFalso.opcoes).toEqual({ mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32000 });
    expect(trilha.stop).toHaveBeenCalled();
    expect(screen.getByLabelText("Ouvir a gravação antes de enviar").getAttribute("src")).toBe("blob:gravacao");

    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Recebido, estamos guardando o que você contou. Pode sair da página, nada se perde."));
    expect(onTranscrito).not.toHaveBeenCalled();
    await waitFor(() => expect(onTranscrito).toHaveBeenCalledWith({ id: "g1", texto, duracaoS: 3.2 }), { timeout: 4000 });
    expect(screen.getByRole("status").textContent).toBe("Pronto. Guardamos o que você contou.");
    expect(document.body.textContent).not.toContain(texto);

    const [caminho, init] = fetch.mock.calls[0];
    expect(caminho).toBe("/api/conta/gravacoes");
    const form = init!.body as FormData;
    expect(form.get("fonte")).toBe("entrevista");
    expect(form.get("perfil")).toBe("founder");
    expect(form.get("pergunta")).toBe("Qual foi o pior momento?");
    expect(form.get("entrevista_id")).toBe("e1");
    expect(form.get("pergunta_id")).toBe("p1");
    expect(form.get("alimentar_memoria")).toBe("true");
    expect((form.get("audio") as File).name).toBe("gravacao.webm");
    expect(fetch.mock.calls.filter((c) => c[0] === "/api/conta/gravacoes/g1")).toHaveLength(2);
  });

  it("áudio que não passou na checagem de qualidade: pede com gentileza para gravar de novo", async () => {
    rotas({
      "/api/conta/gravacoes": { status: 202, corpo: { id: "g2", status: "pendente", duracao_s: 40 } },
      "/api/conta/gravacoes/g2": { corpo: { gravacao: { id: "g2", status: "erro", erro: "qualidade:pouca_fala", duracao_s: 40, transcricao: null } } },
    });
    const onTranscrito = vi.fn();
    render(<Gravador fonte="fala" onTranscrito={onTranscrito} />);
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não conseguimos entender bem esse áudio. Pode gravar de novo, com calma e pertinho do microfone?");
    expect(screen.getByRole("button", { name: "Gravar" })).toBeTruthy();
    expect(screen.queryByLabelText("Ouvir a gravação antes de enviar")).toBeNull();
    expect(onTranscrito).not.toHaveBeenCalled();
  });

  it("sair da tela enquanto o servidor guarda para de consultar o status", async () => {
    const fetch = rotas({
      "/api/conta/gravacoes": { status: 202, corpo: { id: "g3", status: "pendente", duracao_s: 2 } },
      "/api/conta/gravacoes/g3": { corpo: { gravacao: { id: "g3", status: "pendente", erro: null, duracao_s: 2, transcricao: null } } },
    });
    const { unmount } = render(<Gravador fonte="fala" onTranscrito={vi.fn()} />);
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(fetch.mock.calls.some((c) => c[0] === "/api/conta/gravacoes/g3")).toBe(true));
    unmount();
    const consultas = fetch.mock.calls.length;
    await new Promise((r) => setTimeout(r, 1800));
    expect(fetch.mock.calls.length).toBe(consultas);
  });

  it("pausa, continua e regrava descartando o áudio anterior", async () => {
    render(<Gravador fonte="fala" onTranscrito={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pausar" }));
    expect(RecorderFalso.ultimo!.state).toBe("paused");
    expect(screen.getByRole("status").textContent).toMatch(/^Pausado em/);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(RecorderFalso.ultimo!.state).toBe("recording");
    fireEvent.click(screen.getByRole("button", { name: "Parar" }));
    const primeiro = RecorderFalso.ultimo;
    fireEvent.click(await screen.findByRole("button", { name: "Regravar" }));
    await screen.findByRole("button", { name: "Parar" });
    expect(RecorderFalso.ultimo).not.toBe(primeiro);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:gravacao");
  });

  it("para sozinho no limite de tempo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      render(<Gravador fonte="fala" limiteSegundos={5} onTranscrito={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Gravar" }));
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(RecorderFalso.ultimo!.state).toBe("recording");
      await act(async () => { vi.advanceTimersByTime(5200); });
      expect(RecorderFalso.ultimo!.state).toBe("inactive");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sem transcrição no servidor: mostra o motivo e oferece escrever", async () => {
    rotas({ "/api/conta/gravacoes": { status: 503, corpo: { codigo: "transcricao_indisponivel", erro: "A transcrição de áudio não está ligada agora. Escreva a resposta." } } });
    const onTranscrito = vi.fn();
    render(<Gravador fonte="fala" onTranscrito={onTranscrito} />);
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("não está ligada");
    expect(screen.getByRole("button", { name: "Escrever em vez de gravar" })).toBeTruthy();
    expect(onTranscrito).not.toHaveBeenCalled();
  });

  it("prefiro escrever: o texto vai para a memória com a pergunta e volta em onTranscrito", async () => {
    const fetch = rotas({ "/api/conta/memoria": { status: 201, corpo: { extraidos: 1, inseridos: 1 } } });
    const onTranscrito = vi.fn();
    render(<Gravador fonte="fala" perfil="founder" pergunta="O que você acha errado no mercado?" onTranscrito={onTranscrito} />);
    fireEvent.click(screen.getByRole("button", { name: "Prefiro escrever" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Todo mundo posta todo dia sem ter o que dizer." } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
    await waitFor(() => expect(onTranscrito).toHaveBeenCalledWith({ id: "", texto: "Todo mundo posta todo dia sem ter o que dizer.", duracaoS: 0 }));
    const [caminho, init] = fetch.mock.calls[0];
    expect(caminho).toBe("/api/conta/memoria");
    expect(JSON.parse(String(init!.body))).toEqual({
      texto: "Pergunta: O que você acha errado no mercado?\nResposta do founder: Todo mundo posta todo dia sem ter o que dizer.", perfil: "founder",
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("com onEscrito, quem usa cuida do texto; sem conta, só dá para escrever", async () => {
    const fetch = rotas({});
    const onEscrito = vi.fn(async () => {});
    const onTranscrito = vi.fn();
    const { unmount } = render(<Gravador fonte="entrevista" onTranscrito={onTranscrito} onEscrito={onEscrito} />);
    fireEvent.click(screen.getByRole("button", { name: "Prefiro escrever" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Resposta escrita." } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
    await waitFor(() => expect(onTranscrito).toHaveBeenCalled());
    expect(onEscrito).toHaveBeenCalledWith("Resposta escrita.");
    expect(fetch).not.toHaveBeenCalled();
    unmount();

    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    render(<Gravador fonte="fala" onTranscrito={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Gravar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Prefiro gravar" })).toBeNull();
    expect(screen.getByRole("textbox")).toBeTruthy();
  });
});

describe("Gravador na entrevista em conversa", () => {
  it("de exemplo, grava sem conta e entrega o texto simulado, sem subir nada", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    vi.stubGlobal("fetch", vi.fn());
    const onTranscrito = vi.fn();
    const simularEnvio = vi.fn(async () => ({ texto: "Fala de exemplo." }));
    render(<Gravador fonte="entrevista" alimentarMemoria={false} simularEnvio={simularEnvio} onTranscrito={onTranscrito} />);
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(onTranscrito).toHaveBeenCalled());
    expect(onTranscrito.mock.calls[0][0]).toMatchObject({ texto: "Fala de exemplo." });
    expect(onTranscrito.mock.calls[0][0].id).toMatch(/^exemplo-/);
    expect(simularEnvio).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("modoInicial escrever abre no campo, com a volta para gravar", () => {
    render(<Gravador fonte="entrevista" modoInicial="escrever" onTranscrito={vi.fn()} />);
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Prefiro gravar" })).toBeTruthy();
  });
});

describe("EntrevistaSemana", () => {
  const entrevista = {
    id: "e1", semana: "2026-09-28", status: "aberta", respostas: {},
    perguntas: [
      { id: "p1", texto: "Qual cliente novo chegou nesta semana?", motivo: "Cliente novo é prova fresca." },
      { id: "p2", texto: "Que decisão de preço você tomou?", motivo: "Mostra como você pensa." },
    ],
  };

  it("uma pergunta por vez, responde por texto e por áudio (o servidor registra o áudio), e no fim avisa que vai para a memória", async () => {
    const respostas: Record<string, unknown> = {};
    const atual = () => ({ ...entrevista, respostas: { ...respostas }, status: entrevista.perguntas.every((p) => respostas[p.id]) ? "respondida" : "aberta" });
    const fn = vi.fn(async (caminho: string, init?: RequestInit) => {
      if (caminho === "/api/conta/gravacoes") {
        const form = init!.body as FormData;
        expect(form.get("pergunta_id")).toBe("p2");
        return { ok: true, status: 202, json: async () => ({ id: "g1", status: "pendente", duracao_s: 4 }) };
      }
      if (caminho === "/api/conta/gravacoes/g1") {
        // O servidor terminou a transcrição e registrou a resposta sozinho.
        respostas.p2 = { tipo: "gravacao", gravacao_id: "g1", em: "x" };
        return { ok: true, status: 200, json: async () => ({ gravacao: { id: "g1", status: "transcrita", erro: null, duracao_s: 4, transcricao: "Subimos o preço." } }) };
      }
      if (caminho === "/api/conta/entrevista" && init?.method === "POST") {
        const b = JSON.parse(String(init.body));
        respostas[b.pergunta_id] = b.texto ? { tipo: "texto", texto: b.texto, em: "x" } : { tipo: "gravacao", gravacao_id: b.gravacao_id, em: "x" };
        return { ok: true, status: 200, json: async () => ({ entrevista: atual() }) };
      }
      return { ok: true, status: 200, json: async () => ({ entrevista: atual() }) };
    });
    vi.stubGlobal("fetch", fn);
    const onConcluida = vi.fn();
    render(<EntrevistaSemana onConcluida={onConcluida} />);

    expect(await screen.findByRole("heading", { name: "Qual cliente novo chegou nesta semana?" })).toBeTruthy();
    expect(screen.getByText("Pergunta 1 de 2")).toBeTruthy();
    expect(screen.getByText("0 de 2 respondidas")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Prefiro escrever" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Uma clínica de Campinas." } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
    expect(await screen.findByRole("heading", { name: "Que decisão de preço você tomou?" })).toBeTruthy();
    expect(screen.getByText("1 de 2 respondidas")).toBeTruthy();

    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByRole("heading", { name: "Pronto, isso vai para a sua memória." })).toBeTruthy();
    expect(onConcluida).toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("Subimos o preço.");
    const posts = fn.mock.calls.filter((c) => c[0] === "/api/conta/entrevista" && c[1]?.method === "POST").map((c) => JSON.parse(String(c[1]!.body)));
    // Só o texto passa pela rota da entrevista: o áudio o servidor registrou ao transcrever.
    expect(posts).toEqual([{ entrevista_id: "e1", pergunta_id: "p1", texto: "Uma clínica de Campinas." }]);
    // O texto da entrevista não passa pela rota da memória: a rota da entrevista cuida disso.
    expect(fn.mock.calls.some((c) => c[0] === "/api/conta/memoria")).toBe(false);
  });

  it("se o servidor não chegou a registrar a resposta do áudio, a tela registra", async () => {
    const respostas: Record<string, unknown> = { p1: { tipo: "texto", texto: "x", em: "x" } };
    const atual = () => ({ ...entrevista, respostas: { ...respostas }, status: "aberta" });
    const fn = vi.fn(async (caminho: string, init?: RequestInit) => {
      if (caminho === "/api/conta/gravacoes") return { ok: true, status: 202, json: async () => ({ id: "g9", status: "pendente", duracao_s: 4 }) };
      if (caminho === "/api/conta/gravacoes/g9") return { ok: true, status: 200, json: async () => ({ gravacao: { id: "g9", status: "transcrita", erro: null, duracao_s: 4, transcricao: "y" } }) };
      if (caminho === "/api/conta/entrevista" && init?.method === "POST") {
        const b = JSON.parse(String(init.body));
        respostas[b.pergunta_id] = { tipo: "gravacao", gravacao_id: b.gravacao_id, em: "x" };
        return { ok: true, status: 200, json: async () => ({ entrevista: { ...atual(), status: "respondida" } }) };
      }
      return { ok: true, status: 200, json: async () => ({ entrevista: atual() }) };
    });
    vi.stubGlobal("fetch", fn);
    render(<EntrevistaSemana />);
    expect(await screen.findByRole("heading", { name: "Que decisão de preço você tomou?" })).toBeTruthy();
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByRole("heading", { name: "Pronto, isso vai para a sua memória." })).toBeTruthy();
    const posts = fn.mock.calls.filter((c) => c[0] === "/api/conta/entrevista" && c[1]?.method === "POST").map((c) => JSON.parse(String(c[1]!.body)));
    expect(posts).toEqual([{ entrevista_id: "e1", pergunta_id: "p2", gravacao_id: "g9" }]);
  });
});

describe("RespostaComGravacao (onboarding, Gravador de verdade)", () => {
  function Campo({ onValor, onOcupado }: { onValor: (v: string) => void; onOcupado?: (o: boolean) => void }) {
    const [valor, setValor] = React.useState("");
    return (
      <RespostaComGravacao
        campo="teste:onboarding"
        id="resposta"
        valor={valor}
        onChange={(v) => {
          onValor(v);
          setValor(v);
        }}
        limite={600}
        fonte="onboarding"
        pergunta="Qual problema você resolve?"
        onOcupado={onOcupado}
      />
    );
  }

  it("espera a transcrição ficar pronta antes de gravar a resposta, sem nunca mostrar o texto", async () => {
    const texto = "Resolvo a dor de quem perde venda no WhatsApp.";
    const fetch = rotas({
      "/api/conta/gravacoes": { status: 202, corpo: { id: "g7", status: "pendente", duracao_s: 72 } },
      "/api/conta/gravacoes/g7": [
        { corpo: { gravacao: { id: "g7", status: "pendente", erro: null, duracao_s: null, transcricao: null } } },
        { corpo: { gravacao: { id: "g7", status: "transcrita", erro: null, duracao_s: 72, transcricao: texto } } },
      ],
    });
    const onValor = vi.fn();
    const onOcupado = vi.fn();
    render(<Campo onValor={onValor} onOcupado={onOcupado} />);
    // O campo tem o próprio texto: o Gravador não oferece o "Prefiro escrever" dele.
    expect(screen.queryByRole("button", { name: "Prefiro escrever" })).toBeNull();
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    // Nada vai para as preferências, então a tela pede para esperar (e não para sair).
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Recebido, estamos guardando o que você contou. Espere um instante antes de seguir."));
    // O aviso de ocupado sai num efeito, logo depois da tela mudar: espera por ele em vez de conferir no mesmo instante.
    await waitFor(() => expect(onOcupado).toHaveBeenLastCalledWith(true));
    expect(onValor).not.toHaveBeenCalled();

    expect(await screen.findByText(/Resposta gravada/, undefined, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Resposta gravada/).textContent).toContain("1 min 12 s");
    expect(onValor).toHaveBeenCalledWith(texto);
    await waitFor(() => expect(onOcupado).toHaveBeenLastCalledWith(false));
    expect(document.body.textContent).not.toContain(texto);
    expect(screen.getByRole("button", { name: /Gravar de novo/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Prefiro escrever" })).toBeTruthy();
    expect((fetch.mock.calls[0][1]!.body as FormData).get("alimentar_memoria")).toBe("false");
  });

  it("erro de qualidade: pede para gravar de novo e não grava nada na resposta", async () => {
    rotas({
      "/api/conta/gravacoes": { status: 202, corpo: { id: "g8", status: "pendente", duracao_s: 30 } },
      "/api/conta/gravacoes/g8": { corpo: { gravacao: { id: "g8", status: "erro", erro: "qualidade:pouca_fala", duracao_s: 30, transcricao: null } } },
    });
    const onValor = vi.fn();
    render(<Campo onValor={onValor} />);
    await gravarEParar();
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Pode gravar de novo/);
    expect(screen.getByRole("button", { name: "Gravar" })).toBeTruthy();
    expect(screen.queryByText(/Resposta gravada/)).toBeNull();
    expect(document.getElementById("resposta")).toBeTruthy();
    expect(onValor).not.toHaveBeenCalled();
  });
});
