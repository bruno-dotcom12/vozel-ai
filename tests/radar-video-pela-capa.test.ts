// Rodada 11 (Forja): 33 modelos de vídeo do radar foram analisados só pela capa (links da Meta vencidos no lote de
// 01/10; docs/pesquisa/radar-o-que-viraliza.md). Eles voltam: a coleta do cron pede a mídia de novo (só o cron chama a
// Graph API) e, com o link fresco, a fila reanalisa pelo VÍDEO no Gemini e grava a cobertura "video_enviado_com_audio".
// Uma volta só: a reanálise grava a evidência, e análise com evidência não volta (sem laço de custo).
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { analisarViraisPendentes, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { precisaMidiaNova, precisaVideoDeNovo } from "@/lib/radar/analise-lote";

const AGORA = new Date("2026-10-02T12:00:00Z");
const oe = (d: Date) => Math.floor(d.getTime() / 1000).toString(16);
const vencido = `https://cdn.exemplo/reel.mp4?oe=${oe(new Date("2026-09-25T00:00:00Z"))}`;
const fresco = `https://cdn.exemplo/reel.mp4?oe=${oe(new Date("2026-10-08T00:00:00Z"))}`;
const capaFresca = `https://cdn.exemplo/capa.jpg?oe=${oe(new Date("2026-10-08T00:00:00Z"))}`;

const reel = (extra: Partial<PostPendente> = {}): PostPendente => ({
  id: "18000000000000009", nicho: "healthtech", usuario: "nutri", media_type: "VIDEO", media_product_type: "REELS", fonte: "meta-business-discovery",
  publicado_em: "2026-09-20T12:00:00Z", lido_em: "2026-10-02T11:00:00Z",
  legenda: "Salve para lembrar", media_url: fresco, thumbnail_url: capaFresca,
  filhos_urls: [], curtidas: 9000, comentarios: 200, visualizacoes: 300000, multiplo: 6, seguidores_na_leitura: 80000, ...extra,
});
const pelaCapa = { status: "ok", tentativas: 1, erro: null, versao: 3, video: false, evidencia: null, modelo: true };

describe("a coleta pede o vídeo de novo", () => {
  it("modelo de vídeo analisado só pela capa, com o link vencido: pede a mídia", () => {
    const p = { media_type: "VIDEO" as const, media_product_type: "REELS", media_url: vencido, thumbnail_url: vencido.replace("reel.mp4", "capa.jpg"), filhos_urls: [] };
    expect(precisaVideoDeNovo({ ...p, analise: pelaCapa }, AGORA)).toBe(true);
    expect(precisaMidiaNova({ ...p, analise: pelaCapa }, AGORA)).toBe(true);
  });

  it("não pede: já com o vídeo, já com a cobertura registrada (a reanálise já rodou), não é modelo, link ainda vale, ou é imagem", () => {
    const p = { media_type: "VIDEO" as const, media_product_type: "REELS", media_url: vencido, thumbnail_url: null, filhos_urls: [] };
    expect(precisaVideoDeNovo({ ...p, analise: { ...pelaCapa, video: true } }, AGORA)).toBe(false);
    expect(precisaVideoDeNovo({ ...p, analise: { ...pelaCapa, evidencia: { cobertura: "capa_de_video" } } }, AGORA)).toBe(false);
    expect(precisaVideoDeNovo({ ...p, analise: { ...pelaCapa, modelo: false } }, AGORA)).toBe(false);
    expect(precisaVideoDeNovo({ ...p, media_url: fresco, analise: pelaCapa }, AGORA)).toBe(false);
    expect(precisaVideoDeNovo({ ...p, media_type: "IMAGE", media_product_type: "FEED", analise: pelaCapa }, AGORA)).toBe(false);
  });

  it("Reels sem link do vídeo (a Meta não entrega, como em música com direitos): não pede de novo a cada capa vencida", () => {
    const p = { media_type: "VIDEO" as const, media_product_type: "REELS", media_url: null, thumbnail_url: vencido.replace("reel.mp4", "capa.jpg"), filhos_urls: [] };
    expect(precisaVideoDeNovo({ ...p, analise: pelaCapa }, AGORA)).toBe(false);
    expect(precisaMidiaNova({ ...p, analise: pelaCapa }, AGORA)).toBe(false);
  });
});

/** Gemini da File API sem rede. */
function geminiFalso() {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/upload/v1beta/files")) return new Response("{}", { headers: { "x-goog-upload-url": "https://up/1" } });
    if (u === "https://up/1") return Response.json({ file: { name: "files/abc", uri: "https://g/files/abc", state: "ACTIVE" } });
    if (init?.method === "DELETE") return new Response("{}");
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({
        formato: "video", tipo_gancho: "contraintuitivo", texto_gancho: "Você não precisa cortar o carboidrato",
        estrutura: ["0-3 s: contraria", "3-20 s: explica", "fim: o que fazer"],
        padrao_visual: { fundo: "consultório", contraste: "medio", densidade_texto: "baixa", uso_rosto: true, estilo: "fala" },
        gatilho_salvar: "referencia", gatilho_compartilhar: "opiniao_forte", emocao: "surpresa", tipo_conteudo: "educativo", serve_de_modelo: true,
        tema_do_nicho: true, desinformacao: false, idioma: "pt", por_que: "Contraria uma crença comum com uma explicação simples que dá vontade de mandar.",
        video: { duracao_s: 31, gancho_fala: "Você não precisa cortar o carboidrato", texto_tela_3s: null, estilo_legenda: "destaque", ritmo: "medio", virada_s: 12 },
      }) }] } }],
      usageMetadata: { promptTokenCount: 10_000, candidatesTokenCount: 800 },
    });
  }));
}

const haiku = (): LLM => ({ nome: "claude:claude-haiku-4-5", gerar: async () => "", gerarComAnexos: async () => "{}" });
const jpeg = () => sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#333" } }).jpeg().toBuffer();

function repoFalso(pendentes: PostPendente[], videos: PostPendente[]) {
  const gravados: { id: string; campos: Record<string, unknown> }[] = [];
  const pedidos: { lidosDesde: string; limite: number }[] = [];
  const repo: RepositorioAnalise = {
    pendentes: async () => pendentes,
    videosPelaCapa: async (op) => (pedidos.push(op), videos),
    custoDesde: async () => 0,
    gravar: async (id, campos) => void gravados.push({ id, campos }),
    guardarMiniatura: async () => undefined,
  };
  return { repo, gravados, pedidos };
}

afterEach(() => vi.unstubAllGlobals());

describe("a fila reanalisa pelo vídeo", () => {
  const fonte = { chave: "k", modelo: "gemini-3.8-flash" };

  it("com a mídia fresca, o modelo pela capa vai pelo Gemini com o vídeo e grava a cobertura com áudio", async () => {
    geminiFalso();
    const { repo, gravados, pedidos } = repoFalso([], [reel()]);
    const r = await analisarViraisPendentes({ llm: haiku(), repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo: async () => Buffer.from("mp4"), agora: AGORA });
    expect(r.analisados).toBe(1);
    expect(pedidos[0].lidosDesde).toBe(new Date(AGORA.getTime() - 48 * 3_600_000).toISOString());
    expect(gravados[0].campos).toMatchObject({ status: "ok", video: { fonte: "gemini" }, evidencia: { cobertura: "video_enviado_com_audio" } });
  });

  it("os pendentes de sempre vêm primeiro; sem a fonte de vídeo ligada, nem busca (não reanalisa pela capa de novo)", async () => {
    geminiFalso();
    const novo = reel({ id: "novo" });
    const um = repoFalso([novo], [reel()]);
    await analisarViraisPendentes({ llm: haiku(), repositorio: um.repo, baixar: async () => jpeg(), fonteVideo: fonte, baixarVideo: async () => Buffer.from("mp4"), agora: AGORA, limite: 1 });
    expect(um.gravados.map((g) => g.id)).toEqual(["novo"]);
    expect(um.pedidos).toEqual([]);
    const dois = repoFalso([], [reel()]);
    await analisarViraisPendentes({ llm: haiku(), repositorio: dois.repo, baixar: async () => jpeg(), fonteVideo: null, agora: AGORA });
    expect(dois.pedidos).toEqual([]);
    expect(dois.gravados).toEqual([]);
  });

  it("link ainda vencido: espera a recoleta, sem gastar", async () => {
    const { repo, gravados } = repoFalso([], [reel({ media_url: vencido, thumbnail_url: vencido.replace("reel.mp4", "capa.jpg") })]);
    const r = await analisarViraisPendentes({ llm: haiku(), repositorio: repo, baixar: async () => jpeg(), fonteVideo: fonte, agora: AGORA });
    expect(gravados).toEqual([]);
    expect(r.aguardando_recoleta).toBe(1);
  });
});

describe("SQL: a fila dos vídeos pela capa", () => {
  it("função nova, só aditiva, só os modelos de vídeo sem o vídeo e sem cobertura registrada", () => {
    const sql = readFileSync("supabase/migrations/202610020150_rodada11_radar_video_pela_capa.sql", "utf8");
    expect(sql).toMatch(/create function public\.videos_pela_capa_para_analisar\(p_lidos_desde timestamptz, p_limite integer\)/);
    expect(sql).toMatch(/a\.video is null/);
    expect(sql).toMatch(/a\.evidencia is null/);
    expect(sql).toMatch(/a\.serve_de_modelo/);
    expect(sql).toMatch(/grant execute on function public\.videos_pela_capa_para_analisar\(timestamptz, integer\) to service_role/);
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b|\btruncate\b|create or replace/i);
  });
});
