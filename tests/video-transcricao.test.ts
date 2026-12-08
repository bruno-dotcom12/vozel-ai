import { execFileSync } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transcricaoSchema } from "@/lib/video/contrato";
import {
  caminhoAudioTemporario,
  codigoDoIdioma,
  caminhoFfmpeg,
  extrairAudio,
  normalizarPalavras,
  pontuarPelasFrases,
  provedorTranscricaoVideo,
  transcreverAudioVideo,
  transcreverScribe,
  transcreverVideo,
  transcreverWhisper,
  transcricaoVideoDisponivel,
  type FetchLike,
} from "@/lib/video/transcricao";

const audio = new Uint8Array([0xff, 0xfb, 0x90, 0x44, 1, 2, 3, 4]);
const entrada = { audio, nomeArquivo: "audio.mp3", mime: "audio/mpeg", termos: ["Vozel", "iFood", "vozel", ""], duracao_s: 5 };

function respostaJson(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

/** Formato verbose_json do whisper-1 com timestamp_granularities word + segment. */
const WHISPER = {
  task: "transcribe",
  language: "portuguese",
  duration: 4.2,
  text: "Olá, pessoal! Hoje vou falar do iFood, tá?",
  words: [
    { word: "Olá", start: 0.0, end: 0.42 },
    { word: "pessoal", start: 0.42, end: 0.98 },
    { word: "Hoje", start: 1.2, end: 1.5 },
    { word: "vou", start: 1.5, end: 1.66 },
    { word: "falar", start: 1.66, end: 2.0 },
    { word: "do", start: 2.0, end: 2.12 },
    { word: "iFood", start: 2.12, end: 2.7 },
    { word: "tá", start: 2.9, end: 3.1 },
  ],
  segments: [{ id: 0, seek: 0, start: 0, end: 3.1, text: " Olá, pessoal! Hoje vou falar do iFood, tá?", avg_logprob: -0.2, no_speech_prob: 0.01 }],
};

/** Formato do Scribe (ElevenLabs speech-to-text) com timestamps_granularity=word. */
const SCRIBE = {
  language_code: "por",
  language_probability: 0.98,
  text: "Olá, pessoal! (risos) Vozel no ar.",
  words: [
    { text: "Olá,", start: 0.0, end: 0.4, type: "word", logprob: -0.05 },
    { text: " ", start: 0.4, end: 0.45, type: "spacing", logprob: 0 },
    { text: "pessoal!", start: 0.45, end: 1.0, type: "word", logprob: -0.2 },
    { text: "(risos)", start: 1.0, end: 1.6, type: "audio_event", logprob: 0 },
    { text: "Vozel", start: 1.7, end: 2.1, type: "word", logprob: -1.5 },
    { text: "no", start: 2.1, end: 2.25, type: "word", logprob: 0 },
    { text: "ar.", start: 2.25, end: 2.6, type: "word" },
  ],
};

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("TRANSCRICAO_VIDEO_PROVEDOR", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("ELEVENLABS_API_KEY", "");
  vi.stubEnv("ELEVENLABS_STT_MODEL", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("escolha do provedor", () => {
  it("sem chave nenhuma: indisponível; DEMO_MODE desliga mesmo com chave", () => {
    expect(provedorTranscricaoVideo()).toBeNull();
    expect(transcricaoVideoDisponivel()).toBe(false);
    expect(provedorTranscricaoVideo({ OPENAI_API_KEY: "sk", DEMO_MODE: "1" })).toBeNull();
  });

  it("padrão whisper-1 com a chave da OpenAI; scribe só com a da ElevenLabs", () => {
    expect(provedorTranscricaoVideo({ OPENAI_API_KEY: "sk", ELEVENLABS_API_KEY: "xi" })).toBe("whisper-1");
    expect(provedorTranscricaoVideo({ ELEVENLABS_API_KEY: "xi" })).toBe("scribe");
  });

  it("TRANSCRICAO_VIDEO_PROVEDOR vale quando a chave dele existe; senão cai no que tiver chave", () => {
    expect(provedorTranscricaoVideo({ OPENAI_API_KEY: "sk", ELEVENLABS_API_KEY: "xi", TRANSCRICAO_VIDEO_PROVEDOR: "scribe" })).toBe("scribe");
    expect(provedorTranscricaoVideo({ OPENAI_API_KEY: "sk", TRANSCRICAO_VIDEO_PROVEDOR: "scribe" })).toBe("whisper-1");
    expect(provedorTranscricaoVideo({ OPENAI_API_KEY: "sk", TRANSCRICAO_VIDEO_PROVEDOR: "outro" })).toBe("whisper-1");
  });

  it("sem chave: erro sem_chave, sem chamar a rede", async () => {
    const fetch = vi.fn();
    await expect(transcreverAudioVideo(entrada, { deps: { fetch, env: {} } })).rejects.toMatchObject({ codigo: "sem_chave" });
    await expect(transcreverVideo("/nao/existe.mp4", { deps: { fetch, env: {} } })).rejects.toMatchObject({ codigo: "sem_chave" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("normalização", () => {
  it("ordena, tira vazio, arredonda para ms e garante fim >= ini", () => {
    const p = normalizarPalavras([
      { texto: " b ", ini: 1.0004, fim: 1.2 },
      { texto: "", ini: 0.1, fim: 0.2 },
      { texto: "♪", ini: 0.2, fim: 0.3 },
      { texto: "a", ini: 0.5, fim: 0.4 },
      { texto: "x", ini: Number.NaN, fim: 1 },
      { texto: "c", ini: 2, fim: 2.5, confianca: 1.3 },
    ]);
    expect(p).toEqual([
      { texto: "a", ini_ms: 500, fim_ms: 500 },
      { texto: "b", ini_ms: 1000, fim_ms: 1200 },
      { texto: "c", ini_ms: 2000, fim_ms: 2500, confianca: 1 },
    ]);
  });

  it("copia a pontuação do texto corrido e deixa como veio o que não bate", () => {
    const palavras = [
      { texto: "ola", ini_ms: 0, fim_ms: 1 },
      { texto: "mundo", ini_ms: 1, fim_ms: 2 },
      { texto: "zzz", ini_ms: 2, fim_ms: 3 },
      { texto: "fim", ini_ms: 3, fim_ms: 4 },
    ];
    expect(pontuarPelasFrases(palavras, "Olá, mundo! Algo fim.").map((p) => p.texto)).toEqual(["Olá,", "mundo!", "zzz", "fim."]);
  });
});

describe("whisper-1", () => {
  it("manda verbose_json com tempo por palavra e termos, sem forçar idioma; converte para ms com pontuação", async () => {
    const fetch = vi.fn<FetchLike>(async () => respostaJson(WHISPER));
    const r = await transcreverWhisper(entrada, { deps: { fetch, env: { OPENAI_API_KEY: "sk-teste" } } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer sk-teste");
    const form = init?.body as FormData;
    expect(form.get("model")).toBe("whisper-1");
    expect(form.get("response_format")).toBe("verbose_json");
    expect(form.getAll("timestamp_granularities[]")).toEqual(["word", "segment"]);
    // Sem language: o whisper detecta; o prompt vai só com os termos (palavra em português puxaria a detecção).
    expect(form.get("language")).toBeNull();
    expect(form.get("prompt")).toBe("Vozel, iFood.");
    expect((form.get("file") as File).name).toBe("audio.mp3");

    expect(transcricaoSchema.safeParse(r.transcricao).success).toBe(true);
    expect(r.provedor).toBe("whisper-1");
    expect(r.transcricao.idioma).toBe("pt");
    expect(r.transcricao.palavras[0]).toEqual({ texto: "Olá,", ini_ms: 0, fim_ms: 420 });
    expect(r.transcricao.palavras[6]).toEqual({ texto: "iFood,", ini_ms: 2120, fim_ms: 2700 });
    expect(r.transcricao.texto).toBe("Olá, pessoal! Hoje vou falar do iFood, tá?");
    // 4,2 s a US$ 0,006/min.
    expect(r.segundos).toBe(4.2);
    expect(r.custo_usd).toBeCloseTo((4.2 / 60) * 0.006, 6);
  });

  it("HTTP de erro, resposta sem palavras e arquivo grande demais viram ErroTranscricao", async () => {
    const env = { OPENAI_API_KEY: "sk" };
    await expect(transcreverWhisper(entrada, { deps: { fetch: async () => respostaJson({ error: {} }, 500), env } })).rejects.toMatchObject({ codigo: "falhou" });
    await expect(transcreverWhisper(entrada, { deps: { fetch: async () => respostaJson({ text: "", words: [] }), env } })).rejects.toMatchObject({ codigo: "vazia" });
    await expect(transcreverWhisper(entrada, { deps: { fetch: async () => { throw new Error("timeout"); }, env } })).rejects.toMatchObject({ codigo: "falhou" });
    const fetch = vi.fn();
    const grande = { ...entrada, audio: new Uint8Array(25 * 1024 * 1024 + 1) };
    await expect(transcreverWhisper(grande, { deps: { fetch, env } })).rejects.toMatchObject({ codigo: "falhou", message: expect.stringContaining("25 MB") });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("idioma detectado", () => {
  it("vídeo em inglês: o idioma que o whisper detectou vai em código curto", async () => {
    const fetch = vi.fn<FetchLike>(async () => respostaJson({ ...WHISPER, language: "english" }));
    const r = await transcreverWhisper(entrada, { deps: { fetch, env: { OPENAI_API_KEY: "sk" } } });
    expect(r.transcricao.idioma).toBe("en");
  });

  it("idioma forçado vai no pedido e vale mais que o detectado (whisper e Scribe)", async () => {
    const fw = vi.fn<FetchLike>(async () => respostaJson({ ...WHISPER, language: "english" }));
    const w = await transcreverWhisper({ ...entrada, idioma: "pt" }, { deps: { fetch: fw, env: { OPENAI_API_KEY: "sk" } } });
    expect((fw.mock.calls[0][1]?.body as FormData).get("language")).toBe("pt");
    expect(w.transcricao.idioma).toBe("pt");
    const fs2 = vi.fn<FetchLike>(async () => respostaJson({ ...SCRIBE, language_code: "eng" }));
    const sc = await transcreverScribe(entrada, { deps: { fetch: fs2, env: { ELEVENLABS_API_KEY: "xi" } } });
    expect(sc.transcricao.idioma).toBe("en");
  });

  it("nomes, códigos de 3 letras e variantes viram código curto; sem resposta, pt", () => {
    expect(codigoDoIdioma("english")).toBe("en");
    expect(codigoDoIdioma("Portuguese")).toBe("pt");
    expect(codigoDoIdioma("por")).toBe("pt");
    expect(codigoDoIdioma("pt-BR")).toBe("pt");
    expect(codigoDoIdioma("en")).toBe("en");
    expect(codigoDoIdioma(undefined)).toBe("pt");
    expect(codigoDoIdioma("klingon")).toBe("klingon");
  });
});

describe("scribe", () => {
  it("manda word + keyterms sem forçar idioma; fica só com type=word, confiança pelo logprob", async () => {
    const fetch = vi.fn<FetchLike>(async () => respostaJson(SCRIBE));
    const r = await transcreverScribe(entrada, { deps: { fetch, env: { ELEVENLABS_API_KEY: "xi-teste" } } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect((init?.headers as Record<string, string>)["xi-api-key"]).toBe("xi-teste");
    const form = init?.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v2");
    expect(form.get("language_code")).toBeNull();
    expect(form.get("timestamps_granularity")).toBe("word");
    expect(form.getAll("keyterms")).toEqual(["Vozel", "iFood"]);

    expect(transcricaoSchema.safeParse(r.transcricao).success).toBe(true);
    expect(r.transcricao.palavras.map((p) => p.texto)).toEqual(["Olá,", "pessoal!", "Vozel", "no", "ar."]);
    expect(r.transcricao.palavras[0]).toMatchObject({ ini_ms: 0, fim_ms: 400 });
    expect(r.transcricao.palavras[0].confianca).toBeCloseTo(Math.exp(-0.05), 6);
    expect(r.transcricao.palavras[3].confianca).toBe(1);
    expect(r.transcricao.palavras[4].confianca).toBeUndefined();
    expect(r.transcricao.texto).toBe("Olá, pessoal! Vozel no ar.");
    // Sem audio_duration_secs: usa a duração da extração (5 s), a US$ 0,22/h + 0,05/h com keyterms.
    expect(r.segundos).toBe(5);
    expect(r.custo_usd).toBeCloseTo((5 / 3600) * 0.27, 6);
  });

  it("ELEVENLABS_STT_MODEL troca o modelo; sem termos não soma o adicional", async () => {
    const fetch = vi.fn<FetchLike>(async () => respostaJson({ ...SCRIBE, audio_duration_secs: 3600 }));
    const r = await transcreverScribe({ ...entrada, termos: [] }, { deps: { fetch, env: { ELEVENLABS_API_KEY: "xi", ELEVENLABS_STT_MODEL: "scribe_v1" } } });
    expect((fetch.mock.calls[0][1]?.body as FormData).get("model_id")).toBe("scribe_v1");
    expect(r.modelo).toBe("scribe_v1");
    expect(r.custo_usd).toBeCloseTo(0.22, 6);
  });
});

describe("extração do áudio", () => {
  it("recusa protocolo que não seja https", async () => {
    await expect(extrairAudio("http://exemplo.com/v.mp4", caminhoAudioTemporario())).rejects.toMatchObject({ codigo: "falhou" });
    await expect(extrairAudio("concat:a.mp4|b.mp4", caminhoAudioTemporario())).rejects.toMatchObject({ codigo: "falhou" });
  });

  it("sem ffmpeg: erro claro", async () => {
    await expect(extrairAudio("/tmp/nada.mp4", caminhoAudioTemporario(), { env: { FFMPEG_PATH: "/nao/existe/ffmpeg" } })).rejects.toMatchObject({
      codigo: "falhou",
      message: expect.stringContaining("ffmpeg"),
    });
  });

  const ffmpeg = caminhoFfmpeg();
  let temFfmpeg = false;
  try {
    execFileSync(ffmpeg, ["-version"], { stdio: "ignore" });
    temFfmpeg = true;
  } catch {
    temFfmpeg = false;
  }

  it.skipIf(!temFfmpeg)("vídeo sintético (lavfi) vira MP3 mono de ~3 s; transcreverVideo apaga o temporário", async () => {
    const pasta = await fs.mkdtemp(path.join(os.tmpdir(), "vozel-teste-"));
    const video = path.join(pasta, "video.mp4");
    const semSom = path.join(pasta, "mudo.mp4");
    try {
      execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-shortest", "-c:v", "libx264", "-c:a", "aac", "-y", video]);
      execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-c:v", "libx264", "-y", semSom]);

      const destino = caminhoAudioTemporario();
      const a = await extrairAudio(video, destino);
      expect(a.caminho).toBe(destino);
      expect(a.bytes).toBeGreaterThan(1000);
      expect(a.duracao_s).toBeGreaterThan(2.5);
      expect(a.duracao_s).toBeLessThan(3.5);
      await fs.rm(destino, { force: true });

      await expect(extrairAudio(semSom, caminhoAudioTemporario())).rejects.toMatchObject({ codigo: "vazia" });

      const fetch = vi.fn<FetchLike>(async () => respostaJson(WHISPER));
      // Pasta temporária só deste teste (o os.tmpdir() é dividido com outros processos): com um arquivo "de outro"
      // dentro, para provar que a limpeza apaga só o próprio temporário.
      const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "vozel-teste-tmp-"));
      await fs.writeFile(path.join(tmp, "vozel-audio-de-outro.mp3"), "x");
      const r = await transcreverVideo(video, { termos: ["Vozel"], deps: { fetch, pastaTemporaria: tmp, env: { ...process.env, OPENAI_API_KEY: "sk", DEMO_MODE: "" } } });
      expect(r.transcricao.provedor).toBe("whisper-1");
      expect(r.bytes_audio).toBeGreaterThan(1000);
      expect(r.duracao_s).toBeGreaterThan(2.5);
      expect(r.custo_usd).toBeGreaterThan(0);
      expect(((fetch.mock.calls[0][1]?.body as FormData).get("file") as File).type).toBe("audio/mpeg");
      expect(await fs.readdir(tmp)).toEqual(["vozel-audio-de-outro.mp3"]);

      // Com erro na transcrição, o temporário também some (e o de outro fica).
      await expect(transcreverVideo(video, { deps: { fetch: async () => respostaJson({}, 500), pastaTemporaria: tmp, env: { ...process.env, OPENAI_API_KEY: "sk", DEMO_MODE: "" } } })).rejects.toMatchObject({ codigo: "falhou" });
      expect(await fs.readdir(tmp)).toEqual(["vozel-audio-de-outro.mp3"]);
      await fs.rm(tmp, { recursive: true, force: true });
    } finally {
      await fs.rm(pasta, { recursive: true, force: true });
    }
  });

  it("existe um caminho de ffmpeg para tentar", () => {
    expect(ffmpeg === "ffmpeg" || existsSync(ffmpeg)).toBe(true);
  });
});
