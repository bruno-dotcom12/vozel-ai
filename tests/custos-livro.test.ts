import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lerResumoCustos, nomeDaConta } from "@/lib/client/custos";
import { custoDoLog, itemDaLinha, modeloNormal, PRECOS_TEXTO } from "@/lib/llm/custo";
import { PRECOS_GEMINI } from "@/lib/llm/gemini-video";
import { categoriaDaRota, definirGravadorDoLivro, type LinhaDoLivro } from "@/lib/llm/livro";
import { comContaDoCusto, comTarefa, marcarCusto, medirCusto, registrarLinhaIa } from "@/lib/llm/medidor";

// Dentro do app o Next define NEXT_RUNTIME; sem ele a linha vira prova (tests/custos-rotas.test.ts).
beforeEach(() => vi.stubEnv("NEXT_RUNTIME", "nodejs"));
afterEach(() => {
  definirGravadorDoLivro(undefined);
  vi.unstubAllEnvs();
});

function gravando() {
  const linhas: LinhaDoLivro[] = [];
  definirGravadorDoLivro(async (l) => { linhas.push(...l); });
  return linhas;
}
const esperar = () => new Promise((r) => setTimeout(r, 0));

describe("preço por ID exato", () => {
  it("tira o sufixo de data e o prefixo do provedor", () => {
    expect(modeloNormal("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5");
    expect(modeloNormal("claude:claude-sonnet-5-5")).toBe("claude-sonnet-5-5");
    expect(modeloNormal("models/gemini-3.8-flash")).toBe("gemini-3.8-flash");
  });

  it("Sonnet 5.5, Sonnet 5 e Haiku 4.5 pelos preços da tabela; modelo fora dela vai para desconhecidos", () => {
    expect(itemDaLinha("[ia] gerar claude-sonnet-5-5 entrada=1000000 saida=100000 900ms")).toMatchObject({ modelo: "claude-sonnet-5-5", dolares: 3, desconhecido: false, extras: { ms: 900 } });
    expect(itemDaLinha("[ia] anexos claude-haiku-4-5-20251001 entrada=1000000 saida=0")!.dolares).toBeCloseTo(1, 6);
    const r = custoDoLog("[ia] gerar claude-sonnet-9 entrada=10 saida=10\n[ia] gerar gemini-flash-latest entrada=10 saida=10");
    expect(r.desconhecidos).toEqual(["claude-sonnet-9", "gemini-flash-latest"]);
    // "sonnet-5" não pode pegar o preço de outro modelo por semelhança de nome.
    expect(itemDaLinha("[ia] gerar claude-sonnet-5-9 entrada=1 saida=1")!.desconhecido).toBe(true);
  });

  it("rosto já vem com o custo; imagem, transcrição e embeddings por ID", () => {
    expect(itemDaLinha("[ia] rosto gpt-image-2 medium 1024x1536 entrada_img=900 saida=4000 usd=0.1234 21000ms")).toMatchObject({ tipo: "rosto", dolares: 0.1234, extras: { ms: 21000 } });
    expect(itemDaLinha("[imagem] openai gpt-image-2 medium entrada=300 saida=1000 21000ms 480KB")!.dolares).toBeCloseTo((300 * 5 + 1000 * 40) / 1e6, 8);
    expect(itemDaLinha("[ia] transcricao scribe_v2 segundos=60 900ms")).toMatchObject({ dolares: 0.0045, desconhecido: false });
    expect(itemDaLinha("[ia] embeddings voyage-4-large tokens=1000000 50ms")!.dolares).toBeCloseTo(0.12, 6);
    expect(itemDaLinha("[ia] gerar claude-sonnet-5 falhou APIConnectionError 900ms")).toBeNull();
  });

  it("todo preço do Gemini em gemini-video.ts bate com o ID exato daqui", () => {
    const ids = Object.keys(PRECOS_TEXTO).filter((id) => id.startsWith("gemini-"));
    for (const id of ids) {
      const p = PRECOS_GEMINI.find((x) => x.re.test(id));
      expect(p, id).toBeTruthy();
      expect({ entrada: p!.entrada, saida: p!.saida }, id).toEqual(PRECOS_TEXTO[id]);
    }
  });
});

describe("livro de custos", () => {
  it("grava com a conta e a rota da requisição; a ação sai da rota", async () => {
    const linhas = gravando();
    await (async () => {
      marcarCusto({ workspaceId: "w1", rota: "conta/posts/ajustar" });
      await esperar();
      registrarLinhaIa("[ia] gerar claude-sonnet-5-5 entrada=1000 saida=200 1200ms");
    })();
    await esperar();
    expect(linhas).toEqual([expect.objectContaining({
      workspace_id: "w1", tarefa: "ajuste", modelo: "claude-sonnet-5-5", entrada: 1000, saida: 200,
      extras: expect.objectContaining({ tipo: "gerar", rota: "conta/posts/ajustar", ms: 1200 }),
    })]);
    expect(linhas[0].usd).toBeCloseTo((1000 * 2 + 200 * 10) / 1e6, 8);
  });

  it("pesquisa dentro da pauta conta como pauta; sem rota, o tipo decide; rótulo vence os dois", async () => {
    const linhas = gravando();
    await comContaDoCusto({ rota: "analyze", email: "Ana@Exemplo.com", url: "exemplo.com.br" }, async () => {
      registrarLinhaIa("[ia] pesquisar claude-sonnet-5 entrada=10 saida=10 buscas=3");
      await comTarefa("memoria", async () => registrarLinhaIa("[ia] gerar claude-haiku-4-5 entrada=10 saida=10"));
    });
    registrarLinhaIa("[ia] pesquisar claude-sonnet-5 entrada=10 saida=10");
    await esperar();
    expect(linhas.map((l) => l.tarefa)).toEqual(["pauta", "memoria", "pesquisa"]);
    expect(linhas[0]).toMatchObject({ workspace_id: null, email: "ana@exemplo.com", url: "exemplo.com.br", extras: expect.objectContaining({ buscas: 3 }) });
  });

  it("duas requisições ao mesmo tempo não misturam a conta", async () => {
    const linhas = gravando();
    const req = async (w: string, atraso: number) => {
      marcarCusto({ workspaceId: w, rota: "conta/entrevista/conversa" });
      await new Promise((r) => setTimeout(r, atraso));
      registrarLinhaIa(`[ia] gerar claude-haiku-4-5 entrada=${w === "a" ? 1 : 2} saida=0`);
    };
    await Promise.all([req("a", 5), req("b", 1)]);
    await esperar();
    expect(linhas.map((l) => [l.workspace_id, l.entrada]).sort()).toEqual([["a", 1], ["b", 2]]);
  });

  it("modelo sem preço fica marcado; a medição da execução continua somando", async () => {
    const linhas = gravando();
    const { dolares } = await medirCusto(async () => registrarLinhaIa("[ia] gerar modelo-novo entrada=1000000 saida=0"));
    await esperar();
    expect(linhas[0].extras.desconhecido).toBe(true);
    expect(dolares).toBeCloseTo(2, 4);
  });

  it("falha ao gravar só vai para o log", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    definirGravadorDoLivro(async () => { throw new Error("rpc"); });
    registrarLinhaIa("[ia] gerar claude-haiku-4-5 entrada=1 saida=1");
    await esperar();
    expect(erro).toHaveBeenCalledWith(expect.stringContaining("[custos] não gravou"));
    erro.mockRestore();
  });

  it("categorias das rotas", () => {
    expect(categoriaDaRota("analyze")).toBe("pauta");
    expect(categoriaDaRota("cron/pauta-domingo")).toBe("pauta");
    expect(categoriaDaRota("conta/cenas/ajustar")).toBe("ajuste");
    expect(categoriaDaRota("conta/videos/[id]/pronto")).toBe("video");
    expect(categoriaDaRota("render/pronto")).toBe("video");
    expect(categoriaDaRota("conta/rosto/gerar")).toBe("fotos");
    expect(categoriaDaRota("cron/radar")).toBe("radar");
    expect(categoriaDaRota("conta/sinais")).toBe("conta/sinais");
  });
});

describe("resumo do admin", () => {
  it("números do Postgres (numeric) viram número; nome da conta pelo e-mail, site ou id", () => {
    const r = lerResumoCustos({ por_dia: [{ dia: "2026-09-30", total: "1.2345", pauta: "0.5", chamadas: 10, contas: 2 }], por_conta: [{ chave: "w", workspace_id: "12345678-aaaa", total: "1", pauta: null, chamadas: 3, maior_dia: "1", dias: 1 }] }, 14);
    expect(r.por_dia[0]).toEqual({ dia: "2026-09-30", total: 1.2345, pauta: 0.5, chamadas: 10, contas: 2 });
    expect(nomeDaConta(r.por_conta[0])).toBe("12345678");
    expect(r.desconhecidos).toEqual([]);
  });
});

describe("versão da busca na web", () => {
  it("a básica em todos os modelos; a nova só forçada (esvaziou a pesquisa no Sonnet 5.5)", async () => {
    const { versaoDaBusca } = await import("@/lib/llm");
    expect(versaoDaBusca("claude-sonnet-5-5", {})).toBe("web_search_20250305");
    expect(versaoDaBusca("claude-sonnet-5", {})).toBe("web_search_20250305");
    expect(versaoDaBusca("claude-sonnet-5-5", { ANTHROPIC_BUSCA_WEB: "20260209" })).toBe("web_search_20260209");
  });
});

describe("resposta da pesquisa", () => {
  it("lê o JSON depois das buscas; sem texto, o que ficou no bloco de raciocínio; sem JSON, o texto todo", async () => {
    const { textoDaPesquisa, temJsonDaPesquisa } = await import("@/lib/llm");
    const json = '{"concorrentes": [], "em_alta": []}';
    expect(textoDaPesquisa([{ type: "text", text: "Vou buscar." }, { type: "web_search_tool_result" }, { type: "text", text: json }])).toBe(json);
    expect(textoDaPesquisa([{ type: "web_search_tool_result" }, { type: "thinking", thinking: `pensando ${json}` }])).toContain('"concorrentes"');
    expect(textoDaPesquisa([{ type: "text", text: "Results are strings in a list?" }])).toBe("Results are strings in a list?");
    expect(temJsonDaPesquisa("sem nada")).toBe(false);
    expect(temJsonDaPesquisa(json)).toBe(true);
  });
});

describe("aviso do mês no admin", () => {
  it("soma o mês por conta e mostra só quem passou do aviso, maior primeiro", async () => {
    const { contasAcimaNoMes, inicioDoMesEmBrasilia } = await import("@/lib/client/custos");
    const linhas = [
      ...Array.from({ length: 40 }, () => ({ workspace_id: "w1", email: null, url: null, usd: "0.4" })),
      ...Array.from({ length: 30 }, () => ({ workspace_id: "w2", email: null, url: null, usd: 0.4 })),
      { workspace_id: null, email: "ana@x.com", url: "x.com", usd: 20 },
      { workspace_id: null, email: null, url: null, usd: 50 },
    ];
    expect(contasAcimaNoMes(linhas, 15)).toEqual([
      { chave: "ana@x.com", workspace_id: null, email: "ana@x.com", url: "x.com", total: 20 },
      { chave: "w1", workspace_id: "w1", email: null, url: null, total: 16 },
    ]);
    // Dia 1º às 00h de Brasília = 03h UTC; às 01h UTC do dia 1º ainda é o mês anterior em Brasília.
    expect(inicioDoMesEmBrasilia(new Date("2026-10-15T12:00:00Z"))).toBe("2026-10-01T03:00:00.000Z");
    expect(inicioDoMesEmBrasilia(new Date("2026-10-01T01:00:00Z"))).toBe("2026-09-01T03:00:00.000Z");
  });
});
