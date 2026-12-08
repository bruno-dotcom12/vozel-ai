// Rodada 22: o rosto em produção. O VPS mede na tarefa de áudio, guarda as amostras no R2 e devolve só o resumo; o site só pede a quem declara "rosto" e só usa medição que passou na validação.
// Qualquer defeito = sem rosto (o layout cai do lado seguro). A conversa com o servidor inteiro está em video-servico.test.ts.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { carregarRostos, chaveDoRosto, chaveRostos, rostoPendente, rostosDoRetorno, rostosParaOFinal, rostosPendentes, tarefaDoRosto, PRAZO_ROSTO_PENDENTE_MS } from "@/lib/video/rosto-guardado";
import { lerRetorno, lerRostosMedidos, lerRostosResumo, lerTarefa, medirEGuardarRosto, type RostosMedidos, type TarefaMidia } from "@/lib/video/tarefa-midia";
import { partesSagradas, partesSagradasReforcadas } from "@/lib/video/layout-rosto";
import { provedorVps, tarefaDeAudio, esquecerRecursos } from "@/lib/video/tarefas";
import type { ClienteR2 } from "@/lib/video/r2";

const caixa = { x: 0.3, y: 0.2, w: 0.3, h: 0.2 };
const medidos: RostosMedidos = {
  detector: "onnx", quadros_por_segundo: 5, origem: { largura: 1080, altura: 1920 },
  amostras: [{ t_ms: 0, rostos: [{ rosto: caixa, olhos: { x: 0.35, y: 0.24, w: 0.2, h: 0.04 }, boca: { x: 0.4, y: 0.34, w: 0.1, h: 0.03 } }] }, { t_ms: 200, rostos: [] }],
};
const resumo = { detector: "onnx", quadros_por_segundo: 5, origem: { largura: 1080, altura: 1920 }, amostras: 2, com_rosto: 1 };
const agora = new Date("2026-10-12T12:00:00Z");

describe("lerRostosMedidos (o que o site aceita do R2)", () => {
  it("aceita o formato certo", () => {
    expect(lerRostosMedidos(medidos)).toEqual(medidos);
  });
  it.each([
    ["detector desconhecido", { ...medidos, detector: "x" }],
    ["sem origem", { ...medidos, origem: undefined }],
    ["origem absurda", { ...medidos, origem: { largura: 0, altura: 1920 } }],
    ["fps fora da faixa", { ...medidos, quadros_por_segundo: 60 }],
    ["caixa fora do quadro", { ...medidos, amostras: [{ t_ms: 0, rostos: [{ rosto: { ...caixa, x: 7 }, olhos: null, boca: null }] }] }],
    ["caixa com NaN", { ...medidos, amostras: [{ t_ms: 0, rostos: [{ rosto: { ...caixa, w: Number.NaN }, olhos: null, boca: null }] }] }],
    ["rosto sem caixa", { ...medidos, amostras: [{ t_ms: 0, rostos: [{ olhos: null, boca: null }] }] }],
    ["rostos demais num quadro", { ...medidos, amostras: [{ t_ms: 0, rostos: Array.from({ length: 5 }, () => ({ rosto: caixa, olhos: null, boca: null })) }] }],
    ["tempo negativo", { ...medidos, amostras: [{ t_ms: -1, rostos: [] }] }],
    ["amostras demais", { ...medidos, amostras: Array.from({ length: 6001 }, (_, i) => ({ t_ms: i, rostos: [] })) }],
    ["não é objeto", "x"],
  ])("rejeita: %s", (_n, v) => {
    expect(lerRostosMedidos(v)).toBeNull();
  });
  it("olhos e boca podem faltar (null)", () => {
    expect(lerRostosMedidos({ ...medidos, amostras: [{ t_ms: 0, rostos: [{ rosto: caixa, olhos: null, boca: null }] }] })).not.toBeNull();
  });
});

describe("tarefa e retorno do áudio com rosto", () => {
  const base = { id: "t1", tipo: "audio", video_id: "v1", ticket: "tk", entrada: "https://x.r2.cloudflarestorage.com/o.mp4", retorno: "https://app.vozel.ai/api/render/pronto" };
  const audio = { saida_mp3: "https://x.r2.cloudflarestorage.com/a.mp3" };

  it("a tarefa com rosto precisa do link de envio do JSON e de um fps de 1 a 10", () => {
    const ok = lerTarefa({ ...base, audio: { ...audio, rosto: { quadros_por_segundo: 5, saida_json: "https://x.r2.cloudflarestorage.com/r.json" } } });
    expect(ok?.audio?.rosto).toEqual({ quadros_por_segundo: 5, saida_json: "https://x.r2.cloudflarestorage.com/r.json" });
    expect(lerTarefa({ ...base, audio: { ...audio, rosto: { quadros_por_segundo: 5 } } })).toBeNull();
    expect(lerTarefa({ ...base, audio: { ...audio, rosto: { quadros_por_segundo: 0, saida_json: "https://x.r2.cloudflarestorage.com/r.json" } } })).toBeNull();
    expect(lerTarefa({ ...base, audio: { ...audio, rosto: null } })).toBeNull();
  });

  it("a tarefa de sempre (sem rosto) segue válida e igual", () => {
    expect(lerTarefa({ ...base, audio })?.audio).toEqual({ saida_mp3: audio.saida_mp3 });
  });

  it("o retorno traz o resumo e a fase 'rosto'; resumo torto é descartado e o resto do retorno passa", () => {
    const ret = { id: "t1", tipo: "audio", video_id: "v1", ticket: "tk", ok: true, ms: 5, audio: { bytes: 1, duracao_s: 2, silencios: [], energia: null, quadros: [], fase: "rosto", rostos: resumo } };
    expect(lerRetorno(ret)?.audio).toMatchObject({ fase: "rosto", rostos: resumo });
    const torto = lerRetorno({ ...ret, audio: { ...ret.audio, rostos: { ...resumo, com_rosto: 5 } } });
    expect(torto?.audio?.rostos).toBeUndefined();
    expect(lerRetorno({ ...ret, audio: { ...ret.audio, rostos: undefined, rosto_falhou: true } })?.audio?.rosto_falhou).toBe(true);
    expect(lerRostosResumo(resumo)).toEqual(resumo);
  });
});

describe("medirEGuardarRosto (no servidor)", () => {
  let pasta = "";
  afterEach(async () => { if (pasta) await rm(pasta, { recursive: true, force: true }); pasta = ""; });
  const tarefa = { id: "t", tipo: "audio", video_id: "v", ticket: "k", entrada: "https://x/o.mp4", retorno: "https://x/r", audio: { saida_mp3: "https://x/a", rosto: { quadros_por_segundo: 5, saida_json: "https://x/rostos.json" } } } as TarefaMidia;

  it("mede, grava o JSON no link assinado e devolve só o resumo", async () => {
    pasta = await mkdtemp(path.join(os.tmpdir(), "rosto-teste-"));
    const enviado: { url: string; corpo: string }[] = [];
    const fetchFalso = (async (url: string, init: RequestInit) => { enviado.push({ url, corpo: Buffer.from(init.body as Buffer).toString() }); return new Response(null, { status: 200 }); }) as unknown as typeof fetch;
    const r = await medirEGuardarRosto(tarefa, { fontes: "/f", fetch: fetchFalso, medirRostos: async () => medidos }, pasta, "entrada.mp4");
    expect(r).toEqual(resumo);
    expect(enviado).toHaveLength(1);
    expect(enviado[0].url).toBe("https://x/rostos.json");
    expect(lerRostosMedidos(JSON.parse(enviado[0].corpo))).toEqual(medidos);
    expect(JSON.parse(await readFile(path.join(pasta, "rostos.json"), "utf8")).amostras).toHaveLength(2);
  });

  it("sem detector no servidor, detector que devolve nada, que lança, ou resultado torto: null (sem rosto, nunca erro)", async () => {
    pasta = await mkdtemp(path.join(os.tmpdir(), "rosto-teste-"));
    const f = (async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    expect(await medirEGuardarRosto(tarefa, { fontes: "/f", fetch: f }, pasta, "e.mp4")).toBeNull();
    expect(await medirEGuardarRosto(tarefa, { fontes: "/f", fetch: f, medirRostos: async () => null }, pasta, "e.mp4")).toBeNull();
    expect(await medirEGuardarRosto(tarefa, { fontes: "/f", fetch: f, medirRostos: async () => { throw new Error("x"); } }, pasta, "e.mp4")).toBeNull();
    expect(await medirEGuardarRosto(tarefa, { fontes: "/f", fetch: f, medirRostos: async () => ({ ...medidos, quadros_por_segundo: 99 }) }, pasta, "e.mp4")).toBeNull();
  });

  it("o R2 recusa o JSON: null", async () => {
    pasta = await mkdtemp(path.join(os.tmpdir(), "rosto-teste-"));
    vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true });
    const f = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch;
    const p = medirEGuardarRosto(tarefa, { fontes: "/f", fetch: f, medirRostos: async () => medidos }, pasta, "e.mp4");
    let pronto = false;
    void p.then(() => { pronto = true; });
    for (let i = 0; i < 60 && !pronto; i++) await vi.advanceTimersByTimeAsync(500);
    expect(await p).toBeNull();
    vi.useRealTimers();
  });

  it("estourou o prazo: o sinal aborta o detector e o resultado é null mesmo que ele devolva depois", async () => {
    pasta = await mkdtemp(path.join(os.tmpdir(), "rosto-teste-"));
    let abortou = false;
    const lento = (_a: string, _f: number, sinal: AbortSignal) => new Promise<RostosMedidos>((ok) => { sinal.addEventListener("abort", () => { abortou = true; ok(medidos); }); });
    const f = (async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    expect(await medirEGuardarRosto(tarefa, { fontes: "/f", fetch: f, medirRostos: lento, prazoRostoMs: 20 }, pasta, "e.mp4")).toBeNull();
    expect(abortou).toBe(true);
  });

  it("a tarefa sem pedido de rosto não mede nada", async () => {
    const medir = vi.fn();
    const sem = { ...tarefa, audio: { saida_mp3: "https://x/a" } } as TarefaMidia;
    expect(await medirEGuardarRosto(sem, { fontes: "/f", medirRostos: medir }, "/tmp", "e.mp4")).toBeNull();
    expect(medir).not.toHaveBeenCalled();
  });
});

describe("rosto guardado com o vídeo (rosto-guardado.ts)", () => {
  it("pendente enquanto espera; passou de 10 min, a medição conta como perdida (segue sem rosto)", () => {
    const c = { rostos_video: rostosPendentes("t1", agora) };
    expect(rostoPendente(c, new Date(agora.getTime() + 60_000))).toBe(true);
    expect(rostoPendente(c, new Date(agora.getTime() + PRAZO_ROSTO_PENDENTE_MS + 1))).toBe(false);
    expect(tarefaDoRosto(c)).toBe("t1");
    expect(rostoPendente({}, agora)).toBe(false);
    expect(tarefaDoRosto({})).toBeNull();
  });

  it("resumo bom vira 'ok' com a chave; falha, resumo torto ou sem nada vira 'falhou'", () => {
    const k = chaveRostos("w", "v");
    expect(k).toBe("videos/w/v/rostos.json");
    expect(rostosDoRetorno("t1", k, agora, { rostos: resumo })).toMatchObject({ estado: "ok", chave: k, amostras: 2 });
    expect(rostosDoRetorno("t1", k, agora, { rosto_falhou: true })).toMatchObject({ estado: "falhou" });
    expect(rostosDoRetorno("t1", k, agora, { rostos: { ...resumo, com_rosto: 9 } })).toMatchObject({ estado: "falhou" });
    expect(rostosDoRetorno("t1", k, agora, undefined)).toMatchObject({ estado: "falhou" });
    expect(rostosDoRetorno("t1", k, agora, { rostos: resumo, rosto_falhou: true })).toMatchObject({ estado: "falhou" });
  });

  it("carregarRostos: só de medição 'ok', com o arquivo válido; qualquer problema devolve null", async () => {
    const ok = { rostos_video: rostosDoRetorno("t1", "videos/w/v/rostos.json", agora, { rostos: resumo }) };
    const baixar = vi.fn(async () => new TextEncoder().encode(JSON.stringify(medidos)));
    expect(await carregarRostos(ok, baixar)).toEqual(medidos);
    expect(baixar).toHaveBeenCalledWith("videos/w/v/rostos.json");
    expect(chaveDoRosto(ok)).toBe("videos/w/v/rostos.json");

    expect(await carregarRostos({}, baixar)).toBeNull();
    expect(await carregarRostos({ rostos_video: rostosPendentes("t1", agora) }, baixar)).toBeNull();
    expect(await carregarRostos({ rostos_video: rostosDoRetorno("t1", "k", agora, { rosto_falhou: true }) }, baixar)).toBeNull();
    expect(await carregarRostos(ok, async () => { throw new Error("404"); })).toBeNull();
    expect(await carregarRostos(ok, async () => new TextEncoder().encode("{não é json"))).toBeNull();
    expect(await carregarRostos(ok, async () => new TextEncoder().encode(JSON.stringify({ ...medidos, amostras: [{ t_ms: 0, rostos: [{ rosto: { x: 9, y: 0, w: 1, h: 1 }, olhos: null, boca: null }] }] })))).toBeNull();
  });

  it("rostosParaOFinal leva as amostras do original ao relógio e aos pixels do vídeo final", () => {
    const f = rostosParaOFinal(medidos, [{ ini_ms: 0, fim_ms: 400 }]);
    expect(f.map((x) => x.t_ms)).toEqual([0, 200]);
    expect(f[0].rostos).toHaveLength(1);
    expect(f[0].rostos[0].rosto.x).toBeCloseTo(0.3 * 1080);
    expect(f[0].rostos[0].rosto.y).toBeCloseTo(0.2 * 1920);
    expect(f[1].rostos).toEqual([]);
  });

  it("vídeo cortado: só as amostras dos trechos que ficam, com o tempo emendado", () => {
    const f = rostosParaOFinal(medidos, [{ ini_ms: 150, fim_ms: 400 }]);
    expect(f.map((x) => x.t_ms)).toEqual([50]);
  });
});

describe("a tarefa de áudio pelo site", () => {
  const cliente = { linkLeitura: (k: string) => `https://r2/leitura/${k}`, linkEnvio: (k: string) => `https://r2/envio/${k}` } as unknown as ClienteR2;
  const v = { id: "v", conta_id: "w", r2_key: "videos/w/v/original.mp4", edicao: null, transcricao: null };

  it("sem o pedido, a tarefa é a de sempre", () => {
    expect(tarefaDeAudio(v, cliente, { retorno: "https://x/", segredo: "s".repeat(40) }).audio?.rosto).toBeUndefined();
  });
  it("com o pedido, leva o fps e o link de envio do JSON do rosto", () => {
    const r = tarefaDeAudio(v, cliente, { retorno: "https://x/", segredo: "s".repeat(40), rosto: true }).audio!.rosto!;
    expect(r.quadros_por_segundo).toBe(5);
    expect(r.saida_json).toBe(`https://r2/envio/${chaveRostos("w", "v")}`);
  });

  it("segunda trava: VPS que não declara 'rosto' recebe a tarefa sem o pedido (o resto igual)", async () => {
    esquecerRecursos();
    const corpos: string[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/saude")) return new Response(JSON.stringify({ recursos: ["zooms"] }), { status: 200 });
      corpos.push(String(init?.body));
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;
    const p = provedorVps({ url: "https://vps-sem-rosto.exemplo", segredo: "s".repeat(40), fetch: f });
    await p.enviar(tarefaDeAudio(v, cliente, { retorno: "https://x/", segredo: "s".repeat(40), rosto: true }));
    expect(JSON.parse(corpos[0]).audio.rosto).toBeUndefined();
    expect(JSON.parse(corpos[0]).audio.saida_mp3).toBeTruthy();
    esquecerRecursos();
  });

  it("VPS que declara 'rosto': a tarefa vai com o pedido", async () => {
    esquecerRecursos();
    const corpos: string[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/saude")) return new Response(JSON.stringify({ recursos: ["zooms", "rosto"] }), { status: 200 });
      corpos.push(String(init?.body));
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;
    const p = provedorVps({ url: "https://vps-com-rosto.exemplo", segredo: "s".repeat(40), fetch: f });
    await p.enviar(tarefaDeAudio(v, cliente, { retorno: "https://x/", segredo: "s".repeat(40), rosto: true }));
    expect(JSON.parse(corpos[0]).audio.rosto.quadros_por_segundo).toBe(5);
    esquecerRecursos();
  });
});

describe("partes sagradas reforçadas (boca e olhos)", () => {
  const r = { rosto: { x: 400, y: 800, w: 300, h: 360 }, olhos: { x: 420, y: 880, w: 260, h: 70 }, boca: { x: 500, y: 1050, w: 100, h: 40 } };
  it("cobrem a antiga e crescem 40% do próprio tamanho de cada lado", () => {
    const [ao, ab] = partesSagradas(r);
    const [no, nb] = partesSagradasReforcadas(r);
    for (const [a, n] of [[ao, no], [ab, nb]]) {
      expect(n.x).toBeLessThan(a.x);
      expect(n.y).toBeLessThan(a.y);
      expect(n.x + n.w).toBeGreaterThan(a.x + a.w);
      expect(n.y + n.h).toBeGreaterThan(a.y + a.h);
    }
    expect(nb.x).toBeCloseTo(500 - 20 - 0.4 * 100);
    expect(nb.h).toBeCloseTo(40 + 2 * (20 + 0.4 * 40));
  });
  it("sem olhos ou boca medidos, nada a proteger além do rosto", () => {
    expect(partesSagradasReforcadas({ rosto: r.rosto, olhos: null, boca: null })).toEqual([]);
  });
});
