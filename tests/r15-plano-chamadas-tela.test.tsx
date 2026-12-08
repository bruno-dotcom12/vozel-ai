// @vitest-environment jsdom
// Rodada 15 (plano de chamadas): o bloco "Como você quer que o seu público responda?" antes de gerar. Recomendado em um
// toque, contador por tipo (a soma nunca passa da pauta, material no direct no máximo 1), campo livre até 500
// caracteres, a última escolha vem marcada, e o que vai para a geração (ausente = recomendado).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PlanoDeChamadas } from "@/components/estudio/PlanoDeChamadas";
import { useRecomendacaoChamadas } from "@/components/estudio/useRecomendacaoChamadas";
import {
  ajustar,
  caberNaPauta,
  planoParaGerar,
  planoVaiNaGeracao,
  linhaDaEvidencia,
  recomendacaoProvisoria,
  recomendadoNaPauta,
  resumoDoPlano,
  sobraParaOMotor,
  somaDe,
} from "@/lib/client/plano-chamadas";
import { planoChamadasSchema, preferenciasSchema, type PlanoChamadas } from "@/lib/motor/contrato";
import type { PlanoRecomendado } from "@/lib/motor/plano-chamadas-tipos";

afterEach(cleanup);

// A saída do recomendarPlano do Ocre (PlanoRecomendado): resumo pronto, rótulo, porquê, o que tende a trazer e a evidência.
const recomendacao: PlanoRecomendado = {
  quantidade: 6,
  chamadas: [
    { tipo: "material_dm", quantidade: 1, rotulo: "Material no direct", porque: "É o que mais aparece nos posts acima da média do seu nicho.", tende_a: "comentários, conversa e contatos" },
    { tipo: "compartilhar", quantidade: 2, rotulo: "Mandar para alguém", porque: "Seus concorrentes crescem com posts que se mandam para alguém.", tende_a: "alcance (envios)" },
    { tipo: "direct", quantidade: 1, rotulo: "Chamar no direct", porque: "Seu objetivo é gerar clientes.", tende_a: "conversa e clientes" },
  ],
  resumo: "1 post com material no direct · 2 posts para mandar a alguém · 1 post para chamar no direct",
  evidencia: [{ fonte: "nicho", posts: 30 }, { fonte: "concorrentes", posts: 12 }],
};

describe("a conta do plano", () => {
  it("a recomendação nunca passa da pauta; quem vem primeiro fica", () => {
    expect(recomendadoNaPauta(recomendacao, 3).map((x) => [x.tipo, x.quantidade])).toEqual([["material_dm", 1], ["compartilhar", 2]]);
    expect(recomendadoNaPauta(null, 6)).toEqual([]);
  });
  it("o contador não passa da pauta, não fica negativo e respeita o teto do material no direct", () => {
    let c = ajustar({}, "material_dm", 1, 3);
    expect(ajustar(c, "material_dm", 1, 3)).toBe(c);
    c = ajustar(ajustar(c, "salvar", 1, 3), "salvar", 1, 3);
    expect(somaDe(c)).toBe(3);
    expect(ajustar(c, "comentar", 1, 3)).toBe(c);
    expect(ajustar({}, "comentar", -1, 3)).toEqual({});
    expect(caberNaPauta({ salvar: 2, sem_chamada: 3 }, 3)).toEqual({ salvar: 2, sem_chamada: 1 });
  });
  it("o recomendado vai sem números (o motor calcula); o escolhido vai com a contagem; ausente = recomendado", () => {
    expect(planoParaGerar("recomendado", { salvar: 2 }, "")).toEqual({ modo: "recomendado", chamadas: [] });
    expect(planoVaiNaGeracao(planoParaGerar("recomendado", {}, ""))).toBe(false);
    expect(planoVaiNaGeracao(planoParaGerar("recomendado", {}, "nada de pedir para seguir"))).toBe(true);
    expect(planoVaiNaGeracao(planoParaGerar("recomendado", {}, "", { tipo: "nada" }))).toBe(true);
    // Sem material descrito, o material no direct nunca vai no plano escolhido.
    expect(planoParaGerar("escolhido", { material_dm: 1, salvar: 1 }, "", { tipo: "material" }).chamadas).toEqual([{ tipo: "salvar", quantidade: 1 }]);
    const escolhido = planoParaGerar("escolhido", { salvar: 2, direct: 1 }, "  quero que comentem a cidade  ");
    expect(escolhido).toEqual({ modo: "escolhido", chamadas: [{ tipo: "salvar", quantidade: 2 }, { tipo: "direct", quantidade: 1 }], observacao: "quero que comentem a cidade" });
    // O contrato da Forja aceita o que a tela manda.
    expect(planoChamadasSchema.parse(escolhido)).toEqual(escolhido);
    expect(preferenciasSchema.parse({ objetivos: [], formatos_permitidos: [], proibicoes: [], inspiracoes: [], noticias: [], concorrentes: [], perfis_admirados: [], plano_chamadas: escolhido }).plano_chamadas).toEqual(escolhido);
  });
  it("textos sem travessão e no singular certo", () => {
    expect(resumoDoPlano(recomendacao.chamadas)).toBe("1 post: Material no direct · 2 posts: Mandar para alguém · 1 post: Chamar no direct");
    expect(sobraParaOMotor(6, 6)).toBeNull();
    expect(sobraParaOMotor(5, 6)).toBe("O motor escolhe a chamada do outro post.");
    expect(sobraParaOMotor(3, 6)).toBe("O motor escolhe a chamada dos outros 3 posts.");
    for (const t of [resumoDoPlano(recomendacao.chamadas), sobraParaOMotor(3, 6)!]) expect(t).not.toMatch(/—/);
  });
  it("a linha da evidência", () => {
    expect(linhaDaEvidencia(recomendacao)).toBe("Com base em 42 posts acima da média do seu nicho e dos seus concorrentes.");
    expect(linhaDaEvidencia({ ...recomendacao, evidencia: [{ fonte: "objetivo", posts: 0 }] })).toBe("Com base no seu objetivo.");
    expect(linhaDaEvidencia(null)).toBeNull();
  });
  it("a recomendação provisória segue o objetivo e deixa um quarto para o motor", () => {
    const r = recomendacaoProvisoria(["gerar_clientes"], 6);
    expect(r.chamadas[0].tipo).toBe("material_dm");
    expect(r.chamadas.find((x) => x.tipo === "material_dm")!.quantidade).toBe(1);
    expect(r.chamadas.reduce((a, x) => a + x.quantidade, 0)).toBe(5);
    expect(recomendacaoProvisoria(["comunidade"], 3).chamadas[0].tipo).toBe("comentar");
  });
});

describe("a tela", () => {
  const montar = (extra: Partial<React.ComponentProps<typeof PlanoDeChamadas>> = {}) => {
    const onChange = vi.fn<(p: PlanoChamadas) => void>();
    render(<PlanoDeChamadas quantidade={6} recomendacao={recomendacao} onChange={onChange} {...extra} />);
    return { onChange, ultimo: () => onChange.mock.calls.at(-1)![0] };
  };

  const comMaterial = { modo: "recomendado" as const, chamadas: [], oferta_direct: { tipo: "material" as const, descricao: "a planilha de controle" } };

  it("sem tocar em nada, vale o recomendado, com o resumo pronto, o porquê, o que tende a trazer e a evidência", () => {
    const { ultimo } = montar({ inicial: comMaterial });
    expect(screen.getByText(recomendacao.resumo)).toBeTruthy();
    expect(screen.getByText("Com base em 42 posts acima da média do seu nicho e dos seus concorrentes.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Como você quer que o seu público responda?" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Recomendado para você/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(/É o que mais aparece nos posts acima da média/)).toBeTruthy();
    expect(screen.getAllByText(/Tende a trazer/).length).toBeGreaterThan(0);
    expect(screen.getByText("O motor escolhe a chamada dos outros 2 posts.")).toBeTruthy();
    expect(ultimo()).toEqual(comMaterial);
  });

  it("O que você pode mandar no direct: sem material, o material no direct some da recomendação, do contador e do plano", () => {
    const { ultimo } = montar();
    expect(screen.getByRole("radiogroup", { name: "O que você pode mandar no direct?" })).toBeTruthy();
    expect(screen.queryByText(/Material no direct\./)).toBeNull();
    expect(screen.getByText("Sem material para mandar, nenhum post promete material no direct.")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Apresentar o produto" }));
    expect(ultimo()).toEqual({ modo: "recomendado", chamadas: [], oferta_direct: { tipo: "produto" } });
    fireEvent.click(screen.getByRole("radio", { name: /Ajustar/ }));
    expect(screen.queryByRole("button", { name: "Mais um post: Material no direct" })).toBeNull();
    expect(ultimo().chamadas.some((c) => c.tipo === "material_dm")).toBe(false);
    // Com material descrito (até 200 caracteres), ele volta.
    fireEvent.click(screen.getByRole("radio", { name: "Um material (descreva)" }));
    const campo = screen.getByRole("textbox", { name: /Qual material você manda/ }) as HTMLInputElement;
    expect(campo.maxLength).toBe(200);
    fireEvent.change(campo, { target: { value: "  o guia de primeiros passos " } });
    expect(ultimo().oferta_direct).toEqual({ tipo: "material", descricao: "o guia de primeiros passos" });
    expect(screen.getByRole("button", { name: "Mais um post: Material no direct" })).toBeTruthy();
  });

  it("Ajustar abre o contador, parte do recomendado e não deixa passar da pauta", () => {
    const { ultimo } = montar({ quantidade: 4, inicial: comMaterial });
    fireEvent.click(screen.getByRole("radio", { name: /Ajustar/ }));
    expect(ultimo()).toMatchObject({ modo: "escolhido", chamadas: [{ tipo: "compartilhar", quantidade: 2 }, { tipo: "material_dm", quantidade: 1 }, { tipo: "direct", quantidade: 1 }] });
    // Pauta cheia: nenhum "mais um" funciona.
    expect((screen.getByRole("button", { name: "Mais um post: Salvar para depois" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Menos um post: Mandar para alguém" }));
    fireEvent.click(screen.getByRole("button", { name: "Mais um post: Salvar para depois" }));
    expect(ultimo().chamadas).toEqual([{ tipo: "salvar", quantidade: 1 }, { tipo: "compartilhar", quantidade: 1 }, { tipo: "material_dm", quantidade: 1 }, { tipo: "direct", quantidade: 1 }]);
    // Material no direct: no máximo 1 por pauta.
    fireEvent.click(screen.getByRole("button", { name: "Menos um post: Salvar para depois" }));
    expect((screen.getByRole("button", { name: "Mais um post: Material no direct" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Escrever outra coisa: até 500 caracteres, vai na geração", () => {
    const { ultimo } = montar();
    fireEvent.click(screen.getByRole("button", { name: "Escrever outra coisa" }));
    const campo = screen.getByRole("textbox", { name: "Escrever outra coisa" }) as HTMLTextAreaElement;
    expect(campo.maxLength).toBe(500);
    fireEvent.change(campo, { target: { value: "quero que comentem a cidade" } });
    expect(ultimo()).toEqual({ modo: "recomendado", chamadas: [], observacao: "quero que comentem a cidade" });
    expect(screen.getByText("27/500")).toBeTruthy();
  });

  it("a última escolha vem marcada (e cortada se a pauta encolheu), com o aviso", () => {
    const inicial: PlanoChamadas = { modo: "escolhido", chamadas: [{ tipo: "salvar", quantidade: 3 }, { tipo: "direct", quantidade: 3 }], observacao: "nada de pedir para seguir" };
    const { ultimo } = montar({ quantidade: 3, inicial });
    expect(screen.getByRole("radio", { name: /Ajustar/ }).getAttribute("aria-checked")).toBe("true");
    expect(ultimo()).toEqual({ modo: "escolhido", chamadas: [{ tipo: "salvar", quantidade: 3 }], observacao: "nada de pedir para seguir" });
    expect(screen.getByText(/Veio marcado como na sua última pauta/)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "Escrever outra coisa" }) as HTMLTextAreaElement).value).toBe("nada de pedir para seguir");
  });

  it("carregando: espera a recomendação sem quebrar; no celular, cada botão do contador tem 44 px", () => {
    montar({ recomendacao: null });
    expect(screen.getByRole("status", { name: "Carregando a recomendação" })).toBeTruthy();
    cleanup();
    montar();
    fireEvent.click(screen.getByRole("radio", { name: /Ajustar/ }));
    const linha = screen.getByRole("button", { name: "Mais um post: Comentar" });
    expect(linha.className).toMatch(/\bh-11\b/);
    expect(linha.className).toMatch(/\bw-11\b/);
    expect(within(screen.getByRole("radiogroup", { name: "Como você quer que o seu público responda?" })).getAllByRole("radio")).toHaveLength(2);
    expect(within(screen.getByRole("radiogroup", { name: "O que você pode mandar no direct?" })).getAllByRole("radio")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------- na pauta nova (TelaAjustes, resumo rápido)

describe("na pauta nova: o bloco antes de 'Gerar a pauta', a última escolha marcada e o plano na geração", () => {
  const DADOS = { url: "recallo.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };
  const escolhido: PlanoChamadas = { modo: "escolhido", chamadas: [{ tipo: "salvar", quantidade: 2 }, { tipo: "direct", quantidade: 1 }], observacao: "nada de pedir para seguir" };
  const salvas = { founder: {}, objetivos: ["gerar_clientes"], formatos_permitidos: ["carrossel"], proibicoes: [], inspiracoes: [], concorrentes: [], noticias: [], perfis_admirados: [], plano_chamadas: escolhido };
  const abrir = async () => {
    const { TelaAjustes } = await import("@/components/onboarding/TelaAjustes");
    const recallo = (await import("./fixtures/marcas/recallo.json")).default;
    localStorage.setItem("socialai:preferencias:recallo.com.br", JSON.stringify(salvas));
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = String(url);
      const r: Record<string, unknown> = {
        "/api/brand": recallo,
        "/api/inferir": {},
        "/api/concorrentes": { sugestoes: [] },
        "/api/contexto": { entendimento: { negocio: "Lembretes", segmento: "Saúde", publico: "Clínicas", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" } },
      };
      if (u.startsWith("/api/conta/creditos")) return new Response(JSON.stringify({ saldo: null, precos: {}, contato: "" }), { status: 200 });
      return new Response(JSON.stringify(r[u] ?? { erro: "não achei" }), { status: r[u] ? 200 : 404 });
    }));
    const onGerar = vi.fn();
    render(<TelaAjustes dados={DADOS} onGerar={onGerar} rapido nova />);
    await screen.findByRole("heading", { name: "Como você quer que o seu público responda?" }, { timeout: 6000 });
    // A recomendação vem da rota (aqui fora do ar: 404) e cai na reserva; os botões aparecem quando ela chega.
    await screen.findByRole("radio", { name: /Recomendado para você/ }, { timeout: 6000 });
    return onGerar;
  };
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("a última escolha vem marcada e vai na geração", async () => {
    const onGerar = await abrir();
    expect(screen.getByRole("radio", { name: /Ajustar/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await vi.waitFor(() => expect(onGerar).toHaveBeenCalled(), { timeout: 6000 });
    expect((onGerar.mock.calls[0][0] as { plano_chamadas?: PlanoChamadas }).plano_chamadas).toEqual(escolhido);
  });

  it("voltar ao recomendado tira o plano da geração (ausente = recomendado)", async () => {
    const onGerar = await abrir();
    fireEvent.click(screen.getByRole("radio", { name: /Recomendado para você/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Escrever outra coisa" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
    await vi.waitFor(() => expect(onGerar).toHaveBeenCalled(), { timeout: 6000 });
    expect((onGerar.mock.calls[0][0] as { plano_chamadas?: PlanoChamadas }).plano_chamadas).toBeUndefined();
  });
});

// ---------------------------------------------------------------- a rota leve e o gancho da tela

describe("POST /api/plano-chamadas (sem IA)", () => {
  const pedir = async (body: unknown) => (await import("@/app/api/plano-chamadas/route")).POST(new Request("http://x/api/plano-chamadas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));

  it("devolve o PlanoRecomendado do acervo: soma = quantidade, resumo e evidência", async () => {
    const r = await pedir({ nicho: "pets", objetivos: ["gerar_clientes"], quantidade: 6 });
    expect(r.status).toBe(200);
    const p = (await r.json()) as PlanoRecomendado;
    expect(p.quantidade).toBe(6);
    expect(p.chamadas.reduce((a, c) => a + c.quantidade, 0)).toBe(6);
    expect(p.resumo.length).toBeGreaterThan(5);
    expect(p.evidencia.some((e) => e.fonte === "nicho")).toBe(true);
    expect(p.chamadas.find((c) => c.tipo === "material_dm")?.quantidade ?? 0).toBeLessThanOrEqual(1);
  });

  it("com o @ da conta, entram os concorrentes dela no acervo; objetivo desconhecido é ignorado", async () => {
    const r = await pedir({ nicho: "eletrica", objetivos: ["gerar_clientes", "inventado"], quantidade: 4, conta: "@EletricaAndra" });
    expect(r.status).toBe(200);
    const p = (await r.json()) as PlanoRecomendado;
    expect(p.evidencia.map((e) => e.fonte)).toContain("concorrentes");
    const sem = (await (await pedir({ nicho: "eletrica", objetivos: ["gerar_clientes"], quantidade: 4 })).json()) as PlanoRecomendado;
    expect(sem.evidencia.map((e) => e.fonte)).not.toContain("concorrentes");
  });

  it("entrada inválida: 400 com a frase de como pedir", async () => {
    const r = await pedir({ nicho: "pets", objetivos: [], quantidade: 99 });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erro?: string; mensagem?: string }).toString()).toBeTruthy();
    expect((await pedir({ quantidade: 3, conta: "não é um @!" })).status).toBe(400);
  });
});

describe("useRecomendacaoChamadas", () => {
  const Sonda = ({ objetivos = ["gerar_clientes"] as ("gerar_clientes" | "comunidade")[] }) => {
    const r = useRecomendacaoChamadas({ nicho: "pets", objetivos, quantidade: 6, conta: "@loja" });
    return <p data-testid="sonda">{r ? r.resumo : "carregando"}</p>;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("carregando enquanto a rota responde; depois, o plano dela (com o @ e os objetivos no pedido)", async () => {
    let soltar: (r: Response) => void = () => {};
    const fetchFalso = vi.fn(() => new Promise<Response>((ok) => (soltar = ok)));
    vi.stubGlobal("fetch", fetchFalso);
    render(<Sonda />);
    expect(screen.getByTestId("sonda").textContent).toBe("carregando");
    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalled());
    const corpo = JSON.parse((fetchFalso.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(corpo).toEqual({ nicho: "pets", objetivos: ["gerar_clientes"], quantidade: 6, conta: "loja" });
    soltar(new Response(JSON.stringify(recomendacao), { status: 200 }));
    await vi.waitFor(() => expect(screen.getByTestId("sonda").textContent).toBe(recomendacao.resumo));
  });

  it("a rota falhou: a reserva (o padrão por objetivo), nunca o bloco vazio", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    render(<Sonda objetivos={["comunidade"]} />);
    await vi.waitFor(() => expect(screen.getByTestId("sonda").textContent).toBe(recomendacaoProvisoria(["comunidade"], 6).resumo));
  });
});
