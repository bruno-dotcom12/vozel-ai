import { execFileSync, spawnSync } from "node:child_process";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { criarServidor, enderecosPermitidos, type Configuracao } from "../infra/render-vps/app/servidor.ts";
import {
  assinar,
  binarioFfmpeg,
  CABECALHO_ASSINATURA,
  conferirAssinatura,
  argumentosCapa,
  executarTarefa,
  filtroDaCapaValido,
  lerEnergia,
  lerRetorno,
  lerSilencios,
  lerTarefa,
  type RetornoMidia,
  type TarefaMidia,
} from "@/lib/video/tarefa-midia";
import { configuracaoVps, criarTicket, lerTicket, provedorVps } from "@/lib/video/tarefas";

const SEGREDO = "s".repeat(40);
const R2 = "https://conta.r2.cloudflarestorage.com/videos/w/v";

function tarefa(p: Partial<TarefaMidia> = {}): TarefaMidia {
  return {
    id: "t1", tipo: "audio", video_id: "v1", ticket: "tk", entrada: `${R2}/original.mov?sig`, retorno: "https://app.vozel.ai/api/render/pronto",
    audio: { saida_mp3: `${R2}/audio.mp3?sig` }, ...p,
  };
}

describe("protocolo", () => {
  it("assinatura: confere o corpo exato, recusa adulterado e fora do prazo", () => {
    const agora = Date.UTC(2026, 8, 30, 12);
    const h = assinar(SEGREDO, "{\"a\":1}", agora);
    expect(conferirAssinatura(SEGREDO, "{\"a\":1}", h, agora + 60_000)).toBe(true);
    expect(conferirAssinatura(SEGREDO, "{\"a\":2}", h, agora)).toBe(false);
    expect(conferirAssinatura("outro".repeat(10), "{\"a\":1}", h, agora)).toBe(false);
    expect(conferirAssinatura(SEGREDO, "{\"a\":1}", h, agora + 301_000)).toBe(false);
    expect(conferirAssinatura(SEGREDO, "{\"a\":1}", "t=1,v1=zz", agora)).toBe(false);
  });

  it("ticket: assinado pelo site, com prazo e sem troca de campo", () => {
    const agora = Date.UTC(2026, 8, 30, 12);
    const t = criarTicket({ v: "v1", w: "w1", j: "t1", t: "render" }, SEGREDO, agora);
    expect(lerTicket(t, SEGREDO, agora)).toMatchObject({ v: "v1", w: "w1", j: "t1", t: "render" });
    expect(lerTicket(t, "outro".repeat(10), agora)).toBeNull();
    expect(lerTicket(t, SEGREDO, agora + 7 * 3600e3)).toBeNull();
    const [corpo, sig] = t.split(".");
    const trocado = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(corpo, "base64url").toString()), w: "w2" })).toString("base64url");
    expect(lerTicket(`${trocado}.${sig}`, SEGREDO, agora)).toBeNull();
  });

  it("filtro da capa: só scale, crop, eq e vignette com números; outro filtro, a tarefa é recusada", () => {
    expect(filtroDaCapaValido("scale=1242:2208,crop=1080:1920:81:40,eq=contrast=1.08:saturation=1.2:brightness=0.01,vignette=0.6283")).toBe(true);
    for (const ruim of ["movie=/etc/passwd", "scale=1:1,drawtext=textfile=/x", "eq=contrast=1;ass=x", "vignette=PI/5"]) expect(filtroDaCapaValido(ruim)).toBe(false);
    const base = { ...tarefa(), tipo: "render" as const, audio: undefined, render: { trechos: [{ ini_ms: 0, fim_ms: 1000 }], ass: "x", saida_mp4: `${R2}/f.mp4?s`, capa: { quadro_ms: 0, ass: "x", saida: `${R2}/c.jpg?s`, filtro: "movie=/x" } } };
    expect(lerTarefa(base)).toBeNull();
    expect(lerTarefa({ ...base, render: { ...base.render, capa: { ...base.render.capa, filtro: "eq=contrast=1.1,vignette=0.6" } } })?.render?.capa?.filtro).toBe("eq=contrast=1.1,vignette=0.6");
    const a = argumentosCapa({ entrada: "/x.mov", quadro_ms: 1000, ass: "/c.ass", fontes: "/f", saida: "/c.jpg", remoto: false, filtro: "eq=contrast=1.1" });
    expect(a[a.indexOf("-vf") + 1]).toMatch(/setsar=1,eq=contrast=1\.1,ass=/);
  });

  it("lê tarefa e retorno só no formato certo", () => {
    expect(lerTarefa(tarefa())).toMatchObject({ tipo: "audio" });
    expect(lerTarefa({ ...tarefa(), entrada: "file:///etc/passwd" })).toBeNull();
    expect(lerTarefa({ ...tarefa(), tipo: "render", render: { trechos: [{ ini_ms: 500, fim_ms: 100 }], ass: "", saida_mp4: `${R2}/f.mp4` } })).toBeNull();
    const ok = { id: "t1", tipo: "audio", video_id: "v1", ticket: "tk", ok: true, ms: 10, audio: { bytes: 5, duracao_s: 2, silencios: [{ ini_ms: 0, fim_ms: 10 }], energia: { passo_ms: 20, db: [-20, -30] } } };
    expect(lerRetorno(ok)?.audio?.energia?.db).toEqual([-20, -30]);
    expect(lerRetorno({ ...ok, audio: { ...ok.audio, energia: { passo_ms: 20, db: ["x"] } } })?.audio?.energia).toBeNull();
    expect(lerRetorno({ ...ok, ok: "sim" })).toBeNull();
  });

  it("lê silêncios e energia do stderr do ffmpeg", () => {
    expect(lerSilencios("silence_start: 1.5\nsilence_end: 2.25 | d\nsilence_start: 9", 10_000)).toEqual([{ ini_ms: 1500, fim_ms: 2250 }, { ini_ms: 9000, fim_ms: 10_000 }]);
    expect(lerEnergia("lavfi.astats.Overall.RMS_level=-23.47\nlavfi.astats.Overall.RMS_level=-inf", 20)).toEqual({ passo_ms: 20, db: [-23.5, -120] });
  });

  it("provedor VPS: POST assinado em /tarefas; 429 e falha viram mensagem para a tela", async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const vps = provedorVps({ url: "https://1-2-3-4.sslip.io/", segredo: SEGREDO, fetch: async (u, init) => { chamadas.push({ url: String(u), init: init! }); return new Response(null, { status: 202 }); } });
    await vps.enviar(tarefa());
    expect(chamadas[0].url).toBe("https://1-2-3-4.sslip.io/tarefas");
    const h = (chamadas[0].init.headers as Record<string, string>)[CABECALHO_ASSINATURA];
    expect(conferirAssinatura(SEGREDO, String(chamadas[0].init.body), h)).toBe(true);
    await expect(provedorVps({ url: "https://x", segredo: SEGREDO, fetch: async () => new Response(null, { status: 429 }) }).enviar(tarefa())).rejects.toThrow(/fila/);
    await expect(provedorVps({ url: "https://x", segredo: SEGREDO, fetch: async () => { throw new Error("rede"); } }).enviar(tarefa())).rejects.toThrow(/não respondeu/);
    expect(configuracaoVps({ RENDER_VPS_URL: "http://x", RENDER_VPS_SECRET: SEGREDO })).toBeNull();
    expect(configuracaoVps({ RENDER_VPS_URL: "https://x", RENDER_VPS_SECRET: "curto" })).toBeNull();
  });
});

describe("servidor do VPS", () => {
  const cfg: Configuracao = {
    segredo: SEGREDO, concorrencia: 1, filaMax: 1, origensRetorno: ["https://app.vozel.ai"],
    hostsArquivos: [".r2.cloudflarestorage.com"], fontes: "/tmp",
  };
  let servidor: Server;
  let base = "";
  const retornos: { corpo: string; assinatura: string | null }[] = [];
  let liberar: (() => void) | null = null;
  const executar = vi.fn(async (t: TarefaMidia): Promise<RetornoMidia> => {
    await new Promise<void>((ok) => { liberar = ok; });
    return { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: true, ms: 5, audio: { bytes: 1, duracao_s: 1, silencios: [], energia: null } };
  });
  const app = criarServidor(cfg, {
    executar,
    fetch: async (_u, init) => { retornos.push({ corpo: String(init?.body), assinatura: (init?.headers as Record<string, string>)[CABECALHO_ASSINATURA] }); return new Response(null, { status: 202 }); },
    agora: () => Date.now(),
    esperar: async () => {},
    log: () => {},
  });

  beforeAll(async () => {
    servidor = app.servidor.listen(0);
    await new Promise((ok) => servidor.once("listening", ok));
    base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  });
  afterAll(() => { servidor.close(); });

  const postar = (t: unknown, assinatura?: string) => {
    const corpo = JSON.stringify(t);
    return fetch(`${base}/tarefas`, { method: "POST", headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinatura ?? assinar(SEGREDO, corpo) }, body: corpo });
  };

  it("sem assinatura certa: 401; endereço fora do R2 ou retorno de outro site: 400", async () => {
    expect((await postar(tarefa(), "t=1,v1=00")).status).toBe(401);
    expect((await postar(tarefa({ entrada: "https://169.254.169.254/latest" }))).status).toBe(400);
    expect((await postar(tarefa({ retorno: "https://ruim.example/pronto" }))).status).toBe(400);
    expect(enderecosPermitidos(tarefa(), cfg)).toBe(true);
  });

  it("aceita (202), roda uma por vez, segura a fila (429) e manda o retorno assinado com o tempo de fila", async () => {
    expect((await postar(tarefa({ id: "a" }))).status).toBe(202);
    expect((await postar(tarefa({ id: "a" }))).status).toBe(202);
    expect((await postar(tarefa({ id: "b" }))).status).toBe(202);
    expect((await postar(tarefa({ id: "c" }))).status).toBe(429);
    await vi.waitFor(() => expect(executar).toHaveBeenCalledTimes(1));
    expect(app.estado()).toEqual({ fila: 1, rodando: 1 });
    liberar!();
    await vi.waitFor(() => expect(executar).toHaveBeenCalledTimes(2));
    liberar!();
    await vi.waitFor(() => expect(retornos).toHaveLength(2));
    const r = JSON.parse(retornos[0].corpo) as RetornoMidia;
    expect(r).toMatchObject({ id: "a", ok: true });
    expect(typeof r.fila_ms).toBe("number");
    expect(conferirAssinatura(SEGREDO, retornos[0].corpo, retornos[0].assinatura)).toBe(true);
  });

  it("áudio fura a fila dos renders (a legenda do founder não espera o render de ninguém)", async () => {
    const ordem: string[] = [];
    const soltar: (() => void)[] = [];
    const outro = criarServidor({ ...cfg, filaMax: 5 }, {
      executar: async (t) => {
        ordem.push(t.id);
        await new Promise<void>((ok) => soltar.push(ok));
        return { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: true, ms: 1 };
      },
      fetch: async () => new Response(null, { status: 202 }), agora: () => Date.now(), esperar: async () => {}, log: () => {},
    });
    const s2 = outro.servidor.listen(0);
    await new Promise((ok) => s2.once("listening", ok));
    const url = `http://127.0.0.1:${(s2.address() as AddressInfo).port}/tarefas`;
    const enviar = (t: TarefaMidia) => {
      const corpo = JSON.stringify(t);
      return fetch(url, { method: "POST", headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinar(SEGREDO, corpo) }, body: corpo });
    };
    const render = (id: string) => tarefa({ id, tipo: "render", audio: undefined, render: { saida_mp4: `${R2}/final.mp4?sig`, ass: "x", trechos: [{ ini_ms: 0, fim_ms: 1000 }] } } as Partial<TarefaMidia>);
    try {
      for (const t of [render("r1"), render("r2"), render("r3"), tarefa({ id: "a1" }), tarefa({ id: "a2" })]) expect((await enviar(t)).status).toBe(202);
      for (let i = 0; i < 5; i++) {
        await vi.waitFor(() => expect(ordem).toHaveLength(i + 1));
        soltar.shift()!();
      }
      expect(ordem).toEqual(["r1", "a1", "a2", "r2", "r3"]);
    } finally {
      s2.close();
    }
  });

  it("áudio em duas fases: o retorno parcial sai assinado antes do final, com o mesmo id", async () => {
    const recebidos: RetornoMidia[] = [];
    const outro = criarServidor({ ...cfg, filaMax: 5 }, {
      executar: async (t, amb) => {
        const b = { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: true as const, ms: 1 };
        const audio = { bytes: 1, duracao_s: 1, silencios: [], energia: null };
        await amb.parcial!({ ...b, audio: { ...audio, quadros: [], fase: "audio" } });
        return { ...b, audio: { ...audio, quadros: [{ i: 0, ms: 1500 }], fase: "quadros" } };
      },
      fetch: async (_u, init) => {
        const corpo = String(init?.body);
        expect(conferirAssinatura(SEGREDO, corpo, (init?.headers as Record<string, string>)[CABECALHO_ASSINATURA])).toBe(true);
        recebidos.push(JSON.parse(corpo) as RetornoMidia);
        return new Response(null, { status: 202 });
      },
      agora: () => Date.now(), esperar: async () => {}, log: () => {},
    });
    const s2 = outro.servidor.listen(0);
    await new Promise((ok) => s2.once("listening", ok));
    try {
      const corpo = JSON.stringify(tarefa({ id: "fases" }));
      await fetch(`http://127.0.0.1:${(s2.address() as AddressInfo).port}/tarefas`, { method: "POST", headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinar(SEGREDO, corpo) }, body: corpo });
      await vi.waitFor(() => expect(recebidos).toHaveLength(2));
      expect(recebidos.map((r) => [r.id, r.audio?.fase])).toEqual([["fases", "audio"], ["fases", "quadros"]]);
      expect(typeof recebidos[0].fila_ms).toBe("number");
    } finally {
      s2.close();
    }
  });

  it("saúde diz se o ffmpeg tem o que precisa", async () => {
    const r = await fetch(`${base}/saude`);
    const d = await r.json() as { ok: boolean; faltam: string[]; concorrencia: number; contrato: number; recursos: string[] };
    expect(d.concorrencia).toBe(1);
    // Rodada 14B: o site só manda zoom e amostra a quem declara.
    expect(d.contrato).toBe(2);
    expect(d.recursos).toEqual(expect.arrayContaining(["zooms", "amostra", "fontes-r14b", "zoom-seco", "fontes-r15"]));
    expect(Array.isArray(d.faltam)).toBe(true);
  });
});

const ASS = "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Inter,80,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,4,0,2,60,60,400,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:02.00,Default,,0,0,0,,Teste\n";

// Executor de verdade: ffmpeg lendo de um "R2" local por HTTP (com Range) e gravando por PUT.
const ffmpegCompleto = spawnSync(binarioFfmpeg(), ["-hide_banner", "-filters"]).stdout?.toString().includes(" ass ");

describe.skipIf(!ffmpegCompleto)("executor com ffmpeg", () => {
  let pasta = "";
  let r2: Server;
  let base = "";
  const gravados = new Map<string, Buffer>();
  const leituras: string[] = [];

  beforeAll(async () => {
    pasta = await fs.mkdtemp(path.join(os.tmpdir(), "vozel-teste-vps-"));
    const entrada = path.join(pasta, "original.mp4");
    execFileSync(binarioFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=6",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=6:sample_rate=44100",
      "-af", "volume=enable='between(t,2,3)':volume=0",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", entrada]);
    const tamanho = (await fs.stat(entrada)).size;
    r2 = createServer((req, res) => {
      if (req.method === "PUT") {
        const partes: Buffer[] = [];
        req.on("data", (d: Buffer) => partes.push(d));
        req.on("end", () => { gravados.set(req.url!.split("?")[0], Buffer.concat(partes)); res.writeHead(200).end(); });
        return;
      }
      leituras.push(req.headers.range ?? "inteiro");
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
      const ini = m ? Number(m[1]) : 0;
      const fim = m && m[2] ? Number(m[2]) : tamanho - 1;
      res.writeHead(m ? 206 : 200, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": fim - ini + 1, ...(m ? { "content-range": `bytes ${ini}-${fim}/${tamanho}` } : {}) });
      createReadStream(entrada, { start: ini, end: fim }).pipe(res);
    }).listen(0);
    await new Promise((ok) => r2.once("listening", ok));
    base = `http://127.0.0.1:${(r2.address() as AddressInfo).port}`;
  }, 60_000);
  afterAll(async () => { r2?.close(); if (pasta) await fs.rm(pasta, { recursive: true, force: true }); });

  it("áudio: MP3 mono no R2, silêncios, energia em janelas de 20 ms, a duração e os quadros da capa", async () => {
    const saidas = [0, 1, 2, 3].map((i) => `${base}/q${i}.jpg`);
    const r = await executarTarefa({ ...tarefa(), entrada: `${base}/original.mp4`, audio: { saida_mp3: `${base}/audio.mp3`, quadros: { saidas, largura: 360 } } }, { fontes: path.join(process.cwd(), "assets", "fonts") });
    expect(r.audio!.quadros!.map((q) => q.i)).toEqual([0, 1, 2, 3]);
    expect(r.audio!.quadros![0].ms).toBeGreaterThanOrEqual(1500);
    expect(gravados.get("/q2.jpg")?.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(r.ok).toBe(true);
    expect(r.ms).toBeGreaterThan(20);
    expect(gravados.get("/audio.mp3")?.subarray(0, 3).toString("latin1")).toMatch(/^(ID3|\xff)/);
    expect(r.audio!.duracao_s).toBeGreaterThan(5.5);
    expect(r.audio!.silencios.some((s) => s.ini_ms >= 1800 && s.fim_ms <= 3200)).toBe(true);
    expect(r.audio!.energia!.passo_ms).toBe(20);
    expect(r.audio!.energia!.db.length).toBeGreaterThan(250);
  }, 60_000);

  it("áudio em duas fases: MP3 e retorno parcial antes; quadros da capa do arquivo baixado, no retorno final", async () => {
    const saidas = [0, 1, 2, 3].map((i) => `${base}/f${i}.jpg`);
    const parciais: RetornoMidia[] = [];
    let mp3NoParcial = false;
    leituras.length = 0;
    gravados.delete("/audio2.mp3");
    const r = await executarTarefa({ ...tarefa(), entrada: `${base}/original.mp4`, audio: { saida_mp3: `${base}/audio2.mp3`, quadros: { saidas, largura: 360 } } }, {
      fontes: path.join(process.cwd(), "assets", "fonts"),
      parcial: async (p) => { parciais.push(p); mp3NoParcial = gravados.has("/audio2.mp3") && !gravados.has("/f0.jpg"); },
    });
    expect(parciais).toHaveLength(1);
    expect(parciais[0]).toMatchObject({ ok: true, audio: { fase: "audio", quadros: [] } });
    expect(parciais[0].audio!.silencios.some((x) => x.ini_ms >= 1800 && x.fim_ms <= 3200)).toBe(true);
    // O parcial saiu com o MP3 já no R2 e antes de qualquer quadro.
    expect(mp3NoParcial).toBe(true);
    expect(r).toMatchObject({ ok: true, audio: { fase: "quadros" } });
    expect(r.audio!.quadros!.map((q) => q.i)).toEqual([0, 1, 2, 3]);
    expect(gravados.get("/f3.jpg")?.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    // O original desceu inteiro uma vez (os quadros saem do disco).
    expect(leituras.filter((x) => x === "inteiro").length).toBeGreaterThanOrEqual(1);
    // O site lê a fase de volta.
    expect(lerRetorno(JSON.parse(JSON.stringify(parciais[0])))?.audio?.fase).toBe("audio");
    expect(lerRetorno(JSON.parse(JSON.stringify(r)))?.audio?.fase).toBe("quadros");
  }, 60_000);

  it("render: MP4 1080x1920 e capa no R2, volume perto de -14 LUFS", async () => {
    const r = await executarTarefa({
      ...tarefa(), tipo: "render", audio: undefined, entrada: `${base}/original.mp4`,
      render: {
        trechos: [{ ini_ms: 400, fim_ms: 1600 }, { ini_ms: 3100, fim_ms: 4500 }],
        ass: ASS,
        saida_mp4: `${base}/final.mp4`,
        capa: { quadro_ms: 1000, ass: ASS, saida: `${base}/capa.jpg` },
      },
    }, { fontes: path.join(process.cwd(), "assets", "fonts") });
    expect(r).toMatchObject({ ok: true, render: { capa: true, duracao_ms: 2600 } });
    expect(Math.abs(r.render!.lufs! + 14)).toBeLessThanOrEqual(1);
    const mp4 = path.join(pasta, "final.mp4");
    await fs.writeFile(mp4, gravados.get("/final.mp4")!);
    const sonda = spawnSync(binarioFfmpeg(), ["-hide_banner", "-i", mp4]).stderr.toString();
    expect(sonda).toMatch(/1080x1920/);
    expect(gravados.get("/capa.jpg")?.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  }, 120_000);

  it("render com trilha (R22): baixa a música do R2 e mistura sob a voz; a música que não baixa não derruba o render", async () => {
    const render = (musica: { url: string; volume_db: number }, saida: string) => executarTarefa({
      ...tarefa(), tipo: "render", audio: undefined, entrada: `${base}/original.mp4`,
      render: { trechos: [{ ini_ms: 400, fim_ms: 2400 }], ass: ASS, saida_mp4: `${base}/${saida}`, capa: null, musica },
    }, { fontes: path.join(process.cwd(), "assets", "fonts") });
    const com = await render({ url: `${base}/musica.mp3`, volume_db: -6 }, "com-trilha.mp4");
    expect(com).toMatchObject({ ok: true, render: { duracao_ms: 2000 } });
    expect(Math.abs(com.render!.lufs! + 14)).toBeLessThanOrEqual(1);
    const mp4 = path.join(pasta, "com-trilha.mp4");
    await fs.writeFile(mp4, gravados.get("/com-trilha.mp4")!);
    expect(spawnSync(binarioFfmpeg(), ["-hide_banner", "-i", mp4]).stderr.toString()).toMatch(/1080x1920/);
    const sem = await render({ url: "http://127.0.0.1:9/nao-existe.mp3", volume_db: -6 }, "sem-trilha.mp4");
    expect(sem).toMatchObject({ ok: true, render: { duracao_ms: 2000 } });
    expect(gravados.get("/sem-trilha.mp4")!.length).toBeGreaterThan(1000);
  }, 120_000);

  it("quadros-chave: vídeo com um por segundo sai numa passada só, espalhados depois de 1,5 s", async () => {
    const gop = path.join(pasta, "gop.mp4");
    execFileSync(binarioFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=8", "-f", "lavfi", "-i", "sine=frequency=440:duration=8",
      "-c:v", "libx264", "-g", "25", "-keyint_min", "25", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", gop]);
    const saidas = Array.from({ length: 16 }, (_, i) => `${base}/g${i}.jpg`);
    const r = await executarTarefa({ ...tarefa(), entrada: gop, audio: { saida_mp3: `${base}/g.mp3`, quadros: { saidas, largura: 360 } } }, { fontes: "/tmp" });
    expect(r.ok).toBe(true);
    expect(r.audio!.quadros!.map((q) => q.ms)).toEqual([2000, 3000, 4000, 5000, 6000, 7000]);
    expect(gravados.get("/g5.jpg")?.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  }, 60_000);

  it("vídeo sem som: erro com mensagem para a tela, sem stderr", async () => {
    const mudo = path.join(pasta, "mudo.mp4");
    execFileSync(binarioFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", mudo]);
    const r = await executarTarefa({ ...tarefa(), entrada: mudo, audio: { saida_mp3: `${base}/x.mp3` } }, { fontes: "/tmp" });
    expect(r).toMatchObject({ ok: false, erro: "O vídeo não tem som." });
  }, 60_000);
});
