import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { custoDoLog } from "@/lib/llm/custo";
import { anotarUso } from "@/lib/llm/medidor";
import { analisarViraisPendentes, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { analiseVideoReelSchema, VERSAO_ANALISE } from "@/lib/radar/analise-contrato";
import { fonteVideoRadar, lerVideoDoReel, MODELO_VIDEO_PADRAO, sistemaAnaliseReelRadar } from "@/lib/radar/analise-video";

const RESPOSTA = {
  formato: "video",
  tipo_gancho: "contraintuitivo",
  texto_gancho: "Você não precisa cortar o carboidrato",
  estrutura: ["0-3 s: contraria o que todos acham", "3-20 s: explica o mecanismo", "fim: o que fazer"],
  padrao_visual: { fundo: "consultório", contraste: "medio", densidade_texto: "baixa", uso_rosto: true, estilo: "fala para a câmera com legenda" },
  gatilho_salvar: "referencia",
  gatilho_compartilhar: "opiniao_forte",
  emocao: "surpresa",
  tipo_conteudo: "educativo",
  serve_de_modelo: true,
  tema_do_nicho: true,
  desinformacao: false,
  idioma: "pt",
  por_que: "Contraria uma crença comum sobre dieta com uma explicação simples que dá vontade de mandar para quem vive de regime.",
};
const VIDEO = { duracao_s: 31.4, gancho_fala: "Você não precisa cortar o carboidrato", texto_tela_3s: null, estilo_legenda: "destaque", ritmo: "medio", virada_s: 12 };

const reel = (extra: Partial<PostPendente> = {}): PostPendente => ({
  id: "18000000000000001", nicho: "healthtech", usuario: "nutri", media_type: "VIDEO", media_product_type: "REELS",
  legenda: "Salve para lembrar", media_url: "https://cdn.exemplo/reel.mp4", thumbnail_url: "https://cdn.exemplo/capa.jpg",
  filhos_urls: [], curtidas: 9000, comentarios: 200, visualizacoes: 300000, multiplo: 6, seguidores_na_leitura: 80000, ...extra,
});

const jpeg = () => sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#333" } }).jpeg().toBuffer();

function repoFalso(fila: PostPendente[], gastoHoje = 0) {
  const gravados: { id: string; campos: Record<string, unknown> }[] = [];
  const repo: RepositorioAnalise = {
    pendentes: async ({ limite, versao }) => {
      expect(versao).toBe(VERSAO_ANALISE);
      return fila.slice(0, limite);
    },
    custoDesde: async () => gastoHoje,
    gravar: async (id, campos) => void gravados.push({ id, campos }),
    guardarMiniatura: async () => undefined,
  };
  return { repo, gravados };
}

function haiku(): LLM & { chamadas: number } {
  const llm = {
    nome: "claude:claude-haiku-4-5",
    chamadas: 0,
    gerar: async () => "",
    gerarComAnexos: async () => {
      llm.chamadas++;
      anotarUso("[ia] anexos claude-haiku-4-5 entrada=3000 saida=400 ms=900");
      return JSON.stringify({ ...RESPOSTA, texto_gancho: "pela capa" });
    },
  };
  return llm;
}

/** A File API e o generateContent do Gemini, sem rede. `falhar`: o envio devolve HTTP 500. */
function geminiFalso(op: { falhar?: boolean; resposta?: unknown } = {}) {
  const chamadas: string[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    chamadas.push(`${init?.method ?? "GET"} ${u}`);
    expect(u).not.toContain("key=");
    if (u.endsWith("/upload/v1beta/files")) return op.falhar ? new Response("", { status: 500 }) : new Response("{}", { headers: { "x-goog-upload-url": "https://up/1" } });
    if (u === "https://up/1") return Response.json({ file: { name: "files/abc", uri: "https://g/files/abc", state: "ACTIVE" } });
    if (init?.method === "DELETE") return new Response("{}");
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(op.resposta ?? { ...RESPOSTA, video: VIDEO }) }] } }],
      usageMetadata: { promptTokenCount: 10_000, candidatesTokenCount: 800, thoughtsTokenCount: 200 },
    });
  });
  vi.stubGlobal("fetch", f);
  return chamadas;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fonte de vídeo do radar", () => {
  it("só com RADAR_ANALISE_VIDEO=gemini e a chave; nunca pelo LLM_PROVIDER", () => {
    expect(fonteVideoRadar({ GEMINI_API_KEY: "k" })).toBeNull();
    expect(fonteVideoRadar({ GEMINI_API_KEY: "k", LLM_PROVIDER: "gemini" })).toBeNull();
    expect(fonteVideoRadar({ RADAR_ANALISE_VIDEO: "gemini" })).toBeNull();
    expect(fonteVideoRadar({ RADAR_ANALISE_VIDEO: "Gemini", GEMINI_API_KEY: "k" })).toEqual({ chave: "k", modelo: MODELO_VIDEO_PADRAO });
    expect(fonteVideoRadar({ RADAR_ANALISE_VIDEO: "gemini", GEMINI_API_KEY: "k", GEMINI_MODEL_RADAR: "gemini-3.1-pro-preview" })?.modelo).toBe("gemini-3.1-pro-preview");
  });
  it("o pedido é o de sempre mais o que muda com o vídeo", () => {
    expect(sistemaAnaliseReelRadar()).toContain("VEM O VÍDEO INTEIRO");
    expect(sistemaAnaliseReelRadar()).toContain('"estilo_legenda"');
  });
  it("lê o bloco video com tolerância", () => {
    const v = lerVideoDoReel({ video: { ...VIDEO, estilo_legenda: "Karaokê", ritmo: "Médio", duracao_s: "31.4", virada_s: "x" } });
    expect(analiseVideoReelSchema.safeParse(v).success).toBe(true);
    expect(v).toMatchObject({ fonte: "gemini", estilo_legenda: "outro", ritmo: "medio", duracao_s: 31.4, virada_s: null });
    expect(lerVideoDoReel({})).toBeNull();
  });
  it("o custo do Gemini entra na conta do log", () => {
    const c = custoDoLog("[ia] video gemini-3.8-flash entrada=10000 saida=1000 900ms");
    expect(c.desconhecidos).toEqual([]);
    expect(c.total).toBeCloseTo((10_000 * 0.75 + 1000 * 3.75) / 1e6);
  });
});

describe("fila do radar com Reels pelo vídeo", () => {
  const fonte = { chave: "k", modelo: "gemini-3.8-flash" };
  const baixarVideo = async () => Buffer.from("mp4");

  it("Reels vai pelo Gemini com o vídeo e a capa, grava o bloco video, o modelo e o custo; o vídeo é apagado", async () => {
    const chamadas = geminiFalso();
    const { repo, gravados } = repoFalso([reel()]);
    const llm = haiku();
    const r = await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo });
    expect(r).toMatchObject({ analisados: 1, falhas: 0 });
    expect(llm.chamadas).toBe(0);
    const g = gravados[0].campos;
    expect(g).toMatchObject({ status: "ok", formato: "video", modelo: "gemini:gemini-3.8-flash", video: { fonte: "gemini", gancho_fala: "Você não precisa cortar o carboidrato", estilo_legenda: "destaque" } });
    expect(g.custo_usd).toBeCloseTo((10_000 * 0.75 + 1000 * 3.75) / 1e6);
    expect(chamadas.some((c) => c.startsWith("DELETE") && c.endsWith("files/abc"))).toBe(true);
  });

  it("Gemini fora do ar: o Reels cai na análise pela capa (Haiku), sem o bloco video", async () => {
    geminiFalso({ falhar: true });
    const { repo, gravados } = repoFalso([reel()]);
    const llm = haiku();
    const r = await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo });
    expect(r.analisados).toBe(1);
    expect(llm.chamadas).toBe(1);
    expect(gravados[0].campos).toMatchObject({ modelo: "claude:claude-haiku-4-5", texto_gancho: "pela capa" });
    expect(gravados[0].campos.video).toBeUndefined();
  });

  it("link do vídeo expirado também cai na capa", async () => {
    geminiFalso();
    const { repo, gravados } = repoFalso([reel()]);
    const llm = haiku();
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo: async () => { throw new Error("403"); } });
    expect(llm.chamadas).toBe(1);
    expect(gravados[0].campos.status).toBe("ok");
  });

  it("post que não é vídeo, ou sem fonte de vídeo, segue pelo Haiku", async () => {
    const chamadas = geminiFalso();
    const carrossel = reel({ id: "2", media_type: "CAROUSEL_ALBUM", media_product_type: "FEED", filhos_urls: ["https://cdn.exemplo/1.jpg"] });
    const { repo } = repoFalso([carrossel]);
    const llm = haiku();
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo });
    const { repo: repo2 } = repoFalso([reel()]);
    await analisarViraisPendentes({ llm, repositorio: repo2, baixar: async () => jpeg(), fonteVideo: null, baixarVideo });
    expect(llm.chamadas).toBe(2);
    expect(chamadas).toEqual([]);
  });

  it("Reels reserva mais do teto do dia (não começa se não couber)", async () => {
    geminiFalso();
    const { repo, gravados } = repoFalso([reel()], 0.98);
    const r = await analisarViraisPendentes({ llm: haiku(), repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo });
    expect(r).toMatchObject({ analisados: 0, pulados_por_teto: 1 });
    expect(gravados).toEqual([]);
  });
});

describe("prazo da função", () => {
  it("perto do fim da função, o Reels vai pela capa em vez do vídeo", async () => {
    const chamadas = geminiFalso();
    const { repo, gravados } = repoFalso([reel()]);
    const llm = haiku();
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => jpeg(), fonteVideo: { chave: "k", modelo: "gemini-3.8-flash" }, baixarVideo: async () => Buffer.from("mp4"), prazo: Date.now() + 30_000 });
    expect(chamadas).toEqual([]);
    expect(llm.chamadas).toBe(1);
    expect(gravados[0].campos.modelo).toBe("claude:claude-haiku-4-5");
  });
});
