// Livro de custos pelas rotas de verdade: a conta marcada no corpo da rota (marcarCusto) chega às linhas de IA feitas
// dentro do serviço, no rótulo de tarefa e no que roda depois da resposta. As linhas "sem conta" de 30/09 vieram de
// scripts locais (sem rota); fora do app a linha vira prova, à parte das contas.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comEmailDoDono, contasSemEmail, lerResumoCustos, nomeDaConta, provasNoOrcamento } from "@/lib/client/custos";
import { readFileSync } from "node:fs";
import { definirGravadorDoLivro, linhaDoLivro, livroLigado, provaAtual, type LinhaDoLivro } from "@/lib/llm/livro";
import { itemDaLinha } from "@/lib/llm/custo";
import { comTarefa, registrarLinhaIa } from "@/lib/llm/medidor";

const WORKSPACE = "22222222-2222-4222-8222-222222222222";
const VIDEO = "33333333-3333-4333-8333-333333333333";

vi.mock("@/lib/auth/http", async (original) => ({ ...(await original<typeof import("@/lib/auth/http")>()), requireAppOrigin: vi.fn() }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: vi.fn(async () => ({ userId: "11111111-1111-4111-8111-111111111111", workspaceId: WORKSPACE })) }));
vi.mock("@/lib/workspace/frequency", () => ({ reserveVideoAjusteFrequency: vi.fn(async () => {}), reserveConversaFrequency: vi.fn(async () => {}) }));

const tick = () => new Promise((r) => setTimeout(r, 0));

// O serviço faz o que o de verdade faz: chama a IA depois de um await, com o rótulo de tarefa, e deixa uma chamada
// para depois da resposta (a memória, o reparo de embeddings).
async function servicoComIa(tarefa: string) {
  await tick();
  await comTarefa(tarefa, async () => {
    await tick();
    registrarLinhaIa("[ia] gerar claude-haiku-4-5 entrada=1000 saida=200 900ms");
  });
  setTimeout(() => registrarLinhaIa("[ia] embeddings voyage-4-large tokens=500 50ms"), 0);
}

vi.mock("@/lib/video", async () => ({
  ajustePedidoSchema: (await import("@/lib/video/ajuste")).ajustePedidoSchema,
  ajustarVideo: vi.fn(async () => {
    await servicoComIa("video_ajuste");
    return { operacoes: [], resumo: [] };
  }),
}));
vi.mock("@/lib/entrevista/conversa", () => ({
  conversaLigada: () => true,
  responderConversa: vi.fn(async () => {
    await servicoComIa("memoria");
    return { proxima: { tipo: "encerrar", pergunta: "Obrigado!" }, medidor: 0, material: { historias: [], numeros: [], opinioes: [] } };
  }),
}));

let linhas: LinhaDoLivro[];
beforeEach(() => {
  linhas = [];
  definirGravadorDoLivro(async (l) => { linhas.push(...l); });
  vi.spyOn(console, "info").mockImplementation(() => {});
  // Dentro do app o Next define NEXT_RUNTIME; sem ele a linha seria de prova.
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("VIDEO_ENABLED", "1");
});
afterEach(() => {
  definirGravadorDoLivro(undefined);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const post = (url: string, corpo: unknown) =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify(corpo) });

describe("livro de custos pelas rotas", () => {
  it("ajuste do vídeo: toda linha de IA vai com a conta e a rota, inclusive a que roda depois da resposta", async () => {
    const { POST } = await import("@/app/api/conta/videos/[id]/ajuste/route");
    const res = await POST(post(`http://localhost:3000/api/conta/videos/${VIDEO}/ajuste`, { texto: "corta o começo" }), { params: Promise.resolve({ id: VIDEO }) });
    expect(res.status).toBe(200);
    await tick();
    await tick();
    expect(linhas).toHaveLength(2);
    for (const l of linhas) expect(l).toMatchObject({ workspace_id: WORKSPACE, tarefa: "video_ajuste", extras: { rota: "conta/videos/[id]/ajuste" } });
  });

  it("conversa da entrevista: a conta chega na tarefa rotulada (memória) e no que fica para depois", async () => {
    const { POST } = await import("@/app/api/conta/entrevista/conversa/route");
    const corpo = { entrevista_id: VIDEO, pergunta: { texto: "Qual cliente te marcou?" }, resposta: { texto: "Uma clínica que quase cancelou." } };
    const res = await POST(post("http://localhost:3000/api/conta/entrevista/conversa", corpo));
    expect(res.status).toBe(200);
    await tick();
    await tick();
    expect(linhas.map((l) => [l.workspace_id, l.tarefa])).toEqual([[WORKSPACE, "memoria"], [WORKSPACE, "entrevista"]]);
    expect(linhas.every((l) => l.extras.rota === "conta/entrevista/conversa")).toBe(true);
  });

  it("duas contas ao mesmo tempo não se misturam", async () => {
    const { requireConta } = await import("@/lib/auth/scope");
    const OUTRA = "44444444-4444-4444-8444-444444444444";
    vi.mocked(requireConta).mockResolvedValueOnce({ userId: "11111111-1111-4111-8111-111111111111", workspaceId: OUTRA });
    const { POST } = await import("@/app/api/conta/videos/[id]/ajuste/route");
    const pedir = () => POST(post(`http://localhost:3000/api/conta/videos/${VIDEO}/ajuste`, { texto: "corta" }), { params: Promise.resolve({ id: VIDEO }) });
    await Promise.all([pedir(), pedir()]);
    await tick();
    await tick();
    expect(linhas.filter((l) => l.workspace_id === OUTRA)).toHaveLength(2);
    expect(linhas.filter((l) => l.workspace_id === WORKSPACE)).toHaveLength(2);
  });

  it("o livro grava sempre, menos nos testes e com CUSTOS_IA_DESLIGADO=1", () => {
    expect(livroLigado({})).toBe(true);
    expect(livroLigado({ CUSTOS_IA_DESLIGADO: "1" })).toBe(false);
    expect(livroLigado({ VITEST: "true" })).toBe(false);
  });

  it("fora do app (script local) a linha é prova: sem conta, tarefa prova:<script>, a ação em extras", async () => {
    expect(provaAtual({ NEXT_RUNTIME: "nodejs" }, ["node", "/x/scripts/banca-video.ts"])).toBeNull();
    expect(provaAtual({}, ["node", "/x/scripts/video-teste/banca-video.ts"])).toBe("banca-video");
    expect(provaAtual({}, ["node"])).toBe("script");
    const item = itemDaLinha("[ia] gerar claude-haiku-4-5 entrada=1000 saida=200")!;
    expect(linhaDoLivro(item, { workspaceId: WORKSPACE, rota: "conta/videos/[id]/ajuste", tarefa: "video_ajuste" }, "banca-ajuste")).toMatchObject({
      workspace_id: null, email: null, url: null, tarefa: "prova:banca-ajuste",
      extras: { origem: "prova", acao: "video_ajuste" },
    });
    vi.unstubAllEnvs();
    registrarLinhaIa("[ia] gerar claude-haiku-4-5 entrada=1000 saida=200");
    await tick();
    expect(linhas[0]).toMatchObject({ workspace_id: null, extras: { origem: "prova" } });
    expect(linhas[0].tarefa).toMatch(/^prova:/);
  });
});

describe("/admin/custos por conta", () => {
  it("põe o e-mail do dono nas linhas que só têm o workspace; sem conta ganha um nome que explica", () => {
    const r = lerResumoCustos({
      por_conta: [
        { chave: WORKSPACE, workspace_id: WORKSPACE, email: null, url: null, total: "1.5" },
        { chave: "ana@x.com", workspace_id: null, email: "ana@x.com", url: "x.com", total: 1 },
        { chave: "sem conta", workspace_id: null, email: null, url: null, total: 2 },
      ],
      por_conta_dia: [{ chave: WORKSPACE, dia: "2026-10-01", workspace_id: WORKSPACE, email: null, url: null, total: 1.5 }],
    }, 14);
    expect(contasSemEmail(r)).toEqual([WORKSPACE]);
    const com = comEmailDoDono(r, new Map([[WORKSPACE, "bruno@x.com"]]));
    expect(com.por_conta.map(nomeDaConta)).toEqual(["bruno@x.com", "ana@x.com", "Sem conta (site sem login)"]);
    expect(com.por_conta_dia[0].email).toBe("bruno@x.com");
    expect(nomeDaConta(comEmailDoDono(r, new Map()).por_conta[0])).toBe(WORKSPACE.slice(0, 8));
  });
});

describe("provas no /admin/custos", () => {
  it("lê o bloco das provas do mês e avisa a partir de 75% do orçamento", () => {
    const r = lerResumoCustos({ provas_mes: { total: "121.5", chamadas: 900, por_tarefa: [{ tarefa: "prova:banca-video", total: 100, chamadas: 500 }] } }, 14);
    expect(r.provas_mes).toEqual({ total: 121.5, chamadas: 900, por_tarefa: [{ tarefa: "prova:banca-video", total: 100, chamadas: 500 }] });
    expect(lerResumoCustos({}, 14).provas_mes).toEqual({ total: 0, chamadas: 0, por_tarefa: [] });
    expect(provasNoOrcamento(121.5, 160)).toEqual({ parte: 121.5 / 160, aviso: true });
    expect(provasNoOrcamento(119, 160).aviso).toBe(false);
    expect(provasNoOrcamento(10, 0).aviso).toBe(false);
  });

  it("migração: as linhas de 30/09 sem rota viram prova (nada apagado) e o resumo tira as provas das contas", () => {
    const sql = readFileSync("supabase/migrations/202610010072_rodada7_custos_provas.sql", "utf8");
    expect(sql).toMatch(/update public\.custos_ia\s+set extras = extras \|\| '\{"origem":"prova"\}'::jsonb\s+where workspace_id is null and extras->>'rota' is null and criado_em < '2026-10-01'/);
    expect(sql).not.toMatch(/\bdelete\b/i);
    expect(sql).toMatch(/coalesce\(c\.extras->>'origem', ''\) <> 'prova'/);
    expect(sql).toMatch(/'provas_mes'/);
    expect(sql).toMatch(/grant execute on function public\.resumo_custos_ia\(integer\) to service_role/);
  });
});
