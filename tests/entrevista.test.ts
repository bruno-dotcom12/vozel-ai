import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  const conta = criarContaFalsa();
  // Um LLM só: o sistema diz se é a entrevista (perguntas) ou o extrator da memória (itens).
  const perguntasDoModelo = {
    valor: [
      { texto: "Qual cliente novo chegou nesta semana e como ele achou vocês?", motivo: "Cliente novo é prova fresca." },
      { texto: "O que você ouviu de objeção na última reunião de venda?", motivo: "Objeção respondida poupa venda." },
      { texto: "Que decisão de preço você tomou e por quê?", motivo: "Mostra como você pensa." },
      { texto: "Conte um bastidor da operação que ninguém vê.", motivo: "Bastidor aproxima." },
    ] as { texto: string; motivo: string }[],
  };
  const llm = {
    nome: "falso",
    gerar: vi.fn(async (sistema: string, prompt: string) => {
      if (sistema.includes("entrevista um founder")) return JSON.stringify({ perguntas: perguntasDoModelo.valor });
      const texto = (prompt.split('"""')[1] ?? "").split("Resposta do founder:").at(-1) ?? "";
      const frases = texto.split(/[.\n]/).map((f) => f.trim()).filter((f) => f.length > 5);
      return JSON.stringify({ itens: frases.map((f) => ({ tipo: "opiniao", perfil: "founder", texto: f, texto_original: f })), estilo: null });
    }),
  };
  return { ...conta, llm, llmLigado: { valor: true }, perguntasDoModelo };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage })) }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => (db.llmLigado.valor ? db.llm : null),
}));

import { GET, POST } from "@/app/api/conta/entrevista/route";
import { POST as maisPerguntas } from "@/app/api/conta/entrevista/mais/route";
import {
  gerarPerguntas,
  lerPerguntas,
  PERGUNTAS_BASE,
  perguntaParecida,
  perguntasBase,
  promptEntrevista,
  segundaDaSemana,
  type ContextoEntrevista,
} from "@/lib/entrevista";
import type { ItemMemoria } from "@/lib/memoria";
import { ENV_CONTA } from "./helpers/conta-falsa";

const ORIGEM = "https://example.test";
const post = (corpo: unknown) =>
  new Request(`${ORIGEM}/api/conta/entrevista`, { method: "POST", headers: { origin: ORIGEM, "content-type": "application/json" }, body: JSON.stringify(corpo) });

function item(texto: string, tipo: ItemMemoria["tipo"], criado_em = "2026-09-20T12:00:00.000Z"): ItemMemoria {
  return { id: crypto.randomUUID(), perfil: "founder", tipo, texto, texto_original: texto, fonte: "fala", fonte_id: null, usado_em_posts: 0, ultimo_uso: null, ativo: true, criado_em, atualizado_em: criado_em };
}
const contexto = (extra: Partial<ContextoEntrevista> = {}): ContextoEntrevista => ({ itens: [], perfis: [], contexto: null, anteriores: [], ultimaEm: null, hoje: "2026-09-28", ...extra });

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.llmLigado.valor = true;
  db.llm.gerar.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("semana da entrevista", () => {
  it("é a segunda-feira no horário de Brasília", () => {
    expect(segundaDaSemana(new Date("2026-09-28T12:00:00Z"))).toBe("2026-09-28");
    expect(segundaDaSemana(new Date("2026-10-01T15:00:00Z"))).toBe("2026-09-28");
    // Domingo 23h em Brasília já é segunda em UTC: continua na semana anterior.
    expect(segundaDaSemana(new Date("2026-10-05T02:00:00Z"))).toBe("2026-09-28");
    expect(segundaDaSemana(new Date("2026-10-05T03:30:00Z"))).toBe("2026-10-05");
    expect(segundaDaSemana(new Date("2027-01-01T12:00:00Z"))).toBe("2026-12-28");
  });
});

describe("geração das perguntas", () => {
  it("sem LLM e sem memória: perguntas-base de founder early-stage", async () => {
    const perguntas = await gerarPerguntas(contexto(), null);
    expect(perguntas).toHaveLength(4);
    expect(perguntas.every((p) => p.id.startsWith("base-") && p.texto && p.motivo)).toBe(true);
  });

  it("com LLM: manda o que falta na memória, o que chegou desde a última semana e as perguntas anteriores", async () => {
    const itens = [item("Cliente de padaria renovou por 2 anos", "cliente", "2026-09-25T10:00:00.000Z"), item("Odeio jargão de marketing", "opiniao")];
    const c = contexto({ itens, anteriores: ["Qual foi o maior erro que você cometeu?"], ultimaEm: "2026-09-21T09:00:00.000Z" });
    const prompt = promptEntrevista(c);
    expect(prompt).toContain("clientes: 1");
    expect(prompt).toContain("histórias: 0");
    expect(prompt).toMatch(/DESDE A ÚLTIMA ENTREVISTA:\n- \[cliente, founder\] Cliente de padaria/);
    expect(prompt).toMatch(/JÁ SABEMOS:\n- \[opiniao, founder\] Odeio jargão/);
    expect(prompt).toContain("- Qual foi o maior erro que você cometeu?");

    const perguntas = await gerarPerguntas(c, db.llm);
    expect(perguntas.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(perguntas[0]).toEqual({ id: "p1", texto: "Qual cliente novo chegou nesta semana e como ele achou vocês?", motivo: "Cliente novo é prova fresca." });
    expect(db.llm.gerar).toHaveBeenCalledWith(expect.stringContaining("Não repita"), prompt);
  });

  it("não repete pergunta de semanas anteriores; faltando, completa com base que ainda não saiu", () => {
    const anteriores = ["Qual cliente novo chegou nesta semana, e como ele achou vocês?", PERGUNTAS_BASE[0].texto];
    const lidas = lerPerguntas({ perguntas: [
      { texto: "Qual cliente novo chegou nesta semana e como ele achou vocês?", motivo: "x" },
      { texto: "O que você ouviu de objeção na última reunião?", motivo: "y" },
      { texto: "curta" },
      { texto: "O que você ouviu de objeção na última reunião?", motivo: "repetida no mesmo lote" },
    ] }, anteriores);
    expect(lidas.map((p) => p.texto)).toEqual([
      "O que você ouviu de objeção na última reunião?",
      PERGUNTAS_BASE[1].texto,
      PERGUNTAS_BASE[2].texto,
    ]);
    expect(lidas.some((p) => anteriores.some((a) => perguntaParecida(a, p.texto)))).toBe(false);
  });

  it("perguntas-base giram: a semana seguinte não repete a anterior", () => {
    const semana1 = perguntasBase([]);
    const semana2 = perguntasBase(semana1.map((p) => p.texto));
    expect(semana2.some((p) => semana1.some((q) => q.id === p.id))).toBe(false);
    // Todas já feitas: recomeça pelas feitas há mais tempo.
    const todas = [...PERGUNTAS_BASE].reverse().map((p) => p.texto);
    expect(perguntasBase(todas, 1)[0].id).toBe(PERGUNTAS_BASE[0].id);
  });

  it("resposta ilegível do modelo cai para as perguntas-base", async () => {
    const quebrado = { nome: "x", gerar: vi.fn(async () => "não é json") };
    const perguntas = await gerarPerguntas(contexto(), quebrado);
    expect(perguntas.length).toBeGreaterThanOrEqual(3);
    expect(perguntas[0].id).toMatch(/^base-/);
  });
});

describe("/api/conta/entrevista", () => {
  it("flag desligada: 503; sem sessão: 401", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    expect((await GET()).status).toBe(503);
    expect((await POST(post({}))).status).toBe(503);
    vi.stubEnv("CONTA_ENABLED", "1");
    db.estado.user = null;
    expect((await GET()).status).toBe(401);
    expect(db.rpcService).not.toHaveBeenCalled();
  });

  it("GET gera a entrevista da semana uma vez; a segunda visita não chama o LLM", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const { entrevista } = await res.json();
    expect(entrevista).toMatchObject({ status: "aberta", respostas: {}, semana: segundaDaSemana() });
    expect(entrevista.perguntas).toHaveLength(4);
    expect(db.llm.gerar).toHaveBeenCalledTimes(1);
    expect(db.rpcService).toHaveBeenCalledWith("reserve_workspace_frequency", expect.objectContaining({ p_action: "entrevista" }));

    const de_novo = await (await GET()).json();
    expect(de_novo.entrevista.id).toBe(entrevista.id);
    expect(db.llm.gerar).toHaveBeenCalledTimes(1);
  });

  it("sem LLM: perguntas-base, sem limite de frequência", async () => {
    db.llmLigado.valor = false;
    const { entrevista } = await (await GET()).json();
    expect(entrevista.perguntas[0].id).toMatch(/^base-/);
    expect(db.rpcService.mock.calls.map((c) => c[0])).toEqual(["criar_conta_entrevista"]);
  });

  it("não repete as perguntas da semana passada", async () => {
    db.estado.tabelas.conta_entrevistas.set("antiga", {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000900", workspace_id: db.WORKSPACE, semana: "2020-01-06", status: "respondida", respostas: {}, criado_em: "2020-01-06T12:00:00.000Z",
      perguntas: [{ id: "p1", texto: "Qual cliente novo chegou nesta semana e como ele achou vocês?", motivo: "" }],
    });
    const { entrevista } = await (await GET()).json();
    const textos = entrevista.perguntas.map((p: { texto: string }) => p.texto);
    expect(textos).not.toContain("Qual cliente novo chegou nesta semana e como ele achou vocês?");
    expect(db.llm.gerar.mock.calls[0][1]).toContain("PERGUNTAS ANTERIORES (não repetir):\n- Qual cliente novo chegou");
  });

  it("respostas por texto e por gravação; com todas, fica respondida e o texto vai para a memória", async () => {
    const { entrevista } = await (await GET()).json();
    const [p1, p2, p3, p4] = entrevista.perguntas.map((p: { id: string }) => p.id);
    const base = { entrevista_id: entrevista.id };

    const r1 = await POST(post({ ...base, pergunta_id: p1, texto: "Chegou uma clínica de Campinas. Achou a gente no LinkedIn." }));
    expect(r1.status).toBe(200);
    expect((await r1.json()).entrevista).toMatchObject({ status: "aberta", respostas: { [p1]: { tipo: "texto" } } });
    await vi.waitFor(() => expect(db.rpcService).toHaveBeenCalledWith("inserir_memoria_itens", expect.objectContaining({ p_fonte: "entrevista" })));
    const extrator = db.llm.gerar.mock.calls.find((c) => !c[0].includes("entrevista um founder"))!;
    expect(extrator[1]).toContain("Pergunta: Qual cliente novo chegou nesta semana");

    // Gravação ainda não transcrita não vale como resposta.
    const gid = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
    db.estado.tabelas.gravacoes.set(gid, { id: gid, workspace_id: db.WORKSPACE, status: "pendente" });
    const pendente = await POST(post({ ...base, pergunta_id: p2, gravacao_id: gid }));
    expect(pendente.status).toBe(409);
    db.estado.tabelas.gravacoes.get(gid)!.status = "transcrita";
    expect((await POST(post({ ...base, pergunta_id: p2, gravacao_id: gid }))).status).toBe(200);

    await POST(post({ ...base, pergunta_id: p3, texto: "Subimos o preço e ninguém saiu." }));
    const fim = await (await POST(post({ ...base, pergunta_id: p4, texto: "A operação roda com duas pessoas." }))).json();
    expect(fim.entrevista.status).toBe("respondida");
    expect(Object.keys(fim.entrevista.respostas).sort()).toEqual([p1, p2, p3, p4].sort());
  });

  it("recusa corpo inválido, pergunta que não existe e origem de fora", async () => {
    const { entrevista } = await (await GET()).json();
    expect((await POST(post({ entrevista_id: entrevista.id, pergunta_id: "p1" }))).status).toBe(400);
    expect((await POST(post({ entrevista_id: entrevista.id, pergunta_id: "p1", texto: "oi" }))).status).toBe(400);
    expect((await POST(post({ entrevista_id: entrevista.id, pergunta_id: "p1", texto: "Uma resposta", gravacao_id: entrevista.id }))).status).toBe(400);
    expect((await POST(post({ entrevista_id: entrevista.id, pergunta_id: "p9", texto: "Uma resposta" }))).status).toBe(404);
    const fora = new Request(`${ORIGEM}/api/conta/entrevista`, { method: "POST", headers: { origin: "https://evil.test", "content-type": "application/json" }, body: "{}" });
    expect((await POST(fora)).status).toBe(403);
  });
});

describe("POST /api/conta/entrevista/mais", () => {
  const pedir = (corpo: unknown) =>
    maisPerguntas(new Request(`${ORIGEM}/api/conta/entrevista/mais`, { method: "POST", headers: { origin: ORIGEM, "content-type": "application/json" }, body: JSON.stringify(corpo) }));

  it("acrescenta 3 perguntas novas, sem repetir, reabre a entrevista e para no 3º pedido do dia", async () => {
    const { entrevista } = await (await GET()).json();
    for (const p of entrevista.perguntas) await POST(post({ entrevista_id: entrevista.id, pergunta_id: p.id, texto: "Uma resposta com conteúdo." }));
    db.perguntasDoModelo.valor = [
      { texto: "Que evento você foi nesta semana e o que aprendeu lá?", motivo: "Evento rende bastidor." },
      { texto: "Qual cliente te surpreendeu nos últimos dias, e por quê?", motivo: "Surpresa vira história." },
      { texto: "O que você mudaria no seu mercado se pudesse?", motivo: "Opinião forte engaja." },
      { texto: "Qual cliente novo chegou nesta semana e como ele achou vocês?", motivo: "repetida" },
    ];
    const r = await pedir({ entrevista_id: entrevista.id });
    expect(r.status).toBe(200);
    const mais = (await r.json()).entrevista;
    expect(mais.status).toBe("aberta");
    expect(mais.perguntas).toHaveLength(entrevista.perguntas.length + 3);
    const novas = mais.perguntas.slice(entrevista.perguntas.length);
    expect(novas.map((p: { id: string }) => p.id)).toEqual([1, 2, 3].map((k) => `p${entrevista.perguntas.length + k}`));
    expect(novas.map((p: { texto: string }) => p.texto)).not.toContain("Qual cliente novo chegou nesta semana e como ele achou vocês?");
    expect(new Set(mais.perguntas.map((p: { id: string }) => p.id)).size).toBe(mais.perguntas.length);

    db.perguntasDoModelo.valor = [];
    expect((await pedir({ entrevista_id: entrevista.id })).status).toBe(200);
    expect((await pedir({ entrevista_id: entrevista.id })).status).toBe(200);
    const chamadas = db.llm.gerar.mock.calls.length;
    const limite = await pedir({ entrevista_id: entrevista.id });
    expect(limite.status).toBe(429);
    expect(await limite.json()).toMatchObject({ codigo: "limite_perguntas" });
    // O limite é conferido antes de pagar o LLM.
    expect(db.llm.gerar.mock.calls.length).toBe(chamadas);
  });

  it("entrevista de outro workspace ou id inválido: 404; corpo errado: 400", async () => {
    expect((await pedir({ entrevista_id: "aaaaaaaa-aaaa-4aaa-8aaa-999999999999" })).status).toBe(404);
    expect((await pedir({ entrevista_id: "x" })).status).toBe(400);
    expect((await pedir({})).status).toBe(400);
  });
});
