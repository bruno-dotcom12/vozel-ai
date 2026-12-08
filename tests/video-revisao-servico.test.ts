// Rodada 12 (Lente): o serviço da revisão do vídeo, que a rota GET /api/conta/videos/[id]/revisao usa (tela "O que
// melhorar" da Vitral). Começa na primeira consulta depois que a transcrição existe, roda em segundo plano, grava por
// vídeo e devolve o contrato RevisaoVideo. A IA é opcional: falhou, a revisão sai só com as medidas do código.
import { describe, expect, it, vi } from "vitest";
import { createRevisaoService, type RevisaoGuardada, type VideoParaRevisao } from "@/lib/video/revisao-servico";

const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const ID = "44444444-4444-4444-8444-444444444444";
const palavras = "Funciona mesmo? Testei por trinta dias e deu certo para mim e para a minha equipe toda".split(" ").map((t, i) => ({ texto: t, ini_ms: 200 + i * 330, fim_ms: 480 + i * 330 }));

function montar(op: { video?: Partial<VideoParaRevisao>; ia?: "ok" | "falha" | null } = {}) {
  let video: VideoParaRevisao = {
    id: ID, estado: "pronto", r2_key: "videos/x/original.mp4", tipo: "video/mp4", bytes: 5_000_000, duracao_s: 12, largura: 1080, altura: 1920, roteiro_id: "pauta-1-v1",
    transcricao: { provedor: "whisper-1", idioma: "pt", palavras, texto: palavras.map((p) => p.texto).join(" ") }, revisao: null, ...op.video,
  };
  const tarefas: Promise<unknown>[] = [];
  const ia = op.ia === null ? null : vi.fn(async () => {
    if (op.ia === "falha") throw new Error("Gemini HTTP 503");
    return { revisao: { rosto_no_primeiro_segundo: true, gancho_falado: "Funciona mesmo?", gancho_bate: true, luz: "escura" as const, audio: "bom" as const, vertical_9x16: true, regravar: ["Procure mais luz no rosto."], pontos: [{ texto: "Procure mais luz no rosto.", segundo: null, trecho: null }], pronto: false }, dolares: 0.02 };
  });
  const gravar = vi.fn(async (_s: unknown, _id: string, r: RevisaoGuardada, iniciar: boolean) => {
    if (iniciar && video.revisao && !(video.revisao.estado === "analisando" && Date.now() - Date.parse(video.revisao.iniciada_em) > 5 * 60_000)) return "conflito" as const;
    video = { ...video, revisao: r };
    return "ok" as const;
  });
  const service = createRevisaoService({
    repo: { buscar: async () => video, gravar },
    roteiro: async () => ({ gancho: "Funciona mesmo? Testei por trinta dias.", cenas: [] }),
    ia,
    segundoPlano: (_n, t) => { tarefas.push(t()); },
    agora: () => new Date(),
  });
  return { service, ia, gravar, terminar: () => Promise.all(tarefas), video: () => video };
}

describe("revisão do vídeo (serviço)", () => {
  it("primeira consulta com a transcrição: 'analisando' e o segundo plano grava a revisão pronta, com a IA", async () => {
    const m = montar();
    expect(await m.service.revisaoDoVideo(scope, ID)).toEqual({ estado: "analisando", pode_publicar: false, achados: [] });
    await m.terminar();
    const r = await m.service.revisaoDoVideo(scope, ID);
    expect(r).toMatchObject({ estado: "pronta", pode_publicar: false });
    expect(r!.achados[0]).toMatchObject({ origem: "gemini", o_que_fazer: "Procure mais luz no rosto.", gravidade: "alta" });
    expect(m.ia).toHaveBeenCalledTimes(1);
    expect(m.video().revisao).toMatchObject({ estado: "pronta", custo_usd: 0.02, com_ia: true });
  });

  it("consultas seguidas enquanto analisa não disparam outra revisão", async () => {
    const m = montar();
    await m.service.revisaoDoVideo(scope, ID);
    await m.service.revisaoDoVideo(scope, ID);
    await m.terminar();
    expect(m.ia).toHaveBeenCalledTimes(1);
  });

  it("a IA falhou ou está desligada: a revisão sai só com as medidas, e pode publicar se nada medido pede regravar", async () => {
    for (const ia of ["falha", null] as const) {
      const m = montar({ ia });
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      await m.service.revisaoDoVideo(scope, ID);
      await m.terminar();
      const r = await m.service.revisaoDoVideo(scope, ID);
      expect(r).toMatchObject({ estado: "pronta", pode_publicar: true });
      expect(r!.achados.every((a) => a.origem === "codigo" && a.gravidade !== "alta")).toBe(true);
      expect(m.video().revisao).toMatchObject({ com_ia: false });
    }
  });

  it("sem transcrição ainda: 'analisando' sem começar; vídeo com erro e sem revisão: sem revisão (a tela esconde)", async () => {
    const m = montar({ video: { estado: "transcrevendo", transcricao: null } });
    expect(await m.service.revisaoDoVideo(scope, ID)).toMatchObject({ estado: "analisando" });
    expect(m.gravar).not.toHaveBeenCalled();
    expect(await montar({ video: { estado: "erro", transcricao: null } }).service.revisaoDoVideo(scope, ID)).toBeNull();
  });

  it("deitado: a medida pede regravar mesmo sem IA; vídeo de outra conta: 404", async () => {
    const m = montar({ video: { largura: 1920, altura: 1080 }, ia: null });
    await m.service.revisaoDoVideo(scope, ID);
    await m.terminar();
    const r = await m.service.revisaoDoVideo(scope, ID);
    expect(r).toMatchObject({ estado: "pronta", pode_publicar: false });
    expect(r!.achados[0]).toMatchObject({ origem: "codigo", gravidade: "alta" });
    const vazio = createRevisaoService({ repo: { buscar: async () => null, gravar: vi.fn() }, roteiro: async () => null, ia: null, segundoPlano: () => undefined, agora: () => new Date() });
    await expect(vazio.revisaoDoVideo(scope, ID)).rejects.toMatchObject({ status: 404 });
  });
});
