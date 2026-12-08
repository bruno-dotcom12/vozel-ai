import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EdicaoVideo, Transcricao } from "@/lib/video/contrato";
import { nomeDoMp4 } from "@/lib/video";
import { argumentosRender, expressaoDosTrechos, fonteDoVideo, janelaDeLeitura, lerLufs, renderizarCapa, renderizarVideo } from "@/lib/video/render";
import { caminhoFfmpeg, caminhoFfprobe } from "@/lib/video/transcricao";

describe("argumentos do render", () => {
  const trechos = [{ ini_ms: 4000, fim_ms: 6500 }, { ini_ms: 8000, fim_ms: 9000 }];

  it("lê só a janela dos trechos e corta no relógio dela", () => {
    const j = janelaDeLeitura(trechos);
    expect(j).toEqual({ inicio_ms: 3500, fim_ms: 9000, relativos: [{ ini_ms: 500, fim_ms: 3000 }, { ini_ms: 4500, fim_ms: 5500 }] });
    expect(expressaoDosTrechos(j.relativos)).toBe("between(t\\,0.500\\,3.000)+between(t\\,4.500\\,5.500)");
  });

  it("1080x1920, 30 fps, H.264 + AAC, -14 LUFS, legenda com as fontes e faststart", () => {
    const a = argumentosRender({ entrada: "https://r2/x.mov?sig", ass: "/tmp/a b/legenda.ass", fontes: "/app/assets/fonts", saida: "/tmp/f.mp4", trechos, remoto: true });
    const filtro = a[a.indexOf("-filter_complex") + 1];
    expect(filtro).toContain("fps=30,select='between");
    expect(filtro).toContain("scale=1080:1920:force_original_aspect_ratio=increase:flags=bilinear,crop=1080:1920");
    expect(filtro).toContain("ass='/tmp/a b/legenda.ass':fontsdir='/app/assets/fonts'");
    expect(filtro).toContain("loudnorm=I=-14");
    expect(a).toEqual(expect.arrayContaining(["-ss", "3.500", "-c:v", "libx264", "-c:a", "aac", "-movflags", "+faststart", "-reconnect", "1"]));
    expect(a.indexOf("-ss")).toBeLessThan(a.indexOf("-i"));
    // Velocidade: o decoder pula o desbloqueio (opção de entrada) e o x264 vai em superfast, crf 23.
    expect(a.indexOf("-skip_loop_filter")).toBeLessThan(a.indexOf("-i"));
    expect(a).toEqual(expect.arrayContaining(["-preset", "superfast", "-crf", "23"]));
  });

  it("fonte da marca só quando existe no servidor", () => {
    expect(fonteDoVideo("montserrat")).toBe("Montserrat");
    expect(fonteDoVideo("Plus Jakarta Sans")).toBe("Plus Jakarta Sans");
    expect(fonteDoVideo("Comic Sans")).toBe("Inter");
    expect(fonteDoVideo(null)).toBe("Inter");
  });

  it("lê o volume do loudnorm e o nome do MP4", () => {
    expect(lerLufs('{\n\t"input_i" : "-12.70",\n\t"input_tp" : "-1.2"')).toBe(-12.7);
    expect(lerLufs('"input_i" : "-inf"')).toBeNull();
    expect(nomeDoMp4("IMG_0001.MOV")).toBe("IMG_0001-vozel.mp4");
    expect(nomeDoMp4("../../ruim\".mp4")).toBe("ruim-vozel.mp4");
  });
});

// Render de verdade com um vídeo sintético (tom + imagem de teste), quando há ffmpeg na máquina.
const temFfmpeg = spawnSync(caminhoFfmpeg(), ["-version"]).status === 0;

describe.skipIf(!temFfmpeg)("render com ffmpeg", () => {
  let pasta = "";
  let entrada = "";
  const t: Transcricao = {
    provedor: "whisper-1", idioma: "pt", texto: "um dois três quatro",
    palavras: [
      { texto: "um", ini_ms: 500, fim_ms: 900 }, { texto: "dois", ini_ms: 1000, fim_ms: 1500 },
      { texto: "três", ini_ms: 3200, fim_ms: 3700 }, { texto: "quatro", ini_ms: 3800, fim_ms: 4400 },
    ],
  };
  const edicao: EdicaoVideo = {
    versao: 1,
    trechos: [{ ini_ms: 400, fim_ms: 1600 }, { ini_ms: 3100, fim_ms: 4500 }],
    gancho_tela: { texto: "Teste do vozel", ini_ms: 0, fim_ms: 2000 },
    legenda: { estilo: "destaque", cor_destaque: "#FFD400", fonte: "Inter", palavras_por_bloco: 3, correcoes: [] },
    duracao_alvo_s: 30,
    capa: { quadro_ms: 1000, texto: "Capa" },
    aparar: { inicio_ms: 0, fim_ms: 6000 },
  };

  beforeAll(async () => {
    pasta = await fs.mkdtemp(path.join(os.tmpdir(), "vozel-teste-render-"));
    entrada = path.join(pasta, "entrada.mp4");
    // Horizontal de propósito: o render precisa cobrir 1080x1920.
    execFileSync(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=6",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=6:sample_rate=44100",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", entrada]);
  }, 60_000);
  afterAll(async () => { if (pasta) await fs.rm(pasta, { recursive: true, force: true }); });

  it("gera 1080x1920 com a duração dos trechos e o áudio perto de -14 LUFS", async () => {
    const r = await renderizarVideo(entrada, edicao, t);
    const saida = path.join(pasta, "final.mp4");
    await fs.writeFile(saida, r.bytes);
    const info = JSON.parse(execFileSync(caminhoFfprobe(), ["-v", "error", "-show_entries", "stream=codec_name,width,height,codec_type:format=duration", "-of", "json", saida]).toString()) as {
      streams: { codec_type: string; codec_name: string; width?: number; height?: number }[]; format: { duration: string };
    };
    const video = info.streams.find((s) => s.codec_type === "video")!;
    expect(video).toMatchObject({ codec_name: "h264", width: 1080, height: 1920 });
    expect(info.streams.find((s) => s.codec_type === "audio")?.codec_name).toBe("aac");
    expect(Number(info.format.duration)).toBeGreaterThan(2.4);
    expect(Number(info.format.duration)).toBeLessThan(2.9);
    expect(r.lufs).not.toBeNull();
    expect(Math.abs(r.lufs! - -14)).toBeLessThanOrEqual(1);
  }, 120_000);

  it("gera a capa em JPEG 1080x1920", async () => {
    const jpg = await renderizarCapa(entrada, edicao, t);
    expect([jpg[0], jpg[1]]).toEqual([0xff, 0xd8]);
    const arq = path.join(pasta, "capa.jpg");
    await fs.writeFile(arq, jpg);
    expect(execFileSync(caminhoFfprobe(), ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", arq]).toString().trim()).toBe("1080,1920");
  }, 60_000);
});
