// Rodada 22: o detector de rosto que roda em Linux (YuNet em ONNX) e a interface única com o Apple Vision. Puro: nada de modelo nem ffmpeg aqui (a equivalência real está em scripts/r22-rosto-equivalencia.ts).
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { assinar, CABECALHO_ASSINATURA, type RetornoMidia, type TarefaMidia } from "@/lib/video/tarefa-midia";
import { criarServidor, enderecosPermitidos, type Configuracao, type Dependencias } from "../infra/render-vps/app/servidor.ts";
import { escolherDetector } from "@/lib/video/rosto-detector";
import { CALIBRACAO, decodificarYunet, paraRostoDetectado, type DeteccaoBruta } from "@/lib/video/rosto-onnx";
import { medirRostos, type RostoAmostra } from "@/lib/video/rosto-quadros";

/** Saídas do YuNet vazias (640x640: 80x80, 40x40 e 20x20 células). */
function saidasVazias() {
  const o: Record<string, { data: Float32Array }> = {};
  for (const s of [8, 16, 32]) {
    const n = (640 / s) ** 2;
    o[`cls_${s}`] = { data: new Float32Array(n) };
    o[`obj_${s}`] = { data: new Float32Array(n) };
    o[`bbox_${s}`] = { data: new Float32Array(n * 4) };
    o[`kps_${s}`] = { data: new Float32Array(n * 10) };
  }
  return o;
}

describe("decodificarYunet", () => {
  it("sem rosto: nada passa do limiar", () => {
    expect(decodificarYunet(saidasVazias())).toEqual([]);
  });

  it("uma célula forte vira uma caixa (centro da célula + deslocamento, tamanho exp) e 5 pontos", () => {
    const o = saidasVazias();
    const i = 10 * 40 + 20; // stride 16: linha 10, coluna 20
    o.cls_16.data[i] = 0.9;
    o.obj_16.data[i] = 0.9;
    o.bbox_16.data.set([0.5, 0.5, Math.log(4), Math.log(5)], i * 4); // cx=(20,5)*16=328, cy=168, w=64, h=80
    o.kps_16.data.set([-1, -1, 1, -1, 0, 0, -1, 1, 1, 1], i * 10);
    const [d] = decodificarYunet(o);
    expect(d.x).toBeCloseTo(328 - 32);
    expect(d.y).toBeCloseTo(168 - 40);
    expect(d.w).toBeCloseTo(64);
    expect(d.h).toBeCloseTo(80);
    expect(d.pontos[0]).toEqual({ x: (20 - 1) * 16, y: (10 - 1) * 16 });
    expect(d.pontos).toHaveLength(5);
  });

  it("células vizinhas do mesmo rosto viram uma detecção só (NMS)", () => {
    const o = saidasVazias();
    for (const i of [10 * 40 + 20, 10 * 40 + 21]) {
      o.cls_16.data[i] = 0.9;
      o.obj_16.data[i] = i % 2 ? 0.8 : 0.95;
      o.bbox_16.data.set([0.5, 0.5, Math.log(4), Math.log(5)], i * 4);
    }
    expect(decodificarYunet(o)).toHaveLength(1);
  });
});

describe("paraRostoDetectado", () => {
  // Vídeo em pé: o quadro de 360x640 fica no meio do tensor 640x640 (tarja de 140 px de cada lado).
  const lay = { w: 360, h: 640, dx: 140, dy: 0 };
  const det: DeteccaoBruta = {
    x: 140 + 108, y: 160, w: 144, h: 180, score: 0.9,
    pontos: [{ x: 140 + 150, y: 220 }, { x: 140 + 210, y: 220 }, { x: 140 + 180, y: 260 }, { x: 140 + 160, y: 295 }, { x: 140 + 200, y: 295 }],
  };

  it("desfaz a tarja e aplica a calibração do Apple: o centro e o tamanho voltam ao quadro original (0 a 1)", () => {
    const r = paraRostoDetectado(det, lay);
    const c = CALIBRACAO.rosto;
    expect(r.rosto.w).toBeCloseTo((144 * c.rw) / 360);
    expect(r.rosto.h).toBeCloseTo((180 * c.rh) / 640);
    expect(r.rosto.x + r.rosto.w / 2).toBeCloseTo((108 + 72 + c.dx * 144) / 360);
    expect(r.rosto.y + r.rosto.h / 2).toBeCloseTo((160 + 90 + c.dy * 180) / 640);
  });

  it("olhos acima da boca, os dois dentro do quadro, e a boca centrada entre os cantos", () => {
    const r = paraRostoDetectado(det, lay);
    expect(r.olhos && r.boca).toBeTruthy();
    expect(r.olhos!.y + r.olhos!.h).toBeLessThan(r.boca!.y);
    expect(r.boca!.x + r.boca!.w / 2).toBeCloseTo(180 / 360);
    for (const c of [r.rosto, r.olhos!, r.boca!]) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(1);
      expect(c.y + c.h).toBeLessThanOrEqual(1);
    }
  });

  it("rosto na borda da tarja não sai do quadro (corta em 0 e 1)", () => {
    const r = paraRostoDetectado({ ...det, x: 100, w: 120 }, lay);
    expect(r.rosto.x).toBe(0);
  });
});

describe("escolherDetector e medirRostos", () => {
  it("ROSTO_DETECTOR força um ou outro", () => {
    expect(escolherDetector({ env: { ROSTO_DETECTOR: "onnx" } }).nome).toBe("onnx");
    expect(escolherDetector({ env: { ROSTO_DETECTOR: "apple" } }).nome).toBe("apple");
  });

  it("sem o binário do Apple Vision (Linux), o ONNX é o padrão", () => {
    expect(escolherDetector({ env: {}, binario: "/nao/existe/rosto-vision" }).nome).toBe("onnx");
  });

  it("o Apple sem binário não quebra: lista vazia e 'faltam' diz o quê", async () => {
    const d = escolherDetector({ env: { ROSTO_DETECTOR: "apple" }, binario: "/nao/existe/rosto-vision" });
    expect(await d.medir("x.mp4")).toEqual([]);
    expect(await d.pronto()).toEqual({ ok: false, faltam: ["rosto-vision"] });
  });

  it("medirRostos usa o detector que recebe", async () => {
    const amostras: RostoAmostra[] = [{ t_ms: 0, rostos: [] }];
    const detector = { nome: "onnx" as const, pronto: async () => ({ ok: true, faltam: [] }), medir: async (_a: string, fps?: number) => (fps === 4 ? amostras : []) };
    expect(await medirRostos("x.mp4", { detector, quadros_por_segundo: 4 })).toBe(amostras);
  });
});

describe("/saude e o recurso rosto", () => {
  const cfg: Configuracao = { segredo: "s".repeat(40), concorrencia: 1, filaMax: 3, origensRetorno: ["https://vozel.ai"], hostsArquivos: [".r2.cloudflarestorage.com"], fontes: "/fontes" };
  const deps = (extra: Partial<Dependencias> = {}): Dependencias => ({
    executar: async (t) => ({ id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: true, ms: 1 }),
    fetch: async () => new Response(null, { status: 202 }), agora: () => Date.now(), esperar: async () => {}, log: () => {}, ...extra,
  });
  let aberto: ReturnType<typeof criarServidor> | null = null;
  afterEach(() => { aberto?.servidor.close(); aberto = null; });
  async function saude(d: Dependencias) {
    aberto = criarServidor(cfg, d);
    const s = aberto.servidor.listen(0);
    await new Promise((ok) => s.once("listening", ok));
    return (await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/saude`)).json() as Promise<{ recursos: string[]; rosto_faltam?: string[] }>;
  }

  it("sem o detector configurado: não declara", async () => {
    const d = await saude(deps());
    expect(d.recursos).not.toContain("rosto");
    expect(d.rosto_faltam).toBeDefined();
  });
  it("detector pronto: declara", async () => {
    const d = await saude(deps({ rosto: async () => ({ ok: true, faltam: [] }) }));
    expect(d.recursos).toContain("rosto");
    expect(d.rosto_faltam).toBeUndefined();
  });
  it("detector sem biblioteca ou modelo: não declara e diz o que falta", async () => {
    const d = await saude(deps({ rosto: async () => ({ ok: false, faltam: ["onnxruntime"] }) }));
    expect(d.recursos).not.toContain("rosto");
    expect(d.rosto_faltam).toEqual(["onnxruntime"]);
  });
  it("a conferência que quebra não derruba o /saude", async () => {
    const d = await saude(deps({ rosto: async () => { throw new Error("x"); } }));
    expect(d.recursos).not.toContain("rosto");
  });
});

describe("o servidor e o rosto na tarefa de áudio", () => {
  const cfg: Configuracao = { segredo: "s".repeat(40), concorrencia: 1, filaMax: 3, origensRetorno: ["https://vozel.ai"], hostsArquivos: [".r2.cloudflarestorage.com"], fontes: "/fontes" };
  const R2 = "https://conta.r2.cloudflarestorage.com/videos/w/v";
  const tarefa = (saidaJson = `${R2}/rostos.json?sig`): TarefaMidia => ({
    id: "t1", tipo: "audio", video_id: "v", ticket: "tk", entrada: `${R2}/o.mp4?sig`, retorno: "https://vozel.ai/api/render/pronto",
    audio: { saida_mp3: `${R2}/a.mp3?sig`, rosto: { quadros_por_segundo: 5, saida_json: saidaJson } },
  });

  it("o link de envio do JSON do rosto também só pode ser do R2", () => {
    expect(enderecosPermitidos(tarefa(), cfg)).toBe(true);
    expect(enderecosPermitidos(tarefa("https://exemplo.com/rostos.json"), cfg)).toBe(false);
  });

  async function postar(deps: Partial<Dependencias>) {
    let ambiente: Parameters<Dependencias["executar"]>[1] | null = null;
    const base: Dependencias = {
      executar: async (t, amb) => { ambiente = amb; return { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ok: true, ms: 1 } as RetornoMidia; },
      fetch: async () => new Response(null, { status: 200 }), agora: () => Date.now(), esperar: async () => {}, log: () => {}, ...deps,
    };
    const srv = criarServidor(cfg, base);
    const s = srv.servidor.listen(0);
    await new Promise((ok) => s.once("listening", ok));
    const corpo = JSON.stringify(tarefa());
    const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/tarefas`, { method: "POST", headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinar(cfg.segredo, corpo) }, body: corpo });
    expect(r.status).toBe(202);
    await new Promise((ok) => setTimeout(ok, 50));
    srv.servidor.close();
    return ambiente as unknown as { medirRostos?: unknown } | null;
  }

  it("com o detector pronto, a tarefa recebe o medirRostos", async () => {
    const amb = await postar({ rosto: async () => ({ ok: true, faltam: [] }), medirRostos: async () => null });
    expect(amb?.medirRostos).toBeTypeOf("function");
  });
  it("sem o detector pronto (ou sem a conferência), a tarefa roda sem medirRostos: o site recebe rosto_falhou e segue", async () => {
    expect((await postar({ rosto: async () => ({ ok: false, faltam: ["onnxruntime"] }), medirRostos: async () => null }))?.medirRostos).toBeUndefined();
    expect((await postar({ medirRostos: async () => null }))?.medirRostos).toBeUndefined();
  });
});
