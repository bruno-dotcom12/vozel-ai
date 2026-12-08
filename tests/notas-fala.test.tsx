// @vitest-environment jsdom
// Tela de notas: gravar a fala no "O que mudaria". A rota transcreve atrás da senha do admin (custo como tarefa
// "notas"); a tela grava até 2 minutos e devolve o texto ao post em que a gravação começou.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const transcrever = vi.fn();
const marcarCusto = vi.fn();
let ligada = true;
vi.mock("@/lib/transcricao", async (original) => {
  const real = await original<typeof import("@/lib/transcricao")>();
  return { ...real, transcrever: (...a: unknown[]) => transcrever(...a), transcricaoDisponivel: () => ligada };
});
vi.mock("@/lib/llm/medidor", async (original) => {
  const real = await original<typeof import("@/lib/llm/medidor")>();
  return { ...real, marcarCusto: (d: unknown) => marcarCusto(d) };
});

import { POST } from "@/app/api/admin/notas/transcrever/route";
import { LIMITE_FALA_S, useFalaNotas } from "@/app/admin/notas/useFalaNotas";
import { ErroTranscricao } from "@/lib/transcricao";

/** Um webm de verdade começa com estes 4 bytes (EBML). */
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4]);
const pedido = (corpo: BodyInit, senha = "segredo") =>
  new Request("http://localhost/api/admin/notas/transcrever", { method: "POST", body: corpo, headers: { "x-admin-password": senha, "content-type": "audio/webm" } });

beforeEach(() => {
  vi.stubEnv("ADMIN_PASSWORD", "segredo");
  ligada = true;
  transcrever.mockReset();
  marcarCusto.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("rota /api/admin/notas/transcrever", () => {
  it("sem a senha do admin, 401 e nada transcrito", async () => {
    const r = await POST(pedido(WEBM, "errada"));
    expect(r.status).toBe(401);
    expect(transcrever).not.toHaveBeenCalled();
  });

  it("transcreve com o formato pelos bytes e põe o custo na tarefa 'notas'", async () => {
    transcrever.mockResolvedValue({ texto: "Tiraria o número do gancho.", provedor: "openai", modelo: "gpt-transcribe", segundos: 4 });
    const r = await POST(pedido(WEBM));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ texto: "Tiraria o número do gancho." });
    expect(transcrever.mock.calls[0][0]).toMatchObject({ mime: "audio/webm", nomeArquivo: "fala.webm", idioma: "pt" });
    expect(marcarCusto).toHaveBeenCalledWith({ rota: "admin/notas/transcrever", tarefa: "notas" });
  });

  it("transcrição desligada, formato estranho e áudio vazio viram frases em português", async () => {
    ligada = false;
    expect((await POST(pedido(WEBM))).status).toBe(503);
    ligada = true;
    const estranho = await POST(pedido(new Uint8Array(20)));
    expect(estranho.status).toBe(415);
    transcrever.mockRejectedValue(new ErroTranscricao("vazia", "x"));
    const vazia = await POST(pedido(WEBM));
    expect(vazia.status).toBe(422);
    expect((await vazia.json()).erro).toContain("Não deu para ouvir nada");
  });
});

/** Microfone e gravador falsos: o gravador entrega um pedaço ao parar. */
function microfoneFalso() {
  const faixa = { stop: vi.fn() };
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [faixa] })) } });
  class Gravador {
    static isTypeSupported = (t: string) => t.startsWith("audio/webm");
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", Gravador);
  return faixa;
}

describe("gravar a fala na tela de notas", () => {
  it("grava, para no toque, transcreve e devolve o texto ao post em que começou", async () => {
    const faixa = microfoneFalso();
    const enviar = vi.fn(async () => "Trocaria a capa.");
    const onTexto = vi.fn();
    const { result } = renderHook(() => useFalaNotas(enviar, onTexto));
    expect(result.current.temMicrofone).toBe(true);
    await act(async () => result.current.gravar("post-7"));
    expect(result.current.gravando).toBe(true);
    await act(async () => result.current.parar());
    expect(enviar).toHaveBeenCalledWith(expect.any(Blob));
    expect(onTexto).toHaveBeenCalledWith("post-7", "Trocaria a capa.");
    expect(faixa.stop).toHaveBeenCalled();
    expect(result.current.gravando).toBe(false);
  });

  it("para sozinho em 2 minutos", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "Date"] });
    microfoneFalso();
    const enviar = vi.fn(async () => "ok");
    const { result } = renderHook(() => useFalaNotas(enviar, () => {}));
    await act(async () => result.current.gravar("post-1"));
    await act(async () => {
      vi.advanceTimersByTime((LIMITE_FALA_S + 1) * 1000);
    });
    expect(result.current.gravando).toBe(false);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("erro da transcrição aparece e o texto não entra", async () => {
    microfoneFalso();
    const onTexto = vi.fn();
    const { result } = renderHook(() => useFalaNotas(async () => Promise.reject(new Error("A transcrição falhou agora. Tente de novo em instantes.")), onTexto));
    await act(async () => result.current.gravar("post-2"));
    await act(async () => result.current.parar());
    expect(result.current.erro).toContain("A transcrição falhou");
    expect(onTexto).not.toHaveBeenCalled();
  });
});
