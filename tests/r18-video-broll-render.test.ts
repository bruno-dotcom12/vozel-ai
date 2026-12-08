// Rodada 18 (Lente), Frente D, etapa 3: a composição e o render do B-roll. O modelo em código (composicaoDoBroll) escreve a composição do HyperFrames a partir do plano: a IA nunca
// escreve HTML. O render do VPS ganha o recurso "hyperframes": os B-rolls viram um MP4 curto (só o que aparece, sem os vãos) e o ffmpeg do render de hoje os põe por cima do vídeo,
// antes da legenda. O vídeo de hoje (cortes, legenda, gancho, punch-in) não muda; sem o campo `broll`, o render sai igual.
import { describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  argumentosRender,
  composicaoDoBroll,
  conferirHyperframes,
  lerRetorno,
  lerTarefa,
  prepararBroll,
  RECURSOS_MIDIA,
  type InsercaoBroll,
  type TarefaMidia,
} from "@/lib/video/tarefa-midia";

const ins = (ini_ms: number, fim_ms: number, extra: Partial<InsercaoBroll> = {}): InsercaoBroll => ({
  ini_ms, fim_ms, cobertura: "tela_cheia", movimento: "zoom-lento", fonte: { tipo: "imagem", url: "https://conta.r2.cloudflarestorage.com/b0.jpg" }, ...extra,
});

describe("composicaoDoBroll: o modelo em código", () => {
  const itens = [
    ins(5000, 7500),
    ins(12000, 14000, { cobertura: "meia_tela", movimento: "deslocamento-esquerda", fonte: { tipo: "imagem", url: "https://x/b1.jpg", foco: { x: 0.25, y: 0.4 } } }),
    ins(20000, 23000, { movimento: "nenhum", fonte: { tipo: "video", url: "https://x/b2.mp4", ini_ms: 1500 } }),
  ];
  const r = composicaoDoBroll(itens, ["b0.jpg", "b1.jpg", "b2.mp4"]);

  it("a composição dura a soma dos B-rolls (sem os vãos) e cada fatia diz onde ela cai no MP4 curto e no vídeo final", () => {
    expect(r.duracao_ms).toBe(2500 + 2000 + 3000);
    expect(r.fatias).toEqual([
      { ini_ms: 5000, fim_ms: 7500, src_ini_ms: 0, cobertura: "tela_cheia" },
      { ini_ms: 12000, fim_ms: 14000, src_ini_ms: 2500, cobertura: "meia_tela" },
      { ini_ms: 20000, fim_ms: 23000, src_ini_ms: 4500, cobertura: "tela_cheia" },
    ]);
  });

  it("é uma composição standalone 1080x1920 com a duração certa e uma linha do tempo registrada", () => {
    expect(r.html).toContain('data-composition-id="broll"');
    expect(r.html).toContain('data-width="1080"');
    expect(r.html).toContain('data-height="1920"');
    expect(r.html).toContain('data-duration="7.500"');
    expect(r.html).toContain('window.__timelines["broll"]');
    expect(r.html).toContain('<script src="gsap.min.js"></script>');
  });

  it("cada B-roll entra no instante dele dentro do MP4 curto, com a duração dele", () => {
    expect(r.html).toMatch(/id="b0"[^>]*data-start="0.000"[^>]*data-duration="2.500"/);
    expect(r.html).toMatch(/id="b1"[^>]*data-start="2.500"[^>]*data-duration="2.000"/);
    expect(r.html).toMatch(/id="b2"[^>]*data-start="4.500"[^>]*data-duration="3.000"/);
  });

  it("a foto leva o movimento do plano (a imagem parada se mexe) e o foco do recorte; o vídeo da biblioteca, o corte dele e nenhum movimento", () => {
    expect(r.html).toContain('src="b0.jpg"');
    expect(r.html).toMatch(/object-position:\s*25\.0% 40\.0%/);
    expect(r.html).toContain('src="b2.mp4"');
    expect(r.html).toContain('data-media-start="1.500"');
    expect(r.html).not.toMatch(/#m2/);
    expect(r.html).toMatch(/tl\.fromTo\("#m0"/);
  });

  it("meia tela desenha só a metade de cima (o ffmpeg recorta e põe em cima do vídeo)", () => {
    expect(r.html).toMatch(/id="b1"[^>]*class="[^"]*meia/);
    expect(r.html).not.toMatch(/id="b0"[^>]*class="[^"]*meia/);
  });

  it("o vídeo é um elemento da raiz, sem moldura com tempo em volta (o HyperFrames recusa), mudo e sem crossorigin", () => {
    const video = r.html.match(/<video[^>]*>/)![0];
    expect(video).toContain("muted");
    expect(video).toContain("playsinline");
    expect(video).not.toContain("crossorigin");
    expect(r.html).not.toMatch(/<(div|section)[^>]*data-start[^>]*>\s*<video/);
  });

  it("nome de arquivo fora do padrão é recusado (nada de caminho nem aspas dentro do HTML)", () => {
    expect(() => composicaoDoBroll([ins(5000, 7500)], ['x" onerror="y.jpg'])).toThrow();
    expect(() => composicaoDoBroll([ins(5000, 7500)], ["../b0.jpg"])).toThrow();
    expect(() => composicaoDoBroll([ins(5000, 7500), ins(8000, 9000)], ["b0.jpg"])).toThrow();
  });

  it("sem travessão no texto", () => {
    expect(r.html).not.toMatch(/—/);
  });
});

describe("argumentosRender com B-roll: o ffmpeg de hoje, com as imagens por cima e a legenda no topo", () => {
  const base = { entrada: "in.mp4", ass: "/tmp/legenda.ass", fontes: "/fontes", saida: "out.mp4", trechos: [{ ini_ms: 0, fim_ms: 30_000 }], remoto: false };
  const fatias = [
    { ini_ms: 5000, fim_ms: 7500, src_ini_ms: 0, cobertura: "tela_cheia" as const },
    { ini_ms: 12000, fim_ms: 14000, src_ini_ms: 2500, cobertura: "meia_tela" as const },
  ];
  const filtro = (a: string[]) => a[a.indexOf("-filter_complex") + 1];

  it("sem B-roll, o render sai igual ao de hoje (uma entrada, nenhum overlay)", () => {
    const a = argumentosRender(base);
    expect(a.filter((x) => x === "-i")).toHaveLength(1);
    expect(filtro(a)).not.toContain("overlay");
  });

  it("com B-roll entra o MP4 curto como segunda entrada, cada fatia vira um trecho posto no instante dela, e a legenda vem depois", () => {
    const a = argumentosRender({ ...base, broll: { arquivo: "/tmp/broll.mp4", fatias } });
    expect(a.filter((x) => x === "-i")).toHaveLength(2);
    expect(a[a.lastIndexOf("-i") + 1]).toBe("/tmp/broll.mp4");
    const f = filtro(a);
    expect(f).toContain("[1:v:0]split=2");
    expect(f).toContain("trim=start=0.000:end=2.500");
    expect(f).toContain("setpts=PTS-STARTPTS+5.000/TB");
    expect(f).toContain("trim=start=2.500:end=4.500");
    expect(f).toContain("setpts=PTS-STARTPTS+12.000/TB");
    expect(f).toContain("overlay=0:0:enable='between(t,5.000,7.500)'");
    expect(f).toContain("overlay=0:0:enable='between(t,12.000,14.000)'");
    expect(f.indexOf("overlay")).toBeLessThan(f.indexOf("ass='"));
    expect(f).toMatch(/\[v\];/);
    expect(a).toContain("-map");
  });

  it("meia tela corta a metade de cima antes de pôr; tela cheia não corta", () => {
    const f = filtro(argumentosRender({ ...base, broll: { arquivo: "/tmp/broll.mp4", fatias } }));
    expect(f.match(/crop=1080:960:0:0/g)).toHaveLength(1);
  });

  it("o punch-in continua por baixo: o zoom do vídeo vem antes das imagens", () => {
    const f = filtro(argumentosRender({ ...base, zooms: [{ ini_ms: 1000, fim_ms: 2500, escala: 1.1 }], broll: { arquivo: "/tmp/broll.mp4", fatias } }));
    expect(f.indexOf("zoompan")).toBeGreaterThan(-1);
    expect(f.indexOf("zoompan")).toBeLessThan(f.indexOf("overlay"));
  });

  it("na amostra de 10 s só entram as fatias que cabem nela", () => {
    const f = filtro(argumentosRender({ ...base, amostra_ms: 10_000, broll: { arquivo: "/tmp/broll.mp4", fatias } }));
    expect(f).toContain("split=1");
    expect(f).not.toContain("between(t,12.000");
  });

  it("entrada remota leva as opções de religar só no original; o MP4 curto é arquivo local", () => {
    const a = argumentosRender({ ...base, entrada: "https://conta.r2.cloudflarestorage.com/o.mp4", remoto: true, broll: { arquivo: "/tmp/broll.mp4", fatias } });
    expect(a.filter((x) => x === "-reconnect")).toHaveLength(1);
  });
});

describe("lerTarefa e lerRetorno: o campo broll", () => {
  const tarefa = (broll: unknown): unknown => ({
    id: "t1", tipo: "render", video_id: "v1", ticket: "tk", entrada: "https://conta.r2.cloudflarestorage.com/o.mp4", retorno: "https://vozel.ai/api/render/pronto",
    render: { trechos: [{ ini_ms: 0, fim_ms: 30_000 }], ass: "x", saida_mp4: "https://conta.r2.cloudflarestorage.com/f.mp4", capa: null, ...(broll === undefined ? {} : { broll }) },
  });
  const boa = { insercoes: [ins(5000, 7500), ins(12000, 14000, { cobertura: "meia_tela" })] };

  it("aceita o plano bem formado", () => {
    const t = lerTarefa(tarefa(boa)) as TarefaMidia;
    expect(t.render?.broll?.insercoes).toHaveLength(2);
    expect(t.render?.broll?.insercoes[1].cobertura).toBe("meia_tela");
  });

  it("sem o campo, a tarefa é a de hoje", () => {
    expect((lerTarefa(tarefa(undefined)) as TarefaMidia).render?.broll).toBeUndefined();
  });

  it.each([
    ["sobrepostas", { insercoes: [ins(5000, 8000), ins(7000, 9000)] }],
    ["fora de ordem", { insercoes: [ins(12000, 14000), ins(5000, 7500)] }],
    ["fim antes do começo", { insercoes: [ins(8000, 7000)] }],
    ["curta demais", { insercoes: [ins(5000, 5100)] }],
    ["longa demais", { insercoes: [ins(5000, 20_000)] }],
    ["cobertura inventada", { insercoes: [ins(5000, 7500, { cobertura: "tudo" as never })] }],
    ["movimento inventado", { insercoes: [ins(5000, 7500, { movimento: "giro" as never })] }],
    ["link que não é https", { insercoes: [ins(5000, 7500, { fonte: { tipo: "imagem", url: "http://x/a.jpg" } })] }],
    ["tipo de fonte inventado", { insercoes: [ins(5000, 7500, { fonte: { tipo: "gif" as never, url: "https://x/a.gif" } })] }],
    ["foco fora da imagem", { insercoes: [ins(5000, 7500, { fonte: { tipo: "imagem", url: "https://x/a.jpg", foco: { x: 2, y: 0.5 } } })] }],
    ["depois do fim do vídeo", { insercoes: [ins(95_000, 97_000)] }],
    ["demais", { insercoes: Array.from({ length: 41 }, (_, i) => ins(i * 2000, i * 2000 + 1500)) }],
  ])("recusa: %s", (_nome, broll) => {
    expect(lerTarefa(tarefa(broll))).toBeNull();
  });

  it("o retorno diz quantos B-rolls entraram (0: o VPS não conseguiu e saiu o vídeo de hoje)", () => {
    const r = lerRetorno({ id: "t1", tipo: "render", video_id: "v1", ticket: "tk", ok: true, ms: 1000, render: { bytes: 10, lufs: -14, duracao_ms: 30_000, capa: true, broll: 7 } });
    expect(r?.render?.broll).toBe(7);
    expect(lerRetorno({ id: "t1", tipo: "render", video_id: "v1", ticket: "tk", ok: true, ms: 1000, render: { bytes: 10, lufs: -14, duracao_ms: 30_000, capa: true } })?.render?.broll).toBeUndefined();
  });
});

describe("o recurso hyperframes", () => {
  it("está no contrato de mídia (o site só manda B-roll a quem o declara no /saude)", () => {
    expect(RECURSOS_MIDIA).toContain("hyperframes");
  });
});

// ---------- O executor: do plano ao MP4 curto ----------

describe("prepararBroll: baixa as fontes, escreve a composição e roda o HyperFrames", () => {
  const plano = { insercoes: [ins(5000, 7500), ins(12000, 14000, { fonte: { tipo: "imagem", url: "https://x/b1.png" } }), ins(20000, 23000, { movimento: "nenhum", fonte: { tipo: "video", url: "https://x/b2.mp4" } })] };
  const nova = () => fs.mkdtemp(path.join(os.tmpdir(), "r18-broll-"));
  const gsap = async () => { const f = path.join(await nova(), "gsap.min.js"); await fs.writeFile(f, "// gsap"); return f; };

  it("caminho feliz: as fatias, a composição na pasta e o MP4 curto que o HyperFrames devolveu", async () => {
    const pasta = await nova();
    const baixados: string[] = [];
    const r = await prepararBroll(plano, pasta, { fontes: "/f", gsap: await gsap() }, {
      baixar: async (url, destino) => { baixados.push(path.basename(destino)); await fs.writeFile(destino, "x"); return true; },
      normalizarImagem: async (_origem, destino) => { await fs.writeFile(destino, "x"); return true; },
      renderizar: async (dir, saida) => { expect(await fs.readFile(path.join(dir, "index.html"), "utf8")).toContain('data-composition-id="broll"'); await fs.writeFile(saida, "mp4"); return true; },
    });
    expect(baixados).toEqual(["bruto-0.jpg", "bruto-1.png", "bruto-2.mp4"]);
    expect((await fs.readdir(path.join(pasta, "broll"))).filter((n) => n.startsWith("b") && !n.startsWith("bruto")).sort()).toEqual(["b0.jpg", "b1.png", "b2.mp4"].sort());
    expect(r?.fatias.map((f) => [f.ini_ms, f.src_ini_ms])).toEqual([[5000, 0], [12000, 2500], [20000, 4500]]);
    expect(await fs.readFile(r!.arquivo, "utf8")).toBe("mp4");
    expect(await fs.readFile(path.join(pasta, "broll", "gsap.min.js"), "utf8")).toBe("// gsap");
  });

  it("a fonte que não baixou sai do plano; as outras seguem, com as fatias recontadas", async () => {
    const r = await prepararBroll(plano, await nova(), { fontes: "/f", gsap: await gsap() }, {
      baixar: async (url, destino) => { if (url.includes("b1")) return false; await fs.writeFile(destino, "x"); return true; },
      normalizarImagem: async () => true,
      renderizar: async (_d, saida) => { await fs.writeFile(saida, "mp4"); return true; },
    });
    expect(r?.fatias.map((f) => [f.ini_ms, f.src_ini_ms])).toEqual([[5000, 0], [20000, 2500]]);
  });

  it("nenhuma fonte baixou, o HyperFrames falhou ou não gerou o arquivo: null (o render sai como o de hoje)", async () => {
    const g = await gsap();
    expect(await prepararBroll(plano, await nova(), { fontes: "/f", gsap: g }, { baixar: async () => false, normalizarImagem: async () => true, renderizar: async () => true })).toBeNull();
    const baixa = async (_u: string, d: string) => { await fs.writeFile(d, "x"); return true; };
    expect(await prepararBroll(plano, await nova(), { fontes: "/f", gsap: g }, { baixar: baixa, normalizarImagem: async () => true, renderizar: async () => false })).toBeNull();
    expect(await prepararBroll(plano, await nova(), { fontes: "/f", gsap: g }, { baixar: baixa, normalizarImagem: async () => true, renderizar: async () => true })).toBeNull();
  });

  it("sem o gsap.min.js, não há como renderizar: null", async () => {
    const baixa = async (_u: string, d: string) => { await fs.writeFile(d, "x"); return true; };
    expect(await prepararBroll(plano, await nova(), { fontes: "/f", gsap: "/nao/existe/gsap.min.js" }, { baixar: baixa, normalizarImagem: async () => true, renderizar: async () => true })).toBeNull();
  });
});

describe("conferirHyperframes: o servidor só declara o recurso se a CLI e o Chrome existem", () => {
  const saida = (mapa: Record<string, { codigo: number; saida: string }>) => async (_bin: string, args: string[]) => mapa[args.join(" ")] ?? { codigo: 1, saida: "" };

  it("CLI com versão, Chrome no caminho que existe e um render de teste que funciona: ok", async () => {
    const r = await conferirHyperframes(["hyperframes"], { executar: saida({ "--version": { codigo: 0, saida: "0.8.140\n" }, "browser path": { codigo: 0, saida: `${process.execPath}\n` } }), renderizarTeste: async () => true });
    expect(r).toEqual({ ok: true, versao: "0.8.140", faltam: [] });
  });

  it("CLI e Chrome no lugar, mas o render de teste falha (sem sandbox, falta de biblioteca...): não declara, porque na hora do vídeo ele falharia", async () => {
    const r = await conferirHyperframes(["hyperframes"], { executar: saida({ "--version": { codigo: 0, saida: "0.8.140" }, "browser path": { codigo: 0, saida: `${process.execPath}\n` } }), renderizarTeste: async () => false });
    expect(r).toEqual({ ok: false, versao: "0.8.140", faltam: ["render"] });
  });

  it("sem a CLI: não declara", async () => {
    const r = await conferirHyperframes(["hyperframes"], { executar: saida({}) });
    expect(r.ok).toBe(false);
    expect(r.faltam).toContain("hyperframes");
  });

  it("CLI sem o Chrome (caminho que não existe): não declara", async () => {
    const r = await conferirHyperframes(["hyperframes"], { executar: saida({ "--version": { codigo: 0, saida: "0.8.140" }, "browser path": { codigo: 0, saida: "/nao/existe/chrome" } }) });
    expect(r.ok).toBe(false);
    expect(r.faltam).toContain("chrome");
  });
});
