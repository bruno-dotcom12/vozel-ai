import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { custoDoLog } from "@/lib/llm/custo";
import { ErroTranscricao, limparVocabulario, linhaUsoTranscricao, provedorTranscricao, termosDoTexto, transcrever } from "@/lib/transcricao";

const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8]);
const entrada = { audio, mime: "audio/webm", nomeArquivo: "audio.webm", vocabulario: ["Recallo", "iFood", "recallo", ""], contexto: "Fala de um founder." };

function respostaJson(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("TRANSCRICAO_PROVIDER", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("ELEVENLABS_API_KEY", "");
  vi.stubEnv("OPENAI_TRANSCRIBE_MODEL", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("transcrição sem chave", () => {
  it("sem OPENAI_API_KEY: erro claro, sem chamar a rede", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(provedorTranscricao()).toBeNull();
    await expect(transcrever(entrada)).rejects.toMatchObject({ codigo: "sem_chave", message: expect.stringContaining("Escreva") });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("DEMO_MODE desliga mesmo com chave; ElevenLabs escolhida sem a chave dela também", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-teste");
    vi.stubEnv("DEMO_MODE", "1");
    expect(provedorTranscricao()).toBeNull();
    vi.stubEnv("DEMO_MODE", "");
    vi.stubEnv("TRANSCRICAO_PROVIDER", "elevenlabs");
    expect(provedorTranscricao()).toBeNull();
  });
});

describe("transcrição pela OpenAI", () => {
  it("manda gpt-transcribe com contexto, termos e idioma, e loga os segundos", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-teste");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => respostaJson({ text: "  Fechei com a Recallo ontem.  ", usage: { type: "duration", seconds: 42.3 } }));
    vi.stubGlobal("fetch", fetch);
    const r = await transcrever(entrada);
    expect(r).toEqual({ texto: "Fechei com a Recallo ontem.", provedor: "openai", modelo: "gpt-transcribe", segundos: 42.3 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-teste");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("gpt-transcribe");
    expect(form.get("prompt")).toBe("Fala de um founder.");
    expect(form.getAll("keywords[]")).toEqual(["Recallo", "iFood"]);
    expect(form.getAll("languages[]")).toEqual(["pt"]);
    expect(form.get("language")).toBeNull();
    expect((form.get("file") as File).name).toBe("audio.webm");
    expect(console.info).toHaveBeenCalledWith(expect.stringMatching(/^\[ia\] transcricao gpt-transcribe segundos=42\.3 \d+ms$/));
  });

  it("modelo anterior (OPENAI_TRANSCRIBE_MODEL): termos no prompt e language", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-teste");
    vi.stubEnv("OPENAI_TRANSCRIBE_MODEL", "gpt-4o-mini-transcribe");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => respostaJson({ text: "oi, tudo bem" }));
    vi.stubGlobal("fetch", fetch);
    const r = await transcrever(entrada);
    expect(r.modelo).toBe("gpt-4o-mini-transcribe");
    expect(r.segundos).toBeNull();
    const form = fetch.mock.calls[0][1].body as FormData;
    expect(form.get("prompt")).toBe("Fala de um founder. Termos: Recallo, iFood.");
    expect(form.get("language")).toBe("pt");
    expect(form.getAll("keywords[]")).toEqual([]);
  });

  it("HTTP de erro vira ErroTranscricao falhou; texto vazio vira vazia", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-teste");
    vi.stubGlobal("fetch", vi.fn(async () => respostaJson({ error: { message: "segredo do pedido" } }, 500)));
    const e = await transcrever(entrada).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroTranscricao);
    expect(e).toMatchObject({ codigo: "falhou" });
    expect(console.error).toHaveBeenCalledWith(expect.not.stringContaining("segredo"));
    vi.stubGlobal("fetch", vi.fn(async () => respostaJson({ text: "   " })));
    await expect(transcrever(entrada)).rejects.toMatchObject({ codigo: "vazia" });
  });
});

describe("transcrição pela ElevenLabs", () => {
  it("manda scribe_v2 com keyterms e português", async () => {
    vi.stubEnv("TRANSCRICAO_PROVIDER", "elevenlabs");
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-teste");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => respostaJson({ text: "Olá", language_code: "por", words: [{ text: "Olá", end: 1.4 }] }));
    vi.stubGlobal("fetch", fetch);
    const r = await transcrever(entrada);
    expect(r).toEqual({ texto: "Olá", provedor: "elevenlabs", modelo: "scribe_v2", segundos: 1.4 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("xi-teste");
    const form = init.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v2");
    expect(form.get("language_code")).toBe("pt");
    expect(form.getAll("keyterms")).toEqual(["Recallo", "iFood"]);
  });
});

describe("vocabulário e custo", () => {
  it("tira siglas, nomes próprios e palavras mistas da memória, com os nomes na frente", () => {
    const termos = termosDoTexto(
      ["Fechei com a Padaria Central pelo iFood. O CRM da HubSpot travou em 2024.", "Usamos B2B e a HubSpot."],
      ["Recallo", "Ana Souza"],
    );
    expect(termos.slice(0, 2)).toEqual(["Recallo", "Ana Souza"]);
    expect(termos).toEqual(expect.arrayContaining(["HubSpot", "iFood", "CRM", "B2B", "Padaria", "Central"]));
    expect(termos).not.toContain("Fechei");
    expect(termos).not.toContain("Usamos");
    expect(limparVocabulario(Array.from({ length: 80 }, (_, i) => `termo${i}`))).toHaveLength(40);
  });

  it("ia:custo lê a linha da transcrição pelo preço por minuto", () => {
    const log = [
      linhaUsoTranscricao("gpt-transcribe", 120, 3000),
      linhaUsoTranscricao("gpt-4o-mini-transcribe", 60, 1000),
      linhaUsoTranscricao("scribe_v2", 60, 1000),
      "[ia] transcricao gpt-transcribe falhou HTTP 500 900ms",
    ].join("\n");
    const r = custoDoLog(log);
    expect(r.itens.map((i) => i.tipo)).toEqual(["transcricao", "transcricao", "transcricao"]);
    expect(r.total).toBeCloseTo(0.009 + 0.003 + 0.0045, 6);
    expect(r.desconhecidos).toEqual([]);
  });
});
