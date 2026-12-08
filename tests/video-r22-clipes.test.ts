import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/video/edicao-auto", () => ({ edicaoAutomatica: vi.fn() }));

import { createVideoService, MAX_BYTES_CLIPE, MAX_CLIPES, MAX_DURACAO_CLIPE_S, type DependenciasVideo, type VideoGuardado, type VideoRepository } from "@/lib/video";
import type { ClienteR2 } from "@/lib/video/r2";

const scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: "22222222-2222-4222-8222-222222222222" };
const agora = new Date("2026-10-11T12:00:00Z");

function montar(op: { transcricao?: boolean } = {}) {
  const linhas = new Map<string, VideoGuardado>();
  const repo: VideoRepository = {
    criar: async (_s, d) => {
      const v: VideoGuardado = {
        id: d.id as string, conta_id: scope.workspaceId, r2_key: d.r2_key as string, nome: d.nome as string, bytes: d.bytes as number,
        tipo: d.tipo as VideoGuardado["tipo"], duracao_s: (d.duracao_s as number) ?? null, largura: (d.largura as number) ?? null,
        altura: (d.altura as number) ?? null, estado: "enviando", erro: null, upload_id: d.upload_id as string,
        roteiro_id: (d.roteiro_id as string) ?? null, post_id: (d.post_id as string) ?? null, transcricao: null, edicao: null,
        edicao_versao: 0, mp4_key: null, custos: {}, criado_em: agora.toISOString(), atualizado_em: agora.toISOString(),
      };
      linhas.set(v.id, v);
      return structuredClone(v);
    },
    buscar: async (_s, id) => (linhas.has(id) ? structuredClone(linhas.get(id)!) : null),
    listar: async () => [...linhas.values()].map((v) => structuredClone(v)),
    atualizar: async (_s, id, campos, de) => {
      const v = linhas.get(id);
      if (!v) return null;
      if (de && !de.includes(v.estado)) return "conflito";
      const { custos, ...resto } = campos;
      Object.assign(v, resto, { custos: { ...v.custos, ...custos } });
      return structuredClone(v);
    },
    salvarEdicao: async () => null,
    apagar: async (_s, id) => {
      const v = linhas.get(id);
      if (!v) return null;
      linhas.delete(id);
      return { r2_key: v.r2_key, upload_id: v.upload_id, mp4_key: v.mp4_key };
    },
  };
  const cliente = {
    bucket: "b",
    linkLeitura: vi.fn((k: string) => `https://r2/${k}?get`),
    linkParte: vi.fn((k: string, u: string, n: number) => `https://r2/${k}?partNumber=${n}&uploadId=${u}`),
    criarEnvio: vi.fn(async () => "up-1"),
    listarPartes: vi.fn(async () => [{ numero: 1, etag: "a", bytes: 1000 }]),
    concluirEnvio: vi.fn(async () => {}),
    abortarEnvio: vi.fn(async () => {}),
    apagar: vi.fn(async () => {}),
  } as unknown as ClienteR2 & { concluirEnvio: ReturnType<typeof vi.fn>; abortarEnvio: ReturnType<typeof vi.fn> };
  const enviar = vi.fn(async () => {});
  const transcrever = vi.fn();
  const deps = {
    r2: () => cliente,
    transcricaoDisponivel: () => op.transcricao ?? true,
    midia: () => ({ nome: "vps", enviar }),
    transcrever,
    baixar: async () => new Uint8Array([1]),
    escolherCapa: async () => ({ indice: null, motivo: "", usd: 0, ms: 0 }),
    gancho: async (e: unknown) => ({ edicao: e, custos: null }),
    contexto: async () => ({ roteiro: null, marca: { cor: "#FFD400", fonte: "Inter" }, termos: [], nicho: null }),
    editar: vi.fn(),
    segredoTicket: () => "s".repeat(40),
    retorno: () => "https://app.vozel.ai/api/render/pronto",
    dono: async () => scope.userId,
    comoServidor: (_s: unknown, fn: () => unknown) => fn(),
    presoMs: () => 6 * 60_000,
    agora: () => agora,
  } as unknown as DependenciasVideo;
  const s = createVideoService(repo, deps);
  return { s, linhas, cliente, enviar, transcrever };
}

const clipe = { nome: "loja.mov", bytes: 1000, tipo: "video/quicktime" as const, duracao_s: 12, finalidade: "clipe" as const };
const principal = { nome: "IMG_1.MOV", bytes: 1000, tipo: "video/quicktime" as const, duracao_s: 42 };

describe("clipes do negócio (R22)", () => {
  it("o envio com finalidade clipe grava a marca e o clipe não aparece na galeria", async () => {
    const { s, linhas } = montar();
    const { video } = await s.iniciarEnvio(scope, clipe);
    expect(linhas.get(video.id)!.custos).toMatchObject({ finalidade: "clipe" });
    expect(video.finalidade).toBe("clipe");
    const outro = await s.iniciarEnvio(scope, principal);
    expect(outro.video.finalidade).toBeUndefined();
    expect((await s.listar(scope)).map((v) => v.id)).toEqual([outro.video.id]);
    expect((await s.listarClipes(scope)).map((v) => v.id)).toEqual([video.id]);
  });

  it("limites: 200 MB, 60 s e 8 clipes; o clipe recusado nem abre envio no R2", async () => {
    const { s, cliente } = montar();
    await expect(s.iniciarEnvio(scope, { ...clipe, bytes: MAX_BYTES_CLIPE + 1 })).rejects.toMatchObject({ status: 400, code: "clipe_grande" });
    await expect(s.iniciarEnvio(scope, { ...clipe, duracao_s: MAX_DURACAO_CLIPE_S + 1 })).rejects.toMatchObject({ status: 400, code: "clipe_longo" });
    expect(cliente.criarEnvio).not.toHaveBeenCalled();
    for (let i = 0; i < MAX_CLIPES; i++) await s.iniciarEnvio(scope, clipe);
    await expect(s.iniciarEnvio(scope, clipe)).rejects.toMatchObject({ status: 409, code: "limite_clipes" });
    expect(cliente.criarEnvio).toHaveBeenCalledTimes(MAX_CLIPES);
  });

  it("pronto do clipe junta as partes e para: sem transcrição, sem tarefa no VPS, estado pronto, mesmo sem transcrição ligada", async () => {
    const { s, cliente, enviar, transcrever } = montar({ transcricao: false });
    const { video } = await s.iniciarEnvio(scope, clipe);
    const v = await s.pronto(scope, video.id);
    expect(v).toMatchObject({ estado: "pronto", finalidade: "clipe" });
    expect(cliente.concluirEnvio).toHaveBeenCalledTimes(1);
    expect(enviar).not.toHaveBeenCalled();
    expect(transcrever).not.toHaveBeenCalled();
    // clique duplo
    expect((await s.pronto(scope, video.id)).estado).toBe("pronto");
    expect(cliente.concluirEnvio).toHaveBeenCalledTimes(1);
  });

  it("clipe com parte faltando: 409", async () => {
    const { s, cliente } = montar();
    const { video } = await s.iniciarEnvio(scope, { ...clipe, bytes: 5000 });
    (cliente.listarPartes as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
    await expect(s.pronto(scope, video.id)).rejects.toMatchObject({ status: 409, code: "faltam_partes" });
  });

  it("o clipe não é um vídeo para editar, renderizar, ajustar nem baixar: 404", async () => {
    const { s } = montar();
    const { video } = await s.iniciarEnvio(scope, clipe);
    await s.pronto(scope, video.id);
    await expect(s.detalhe(scope, video.id)).rejects.toMatchObject({ status: 404 });
    await expect(s.render(scope, video.id)).rejects.toMatchObject({ status: 404 });
    await expect(s.lerEdicao(scope, video.id)).rejects.toMatchObject({ status: 404 });
    await expect(s.amostra(scope, video.id)).rejects.toMatchObject({ status: 404 });
    await expect(s.linkParaBaixar(scope, video.id)).rejects.toMatchObject({ status: 404 });
  });

  it("clipesParaBroll: só clipes prontos do roteiro/post do vídeo e os da conta sem vínculo, com link de leitura", async () => {
    const { s } = montar();
    const mandar = async (extra: object, pronto = true) => {
      const { video } = await s.iniciarEnvio(scope, { ...clipe, largura: 1080, altura: 1920, ...extra });
      if (pronto) await s.pronto(scope, video.id);
      return video.id;
    };
    const daConta = await mandar({});
    const doRoteiro = await mandar({ roteiro_id: "rot-1" });
    const doPost = await mandar({ post_id: "post-1" });
    await mandar({ roteiro_id: "rot-2" });
    await mandar({}, false);
    const r = await s.clipesParaBroll(scope, { roteiro_id: "rot-1", post_id: "post-1" });
    expect(r.map((c) => c.id).sort()).toEqual([daConta, doRoteiro, doPost].sort());
    expect(r[0]).toMatchObject({ duracao_s: 12, largura: 1080, altura: 1920 });
    expect(r[0].url).toMatch(/^https:\/\/r2\/videos\/.*original\.mov\?get$/);
    expect((await s.clipesParaBroll(scope, {})).map((c) => c.id)).toEqual([daConta]);
  });

  it("apagar clipe remove o registro e o arquivo", async () => {
    const { s, linhas, cliente } = montar();
    const { video } = await s.iniciarEnvio(scope, clipe);
    await s.apagar(scope, video.id);
    expect(linhas.size).toBe(0);
    expect(cliente.apagar).toHaveBeenCalled();
  });
});
