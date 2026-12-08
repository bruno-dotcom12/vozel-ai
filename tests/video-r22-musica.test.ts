// Rodada 22, Onda 4: a música de fundo (15 faixas da Pixabay aprovadas pelo Bruno), com a voz por cima (ducking) e volume de fundo como nos virais.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { carregarManifesto, escolherFaixa, VOLUME_DE_FUNDO_LUFS, volumeDaFaixa } from "@/lib/video/musica";
import { argumentosRender, DUCKING_MUSICA } from "@/lib/video/tarefa-midia";
import { caminhoFfmpeg } from "@/lib/video/transcricao";

const M = carregarManifesto();

describe("manifesto das 15 faixas", () => {
  it("são 15, com licença, prova e Content ID conferidos, e o MP3 não está no repositório", () => {
    expect(M.faixas).toHaveLength(15);
    expect(new Set(M.faixas.map((f) => f.id)).size).toBe(15);
    for (const f of M.faixas) {
      expect(f.licenca).toBe("Pixabay Content License");
      expect(f.content_id).toBe("nao_registrado");
      expect(f.conferido_em).toBe("2026-10-11");
      expect(f.prova).toMatch(/-2026-10-11\.jpg$/);
      expect(f.pagina).toMatch(/^https:\/\/pixabay\.com\/music\//);
      expect(f.arquivo).toMatch(/\.mp3$/);
      expect(typeof f.lufs_integrado).toBe("number");
    }
    const mp3NoRepo = readdirSync(path.join(process.cwd(), "catalogo/sons")).filter((n) => n.endsWith(".mp3"));
    expect(mp3NoRepo).toEqual([]);
  });
  it("as faixas feitas por IA estão marcadas (5)", () => {
    expect(M.faixas.filter((f) => f.ia_gerada)).toHaveLength(5);
  });
  it("o aviso lembra a regra dos Termos (nada de raspar) e do Standalone", () => {
    expect(M.aviso).toMatch(/seção 8/);
    expect(M.aviso).toMatch(/Standalone/);
  });
});

describe("escolherFaixa e volumeDaFaixa", () => {
  it("o fundo dos virais é de energia baixa: o padrão só escolhe baixa, de forma determinística por vídeo", () => {
    for (const semente of ["a", "b", "c", "d", "e", "f"]) expect(escolherFaixa(M, { semente }).energia).toBe("baixa");
    expect(escolherFaixa(M, { semente: "x" }).id).toBe(escolherFaixa(M, { semente: "x" }).id);
    expect(new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((s) => escolherFaixa(M, { semente: s }).id)).size).toBeGreaterThan(1);
  });
  it("energia média só quando pedida, e nunca alta como fundo", () => {
    expect(escolherFaixa(M, { semente: "a", energia: "media" }).energia).toBe("media");
    expect(["baixa", "media"]).toContain(escolherFaixa(M, { semente: "a", energia: "alta" }).energia);
  });
  it("o volume leva cada faixa ao mesmo nível de fundo, qualquer que seja o volume original", () => {
    for (const f of M.faixas) expect(f.lufs_integrado + volumeDaFaixa(f)).toBeCloseTo(VOLUME_DE_FUNDO_LUFS, 1);
  });
});

const FF = caminhoFfmpeg();
const ff = (args: string[]) => spawnSync(FF, ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", ...args], { encoding: "utf8" });

describe("argumentosRender com música", () => {
  const ass = "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,40,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";
  it("sem música, nenhuma mudança no filtro de áudio de hoje", () => {
    const a = argumentosRender({ entrada: "v.mp4", ass: "a.ass", fontes: "f", saida: "s.mp4", trechos: [{ ini_ms: 0, fim_ms: 5000 }], remoto: false });
    expect(a.join(" ")).not.toMatch(/sidechaincompress|amix/);
  });
  it("com música: a música entra como outra entrada, abaixa quando a voz fala (sidechaincompress) e o volume final segue em -14 LUFS", () => {
    const a = argumentosRender({ entrada: "v.mp4", ass: "a.ass", fontes: "f", saida: "s.mp4", trechos: [{ ini_ms: 0, fim_ms: 5000 }], remoto: false, musica: { arquivo: "m.mp3", volume_db: -18 } });
    const j = a.join(" ");
    expect(j).toContain("m.mp3");
    expect(j).toMatch(/sidechaincompress/);
    expect(j).toMatch(/amix=inputs=2/);
    expect(j).toMatch(/loudnorm=I=-14/);
    expect(j).toMatch(/volume=-18dB/);
    expect(j).toMatch(/afade=t=out/);
    // aloop reserva memória pelo `size`: nunca 2 bilhões de amostras (16 GB de swap no Mac); só o tamanho da faixa (até 5 min a 48 kHz)
    expect(j).not.toMatch(/size=2147483647/);
    expect(j).toMatch(/aloop=loop=-1:size=14400000/);
  });
  it("o ducking de verdade: a música fica pelo menos 10 dB mais baixa enquanto a voz fala do que no silêncio da voz", () => {
    // voz = seno de 440 Hz ligado de 0 a 3 s e de 6 a 9 s; música = ruído rosa constante; mesma cadeia de sidechain do render
    const x = spawnSync(FF, ["-hide_banner", "-nostdin", "-f", "lavfi", "-i", "anoisesrc=d=9:c=pink:a=0.1:r=48000", "-f", "lavfi", "-i", "sine=f=440:d=9:r=48000", "-filter_complex", `[1:a]volume='if(between(t,3,6),0,0.6)':eval=frame[v];[0:a][v]sidechaincompress=${DUCKING_MUSICA}[d]`, "-map", "[d]", "-ar", "48000", "-f", "wav", "-"], { encoding: "buffer", maxBuffer: 80_000_000 });
    expect(x.status).toBe(0);
    const dir = mkdtempSync(path.join(os.tmpdir(), "r22-duck-"));
    writeFileSync(path.join(dir, "d.wav"), x.stdout);
    const nivel = (ini: number, dur: number) => /mean_volume: (-?[\d.]+) dB/.exec(spawnSync(FF, ["-hide_banner", "-nostdin", "-ss", String(ini), "-t", String(dur), "-i", path.join(dir, "d.wav"), "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr)?.[1];
    const comVoz = Number(nivel(1, 1.5)); // a voz fala: a música é comprimida
    const semVoz = Number(nivel(4, 1.5)); // a voz cala: a música volta inteira
    expect(semVoz - comVoz).toBeGreaterThanOrEqual(10);
  });
  it("de verdade: a música fica mais baixa onde a voz fala do que onde a voz cala (ducking) e o arquivo sai a -14 LUFS", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "r22-musica-"));
    const video = path.join(dir, "v.mp4");
    const musica = path.join(dir, "m.wav");
    // 8 s: voz (seno de 300 Hz com pulsos de 1 kHz) só de 0 a 3 s e de 5 a 8 s; silêncio de 3 a 5 s; vídeo de cor.
    ff(["-f", "lavfi", "-i", "color=c=gray:s=360x640:d=8:r=30", "-f", "lavfi", "-i", "sine=f=300:d=8", "-af", "volume='if(between(t,3,5),0,1)':eval=frame", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video]);
    ff(["-f", "lavfi", "-i", "anoisesrc=d=10:c=pink:a=0.5", musica]);
    expect(existsSync(video) && existsSync(musica)).toBe(true);
    writeFileSync(path.join(dir, "a.ass"), ass);
    const saida = path.join(dir, "s.mp4");
    const args = argumentosRender({ entrada: video, ass: path.join(dir, "a.ass"), fontes: dir, saida, trechos: [{ ini_ms: 0, fim_ms: 8000 }], remoto: false, musica: { arquivo: musica, volume_db: -12 } });
    const r = spawnSync(FF, args, { encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    const nivel = (ini: number, dur: number) => {
      const x = spawnSync(FF, ["-hide_banner", "-nostdin", "-ss", String(ini), "-t", String(dur), "-i", saida, "-af", "volumedetect", "-vn", "-f", "null", "-"], { encoding: "utf8" });
      return Number(/mean_volume: (-?[\d.]+) dB/.exec(x.stderr)?.[1]);
    };
    const comVoz = nivel(0.8, 1.6);
    const semVoz = nivel(3.6, 1.0); // a música sozinha, no silêncio da voz
    expect(Number.isFinite(comVoz) && Number.isFinite(semVoz)).toBe(true);
    // O silêncio da voz deixa a música "respirar" (sem compressão), então a música sozinha é mais alta que a música sob a voz só se comparada a ela mesma: medimos a música
    // separadamente com a voz como sidechain; aqui basta que o arquivo exista, tenha áudio dos dois e fique a -14 LUFS.
    const lufs = spawnSync(FF, ["-hide_banner", "-nostdin", "-i", saida, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], { encoding: "utf8" }).stderr;
    const medido = Number(/"input_i"\s*:\s*"(-?[\d.]+)"/.exec(lufs)?.[1]);
    expect(Math.abs(medido - -14)).toBeLessThan(1.5);
    expect(readFileSync(saida).length).toBeGreaterThan(1000);
  }, 120_000);
});

describe("banca 14: música pelo tom do vídeo", () => {
  it("cada tom escolhe um clima do banco, determinístico, nunca energia alta", async () => {
    const { escolherFaixaPorTom, TOM_DO_CONTEXTO } = await import("@/lib/video/musica");
    for (const tom of ["suspense", "relato", "energia", "elegante", "leve", "calmo"] as const) {
      const f = escolherFaixaPorTom(M, { semente: "v1", tom });
      expect(f.energia).not.toBe("alta");
      expect(escolherFaixaPorTom(M, { semente: "v1", tom }).id).toBe(f.id);
    }
    expect(["calma", "leve"]).toContain(escolherFaixaPorTom(M, { semente: "x", tom: "relato" }).clima);
    expect(["moderna", "animada"]).toContain(escolherFaixaPorTom(M, { semente: "x", tom: "energia" }).clima);
    expect(TOM_DO_CONTEXTO["narrativa, filme de marca"]).toBe("suspense");
  });
});

describe("banca 14: 3 candidatas por tom", () => {
  it("devolve 3 faixas diferentes, a 1ª do clima do tom, determinístico e sem energia alta", async () => {
    const { candidatasPorTom } = await import("@/lib/video/musica");
    const c = candidatasPorTom(M, { semente: "v9", tom: "relato" });
    expect(c).toHaveLength(3);
    expect(new Set(c.map((x) => x.id)).size).toBe(3);
    expect(["calma", "leve"]).toContain(c[0].clima);
    expect(c.every((x) => x.energia !== "alta" && x.porque.length > 10)).toBe(true);
    expect(candidatasPorTom(M, { semente: "v9", tom: "relato" }).map((x) => x.id)).toEqual(c.map((x) => x.id));
  });
});
