// Serviço de gravações com repositório de mentira: prazo e segunda tentativa do upload, transcrição em paralelo
// com o upload, e a checagem de qualidade da transcrição.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGravacoesService, criarEtapas, prazoDoUpload, type Gravacao, type GravacoesRepository } from "@/lib/gravacoes";
import { problemaDaTranscricao } from "@/lib/transcricao";

const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const webm = () => { const b = new Uint8Array(2048); b.set([0x1a, 0x45, 0xdf, 0xa3]); return b; };
const entrada = { audio: webm(), mimeDeclarado: "audio/webm", duracao_s: 10, fonte: "fala" as const, alimentar_memoria: false };

function repositorio(subir: GravacoesRepository["subir"]) {
  const linhas = new Map<string, Gravacao>();
  const repo: GravacoesRepository = {
    subir: vi.fn(subir),
    criar: vi.fn(async (_s, g) => {
      const l: Gravacao = { ...g, transcricao: null, modelo: null, status: "pendente", erro: null, criado_em: new Date().toISOString() };
      linhas.set(g.id, l);
      return l;
    }),
    atualizar: vi.fn(async (_s, id, c) => {
      const l = linhas.get(id);
      if (!l) return null;
      Object.assign(l, c);
      return l;
    }),
    buscar: vi.fn(async (_s, id) => linhas.get(id) ?? null),
    listar: vi.fn(async () => [...linhas.values()]),
    caminho: vi.fn(async () => null),
    linkAssinado: vi.fn(async () => ""),
  };
  return { repo, linhas };
}

function dependencias(extra: Partial<Parameters<typeof createGravacoesService>[1]> = {}) {
  const tarefas: Promise<unknown>[] = [];
  return {
    tarefas,
    deps: {
      transcrever: vi.fn(async () => ({ texto: "A gente vendeu para a primeira padaria em março, depois de três meses tentando.", provedor: "openai" as const, modelo: "gpt-transcribe", segundos: 10 })),
      transcricaoDisponivel: () => true,
      vocabulario: vi.fn(async () => ({ termos: ["Recallo"], empresa: "Recallo" })),
      alimentar: vi.fn(async () => {}),
      extracaoDisponivel: () => true,
      responderEntrevista: vi.fn(async () => {}),
      segundoPlano: (_n: string, t: () => Promise<unknown>) => { tarefas.push(t()); },
      ...extra,
    },
  };
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("upload do áudio", () => {
  it("primeira tentativa travada: corta no prazo e tenta de novo, sem prazo", async () => {
    let sinalDaPrimeira: AbortSignal | undefined;
    const { repo, linhas } = repositorio(async (_s, _c, _a, _m, sinal) => {
      if (!sinalDaPrimeira) {
        sinalDaPrimeira = sinal;
        await new Promise((_r, rej) => sinal!.addEventListener("abort", () => rej(new Error("abortado"))));
      }
    });
    const { deps, tarefas } = dependencias({ prazoUpload: () => 20 });
    const service = createGravacoesService(repo, deps);
    const r = await service.registrar(scope, entrada);
    expect(r.status).toBe("pendente");
    expect(repo.subir).toHaveBeenCalledTimes(2);
    expect(sinalDaPrimeira?.aborted).toBe(true);
    expect(vi.mocked(repo.subir).mock.calls[1][4]).toBeUndefined();
    await Promise.all(tarefas);
    expect(linhas.get(r.id)?.status).toBe("transcrita");
    expect(console.info).toHaveBeenCalledWith(expect.stringMatching(/^\[gravacao\] etapas .*upload_tentativas=2 status=transcrita$/));
  });

  it("falha nas duas tentativas: recusa sem registrar, e o log diz o motivo", async () => {
    const { repo } = repositorio(async () => { throw Object.assign(new Error("x"), { status: 503, code: "dependency_unavailable" }); });
    const { deps } = dependencias();
    const service = createGravacoesService(repo, deps);
    await expect(service.registrar(scope, entrada)).rejects.toThrow();
    expect(repo.subir).toHaveBeenCalledTimes(2);
    expect(repo.criar).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledWith(expect.stringMatching(/^\[gravacao\] etapas .*upload=\d+ms.*status=recusada:erro$/));
  });

  it("a transcrição começa junto com o upload, não depois dele", async () => {
    let terminarUpload!: () => void;
    const { repo } = repositorio(() => new Promise<void>((r) => { terminarUpload = r; }));
    const { deps } = dependencias();
    const service = createGravacoesService(repo, deps);
    const registro = service.registrar(scope, entrada);
    await vi.waitFor(() => expect(deps.transcrever).toHaveBeenCalled());
    expect(repo.criar).not.toHaveBeenCalled();
    terminarUpload();
    await registro;
  });

  it("prazo da primeira tentativa cresce com o tamanho, até 45 s", () => {
    expect(prazoDoUpload(0)).toBe(15_000);
    expect(prazoDoUpload(450_000)).toBe(24_000);
    expect(prazoDoUpload(4 * 1024 * 1024)).toBe(45_000);
  });
});

describe("gravação parada", () => {
  it("pendente há mais de 10 minutos aparece como erro 'interrompida'", async () => {
    const { repo, linhas } = repositorio(async () => {});
    let agora = Date.parse("2026-09-28T12:00:00.000Z");
    const { deps } = dependencias({ segundoPlano: () => {}, agora: () => agora });
    const service = createGravacoesService(repo, deps);
    const { id } = await service.registrar(scope, entrada);
    linhas.get(id)!.criado_em = "2026-09-28T12:00:00.000Z";
    expect((await service.situacao(scope, id)).status).toBe("pendente");
    agora += 11 * 60_000;
    expect(await service.situacao(scope, id)).toMatchObject({ status: "erro", erro: "interrompida", transcricao: null });
  });
});

describe("criarEtapas", () => {
  it("soma etapas repetidas, ordena e escreve uma linha só", async () => {
    let t = 0;
    const etapas = criarEtapas(() => t);
    await etapas.medir("transcricao", async () => { t += 30; });
    await etapas.medir("corpo", async () => { t += 5; });
    await etapas.medir("corpo", async () => { t += 5; });
    etapas.extra("kb", 428);
    etapas.registrar("transcrita");
    etapas.registrar("de novo");
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(console.info).toHaveBeenCalledWith("[gravacao] etapas corpo=10ms transcricao=30ms total=40ms kb=428 status=transcrita");
  });
});

describe("problemaDaTranscricao", () => {
  const fala = "A gente começou vendendo para padarias do bairro e percebeu que o problema era o estoque, não o preço.";
  it("fala normal passa", () => {
    expect(problemaDaTranscricao(fala, 8)).toBeNull();
    expect(problemaDaTranscricao(fala, null)).toBeNull();
    expect(problemaDaTranscricao("Sim.", 2)).toBeNull();
  });
  it("vazia, pouca fala para a duração e fala demais", () => {
    expect(problemaDaTranscricao("  ... ", 10)).toBe("vazia");
    expect(problemaDaTranscricao("Então a gente começou.", 69)).toBe("pouca_fala");
    expect(problemaDaTranscricao(Array(100).fill("palavra").map((p, i) => `${p}${i}`).join(" "), 10)).toBe("fala_demais");
  });
  it("repetição em laço e frases de legenda inventadas", () => {
    expect(problemaDaTranscricao("não não não não não não não não não", 5)).toBe("repetitiva");
    expect(problemaDaTranscricao("Eu acho que sim. Eu acho que sim. Eu acho que sim. Eu acho que sim.", 8)).toBe("repetitiva");
    expect(problemaDaTranscricao("Obrigado por assistir!", 30)).toBe("alucinacao");
    expect(problemaDaTranscricao("Legendas pela comunidade Amara.org", 12)).toBe("alucinacao");
    expect(problemaDaTranscricao(`${fala} Até a próxima.`, 9)).toBeNull();
  });
});
