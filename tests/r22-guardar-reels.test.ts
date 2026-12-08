// R22: guardar o MP4 de todo Reels viral novo no R2, com chave própria (RADAR_GUARDAR_REELS), separada do RADAR_DNA.
// Sem rede, sem R2 e sem Supabase de verdade: tudo falso.
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chaveDoVideoNoR2, dnaLigado, guardarReelsLigado, guardarVideoNoR2, MAX_BYTES_VIDEO_RADAR, tetoVideoRadar } from "@/lib/radar/dna";
import { guardarMidiaDaColeta } from "@/lib/radar/analise-banco";

const jpeg = () => sharp({ create: { width: 400, height: 700, channels: 3, background: "#123456" } }).jpeg().toBuffer();

function supabaseFalso(pastasExistentes: string[] = []) {
  const enviados: string[] = [];
  const listados: string[] = [];
  const c = {
    storage: {
      from: () => ({
        list: async (pasta: string) => {
          listados.push(pasta);
          return { data: pastasExistentes.includes(pasta) ? [{ name: "capa.webp" }] : [], error: null };
        },
        upload: async (caminho: string) => {
          enviados.push(caminho);
          return { error: null };
        },
      }),
    },
  };
  return { c: c as never, enviados, listados };
}
function r2Falso(jaNoR2: string[] = []) {
  const gravados: { chave: string; bytes: number }[] = [];
  const consultas: string[] = [];
  const cliente = {
    tamanho: async (k: string) => {
      consultas.push(k);
      return jaNoR2.includes(k) ? 10 : null;
    },
    gravar: async (k: string, b: Uint8Array) => void gravados.push({ chave: k, bytes: b.length }),
  };
  return { cliente: cliente as never, gravados, consultas };
}
const reel = (id: string) => ({
  id, nicho: "saas-b2b" as const, media_type: "VIDEO", media_product_type: "REELS", media_url: `https://cdn/${id}.mp4`, thumbnail_url: `https://cdn/${id}.jpg`, filhos_urls: [] as string[],
});
const carrossel = { id: "c1", nicho: "saas-b2b" as const, media_type: "CAROUSEL_ALBUM", media_product_type: "FEED", media_url: null, thumbnail_url: null, filhos_urls: ["https://cdn/1.jpg"] };
const longe = () => Date.now() + 120_000;

afterEach(() => vi.unstubAllEnvs());

describe("R22: a chave e o teto", () => {
  it("RADAR_GUARDAR_REELS só liga com '1' e é independente do RADAR_DNA", () => {
    expect(guardarReelsLigado({})).toBe(false);
    expect(guardarReelsLigado({ RADAR_GUARDAR_REELS: "true" })).toBe(false);
    expect(guardarReelsLigado({ RADAR_GUARDAR_REELS: " 1 " })).toBe(true);
    expect(dnaLigado({ RADAR_GUARDAR_REELS: "1" })).toBe(false);
    expect(guardarReelsLigado({ RADAR_DNA: "1" })).toBe(false);
  });

  it("teto do vídeo: 50 MB sem a variável; configurável de 10 a 300 MB; lixo volta ao padrão", () => {
    expect(tetoVideoRadar({})).toBe(50_000_000);
    expect(MAX_BYTES_VIDEO_RADAR).toBe(50_000_000);
    expect(tetoVideoRadar({ RADAR_VIDEO_MAX_MB: "100" })).toBe(100_000_000);
    expect(tetoVideoRadar({ RADAR_VIDEO_MAX_MB: "1" })).toBe(10_000_000);
    expect(tetoVideoRadar({ RADAR_VIDEO_MAX_MB: "9999" })).toBe(300_000_000);
    expect(tetoVideoRadar({ RADAR_VIDEO_MAX_MB: "abc" })).toBe(50_000_000);
    expect(tetoVideoRadar({ RADAR_VIDEO_MAX_MB: "-5" })).toBe(50_000_000);
  });

  it("guardarVideoNoR2 respeita o teto passado e o do ambiente", async () => {
    const r = r2Falso();
    expect(await guardarVideoNoR2("saas-b2b", "1", Buffer.alloc(11), r.cliente, 10)).toBeNull();
    expect(r.gravados).toEqual([]);
    expect(await guardarVideoNoR2("saas-b2b", "1", Buffer.alloc(11), r.cliente, 20)).toBe("r2:radar/saas-b2b/1/video.mp4");
    expect(r.gravados).toEqual([{ chave: "radar/saas-b2b/1/video.mp4", bytes: 11 }]);
    vi.stubEnv("RADAR_VIDEO_MAX_MB", "10");
    expect(await guardarVideoNoR2("saas-b2b", "2", Buffer.alloc(10_000_001), r.cliente)).toBeNull();
    vi.stubEnv("RADAR_VIDEO_MAX_MB", "100");
    expect(await guardarVideoNoR2("saas-b2b", "3", Buffer.alloc(60_000_000), r.cliente)).toBe("r2:radar/saas-b2b/3/video.mp4");
  });
});

describe("R22: guardarMidiaDaColeta", () => {
  it("DESLIGADA (sem a chave): Reels com pasta de imagens já existente NÃO ganha vídeo (comportamento antigo)", async () => {
    const s = supabaseFalso(["midia/saas-b2b/r1"]);
    const r = r2Falso();
    let baixou = 0;
    await guardarMidiaDaColeta([reel("r1")], { ate: longe(), cliente: s.c, r2: r.cliente, baixarImagem: jpeg, baixarVideo: async () => (baixou++, Buffer.from("mp4")) });
    expect(baixou).toBe(0);
    expect(r.gravados).toEqual([]);
    expect(r.consultas).toEqual([]);
  });

  it("LIGADA: retenta o vídeo quando a pasta de imagens já existe, e não baixa de novo o que já está no R2", async () => {
    vi.stubEnv("RADAR_DNA", "1");
    vi.stubEnv("RADAR_GUARDAR_REELS", "1");
    const s = supabaseFalso(["midia/saas-b2b/r1", "midia/saas-b2b/r2"]);
    const r = r2Falso([chaveDoVideoNoR2("saas-b2b", "r2")]);
    const baixados: string[] = [];
    await guardarMidiaDaColeta([reel("r1"), reel("r2")], { ate: longe(), cliente: s.c, r2: r.cliente, baixarImagem: jpeg, baixarVideo: async (u) => (baixados.push(u), Buffer.from("mp4")) });
    expect(baixados).toEqual(["https://cdn/r1.mp4"]);
    expect(r.gravados.map((g) => g.chave)).toEqual(["radar/saas-b2b/r1/video.mp4"]);
    expect(s.enviados).toEqual([]);
  });

  it("LIGADA: a capa que não baixou não impede o vídeo", async () => {
    vi.stubEnv("RADAR_DNA", "1");
    vi.stubEnv("RADAR_GUARDAR_REELS", "1");
    const s = supabaseFalso();
    const r = r2Falso();
    await guardarMidiaDaColeta([reel("r3")], { ate: longe(), cliente: s.c, r2: r.cliente, baixarImagem: async () => Promise.reject(new Error("404")), baixarVideo: async () => Buffer.from("mp4") });
    expect(r.gravados.map((g) => g.chave)).toEqual(["radar/saas-b2b/r3/video.mp4"]);
    expect(s.enviados).toEqual([]);
  });

  it("SÓ VÍDEO (chave ligada, DNA desligado): grava o mp4 no R2 e nada de imagem no Supabase; ignora carrossel", async () => {
    vi.stubEnv("RADAR_GUARDAR_REELS", "1");
    const s = supabaseFalso();
    const r = r2Falso();
    const n = await guardarMidiaDaColeta([reel("r4"), carrossel, reel("r4")], { ate: longe(), cliente: s.c, r2: r.cliente, baixarImagem: jpeg, baixarVideo: async () => Buffer.from("mp4") });
    expect(n).toBe(1);
    expect(r.gravados.map((g) => g.chave)).toEqual(["radar/saas-b2b/r4/video.mp4"]);
    expect(s.enviados).toEqual([]);
    expect(s.listados).toEqual([]);
  });

  it("SÓ VÍDEO: sem R2, sem link, com link vencido ou sem tempo, não guarda e não lança", async () => {
    vi.stubEnv("RADAR_GUARDAR_REELS", "1");
    const r = r2Falso();
    expect(await guardarMidiaDaColeta([reel("r5")], { ate: longe(), r2: null, baixarVideo: async () => Buffer.from("mp4") })).toBe(0);
    expect(await guardarMidiaDaColeta([{ ...reel("r6"), media_url: null }], { ate: longe(), r2: r.cliente, baixarVideo: async () => Buffer.from("mp4") })).toBe(0);
    expect(await guardarMidiaDaColeta([reel("r7")], { ate: Date.now() + 10_000, r2: r.cliente, baixarVideo: async () => Buffer.from("mp4") })).toBe(0);
    expect(await guardarMidiaDaColeta([reel("r8")], { ate: longe(), r2: r.cliente, baixarVideo: async () => Promise.reject(new Error("rede")) })).toBe(0);
    expect(r.gravados).toEqual([]);
  });

  it("teto configurável vale na coleta: vídeo acima do teto não vai ao R2", async () => {
    vi.stubEnv("RADAR_GUARDAR_REELS", "1");
    vi.stubEnv("RADAR_VIDEO_MAX_MB", "10");
    const r = r2Falso();
    expect(await guardarMidiaDaColeta([reel("g1")], { ate: longe(), r2: r.cliente, baixarVideo: async () => Buffer.alloc(11_000_000) })).toBe(0);
    expect(await guardarMidiaDaColeta([reel("g2")], { ate: longe(), r2: r.cliente, baixarVideo: async () => Buffer.alloc(9_000_000) })).toBe(1);
    expect(r.gravados.map((g) => g.chave)).toEqual(["radar/saas-b2b/g2/video.mp4"]);
  });
});
