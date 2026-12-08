// Rodada 11 (Forja): o lado da tela dos créditos. Saldo discreto no menu, custo antes de ação cara e a mensagem de
// sem crédito (402) com o contato, em vez do erro genérico.
import { afterEach, describe, expect, it, vi } from "vitest";
import { avisarCreditosMudaram, avisarSemCreditos, buscarCreditos, creditoDoErro, OUVIR_SEM_CREDITOS, detalheDaRenovacao, erroDeCredito, mensagemDeErro, OUVIR_CREDITOS, textoDoSaldo } from "@/lib/client/creditos";
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS } from "@/lib/creditos/contrato";

afterEach(() => vi.unstubAllGlobals());

describe("textos do saldo", () => {
  it("menu: '38 créditos este mês', com singular", () => {
    expect(textoDoSaldo(38)).toBe("38 créditos este mês");
    expect(textoDoSaldo(1)).toBe("1 crédito este mês");
    expect(textoDoSaldo(0)).toBe("0 créditos este mês");
  });
  it("detalhe: a data da renovação", () => {
    expect(detalheDaRenovacao("2026-10-31T03:00:00Z")).toBe("Renova em 31/10.");
    expect(detalheDaRenovacao("data ruim")).toBe("");
  });
});

describe("sem crédito (402)", () => {
  const corpo = { erro: `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`, codigo: "sem_creditos", contato: CONTATO_CREDITOS, custo: 10, saldo: 3 };
  it("reconhece pelo status ou pelo código e devolve a frase com o contato", () => {
    expect(erroDeCredito(402, corpo)).toContain(CONTATO_CREDITOS);
    expect(erroDeCredito(200, { tipo: "erro", status: 402, mensagem: "x", codigo: "sem_creditos" })).toContain(MSG_SEM_CREDITOS);
    expect(erroDeCredito(500, { erro: "outro" })).toBeNull();
  });
  it("mensagemDeErro: a de crédito ganha da genérica; sem ela, a do servidor ou a padrão", () => {
    expect(mensagemDeErro(402, corpo, "Não consegui agora.")).toBe(`${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`);
    expect(mensagemDeErro(500, { erro: "O site não abriu." }, "Não consegui agora.")).toBe("O site não abriu.");
    expect(mensagemDeErro(500, null, "Não consegui agora.")).toBe("Não consegui agora.");
  });
});

describe("busca e aviso de mudança", () => {
  it("busca o saldo e o preço da ação; falha vira null", async () => {
    const resposta = { saldo: { saldo: 38, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 62 }, precos: {}, contato: CONTATO_CREDITOS, acao: { acao: "pauta_nova", creditos: 10, cabe: true } };
    const f = vi.fn(async () => new Response(JSON.stringify(resposta), { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect(await buscarCreditos("pauta_nova")).toEqual(resposta);
    expect(f).toHaveBeenCalledWith("/api/conta/creditos?acao=pauta_nova", expect.anything());
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    expect(await buscarCreditos()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("rede"); }));
    expect(await buscarCreditos()).toBeNull();
  });
  it("depois de uma ação cobrada, avisa o menu para buscar o saldo de novo", () => {
    const ouvinte = vi.fn();
    const alvo = new EventTarget();
    vi.stubGlobal("window", alvo);
    alvo.addEventListener(OUVIR_CREDITOS, ouvinte);
    avisarCreditosMudaram();
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });
});

describe("erro de crédito vindo dos clientes", () => {
  it("ErroConta 402 ou código sem_creditos vira a frase; outro erro, null", async () => {
    const { ErroConta } = await import("@/lib/client/conta");
    expect(creditoDoErro(new ErroConta(402, "sem_creditos", `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`))).toContain(CONTATO_CREDITOS);
    expect(creditoDoErro(new ErroConta(402, "erro", "qualquer"))).toContain(MSG_SEM_CREDITOS);
    expect(creditoDoErro(new Error(`${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`))).toContain(CONTATO_CREDITOS);
    expect(creditoDoErro(new ErroConta(503, "x", "fora"))).toBeNull();
    expect(creditoDoErro("texto")).toBeNull();
  });

  it("pedirConta com 402 avisa a tela (o aviso aparece mesmo onde o erro é engolido)", async () => {
    const alvo = new EventTarget();
    const ouvinte = vi.fn();
    vi.stubGlobal("window", alvo);
    alvo.addEventListener(OUVIR_SEM_CREDITOS, ouvinte);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`, codigo: "sem_creditos" }), { status: 402 })));
    const { pedirConta } = await import("@/lib/client/conta");
    await expect(pedirConta("/api/conta/posts/ajustar", { method: "POST", body: "{}" })).rejects.toThrow(MSG_SEM_CREDITOS);
    expect(ouvinte).toHaveBeenCalledTimes(1);
    avisarSemCreditos();
    expect(ouvinte).toHaveBeenCalledTimes(2);
  });
});

describe("capa por IA sem crédito", () => {
  const analise = { id: "a1", nicho: "pets", publico: "", tom_de_voz: "", resumo_negocio: "", brand: { nome: "X", dominio: "x.com", url: "https://x.com", paleta: { primaria: "#111111", secundaria: "#222222", destaque: "#333333", fundo: "#ffffff", texto: "#000000" }, fontes: { titulo: "Inter", corpo: "Inter" }, handles: {}, logo: null } } as never;
  const post = { id: "p1", gancho: "g", slides: [], legendas: {}, hashtags: [], template: "capa-gancho" } as never;
  const frase = `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`;

  it("sem stream: a frase do servidor e o aviso da tela", async () => {
    const alvo = new EventTarget();
    const ouvinte = vi.fn();
    vi.stubGlobal("window", alvo);
    alvo.addEventListener(OUVIR_SEM_CREDITOS, ouvinte);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: frase, codigo: "sem_creditos" }), { status: 402 })));
    const { criarImagemIA } = await import("@/lib/client/artes");
    await expect(criarImagemIA(analise, post, {})).rejects.toThrow(frase);
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });

  it("no stream: o evento de erro com status 402 também avisa", async () => {
    const alvo = new EventTarget();
    const ouvinte = vi.fn();
    vi.stubGlobal("window", alvo);
    alvo.addEventListener(OUVIR_SEM_CREDITOS, ouvinte);
    const corpo = JSON.stringify({ tipo: "erro", status: 402, mensagem: frase, codigo: "sem_creditos" }) + "\n";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(corpo, { status: 200, headers: { "content-type": "application/x-ndjson" } })));
    const { criarImagemIA } = await import("@/lib/client/artes");
    await expect(criarImagemIA(analise, post, {}, 0, () => {})).rejects.toThrow(frase);
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });
});

describe("mensagens dos clientes de ajuste e de foto", () => {
  it("402 vira a frase com o contato, não o 'tente de novo'", async () => {
    const { ErroConta } = await import("@/lib/client/conta");
    const { mensagemDoAjuste } = await import("@/lib/client/ajuste");
    const { mensagemDoRosto } = await import("@/lib/client/rosto");
    const e = new ErroConta(402, "sem_creditos", `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`);
    expect(mensagemDoAjuste(e)).toBe(`${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`);
    expect(mensagemDoRosto(e)).toBe(`${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`);
  });
});

describe("o saldo do menu atualiza depois das ações cobradas da conta", () => {
  it("ajuste, foto e vídeo avisam; leitura comum não", async () => {
    const alvo = new EventTarget();
    const ouvinte = vi.fn();
    vi.stubGlobal("window", alvo);
    alvo.addEventListener(OUVIR_CREDITOS, ouvinte);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    const { pedirConta } = await import("@/lib/client/conta");
    await pedirConta("/api/conta/posts/ajustar", { method: "POST", body: "{}" });
    await pedirConta("/api/conta/rosto/gerar", { method: "POST", body: "{}" });
    await pedirConta("/api/conta/videos/abc/pronto", { method: "POST", body: "{}" });
    expect(ouvinte).toHaveBeenCalledTimes(3);
    await pedirConta("/api/conta/contexto");
    expect(ouvinte).toHaveBeenCalledTimes(3);
  });
});
