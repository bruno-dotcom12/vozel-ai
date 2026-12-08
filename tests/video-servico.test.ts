import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/video/edicao-auto", () => ({ edicaoAutomatica: vi.fn() }));

import {
  avisoDeDuracao,
  chaveOriginal,
  createVideoService,
  problemaDaEdicao,
  totalDePartes,
  type CamposVideo,
  type DependenciasVideo,
  type VideoGuardado,
  type VideoRepository,
} from "@/lib/video";
import { TAMANHO_PARTE, type EdicaoVideo, type Transcricao } from "@/lib/video/contrato";
import type { ClienteR2 } from "@/lib/video/r2";
import type { RecursosMidia } from "@/lib/video/tarefas";
import type { RetornoMidia, TarefaMidia } from "@/lib/video/tarefa-midia";

const scope = { userId: "11111111-1111-4111-8111-111111111111", workspaceId: "22222222-2222-4222-8222-222222222222" };

const transcricao: Transcricao = {
  provedor: "whisper-1", idioma: "pt", texto: "Três erros que eu cometi",
  palavras: [
    { texto: "Três", ini_ms: 0, fim_ms: 300 }, { texto: "erros", ini_ms: 300, fim_ms: 700 },
    { texto: "que", ini_ms: 700, fim_ms: 800 }, { texto: "eu", ini_ms: 800, fim_ms: 900 }, { texto: "cometi", ini_ms: 900, fim_ms: 1400 },
  ],
};

const edicao = (versao = 1): EdicaoVideo => ({
  versao,
  trechos: [{ ini_ms: 0, fim_ms: 1400 }],
  gancho_tela: { texto: "3 erros", ini_ms: 0, fim_ms: 2000 },
  legenda: { estilo: "destaque", cor_destaque: "#FFD400", fonte: "Inter", palavras_por_bloco: 3, correcoes: [] },
  duracao_alvo_s: 45,
  capa: { quadro_ms: 0, texto: "3 erros" },
  aparar: { inicio_ms: 0, fim_ms: 1400 },
});

const relogio = { agora: new Date("2026-09-30T12:00:00Z") };

function repoFalso() {
  const linhas = new Map<string, VideoGuardado>();
  const repo: VideoRepository = {
    criar: async (_s, d) => {
      const v: VideoGuardado = {
        id: d.id as string, conta_id: scope.workspaceId, r2_key: d.r2_key as string, nome: d.nome as string, bytes: d.bytes as number,
        tipo: d.tipo as VideoGuardado["tipo"], duracao_s: (d.duracao_s as number) ?? null, largura: null, altura: null, estado: "enviando",
        erro: null, upload_id: d.upload_id as string, roteiro_id: null, post_id: null, transcricao: null, edicao: null, edicao_versao: 0,
        mp4_key: null, custos: {}, criado_em: "2026-09-30T12:00:00Z", atualizado_em: "2026-09-30T12:00:00Z",
      };
      linhas.set(v.id, v);
      return structuredClone(v);
    },
    buscar: async (_s, id) => (linhas.has(id) ? structuredClone(linhas.get(id)!) : null),
    listar: async () => [...linhas.values()],
    atualizar: async (_s, id, campos: CamposVideo, de) => {
      const v = linhas.get(id);
      if (!v) return null;
      if (de && !de.includes(v.estado)) return "conflito";
      const { custos, ...resto } = campos;
      Object.assign(v, resto, { custos: { ...v.custos, ...custos }, erro: campos.estado === "erro" ? campos.erro ?? null : null, atualizado_em: relogio.agora.toISOString() });
      return structuredClone(v);
    },
    salvarEdicao: async (_s, id, e, versao) => {
      const v = linhas.get(id);
      if (!v) return null;
      // Como a salvar_edicao_conta_video da 202610010074: aceita durante o render; editando e renderizado voltam a pronto.
      if (v.edicao_versao !== versao || !["editando", "pronto", "renderizando", "renderizado", "erro"].includes(v.estado)) return "conflito";
      v.edicao = { ...e, versao: versao + 1 };
      v.edicao_versao = versao + 1;
      if (v.estado === "editando" || v.estado === "renderizado") v.estado = "pronto";
      return structuredClone(v);
    },
    apagar: async (_s, id) => {
      const v = linhas.get(id);
      if (!v) return null;
      linhas.delete(id);
      return { r2_key: v.r2_key, upload_id: v.upload_id, mp4_key: v.mp4_key };
    },
  };
  return { repo, linhas };
}

function r2Falso(partesNoR2: () => { numero: number; etag: string; bytes: number }[]) {
  const cliente = {
    bucket: "b",
    linkLeitura: vi.fn((k: string) => `https://r2/${k}?get`),
    linkEnvio: vi.fn((k: string) => `https://r2/${k}?put`),
    linkParte: vi.fn((k: string, u: string, n: number) => `https://r2/${k}?partNumber=${n}&uploadId=${u}`),
    criarEnvio: vi.fn(async () => "up-1"),
    listarPartes: vi.fn(async () => partesNoR2()),
    concluirEnvio: vi.fn(async () => {}),
    abortarEnvio: vi.fn(async () => {}),
    gravar: vi.fn(),
    tamanho: vi.fn(),
    apagar: vi.fn(async () => {}),
  };
  return cliente as unknown as ClienteR2 & typeof cliente;
}

type ResultadoFalso = { ok: true } | { ok: false; erro: string } | "nunca";

function montar(op: {
  partes?: () => { numero: number; etag: string; bytes: number }[];
  transcrever?: DependenciasVideo["transcrever"];
  render?: () => ResultadoFalso;
  enviar?: (t: TarefaMidia) => Promise<void>;
  escolherCapa?: DependenciasVideo["escolherCapa"];
  medirRosto?: DependenciasVideo["medirRosto"];
  gancho?: DependenciasVideo["gancho"];
  interpretar?: DependenciasVideo["interpretar"];
  gravacao?: DependenciasVideo["gravacao"];
  estornarCreditos?: DependenciasVideo["estornarCreditos"];
  roteiro?: boolean;
  quadros?: { i: number; ms: number }[];
  /** O que o "VPS" declara no /saude (R14B); sem isto, o provedor não declara nada e vale tudo. */
  recursos?: RecursosMidia;
  /** R22: a trilha própria que o servidor escolheria (R2 + volume); sem isto, o render sai sem música. */
  trilha?: DependenciasVideo["trilha"];
  /** R22: a edição que a edição automática devolve (para ter o estilo de edição). */
  edicao?: EdicaoVideo;
} = {}) {
  relogio.agora = new Date("2026-09-30T12:00:00Z");
  const { repo, linhas } = repoFalso();
  const cliente = r2Falso(op.partes ?? (() => []));
  // O teste faz o papel de quem executa (VPS ou modo local): guarda a tarefa e devolve o retorno quando mandado.
  const fila: { t: TarefaMidia; concluir: (r: RetornoMidia) => Promise<void> }[] = [];
  const enviadas: TarefaMidia[] = [];
  const editar = vi.fn(() => op.edicao ?? edicao(1));
  const s = createVideoService(repo, {
    r2: () => cliente,
    transcricaoDisponivel: () => true,
    midia: (concluir) => ({
      nome: "vps", enviar: op.enviar ?? (async (t) => { enviadas.push(t); fila.push({ t, concluir }); }),
      ...(op.recursos ? { recursos: async () => op.recursos! } : {}),
    }),
    transcrever: op.transcrever ?? (async () => ({ transcricao, custos: { transcricao: { usd: 0.0001 } } })),
    baixar: async () => new Uint8Array([1]),
    escolherCapa: op.escolherCapa ?? (async () => ({ indice: null, motivo: "", usd: 0, ms: 0 })),
    medirRosto: op.medirRosto,
    gancho: op.gancho ?? (async (e) => ({ edicao: e, custos: null })),
    contexto: async () => ({ roteiro: op.roteiro ? { gancho: "Três erros", titulo: "Três erros que travam a agenda da clínica", cenas: [] } : null, marca: { cor: "#FFD400", fonte: "Inter" }, termos: [], nicho: "healthtech" }),
    editar,
    trilha: op.trilha,
    segredoTicket: () => "s".repeat(40),
    retorno: () => "https://app.vozel.ai/api/render/pronto",
    dono: async (w) => (w === scope.workspaceId ? scope.userId : null),
    comoServidor: (_s, fn) => fn(),
    presoMs: () => 6 * 60_000,
    interpretar: op.interpretar,
    gravacao: op.gravacao,
    estornarCreditos: op.estornarCreditos,
    esperar: async () => { relogio.agora = new Date(relogio.agora.getTime() + 400); },
    agora: () => relogio.agora,
  });
  const retornoDe = (t: TarefaMidia, res: Exclude<ResultadoFalso, "nunca">): RetornoMidia => {
    const b = { id: t.id, tipo: t.tipo, video_id: t.video_id, ticket: t.ticket, ms: 50, fila_ms: 10 };
    if (!res.ok) return { ...b, ok: false, erro: res.erro };
    return t.tipo === "audio"
      ? { ...b, ok: true, audio: { bytes: 100, duracao_s: 1.4, silencios: [{ ini_ms: 1400, fim_ms: 1500 }], energia: { passo_ms: 20, db: [-30, -40] }, quadros: op.quadros ?? [] } }
      : { ...b, ok: true, render: { bytes: 3, lufs: -14, duracao_ms: 1400, capa: true } };
  };
  const rodarSegundoPlano = async () => {
    while (fila.length) {
      const { t, concluir } = fila.shift()!;
      const res = t.tipo === "render" ? op.render?.() ?? { ok: true } : { ok: true } as const;
      if (res !== "nunca") await concluir(retornoDe(t, res));
    }
  };
  /** Tarefa de áudio em duas fases (VPS novo): o parcial com o MP3 e o final com os quadros, na ordem que o teste quiser. */
  const audioEmFases = () => {
    const i = fila.findIndex((x) => x.t.tipo === "audio");
    const { t, concluir } = fila.splice(i, 1)[0];
    const base = retornoDe(t, { ok: true });
    return {
      primeira: () => concluir({ ...base, audio: { ...base.audio!, quadros: [], fase: "audio" } }),
      segunda: () => concluir({ ...base, audio: { ...base.audio!, fase: "quadros" } }),
      /** R22: o último retorno do áudio, com o resumo do rosto (ou a falha). */
      rosto: (extra: Record<string, unknown>) => concluir({ ...base, audio: { ...base.audio!, quadros: [], fase: "rosto", ...extra } as RetornoMidia["audio"] }),
    };
  };
  /** Roda só a próxima tarefa da fila (o VPS terminou uma). */
  const rodarUma = async () => {
    const item = fila.shift();
    if (!item) return;
    const res = item.t.tipo === "render" ? op.render?.() ?? { ok: true } : { ok: true } as const;
    if (res !== "nunca") await item.concluir(retornoDe(item.t, res));
  };
  return { s, linhas, cliente, editar, rodarSegundoPlano, rodarUma, audioEmFases, enviadas, retornoDe };
}

const pedido = { nome: "IMG_0001.MOV", bytes: 25 * 1024 * 1024, tipo: "video/quicktime" as const, duracao_s: 42 };

describe("envio em partes", () => {
  it("divide em partes de 10 MB e guarda na pasta do workspace", async () => {
    const { s, cliente } = montar();
    const r = await s.iniciarEnvio(scope, pedido);
    expect(r.envio.total_partes).toBe(3);
    expect(r.envio.tamanho_parte).toBe(TAMANHO_PARTE);
    expect(r.envio.partes.map((p) => p.numero)).toEqual([1, 2, 3]);
    expect(r.video.r2_key).toBe(chaveOriginal(scope.workspaceId, r.video.id, "video/quicktime"));
    expect(r.video.r2_key).toMatch(/^videos\/22222222-2222-4222-8222-222222222222\/[0-9a-f-]{36}\/original\.mov$/);
    expect(r.video.estado).toBe("enviando");
    expect(cliente.criarEnvio).toHaveBeenCalledWith(r.video.r2_key, "video/quicktime");
    expect(totalDePartes(1)).toBe(1);
  });

  it("retomar devolve só as partes que faltam", async () => {
    let partes: { numero: number; etag: string; bytes: number }[] = [];
    const { s } = montar({ partes: () => partes });
    const { video } = await s.iniciarEnvio(scope, pedido);
    partes = [{ numero: 1, etag: "a", bytes: TAMANHO_PARTE }, { numero: 3, etag: "c", bytes: 5 * 1024 * 1024 }];
    const r = await s.retomarEnvio(scope, video.id);
    expect(r.enviadas).toEqual([1, 3]);
    expect(r.partes.map((p) => p.numero)).toEqual([2]);
  });

  it("pronto com parte faltando: 409; completo: junta, transcreve, edita e já gera o MP4 sozinho", async () => {
    let partes: { numero: number; etag: string; bytes: number }[] = [{ numero: 1, etag: "a", bytes: TAMANHO_PARTE }];
    const { s, cliente, editar, linhas, rodarSegundoPlano } = montar({ partes: () => partes });
    const { video } = await s.iniciarEnvio(scope, pedido);
    await expect(s.pronto(scope, video.id)).rejects.toMatchObject({ status: 409, code: "faltam_partes" });
    partes = [1, 2].map((n) => ({ numero: n, etag: `e${n}`, bytes: TAMANHO_PARTE })).concat({ numero: 3, etag: "e3", bytes: 5 * 1024 * 1024 });
    const v = await s.pronto(scope, video.id);
    expect(v.estado).toBe("transcrevendo");
    expect(cliente.concluirEnvio).toHaveBeenCalledWith(video.r2_key, "up-1", partes);
    // Segundo "pronto" (clique duplo) não junta de novo nem dispara outra transcrição.
    expect((await s.pronto(scope, video.id)).estado).toBe("transcrevendo");
    expect(cliente.concluirEnvio).toHaveBeenCalledTimes(1);
    await rodarSegundoPlano();
    expect(editar).toHaveBeenCalledWith(transcricao, expect.objectContaining({
      duracao_s: 1.4, marca: { cor: "#FFD400", fonte: "Inter" }, silencios: [{ ini_ms: 1400, fim_ms: 1500 }], energia: { passo_ms: 20, db: [-30, -40] },
    }));
    const guardado = linhas.get(video.id)!;
    expect(guardado.estado).toBe("renderizado");
    expect(guardado.custos).toMatchObject({ render: { versao: 1 } });
    expect(guardado.upload_id).toBeNull();
    expect(guardado.edicao?.versao).toBe(1);
    expect(guardado.custos).toMatchObject({ transcricao: { usd: 0.0001 }, audio: { ms: 50, fila_ms: 10 } });
  });

  it("áudio em duas fases: a legenda sai com a primeira; a capa e o MP4 esperam os quadros", async () => {
    const escolherCapa = vi.fn(async () => ({ indice: 0, motivo: "de frente", usd: 0.001, ms: 5 }));
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], quadros: [{ i: 0, ms: 600 }], escolherCapa });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    const fases = m.audioEmFases();
    await fases.primeira();
    expect(m.linhas.get(video.id)).toMatchObject({ estado: "pronto", custos: { capa: { pendente: true } } });
    expect(m.linhas.get(video.id)?.edicao?.versao).toBe(1);
    expect(m.enviadas.filter((t) => t.tipo === "render")).toHaveLength(0);
    expect(escolherCapa).not.toHaveBeenCalled();
    await fases.segunda();
    expect(escolherCapa).toHaveBeenCalledTimes(1);
    expect(m.linhas.get(video.id)).toMatchObject({ estado: "renderizando", custos: { capa: { pendente: false, escolhido_ms: 600, pela_ia: true } } });
    expect(m.linhas.get(video.id)?.edicao?.capa.quadro_ms).toBe(600);
    expect(m.enviadas.filter((t) => t.tipo === "render")).toHaveLength(1);
    expect(m.enviadas.at(-1)?.render?.capa?.quadro_ms).toBe(600);
  });

  it("capa P2: mede o rosto no quadro escolhido e grava capa.rosto; quadro trocado pelo founder é medido antes do render", async () => {
    const medirRosto = vi.fn(async (url: string) => (url.includes("/quadros/1") || url.includes("q01") || url.includes("-1.") ? { topo_cabeca: 10, olhos: 30, queixo: 50 } : { topo_cabeca: 20, olhos: 40, queixo: 60 }));
    const escolherCapa = vi.fn(async () => ({ indice: 0, motivo: "", usd: 0, ms: 1 }));
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], quadros: [{ i: 0, ms: 600 }, { i: 1, ms: 900 }], escolherCapa, medirRosto });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarUma();
    expect(m.linhas.get(video.id)?.edicao?.capa).toMatchObject({ quadro_ms: 600, rosto: { quadro_ms: 600, olhos: expect.any(Number) } });
    expect(medirRosto).toHaveBeenCalledTimes(1);
    await m.rodarSegundoPlano();
    // O founder troca para o outro quadro: o render seguinte mede esse quadro (uma vez) e manda na tarefa.
    const e = (await m.s.lerEdicao(scope, video.id)).edicao;
    await m.s.salvarEdicao(scope, video.id, { ...e, capa: { ...e.capa, quadro_ms: 900 } });
    expect(medirRosto).toHaveBeenCalledTimes(2);
    const t = m.enviadas.filter((x) => x.tipo === "render").at(-1)!;
    expect(t.render!.capa!.quadro_ms).toBe(900);
    expect(m.linhas.get(video.id)?.custos.rostos).toHaveProperty("900");
    await m.rodarSegundoPlano();
    await m.s.render(scope, video.id);
    expect(medirRosto).toHaveBeenCalledTimes(2);
  });

  it("quadros chegam antes de a legenda ficar pronta: ficam guardados e a capa sai no fim da primeira fase", async () => {
    const escolherCapa = vi.fn(async () => ({ indice: 0, motivo: "", usd: 0, ms: 1 }));
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], quadros: [{ i: 0, ms: 600 }], escolherCapa });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    const fases = m.audioEmFases();
    await fases.segunda();
    expect(m.linhas.get(video.id)).toMatchObject({ estado: "transcrevendo", custos: { quadros_brutos: [{ i: 0, ms: 600 }] } });
    await fases.primeira();
    expect(escolherCapa).toHaveBeenCalledTimes(1);
    expect(m.linhas.get(video.id)).toMatchObject({ estado: "renderizando", custos: { capa: { pendente: false, escolhido_ms: 600 } } });
  });

  it("quadros que não chegam (VPS caiu): 90 s depois, abrir o vídeo começa o MP4 com a capa padrão", async () => {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }] });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.audioEmFases().primeira();
    expect((await m.s.detalhe(scope, video.id)).video.estado).toBe("pronto");
    m.linhas.get(video.id)!.atualizado_em = new Date(relogio.agora.getTime() - 91_000).toISOString();
    expect((await m.s.detalhe(scope, video.id)).video.estado).toBe("renderizando");
    expect(m.linhas.get(video.id)).toMatchObject({ custos: { capa: { pendente: false } } });
  });

  it("capa P2: a edição automática recebe o título do roteiro (vira o texto da capa lá)", async () => {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], roteiro: true });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarUma();
    expect(m.editar).toHaveBeenCalledWith(transcricao, expect.objectContaining({ roteiro: expect.objectContaining({ titulo: "Três erros que travam a agenda da clínica" }) }));
  });

  it("capa P2 no render: o ASS da capa (capaAss) e o filtro do visual vão na tarefa", async () => {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }] });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarUma();
    const t = m.enviadas.find((x) => x.tipo === "render")!;
    expect(t.render!.capa!.filtro).toMatch(/^scale=\d+:\d+,crop=1080:1920:\d+:\d+,eq=contrast=[\d.]+:saturation=[\d.]+:brightness=[\d.]+,vignette=[\d.]+$/);
    expect(t.render!.capa!.ass).toContain("[Events]");
  });

  it("vídeo sem fala fica em erro com mensagem para a tela, e pronto de novo tenta outra vez", async () => {
    const partes = () => [{ numero: 1, etag: "a", bytes: 1000 }];
    const estornos: string[] = [];
    let vazio = true;
    const { s, linhas, rodarSegundoPlano } = montar({
      partes,
      transcrever: async () => ({ transcricao: vazio ? { ...transcricao, palavras: [], texto: "" } : transcricao, custos: {} }),
      estornarCreditos: async (_s, ref) => void estornos.push(ref),
    });
    const { video } = await s.iniciarEnvio(scope, { ...pedido, bytes: 1000 });
    await s.pronto(scope, video.id);
    await rodarSegundoPlano();
    expect(linhas.get(video.id)).toMatchObject({ estado: "erro", erro: expect.stringContaining("fala") });
    // Créditos do piloto (Rodada 11): o preparo que falha devolve o débito do vídeo.
    expect(estornos).toEqual([`video:${video.id}`]);
    vazio = false;
    expect((await s.pronto(scope, video.id)).estado).toBe("transcrevendo");
    await rodarSegundoPlano();
    expect(linhas.get(video.id)?.estado).toBe("renderizado");
  });

  it("apagar aborta o envio e apaga os arquivos", async () => {
    const { s, cliente } = montar();
    const { video } = await s.iniciarEnvio(scope, pedido);
    await s.apagar(scope, video.id);
    expect(cliente.abortarEnvio).toHaveBeenCalledWith(video.r2_key, "up-1");
    expect(cliente.apagar).toHaveBeenCalledWith(video.r2_key);
    await expect(s.detalhe(scope, video.id)).rejects.toMatchObject({ status: 404 });
  });

  it("sem R2 configurado: 501", async () => {
    const { repo } = repoFalso();
    const s = createVideoService(repo, {
      r2: () => null, transcricaoDisponivel: () => true, midia: vi.fn(), transcrever: vi.fn(), baixar: vi.fn(), escolherCapa: vi.fn(), gancho: vi.fn(), contexto: vi.fn(), editar: vi.fn(),
      segredoTicket: () => "x", retorno: () => "https://x", dono: vi.fn(), comoServidor: vi.fn(), presoMs: () => 1, agora: () => new Date(),
    });
    await expect(s.iniciarEnvio(scope, pedido)).rejects.toMatchObject({ status: 501 });
  });
});

describe("edição", () => {
  async function pronto() {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }] });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("salva com a versão certa e sobe a versão; versão antiga dá 409", async () => {
    const { s, id } = await pronto();
    const lida = await s.lerEdicao(scope, id);
    expect(lida.edicao.versao).toBe(1);
    expect(lida.duracao_final_s).toBe(1.4);
    const nova = await s.salvarEdicao(scope, id, { ...lida.edicao, gancho_tela: { ...lida.edicao.gancho_tela, texto: "Erro 1" } });
    expect(nova.edicao.versao).toBe(2);
    expect(nova.edicao.gancho_tela.texto).toBe("Erro 1");
    await expect(s.salvarEdicao(scope, id, lida.edicao)).rejects.toMatchObject({ status: 409, code: "versao_antiga" });
  });

  it("recusa correção de palavra que não existe e trechos fora de ordem", async () => {
    const { s, id } = await pronto();
    const e = edicao(1);
    await expect(s.salvarEdicao(scope, id, { ...e, legenda: { ...e.legenda, correcoes: [{ indice: 9, texto: "x" }] } })).rejects.toMatchObject({ status: 400 });
    expect(problemaDaEdicao({ ...e, trechos: [{ ini_ms: 800, fim_ms: 1000 }, { ini_ms: 0, fim_ms: 300 }] }, transcricao, 1400)).toMatch(/ordem/);
    expect(problemaDaEdicao({ ...e, aparar: { inicio_ms: 5000, fim_ms: 6000 } }, transcricao, 1400)).toMatch(/sem nenhum trecho/);
    expect(problemaDaEdicao(e, transcricao, 1400)).toBeNull();
  });

  it("detalhe traz o link de prévia e o MP4 com a versão que ele renderizou", async () => {
    const { s, id } = await pronto();
    const d = await s.detalhe(scope, id);
    expect(d.original_url).toContain("original.mov");
    expect(d.mp4_url).toContain("final.mp4");
    expect(d.video).toMatchObject({ estado: "renderizado", mp4_versao: 1 });
    expect(d.transcricao?.palavras).toHaveLength(5);
  });

  it("aviso de duração: passou do alvo ou do teto do Reels", () => {
    expect(avisoDeDuracao(40_000, 45)).toBeNull();
    expect(avisoDeDuracao(58_000, 45)).toBe("O vídeo ficou com 58 s; o alvo é 45 s.");
    expect(avisoDeDuracao(95_000, 60)).toMatch(/vai até 90 s/);
  });
});

describe("render", () => {
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("manda a tarefa com os links do R2, a legenda e os trechos; o retorno deixa renderizado; baixar dá o link com o nome", async () => {
    const { s, id, cliente, linhas, rodarSegundoPlano, enviadas } = await pronto();
    // O automático já gerou; "Gerar de novo" manda outra tarefa.
    expect(enviadas.filter((t) => t.tipo === "render")).toHaveLength(1);
    expect((await s.render(scope, id)).estado).toBe("renderizando");
    const t = enviadas.at(-1)!;
    expect(t).toMatchObject({
      tipo: "render", video_id: id, retorno: "https://app.vozel.ai/api/render/pronto",
      entrada: expect.stringContaining("original.mov"),
      render: { trechos: [{ ini_ms: 0, fim_ms: 1400 }], saida_mp4: expect.stringContaining("final.mp4?put"), capa: { quadro_ms: 700, saida: expect.stringContaining("capa.jpg?put") } },
    });
    expect(t.render!.ass).toContain("[Events]");
    expect(t.render!.capa!.ass).toContain("3 erros");
    await rodarSegundoPlano();
    const v = linhas.get(id)!;
    expect(v.estado).toBe("renderizado");
    expect(v.mp4_key).toBe(`videos/${scope.workspaceId}/${id}/final.mp4`);
    expect(v.custos).toMatchObject({ render: { lufs: -14, versao: 1, capa: true, fila_ms: 10 } });
    const d = await s.detalhe(scope, id);
    expect(d.mp4_url).toContain("final.mp4");
    expect(d.capa_url).toContain("capa.jpg");
    await s.linkParaBaixar(scope, id);
    expect(cliente.linkLeitura).toHaveBeenLastCalledWith(v.mp4_key, 600, "IMG_0001-vozel.mp4");
  });

  it("sem MP4 ainda: baixar dá 404", async () => {
    const { s, id } = await pronto({ render: () => "nunca" });
    await expect(s.linkParaBaixar(scope, id)).rejects.toMatchObject({ status: 404 });
    expect((await s.detalhe(scope, id)).video).toMatchObject({ estado: "renderizando", mp4_versao: null });
  });

  it("edição nova depois do MP4: o render recomeça na hora com a versão nova", async () => {
    const { s, id, linhas, rodarSegundoPlano, enviadas } = await pronto();
    const lida = await s.lerEdicao(scope, id);
    await s.salvarEdicao(scope, id, { ...lida.edicao, gancho_tela: { ...lida.edicao.gancho_tela, texto: "Erro 1" } });
    expect(linhas.get(id)?.estado).toBe("renderizando");
    expect(enviadas.filter((t) => t.tipo === "render")).toHaveLength(2);
    await rodarSegundoPlano();
    expect(linhas.get(id)).toMatchObject({ estado: "renderizado", custos: { render: { versao: 2 } } });
  });

  it("edições durante o render: aceitas, e o render que terminou velho recomeça uma vez só com a última", async () => {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }] });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    // Roda só o áudio: o render automático fica na fila (rodando no VPS).
    await m.rodarUma();
    expect(m.linhas.get(video.id)?.estado).toBe("renderizando");
    let e = (await m.s.lerEdicao(scope, video.id)).edicao;
    e = (await m.s.salvarEdicao(scope, video.id, { ...e, gancho_tela: { ...e.gancho_tela, texto: "Um" } })).edicao;
    e = (await m.s.salvarEdicao(scope, video.id, { ...e, gancho_tela: { ...e.gancho_tela, texto: "Dois" } })).edicao;
    expect(e.versao).toBe(3);
    expect(m.linhas.get(video.id)?.estado).toBe("renderizando");
    // O render da versão 1 termina: fica guardado como versão 1 e um só render novo sai com a versão 3.
    await m.rodarUma();
    expect(m.linhas.get(video.id)).toMatchObject({ estado: "renderizando", custos: { render: { versao: 1 }, tarefa: { versao: 3 } } });
    expect((await m.s.detalhe(scope, video.id)).video.mp4_versao).toBe(1);
    await m.rodarSegundoPlano();
    expect(m.linhas.get(video.id)).toMatchObject({ estado: "renderizado", custos: { render: { versao: 3 } } });
    expect(m.enviadas.filter((t) => t.tipo === "render")).toHaveLength(2);
  });

  it("render que falha: erro com a mensagem, a edição continua e dá para gerar de novo", async () => {
    let falhar = true;
    const { s, id, linhas, rodarSegundoPlano } = await pronto({
      render: () => (falhar ? { ok: false, erro: "O vídeo não tem som." } : { ok: true }),
    });
    await s.render(scope, id);
    await rodarSegundoPlano();
    expect(linhas.get(id)).toMatchObject({ estado: "erro", erro: "O vídeo não tem som." });
    expect(linhas.get(id)?.edicao).not.toBeNull();
    falhar = false;
    await s.render(scope, id);
    await rodarSegundoPlano();
    expect(linhas.get(id)?.estado).toBe("renderizado");
  });

  it("render preso há mais de 6 min aparece como erro e pode ser pedido de novo; antes disso, não", async () => {
    const { s, id, linhas } = await pronto({ render: () => "nunca" });
    await s.render(scope, id);
    expect((await s.render(scope, id)).estado).toBe("renderizando");
    linhas.get(id)!.atualizado_em = "2026-09-30T12:00:00Z";
    relogio.agora = new Date("2026-09-30T12:07:00Z");
    const tela = (await s.detalhe(scope, id)).video;
    expect(tela).toMatchObject({ estado: "erro", erro: expect.stringContaining("Tente de novo") });
    expect((await s.render(scope, id)).estado).toBe("renderizando");
  });

  it("vídeo final acima de 90 s não vai para o render", async () => {
    const { s, id, linhas } = await pronto();
    const v = linhas.get(id)!;
    v.edicao = { ...v.edicao!, trechos: [{ ini_ms: 0, fim_ms: 95_000 }], aparar: { inicio_ms: 0, fim_ms: 95_000 } };
    await expect(s.render(scope, id)).rejects.toMatchObject({ status: 422, code: "longo_demais" });
  });
});

describe("retorno das tarefas", () => {
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("retorno de uma tarefa antiga (render pedido de novo) é ignorado", async () => {
    const { s, id, linhas, enviadas, retornoDe } = await pronto({ render: () => "nunca" });
    await s.render(scope, id);
    const antiga = enviadas.at(-1)!;
    linhas.get(id)!.estado = "erro";
    await s.render(scope, id);
    expect(await s.concluirRetorno(retornoDe(antiga, { ok: true }))).toBe(true);
    expect(linhas.get(id)?.estado).toBe("renderizando");
    expect(await s.concluirRetorno(retornoDe(enviadas.at(-1)!, { ok: true }))).toBe(true);
    expect(linhas.get(id)?.estado).toBe("renderizado");
  });

  it("ticket adulterado, de outro vídeo ou de workspace sem dono: recusado", async () => {
    const { s, id, enviadas, retornoDe, linhas } = await pronto({ render: () => "nunca" });
    await s.render(scope, id);
    const t = enviadas.at(-1)!;
    // Troca um caractere do meio da assinatura (o último tem bits de sobra no base64url) e o último também.
    const [corpo, sig] = t.ticket.split(".");
    const trocar = (x: string, i: number) => x.slice(0, i) + (x[i] === "A" ? "B" : "A") + x.slice(i + 1);
    expect(await s.concluirRetorno({ ...retornoDe(t, { ok: true }), ticket: `${corpo}.${trocar(sig, 10)}` })).toBe(false);
    expect(await s.concluirRetorno({ ...retornoDe(t, { ok: true }), ticket: `${corpo}.${trocar(sig, sig.length - 1)}` })).toBe(false);
    expect(await s.concluirRetorno({ ...retornoDe(t, { ok: true }), video_id: "outro" })).toBe(false);
    expect(await s.concluirRetorno({ ...retornoDe(t, { ok: true }), tipo: "audio" })).toBe(false);
    expect(linhas.get(id)?.estado).toBe("renderizando");
  });

  it("VPS fora ou fila cheia: o vídeo vai para erro com a mensagem", async () => {
    const { ErroProvedorMidia } = await import("@/lib/video/tarefas");
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], enviar: async () => { throw new ErroProvedorMidia("Muitos vídeos na fila agora. Tente de novo em alguns minutos."); } });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000 });
    const v = await m.s.pronto(scope, video.id);
    expect(v).toMatchObject({ estado: "erro", erro: expect.stringContaining("fila") });
  });
});

describe("capa com o rosto de frente", () => {
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    const tarefaAudio = m.enviadas.at(-1)!;
    await m.rodarSegundoPlano();
    return { ...m, id: video.id, tarefaAudio };
  }

  it("a tarefa de áudio pede 16 quadros de 360 px no R2 do vídeo", async () => {
    const { tarefaAudio, id } = await pronto();
    expect(tarefaAudio.audio!.quadros!.largura).toBe(360);
    expect(tarefaAudio.audio!.quadros!.saidas).toHaveLength(16);
    expect(tarefaAudio.audio!.quadros!.saidas[3]).toContain(`videos/${scope.workspaceId}/${id}/quadros/q03.jpg`);
  });

  it("a IA escolhe entre os quadros dos trechos mantidos; custo e motivo ficam registrados; a tela recebe os candidatos", async () => {
    const escolher = vi.fn(async (q: { ms: number; url: string }[]) => ({ indice: q.length - 1, motivo: "de frente, olhos abertos", usd: 0.003, ms: 2100 }));
    // 200 ms (perto da borda) e 5000 ms (fora do trecho 0 a 1400) ficam de fora.
    const { s, id, linhas } = await pronto({ escolherCapa: escolher, quadros: [{ i: 0, ms: 200 }, { i: 1, ms: 600 }, { i: 2, ms: 1000 }, { i: 3, ms: 5000 }] });
    expect(escolher).toHaveBeenCalledWith([{ ms: 600, url: expect.stringContaining("quadros/q01.jpg") }, { ms: 1000, url: expect.stringContaining("quadros/q02.jpg") }]);
    const v = linhas.get(id)!;
    expect(v.edicao?.capa.quadro_ms).toBe(1000);
    expect(v.custos.capa).toMatchObject({ escolhido_ms: 1000, pela_ia: true, usd: 0.003, motivo: "de frente, olhos abertos" });
    const d = await s.detalhe(scope, id);
    expect(d.quadros_capa).toEqual([{ ms: 600, url: expect.stringContaining("q01.jpg") }, { ms: 1000, url: expect.stringContaining("q02.jpg") }]);
  });

  it("nenhum quadro bom: fica o candidato do meio; sem quadros, o meio do primeiro trecho", async () => {
    const { id, linhas } = await pronto({ quadros: [{ i: 1, ms: 600 }] });
    expect(linhas.get(id)?.edicao?.capa.quadro_ms).toBe(600);
    expect(linhas.get(id)?.custos.capa).toMatchObject({ pela_ia: false, escolhido_ms: 600 });
    const sem = await pronto({ quadros: [] });
    expect(sem.linhas.get(sem.id)?.edicao?.capa.quadro_ms).toBe(700);
  });
});

describe("gancho pela IA (Lente)", () => {
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("recebe o nicho e se há roteiro; o gancho novo vai para a edição e o custo para custos.gancho", async () => {
    const gancho = vi.fn(async (e: EdicaoVideo) => ({ edicao: { ...e, gancho_tela: { ...e.gancho_tela, texto: "Erro que custa caro" } }, custos: { fonte: "ia", usd: 0.002 } }));
    const { id, linhas } = await pronto({ gancho });
    expect(gancho).toHaveBeenCalledWith(expect.any(Object), transcricao, { nicho: "healthtech", temRoteiro: false });
    expect(linhas.get(id)?.edicao?.gancho_tela.texto).toBe("Erro que custa caro");
    expect(linhas.get(id)?.custos.gancho).toMatchObject({ fonte: "ia", usd: 0.002, pendente: false });
  });

  describe("legenda primeiro (gancho da IA depois)", () => {
    function comGanchoLento() {
      let soltar: (texto: string) => void = () => {};
      const gancho = vi.fn((e: EdicaoVideo) => new Promise<{ edicao: EdicaoVideo; custos: Record<string, unknown> }>((ok) => {
        soltar = (texto) => ok({ edicao: { ...e, gancho_tela: { ...e.gancho_tela, texto } }, custos: { fonte: "ia", usd: 0.002 } });
      }));
      return { gancho, soltar: (t: string) => soltar(t) };
    }
    async function comecar(g: ReturnType<typeof comGanchoLento>) {
      const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], gancho: g.gancho });
      const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
      await m.s.pronto(scope, video.id);
      const preparo = m.rodarUma();
      await vi.waitFor(() => expect(g.gancho).toHaveBeenCalled());
      return { ...m, id: video.id, preparo };
    }

    it("a legenda sai antes do gancho da IA; o servidor aplica sozinho e só então o MP4 começa", async () => {
      const g = comGanchoLento();
      const m = await comecar(g);
      const d = await m.s.detalhe(scope, m.id);
      expect(d).toMatchObject({ video: { estado: "pronto" }, gancho_pendente: true });
      expect(d.edicao?.versao).toBe(1);
      expect(m.enviadas.filter((t) => t.tipo === "render")).toHaveLength(0);
      g.soltar("Erro que custa caro");
      await m.preparo;
      const depois = await m.s.detalhe(scope, m.id);
      expect(depois).toMatchObject({ gancho_pendente: false, gancho_ia: null });
      expect(depois.edicao).toMatchObject({ versao: 2, gancho_tela: { texto: "Erro que custa caro" } });
      expect(m.enviadas.filter((t) => t.tipo === "render")).toHaveLength(1);
    });

    it("o founder salvou antes da IA: o servidor não escreve e o gancho vai em gancho_ia para a tela", async () => {
      const g = comGanchoLento();
      const m = await comecar(g);
      const e = (await m.s.lerEdicao(scope, m.id)).edicao;
      await m.s.salvarEdicao(scope, m.id, { ...e, legenda: { ...e.legenda, palavras_por_bloco: 2 } });
      g.soltar("Erro que custa caro");
      await m.preparo;
      const d = await m.s.detalhe(scope, m.id);
      expect(d.edicao).toMatchObject({ versao: 2, gancho_tela: { texto: e.gancho_tela.texto } });
      expect(d).toMatchObject({ gancho_pendente: false, gancho_ia: { texto: "Erro que custa caro" } });
    });

    it("PUT a partir da versão de antes do gancho automático: mesclado, sem 409; o gancho que o founder mudou vale", async () => {
      const g = comGanchoLento();
      const m = await comecar(g);
      const base = (await m.s.lerEdicao(scope, m.id)).edicao;
      g.soltar("Erro que custa caro");
      await m.preparo;
      // A tela ainda estava na versão 1 e mudou só a legenda: o gancho da IA fica.
      const r = await m.s.salvarEdicao(scope, m.id, { ...base, legenda: { ...base.legenda, palavras_por_bloco: 2 } });
      expect(r.edicao).toMatchObject({ versao: 3, gancho_tela: { texto: "Erro que custa caro" }, legenda: { palavras_por_bloco: 2 } });
      // Outra tela na versão 1 que mudou o gancho: vale o dela (a sequência automática já ficou para trás: 409 normal).
      await expect(m.s.salvarEdicao(scope, m.id, { ...base, gancho_tela: { ...base.gancho_tela, texto: "Meu gancho" } })).rejects.toMatchObject({ status: 409 });
    });

    it("PUT da versão de antes, com o gancho mudado pelo founder: o dele vale sobre o da IA", async () => {
      const g = comGanchoLento();
      const m = await comecar(g);
      const base = (await m.s.lerEdicao(scope, m.id)).edicao;
      g.soltar("Erro que custa caro");
      await m.preparo;
      const r = await m.s.salvarEdicao(scope, m.id, { ...base, gancho_tela: { ...base.gancho_tela, texto: "Meu gancho" } });
      expect(r.edicao).toMatchObject({ versao: 3, gancho_tela: { texto: "Meu gancho" } });
    });

    it("a IA não responde: 90 s depois, abrir o vídeo tira o pendente e começa o MP4 com o gancho automático", async () => {
      const g = comGanchoLento();
      const m = await comecar(g);
      m.linhas.get(m.id)!.atualizado_em = new Date(relogio.agora.getTime() - 91_000).toISOString();
      const d = await m.s.detalhe(scope, m.id);
      expect(d).toMatchObject({ gancho_pendente: false, video: { estado: "renderizando" } });
    });
  });

  it("falha ou edição inválida do gancho: fica a edição automática", async () => {
    const { id, linhas } = await pronto({ gancho: async () => { throw new Error("x"); } });
    expect(linhas.get(id)?.edicao?.gancho_tela.texto).toBe("3 erros");
    const outro = await pronto({ gancho: async (e) => ({ edicao: { ...e, trechos: [] }, custos: null }) });
    expect(outro.linhas.get(outro.id)?.edicao?.trechos).toHaveLength(1);
  });
});

describe("pedir ajuste", () => {
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("aplica as operações da IA e devolve a proposta com resumo, sem salvar", async () => {
    const interpretar = vi.fn(async () => ({ operacoes: [{ tipo: "cortar" as const, ini_ms: 300, fim_ms: 700 }, { tipo: "legenda_cor" as const, cor: "#FFD400" }] }));
    const { s, id, linhas } = await pronto({ interpretar });
    const r = await s.ajustar(scope, id, { texto: "corta a parte dos erros e legenda amarela", versao: 1 });
    expect(interpretar).toHaveBeenCalledWith(expect.objectContaining({ pedido: "corta a parte dos erros e legenda amarela", duracao_ms: 1400, transcricao }));
    expect(r.edicao.trechos).toEqual([{ ini_ms: 0, fim_ms: 300 }, { ini_ms: 700, fim_ms: 1400 }]);
    expect(r.resumo).toEqual(["Tirei 0,4 s, de 0:00 a 0:01", "Cor de destaque da legenda: amarelo"]);
    expect(r.operacoes).toHaveLength(2);
    expect(linhas.get(id)?.edicao?.trechos).toEqual([{ ini_ms: 0, fim_ms: 1400 }]);
    expect(linhas.get(id)?.edicao?.versao).toBe(1);
  });

  it("versão antiga: 409; sem IA: 501; edição da tela no lugar da salva", async () => {
    const interpretar = vi.fn(async () => ({ operacoes: [{ tipo: "duracao_alvo" as const, s: 30 }] }));
    const { s, id } = await pronto({ interpretar });
    await expect(s.ajustar(scope, id, { texto: "deixa com 30 s", versao: 7 })).rejects.toMatchObject({ status: 409, code: "versao_antiga" });
    const daTela = { ...edicao(1), legenda: { ...edicao(1).legenda, estilo: "caixa" as const } };
    const r = await s.ajustar(scope, id, { texto: "deixa com 30 s", edicao: daTela });
    expect(r.edicao).toMatchObject({ duracao_alvo_s: 30, legenda: { estilo: "caixa" } });
    const semIa = await pronto();
    await expect(semIa.s.ajustar(scope, semIa.id, { texto: "oi" })).rejects.toMatchObject({ status: 501 });
  });

  it("fora do contrato: nao_da; ambíguo: pergunta; nos dois a edição volta como estava", async () => {
    const respostas = [{ operacoes: [], nao_da: "Zoom ainda não dá." }, { operacoes: [], pergunta: { texto: "Qual parte do preço?", opcoes: ["0:04", "0:12"] } }];
    const { s, id } = await pronto({ interpretar: async () => respostas.shift()! });
    const a = await s.ajustar(scope, id, { texto: "dá um zoom" });
    expect(a).toMatchObject({ operacoes: [], resumo: [], nao_da: "Zoom ainda não dá.", edicao: { trechos: [{ ini_ms: 0, fim_ms: 1400 }] } });
    const b = await s.ajustar(scope, id, { texto: "corta o preço" });
    expect(b.pergunta).toEqual({ texto: "Qual parte do preço?", opcoes: ["0:04", "0:12"] });
  });

  it("opção tocada da pergunta: o servidor junta pedido, pergunta e escolha antes de mandar à IA", async () => {
    const interpretar = vi.fn(async () => ({ operacoes: [{ tipo: "duracao_alvo" as const, s: 30 }] }));
    const { s, id } = await pronto({ interpretar });
    await s.ajustar(scope, id, { escolha: { pedido: "corta o preço", pergunta: { texto: "Qual parte?", opcoes: ["0:04", "As duas"] }, opcao: "As duas" } });
    const enviado = (interpretar.mock.calls[0] as unknown as [{ pedido: string }])[0].pedido;
    expect(enviado).toContain("corta o preço");
    expect(enviado).toContain("Qual parte?");
    expect(enviado).toContain("[As duas]");
  });

  it("operação que a validação recusa vira frase honesta no resumo", async () => {
    const { s, id } = await pronto({ interpretar: async () => ({ operacoes: [{ tipo: "capa" as const, quadro_ms: 99_000 }] }) });
    const r = await s.ajustar(scope, id, { texto: "capa no fim" });
    expect(r.operacoes).toEqual([]);
    expect(r.resumo).toEqual(["Não mudei: esse momento não está no vídeo."]);
  });

  it("por voz: espera a transcrição da gravação e devolve o texto entendido", async () => {
    const fila = [{ status: "pendente" as const }, { status: "transcrita" as const, texto: "legenda amarela" }];
    const interpretar = vi.fn(async () => ({ operacoes: [{ tipo: "legenda_cor" as const, cor: "#FFD400" }] }));
    const { s, id } = await pronto({ interpretar, gravacao: async () => fila.shift() ?? null });
    const r = await s.ajustar(scope, id, { gravacao_id: "55555555-5555-4555-8555-555555555555" });
    expect(r.pedido_transcrito).toBe("legenda amarela");
    expect(interpretar).toHaveBeenCalledWith(expect.objectContaining({ pedido: "legenda amarela" }));
    const presa = await pronto({ interpretar, gravacao: async () => ({ status: "pendente" }) });
    await expect(presa.s.ajustar(scope, presa.id, { gravacao_id: "55555555-5555-4555-8555-555555555555" })).rejects.toMatchObject({ status: 409, code: "gravacao_pendente" });
  });
});


describe("amostra de 10 s (R14B)", () => {
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("manda uma tarefa de amostra sem capa, não muda o estado e o GET traz o link quando pronta", async () => {
    const m = await pronto();
    expect(m.linhas.get(m.id)!.estado).toBe("renderizado");
    const a = await m.s.amostra(scope, m.id);
    expect(a).toMatchObject({ pendente: true, url: null, atual: true });
    const t = m.enviadas.at(-1)!;
    expect(t.render).toMatchObject({ amostra_ms: 10_000, capa: null, saida_mp4: expect.stringContaining("amostra.mp4?put") });
    // Pedir de novo enquanto o servidor trabalha não manda outra tarefa.
    const antes = m.enviadas.length;
    await m.s.amostra(scope, m.id);
    expect(m.enviadas.length).toBe(antes);
    await m.rodarSegundoPlano();
    expect(m.linhas.get(m.id)!.estado).toBe("renderizado");
    const d = await m.s.detalhe(scope, m.id);
    expect(d.amostra).toMatchObject({ pendente: false, atual: true, url: expect.stringContaining("amostra.mp4?get") });
    expect(d.mp4_url).toContain("final.mp4");
  });

  it("VPS de antes da 14B (sem o recurso no /saude): a amostra não é mandada", async () => {
    const m = await pronto({ recursos: new Set(["zooms"]) });
    const antes = m.enviadas.length;
    await expect(m.s.amostra(scope, m.id)).rejects.toMatchObject({ status: 503, code: "amostra_indisponivel" });
    expect(m.enviadas.length).toBe(antes);
    expect(m.linhas.get(m.id)!.estado).toBe("renderizado");
  });

  it("amostra que falha no servidor fica com o erro e o vídeo segue como estava", async () => {
    let falhar = false;
    const m = await pronto({ render: () => (falhar ? { ok: false, erro: "Não deu para gerar a amostra." } : { ok: true }) });
    falhar = true;
    await m.s.amostra(scope, m.id);
    await m.rodarSegundoPlano();
    const d = await m.s.detalhe(scope, m.id);
    expect(d.amostra).toMatchObject({ url: null, pendente: false, erro: "Não deu para gerar a amostra." });
    expect(d.video.estado).toBe("renderizado");
  });
});

describe("música do vídeo (R22)", () => {
  const estiloImpacto: NonNullable<EdicaoVideo["estilo_edicao"]> = {
    id: "impacto", origem: "viral", por_que: "Segue o ritmo do viral.", ritmo: "rapido", movimento: "forte", legenda_tamanho: "normal",
    legenda_janela_ms: 900, palavra_chave: true,
    gancho: { fonte: "Anton", posicao: "topo", fundo: "caixa", tom: "marca", caixa_alta: true, grifo: "cor" },
  };
  const trilha = vi.fn(async () => ({ url: "https://r2/musica/x.mp3?get", volume_db: 12.5 }));
  async function pronto(op: Parameters<typeof montar>[0] = {}) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], trilha, recursos: new Set(["zooms", "musica"]), ...op });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    await m.rodarSegundoPlano();
    return { ...m, id: video.id };
  }

  it("o detalhe traz clima e energia do estilo de edição e a escolha de trilha (padrão: com a nossa trilha)", async () => {
    const { s, id } = await pronto({ edicao: { ...edicao(1), estilo_edicao: estiloImpacto } });
    expect((await s.detalhe(scope, id)).musica).toEqual({ entrada: { clima: "energetico", energia: "alta" }, sem_trilha: false });
  });

  it("sem estilo de edição, a entrada vem vazia", async () => {
    const { s, id } = await pronto();
    expect((await s.detalhe(scope, id)).musica).toEqual({ entrada: {}, sem_trilha: false });
  });

  it("render com trilha: manda a música (link e volume) a quem declara o recurso; o automático também", async () => {
    const { enviadas, s, id } = await pronto();
    expect(enviadas.filter((t) => t.tipo === "render")[0].render!.musica).toEqual({ url: "https://r2/musica/x.mp3?get", volume_db: 12.5 });
    await s.render(scope, id);
    expect(enviadas.at(-1)!.render!.musica).toEqual({ url: "https://r2/musica/x.mp3?get", volume_db: 12.5 });
    expect(trilha).toHaveBeenCalledWith(expect.objectContaining({ semente: id, energia: expect.any(String) }));
  });

  it("sem_trilha: o render sai sem música, a escolha fica guardada e o detalhe mostra", async () => {
    trilha.mockClear();
    const { enviadas, s, id, linhas, rodarSegundoPlano } = await pronto();
    await rodarSegundoPlano();
    await s.render(scope, id, { sem_trilha: true });
    expect(enviadas.at(-1)!.render!.musica).toBeUndefined();
    expect(linhas.get(id)!.custos).toMatchObject({ musica: { sem_trilha: true } });
    await rodarSegundoPlano();
    expect((await s.detalhe(scope, id)).musica!.sem_trilha).toBe(true);
    // Gerar de novo sem dizer nada mantém a escolha; sem_trilha:false volta à nossa trilha.
    await s.render(scope, id);
    expect(enviadas.at(-1)!.render!.musica).toBeUndefined();
    await rodarSegundoPlano();
    await s.render(scope, id, { sem_trilha: false });
    expect(enviadas.at(-1)!.render!.musica).toMatchObject({ volume_db: 12.5 });
  });

  it("banca 14: a música da edição (desligar e escolher a faixa) vale para o render, inclusive o automático", async () => {
    trilha.mockClear();
    const { enviadas, s, id, rodarSegundoPlano } = await pronto();
    await rodarSegundoPlano();
    const lida = (await s.detalhe(scope, id)) as { edicao: EdicaoVideo };
    // desligada: sem música, e o detalhe mostra "sem trilha"
    const off = await s.salvarEdicao(scope, id, { ...lida.edicao, musica: { ativa: false, faixa: null } });
    await rodarSegundoPlano();
    expect(enviadas.at(-1)!.render!.musica).toBeUndefined();
    expect((await s.detalhe(scope, id)).musica!.sem_trilha).toBe(true);
    // ligada com a faixa escolhida: o servidor recebe o id
    trilha.mockClear();
    const on = await s.salvarEdicao(scope, id, { ...lida.edicao, versao: off.edicao.versao, musica: { ativa: true, faixa: "180403" } });
    await rodarSegundoPlano();
    expect(trilha).toHaveBeenCalledWith(expect.objectContaining({ faixa: "180403" }));
    expect(enviadas.at(-1)!.render!.musica).toMatchObject({ volume_db: 12.5 });
    // faixa de IA ou inexistente não vai: cai na escolha automática
    trilha.mockClear();
    await s.salvarEdicao(scope, id, { ...lida.edicao, versao: on.edicao.versao, musica: { ativa: true, faixa: "576562" } });
    await rodarSegundoPlano();
    expect((trilha.mock.calls.at(-1) as unknown[])[0]).not.toHaveProperty("faixa");
  });

  it("servidor sem o recurso música ou sem trilha disponível: o render sai sem música e sem erro", async () => {
    const velho = await pronto({ recursos: new Set(["zooms"]) });
    expect(velho.enviadas.filter((t) => t.tipo === "render")[0].render!.musica).toBeUndefined();
    const vazio = await pronto({ trilha: async () => null });
    expect(vazio.enviadas.filter((t) => t.tipo === "render")[0].render!.musica).toBeUndefined();
    const quebrou = await pronto({ trilha: async () => { throw new Error("r2"); } });
    expect(quebrou.enviadas.filter((t) => t.tipo === "render")[0].tipo).toBe("render");
  });
});

describe("rosto por quadro medido no VPS (R22)", () => {
  const resumo = { detector: "onnx", quadros_por_segundo: 5, origem: { largura: 1080, altura: 1920 }, amostras: 7, com_rosto: 6 };
  async function enviado(recursos?: RecursosMidia) {
    const m = montar({ partes: () => [{ numero: 1, etag: "a", bytes: 1000 }], quadros: [{ i: 0, ms: 600 }], ...(recursos ? { recursos } : {}) });
    const { video } = await m.s.iniciarEnvio(scope, { ...pedido, bytes: 1000, duracao_s: 1.4 });
    await m.s.pronto(scope, video.id);
    return { m, id: video.id };
  }

  it("VPS que declara 'rosto': a tarefa de áudio pede o rosto com o link do JSON no R2, e o vídeo fica com o registro pendente", async () => {
    const { m, id } = await enviado(new Set(["rosto"]) as RecursosMidia);
    const audio = m.enviadas.find((t) => t.tipo === "audio")!.audio!;
    expect(audio.rosto?.quadros_por_segundo).toBe(5);
    expect(audio.rosto?.saida_json).toBeTruthy();
    expect(m.linhas.get(id)!.custos.rostos_video).toMatchObject({ estado: "pendente" });
  });

  it("VPS antigo (não declara 'rosto'), ou sem /saude: nada de rosto na tarefa nem no vídeo (segue como sempre)", async () => {
    for (const recursos of [new Set(["zooms"]) as RecursosMidia, undefined]) {
      const { m, id } = await enviado(recursos);
      expect(m.enviadas.find((t) => t.tipo === "audio")!.audio!.rosto).toBeUndefined();
      expect(m.linhas.get(id)!.custos.rostos_video).toBeUndefined();
    }
  });

  it("o rosto chega por último, depois de o render automático já ter começado: grava ok com a chave no R2 e não mexe no estado do vídeo", async () => {
    const { m, id } = await enviado(new Set(["rosto"]) as RecursosMidia);
    const fases = m.audioEmFases();
    await fases.primeira();
    await fases.segunda();
    expect(m.linhas.get(id)!.estado).toBe("renderizando");
    await fases.rosto({ rostos: resumo });
    const v = m.linhas.get(id)!;
    expect(v.estado).toBe("renderizando");
    expect(v.custos.rostos_video).toMatchObject({ estado: "ok", chave: `videos/${scope.workspaceId}/${id}/rostos.json`, amostras: 7, com_rosto: 6, origem: { largura: 1080, altura: 1920 } });
  });

  it("o servidor não conseguiu medir (rosto_falhou), ou mandou resumo torto: registro 'falhou' e o vídeo segue", async () => {
    for (const extra of [{ rosto_falhou: true }, { rostos: { ...resumo, com_rosto: 99 } }, {}]) {
      const { m, id } = await enviado(new Set(["rosto"]) as RecursosMidia);
      const fases = m.audioEmFases();
      await fases.primeira();
      await fases.segunda();
      await fases.rosto(extra);
      expect(m.linhas.get(id)!.custos.rostos_video).toMatchObject({ estado: "falhou" });
      expect(m.linhas.get(id)!.estado).toBe("renderizando");
    }
  });

  it("retorno de rosto de outra tarefa, ou repetido, é ignorado (só vale enquanto o registro está pendente)", async () => {
    const { m, id } = await enviado(new Set(["rosto"]) as RecursosMidia);
    const fases = m.audioEmFases();
    await fases.primeira();
    await fases.segunda();
    await fases.rosto({ rostos: resumo });
    await fases.rosto({ rosto_falhou: true });
    expect(m.linhas.get(id)!.custos.rostos_video).toMatchObject({ estado: "ok" });
  });

  it("apagar o vídeo apaga o JSON do rosto no R2", async () => {
    const { m, id } = await enviado(new Set(["rosto"]) as RecursosMidia);
    await m.s.apagar(scope, id);
    expect(m.cliente.apagar).toHaveBeenCalledWith(`videos/${scope.workspaceId}/${id}/rostos.json`);
  });
});
