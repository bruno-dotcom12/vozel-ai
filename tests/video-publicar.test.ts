import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/video/edicao-auto", () => ({ edicaoAutomatica: vi.fn() }));

import type { Publicacao } from "@/lib/publicacao";
import * as zernio from "@/lib/publicacao/zernio";
import type { VideoGuardado } from "@/lib/video";
import type { EdicaoVideo } from "@/lib/video/contrato";
import { analiseDoVideo, checarVideo, createPublicarVideoService, SEGUNDOS_LINK_ZERNIO, type ReelsGuardado } from "@/lib/video/publicar";
import type { ClienteR2 } from "@/lib/video/r2";

const scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: "22222222-2222-4222-8222-222222222222" };
const ID = "33333333-3333-4333-8333-333333333333";
const AGORA = new Date("2026-09-30T12:00:00Z");

const edicao: EdicaoVideo = {
  versao: 2, trechos: [{ ini_ms: 0, fim_ms: 30_000 }], gancho_tela: { texto: "x", ini_ms: 0, fim_ms: 2000 },
  legenda: { estilo: "destaque", cor_destaque: "#FFD400", fonte: "Inter", palavras_por_bloco: 3, correcoes: [] },
  duracao_alvo_s: 45, capa: { quadro_ms: 0, texto: "x" }, aparar: { inicio_ms: 0, fim_ms: 30_000 },
};

function videoGuardado(p: Partial<VideoGuardado> = {}): VideoGuardado {
  return {
    id: ID, conta_id: scope.workspaceId, r2_key: `videos/${scope.workspaceId}/${ID}/original.mov`, nome: "a.mov", bytes: 10,
    tipo: "video/quicktime", duracao_s: 40, largura: null, altura: null, estado: "renderizado", erro: null, upload_id: null,
    roteiro_id: "analise1-v1", post_id: null, transcricao: null, edicao, edicao_versao: 2,
    mp4_key: `videos/${scope.workspaceId}/${ID}/final.mp4`, custos: { render: { capa: true } },
    criado_em: AGORA.toISOString(), atualizado_em: AGORA.toISOString(), ...p,
  };
}

function montar(op: {
  video?: VideoGuardado | null; conta?: boolean; jaPublicado?: boolean; criarPost?: () => Promise<zernio.PostZernio>; conflito?: boolean;
  agenda?: { data: string; dia_semana: string; horario: string } | null; publicacoes?: Publicacao[]; guardados?: ReelsGuardado[]; agora?: Date;
} = {}) {
  const publicacao: Publicacao = {
    id: "44444444-4444-4444-8444-444444444444", analise_id: analiseDoVideo(ID), post_id: ID, rede: "instagram", conta_id: "ig-1",
    zernio_post_id: null, estado: "publicando", agendado_para: null, publicado_em: null, link: null, motivo: null, tentativas: 0, atualizado_em: AGORA.toISOString(),
  };
  const criar = vi.fn(async (_s: unknown, d: { estado: "agendado" | "publicando"; agendado_para: string | null }) =>
    (op.conflito ? { status: "conflito" as const } : { status: "ok" as const, publicacao: { ...publicacao, estado: d.estado, agendado_para: d.agendado_para } }));
  const cancelarPost = vi.fn(async () => {});
  const reagendarPost = vi.fn(async () => null);
  const comoServidor = vi.fn((_s: unknown, fn: () => Promise<unknown>) => fn()) as unknown as (<T>(s: unknown, fn: () => Promise<T>) => Promise<T>) & ReturnType<typeof vi.fn>;
  const atualizar = vi.fn(async (_s: unknown, _id: string, campos: Record<string, unknown>) => ({ ...publicacao, ...campos }) as Publicacao);
  const criarPost = vi.fn(op.criarPost ?? (async () => ({ _id: "z1", status: "scheduled", platforms: [{ platform: "instagram", accountId: "ig-1", status: "scheduled" }] })));
  const linkLeitura = vi.fn((k: string, s: number) => `https://r2/${k}?exp=${s}`);
  const s = createPublicarVideoService({
    videos: { buscar: async (_s, id) => (id === ID ? (op.video === undefined ? videoGuardado() : op.video) : null) },
    publicacoes: {
      redes: async () => (op.conta === false ? [] : [{ id: "r1", rede: "instagram" as const, papel: "empresa" as const, situacao: "ativa" as const, situacao_motivo: null, conta_id: "ig-1", nome: "Clínica", usuario: "clinica", foto: null, conectado_em: "" }]),
      textoNaConta: async () => op.jaPublicado ?? false,
      criar, atualizar,
      publicacoes: async () => op.publicacoes ?? [],
    },
    zernio: { criarPost, cancelarPost, reagendarPost },
    guardados: async () => op.guardados ?? [],
    comoServidor,
    disponivel: () => ({ disponivel: true }),
    r2: () => ({ linkLeitura } as unknown as ClienteR2),
    roteiro: async () => ({ legenda: "Três erros de quem começa. Salve para lembrar.", agenda: op.agenda === undefined ? { data: "2026-10-02", dia_semana: "sexta", horario: "18:00" } : op.agenda ?? undefined }),
    agora: () => op.agora ?? AGORA,
  });
  return { s, criar, atualizar, criarPost, cancelarPost, reagendarPost, linkLeitura, comoServidor, publicacao };
}

describe("checagem do Reels", () => {
  it("sem problema com vídeo gerado, conta e legenda limpa; legenda e horário vêm do roteiro", async () => {
    const { s } = montar();
    const c = await s.checar(scope, ID);
    expect(c.problemas).toEqual([]);
    expect(c.peca).toEqual({ legenda: "Três erros de quem começa. Salve para lembrar.", laminas: 1 });
    expect(c.conta).toEqual({ id: "r1", nome: "Clínica" });
    expect(c.sugestao_fonte).toBe("calendario");
    expect(c.sugestao_horario).toBe("2026-10-02T21:00:00.000Z");
    expect(c.calendario_horario).toBe("2026-10-02T21:00:00.000Z");
  });

  it("calendário longe (sem o limite de 6 dias): sugere o próprio calendário; sem agenda, sem calendário", async () => {
    const { s } = montar({ agenda: { data: "2026-10-07", dia_semana: "quarta", horario: "19:00" } });
    const c = await s.checar(scope, ID);
    expect(c).toMatchObject({ calendario_horario: "2026-10-07T22:00:00.000Z", sugestao_horario: "2026-10-07T22:00:00.000Z", sugestao_fonte: "calendario" });
    expect(c).not.toHaveProperty("agendar_ate");
    expect((await montar({ agenda: null }).s.checar(scope, ID)).calendario_horario).toBeNull();
  });

  it("aponta vídeo não gerado, curto demais, sem conta, link e hashtags demais, texto repetido", () => {
    const codigos = (p: ReturnType<typeof checarVideo>) => p.map((x) => x.codigo);
    expect(codigos(checarVideo({ video: videoGuardado({ estado: "pronto", mp4_key: null }), legenda: "ok ok ok", conta: { id: "r", nome: "n" }, jaPublicado: false }))).toContain("sem_mp4");
    const curto = videoGuardado({ edicao: { ...edicao, trechos: [{ ini_ms: 0, fim_ms: 2000 }] } });
    expect(checarVideo({ video: curto, legenda: "ok", conta: { id: "r", nome: "n" }, jaPublicado: false })[0].mensagem).toMatch(/pelo menos 3 segundos/);
    const p = checarVideo({ video: videoGuardado(), legenda: "veja https://x.com #a #b #c #d #e #f", conta: null, jaPublicado: true });
    expect(codigos(p)).toEqual(expect.arrayContaining(["sem_conta", "link_no_corpo", "hashtags_demais", "ja_publicado"]));
  });
});

describe("publicar Reels", () => {
  it("na véspera (até 25 h): manda o vídeo e a capa por link de 7 dias, no horário de Brasília, e guarda o id da Zernio", async () => {
    const { s, criar, criarPost, linkLeitura, atualizar } = montar();
    const p = await s.publicar(scope, ID, { legenda: "Três erros de quem começa.", quando: "2026-10-01T09:00:00Z" });
    expect(criar).toHaveBeenCalledWith(scope, expect.objectContaining({ analise_id: `video:${ID}`, post_id: ID, rede: "instagram", estado: "agendado", legenda: "Três erros de quem começa." }));
    expect(linkLeitura).toHaveBeenCalledWith(`videos/${scope.workspaceId}/${ID}/final.mp4`, SEGUNDOS_LINK_ZERNIO);
    expect(criarPost).toHaveBeenCalledWith(expect.objectContaining({
      texto: "Três erros de quem começa.", rede: "instagram", contaId: "ig-1", imagens: [],
      video: { url: expect.stringContaining("final.mp4"), capa: expect.stringContaining("capa.jpg") },
      quando: { local: "2026-10-01T06:00:00", fuso: "America/Sao_Paulo" },
    }));
    expect(atualizar).toHaveBeenCalledWith(scope, expect.any(String), expect.objectContaining({ zernio_post_id: "z1", estado: "agendado" }));
    expect(p.estado).toBe("agendado");
  });

  it("sem o limite de 6 dias: mais longe que a véspera fica guardado com a legenda, sem ir à Zernio", async () => {
    const { s, criar, criarPost } = montar();
    const p = await s.publicar(scope, ID, { legenda: "Três erros.", quando: "2026-10-20T21:00:00Z" });
    expect(p).toMatchObject({ estado: "agendado", agendado_para: "2026-10-20T21:00:00.000Z", zernio_post_id: null });
    expect(criar).toHaveBeenCalledWith(scope, expect.objectContaining({ estado: "agendado", legenda: "Três erros." }));
    expect(criarPost).not.toHaveBeenCalled();
  });

  it("recusa menos de 5 minutos e mais de 90 dias (data digitada errada)", async () => {
    const { s } = montar();
    await expect(s.publicar(scope, ID, { legenda: "ok", quando: "2026-09-30T12:02:00Z" })).rejects.toMatchObject({ status: 400, code: "horario_invalido" });
    await expect(s.publicar(scope, ID, { legenda: "ok", quando: "2027-01-15T12:00:00Z" })).rejects.toMatchObject({ status: 400, code: "horario_invalido", message: expect.stringMatching(/Dá para agendar até/) });
  });

  it("checagem com problema: 422 com a lista; sem conta: 409; já agendado: 409", async () => {
    await expect(montar().s.publicar(scope, ID, { legenda: "link https://x.com" })).rejects.toMatchObject({ status: 422, code: "checagem", extra: { problemas: expect.any(Array) } });
    await expect(montar({ conta: false }).s.publicar(scope, ID, { legenda: "ok" })).rejects.toMatchObject({ status: 409, code: "sem_conta_da_rede" });
    await expect(montar({ conflito: true }).s.publicar(scope, ID, { legenda: "ok" })).rejects.toMatchObject({ status: 409, code: "ja_agendado" });
  });

  it("Zernio recusou: a publicação fica como falhou e a tela recebe o motivo", async () => {
    const { s, atualizar } = montar({ criarPost: async () => { throw new zernio.ErroZernio(400, "invalid_media", null, "bad"); } });
    await expect(s.publicar(scope, ID, { legenda: "ok" })).rejects.toMatchObject({ status: 502, code: "rede_falhou" });
    expect(atualizar).toHaveBeenCalledWith(scope, expect.any(String), expect.objectContaining({ estado: "falhou" }));
  });

  it("corpo da Zernio: vídeo único com shareToFeed e a capa em instagramThumbnail", async () => {
    const chamadas: RequestInit[] = [];
    process.env.ZERNIO_API_KEY = "sk_teste";
    zernio.definirFetchZernio(async (_u, init) => { chamadas.push(init!); return new Response(JSON.stringify({ post: { _id: "p1", status: "published" } })); });
    try {
      await zernio.criarPost({ texto: "t", rede: "instagram", contaId: "ig-1", imagens: [], video: { url: "https://r2/v.mp4", capa: "https://r2/c.jpg" }, quando: null, idempotencia: "x" });
    } finally {
      zernio.definirFetchZernio(null);
      delete process.env.ZERNIO_API_KEY;
    }
    const corpo = JSON.parse(String(chamadas[0].body));
    expect(corpo.mediaItems).toEqual([{ type: "video", url: "https://r2/v.mp4" }]);
    expect(corpo.platforms[0]).toEqual({ platform: "instagram", accountId: "ig-1", platformSpecificData: { shareToFeed: true, instagramThumbnail: "https://r2/c.jpg" } });
    expect(corpo.publishNow).toBe(true);
  });
});

const guardada = (p: Partial<Publicacao> = {}): Publicacao & { legenda: string | null } => ({
  id: "66666666-6666-4666-8666-666666666666", analise_id: analiseDoVideo(ID), post_id: ID, rede: "instagram", conta_id: "ig-1",
  zernio_post_id: null, estado: "agendado", agendado_para: "2026-10-01T10:00:00.000Z", publicado_em: null, link: null, motivo: null,
  tentativas: 0, atualizado_em: "", legenda: "Três erros de quem começa.", ...p,
});

describe("mudar o horário do Reels", () => {
  it("guardado e ainda longe: só troca o horário, sem Zernio", async () => {
    const { s, criarPost, cancelarPost, atualizar } = montar();
    const p = await s.reagendar(scope, guardada({ agendado_para: "2026-10-20T21:00:00.000Z" }), "2026-10-25T21:00:00.000Z");
    expect(p.agendado_para).toBe("2026-10-25T21:00:00.000Z");
    expect(atualizar).toHaveBeenCalledWith(scope, expect.any(String), { zernio_post_id: null, agendado_para: "2026-10-25T21:00:00.000Z" });
    expect(criarPost).not.toHaveBeenCalled();
    expect(cancelarPost).not.toHaveBeenCalled();
  });

  it("guardado e passou para a véspera: manda já, com link novo", async () => {
    const { s, criarPost } = montar();
    const p = await s.reagendar(scope, guardada({ agendado_para: "2026-10-20T21:00:00.000Z" }), "2026-10-01T09:00:00.000Z");
    expect(criarPost).toHaveBeenCalledWith(expect.objectContaining({ texto: "Três erros de quem começa.", quando: { local: "2026-10-01T06:00:00", fuso: "America/Sao_Paulo" } }));
    expect(p).toMatchObject({ zernio_post_id: "z1", estado: "agendado" });
  });

  it("já na Zernio e foi para longe: tira de lá e volta a ficar guardado", async () => {
    const { s, criarPost, cancelarPost, atualizar } = montar();
    const p = await s.reagendar(scope, guardada({ zernio_post_id: "z9" }), "2026-11-10T21:00:00.000Z");
    expect(cancelarPost).toHaveBeenCalledWith("z9");
    expect(atualizar).toHaveBeenCalledWith(scope, expect.any(String), { zernio_post_id: null, agendado_para: "2026-11-10T21:00:00.000Z" });
    expect(criarPost).not.toHaveBeenCalled();
    expect(p.zernio_post_id).toBeNull();
  });

  it("agendado antes da legenda guardada: muda o horário na própria Zernio; publicado ou cancelado: 409", async () => {
    const { s, reagendarPost } = montar();
    await s.reagendar(scope, guardada({ zernio_post_id: "z9", legenda: null }), "2026-10-02T21:00:00.000Z");
    expect(reagendarPost).toHaveBeenCalledWith("z9", { local: "2026-10-02T18:00:00", fuso: "America/Sao_Paulo" });
    await expect(s.reagendar(scope, guardada({ estado: "publicado" }), "2026-10-02T21:00:00.000Z")).rejects.toMatchObject({ status: 409, code: "nao_agendado" });
  });
});

describe("cron dos Reels guardados (fonte simulada, nunca a Zernio real)", () => {
  const dono = (p: Partial<Publicacao> = {}): ReelsGuardado => ({ publicacao: guardada(p), workspace_id: scope.workspaceId, dono: scope.userId });

  it("manda na véspera com link novo, no horário marcado, como o dono da conta", async () => {
    const { s, criarPost, linkLeitura, comoServidor } = montar({ guardados: [dono()] });
    expect(await s.enviarGuardados()).toEqual({ enviados: 1, falharam: 0, pendentes: 0 });
    expect(comoServidor).toHaveBeenCalledWith(scope, expect.any(Function));
    expect(linkLeitura).toHaveBeenCalledWith(`videos/${scope.workspaceId}/${ID}/final.mp4`, SEGUNDOS_LINK_ZERNIO);
    expect(criarPost).toHaveBeenCalledWith(expect.objectContaining({ texto: "Três erros de quem começa.", quando: { local: "2026-10-01T07:00:00", fuso: "America/Sao_Paulo" } }));
  });

  it("o cron atrasou e o horário passou: publica agora", async () => {
    const { s, criarPost } = montar({ guardados: [dono({ agendado_para: "2026-09-30T11:00:00.000Z" })] });
    await s.enviarGuardados();
    expect(criarPost).toHaveBeenCalledWith(expect.objectContaining({ quando: null }));
  });

  it("vídeo apagado ou não gerado, ou Instagram desconectado: vira falhou com o motivo, e o resto segue", async () => {
    const semVideo = montar({ video: null, guardados: [dono()] });
    expect(await semVideo.s.enviarGuardados()).toMatchObject({ enviados: 0, falharam: 1 });
    expect(semVideo.atualizar).toHaveBeenCalledWith(scope, expect.any(String), { estado: "falhou", motivo: expect.stringMatching(/não está mais pronto/) });
    const semConta = montar({ conta: false, guardados: [dono()] });
    await semConta.s.enviarGuardados();
    expect(semConta.atualizar).toHaveBeenCalledWith(scope, expect.any(String), { estado: "falhou", motivo: expect.stringMatching(/desconectado/) });
    expect(semConta.criarPost).not.toHaveBeenCalled();
  });

  it("Zernio recusou: falhou com o motivo, conta como falha e não derruba o cron", async () => {
    const { s, atualizar } = montar({ guardados: [dono(), dono({ id: "77777777-7777-4777-8777-777777777777" })], criarPost: async () => { throw new zernio.ErroZernio(400, "invalid_media", null, "bad"); } });
    expect(await s.enviarGuardados()).toEqual({ enviados: 0, falharam: 2, pendentes: 0 });
    expect(atualizar).toHaveBeenCalledWith(scope, expect.any(String), expect.objectContaining({ estado: "falhou" }));
  });

  it("pede ao banco só o que chegou à véspera (até 25 h)", async () => {
    const guardados = vi.fn(async () => []);
    const s = createPublicarVideoService({
      videos: { buscar: async () => null }, publicacoes: {} as never, zernio: {} as never, disponivel: () => ({ disponivel: true }),
      r2: () => null, roteiro: async () => null, agora: () => AGORA, guardados,
    });
    await s.enviarGuardados({ limite: 7 });
    expect(guardados).toHaveBeenCalledWith("2026-10-01T13:00:00.000Z", 7);
  });
});
