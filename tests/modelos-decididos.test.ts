import { afterEach, describe, expect, it, vi } from "vitest";
import { aplicarPatch, chamadaAtual } from "@/lib/aprendizado/ajuste";
import { ajustarCena, AVISO_SEM_MUDANCA, type OperacaoCena } from "@/lib/editor/ajuste";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { DEMOS } from "@/lib/engine/demo";
import { conferidorDaCapa, conferirImagem, MODELO_GEMINI_CONFERIR } from "@/lib/imagem/conferir";
import { provedorDaDirecao } from "@/lib/imagem/direcao";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const haiku = (resposta = '{"ok": true, "motivo": ""}') => ({ nome: "claude:claude-haiku-4-5", gerar: vi.fn(async () => resposta), gerarComAnexos: vi.fn(async () => resposta) }) as unknown as LLM & { gerarComAnexos: ReturnType<typeof vi.fn> };
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1]);

describe("conferir a capa: Gemini 3.8 Flash por variável própria, com o Haiku de reserva (decisão de 01/10)", () => {
  it("vazio, sem chave do Gemini ou em DEMO_MODE: o Haiku; o LLM_PROVIDER não escolhe", () => {
    const h = haiku();
    expect(conferidorDaCapa({ GEMINI_API_KEY: "g" }, h)).toBe(h);
    expect(conferidorDaCapa({ IMAGEM_CONFERIR: "gemini" }, h)).toBe(h);
    expect(conferidorDaCapa({ IMAGEM_CONFERIR: "gemini", GEMINI_API_KEY: "g", DEMO_MODE: "1" }, h)).toBe(h);
    expect(conferidorDaCapa({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" }, h)).toBe(h);
  });

  it("IMAGEM_CONFERIR=gemini: confere pelo Gemini 3.8 Flash, com a chave no cabeçalho e temperatura 0", async () => {
    const f = vi.fn(async (...args: [string, RequestInit?]) => { void args; return new Response(JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"ok": false, "motivo": "texto na placa"}' }] } }],
      usageMetadata: { promptTokenCount: 1300, candidatesTokenCount: 20 },
    })); });
    vi.stubGlobal("fetch", f);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const h = haiku();
    const c = conferidorDaCapa({ IMAGEM_CONFERIR: "gemini", GEMINI_API_KEY: "g" }, h);
    expect(c?.nome).toBe(`gemini:${MODELO_GEMINI_CONFERIR}+claude:claude-haiku-4-5`);
    expect(await conferirImagem(jpeg, c)).toEqual({ ok: false, motivo: "texto na placa" });
    const [url, init] = f.mock.calls[0];
    expect(url).toContain(`/models/${MODELO_GEMINI_CONFERIR}:generateContent`);
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("g");
    expect(JSON.parse(String(init!.body)).generationConfig.temperature).toBe(0);
    expect(h.gerarComAnexos).not.toHaveBeenCalled();
  });

  it("Gemini fora do ar: a mesma conferência cai no Haiku", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = haiku('{"ok": false, "motivo": "logo"}');
    const r = await conferirImagem(jpeg, conferidorDaCapa({ IMAGEM_CONFERIR: "gemini", GEMINI_API_KEY: "g" }, h));
    expect(r).toEqual({ ok: false, motivo: "logo" });
    expect(h.gerarComAnexos).toHaveBeenCalledTimes(1);
  });
});

describe("direção de arte: Sonnet 5.5 sem raciocínio, IMAGEM_DIRECAO=haiku volta (decisão de 01/10)", () => {
  it("padrão é o uso 'editor' (Sonnet); haiku é o uso 'rapido'", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-teste");
    vi.stubEnv("LLM_PROVIDER", "claude");
    vi.stubEnv("ANTHROPIC_MODEL_POSTS", "");
    vi.stubEnv("ANTHROPIC_MODEL", "");
    expect(provedorDaDirecao({})?.nome).toBe("claude:claude-sonnet-5-5");
    expect(provedorDaDirecao({ IMAGEM_DIRECAO: "haiku" })?.nome).toBe("claude:claude-haiku-4-5");
  });
});

describe("ajuste da arte que não mudou nada (achado do teste de modelos)", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
  const post = cora.posts.find((p) => p.template === "capa-gancho")!;
  const cena = cenaDoModelo(post, cora.brand, "capa-gancho");
  const marca = { cores: [cora.brand.paleta.primaria], fontes: cena.fontes };
  const modelo = (operacoes: OperacaoCena[], mudancas: string[]) => ({ nome: "falso", gerar: vi.fn(async () => JSON.stringify({ status: "ok", patch: { operacoes }, mudancas })) }) as unknown as LLM;
  const fundoIgual = (): OperacaoCena[] => {
    const f = cena.laminas[0].fundo;
    return [{ op: "fundo_cor", lamina: cena.laminas[0].id, cor: f.tipo === "cor" ? f.cor : "#ffffff" } as OperacaoCena];
  };

  it("diz que mudou e a arte saiu igual: vira pergunta honesta, sem listar mudança que não houve", async () => {
    if (cena.laminas[0].fundo.tipo !== "cor") return;
    const r = await ajustarCena(cena, 0, "Muda o fundo da capa para a cor de fundo atual", { llm: modelo(fundoIgual(), ["Fundo da capa na cor principal da marca"]), marca, midias: [] });
    expect(r).toEqual({ status: "pergunta", pergunta: AVISO_SEM_MUDANCA });
  });

  it("disse que já estava assim e não mexeu: fica a mensagem dele, com a arte igual", async () => {
    if (cena.laminas[0].fundo.tipo !== "cor") return;
    const r = await ajustarCena(cena, 0, "Fundo na cor atual", { llm: modelo(fundoIgual(), ["O fundo já está nessa cor."]), marca, midias: [] });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.mudancas).toEqual(["O fundo já está nessa cor."]);
    expect(JSON.stringify(r.cena)).toBe(JSON.stringify(cena));
  });

  it("mudança de verdade segue como antes", async () => {
    const r = await ajustarCena(cena, 0, "Fundo verde", { llm: modelo([{ op: "fundo_cor", lamina: cena.laminas[0].id, cor: "#0a7d3b" } as OperacaoCena], ["Fundo verde"]), marca, midias: [] });
    expect(r).toMatchObject({ status: "ok", mudancas: expect.arrayContaining(["Fundo verde"]) });
  });
});

describe("chamada final nova vale também no último slide e nas legendas (achado do teste de modelos)", () => {
  const pipefy = DEMOS.find((d) => d.id === "pipefy")!.posts[0];
  const NOVA = "Conta nos comentários qual processo mais trava na sua empresa.";

  it("sem chamada declarada, a chamada é a última pergunta do último slide; ela é trocada lá e nas legendas", () => {
    expect(chamadaAtual(pipefy)).toBe("Qual processo você mapearia primeiro?");
    const novo = aplicarPatch(pipefy, { chamada_final: NOVA });
    expect(novo.chamada_final).toBe(NOVA);
    expect(novo.slides.at(-1)!.texto).toBe(`Workflows no-code e AI Agents com controle. ${NOVA}`);
    expect(novo.legendas.linkedin).toContain(NOVA);
    expect(novo.legendas.linkedin).not.toContain("Qual processo você mapearia primeiro?");
    // O que não tinha a chamada antiga fica igual.
    expect(novo.legendas.instagram).toBe(pipefy.legendas.instagram);
    expect(novo.slides.slice(0, -1)).toEqual(pipefy.slides.slice(0, -1));
  });

  it("chamada declarada é trocada onde aparece; o que o modelo já reescreveu fica como ele mandou", () => {
    const post = { ...pipefy, chamada_final: "Salve para mostrar ao time.", slides: [...pipefy.slides.slice(0, -1), { titulo: "Fim", texto: "Salve para mostrar ao time." }], legendas: { ...pipefy.legendas, instagram: "Texto. Salve para mostrar ao time." } } as PostGerado;
    const novo = aplicarPatch(post, { chamada_final: NOVA, legendas: { instagram: "Legenda nova escrita pelo modelo." } });
    expect(novo.slides.at(-1)!.texto).toBe(NOVA);
    expect(novo.legendas.instagram).toBe("Legenda nova escrita pelo modelo.");
  });

  it("sem chamada achada (último slide sem pergunta) ou a mesma chamada: nada além do campo muda", () => {
    const semPergunta = { ...pipefy, slides: [...pipefy.slides.slice(0, -1), { titulo: "Fim", texto: "Comece pelo processo mais lento." }] } as PostGerado;
    expect(chamadaAtual(semPergunta)).toBe("");
    const novo = aplicarPatch(semPergunta, { chamada_final: NOVA });
    expect(novo.slides).toEqual(semPergunta.slides);
    expect(novo.legendas).toEqual(semPergunta.legendas);
  });
});
