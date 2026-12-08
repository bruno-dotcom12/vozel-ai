// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import { nomeDoMockup } from "@/components/onboarding/Mockups";
import { useConta, type ControleConta, type DaConta, type FaseConta } from "@/components/onboarding/useConta";
import type { DadosFormulario } from "@/components/estudio/Formulario";
import { contaValePara, criarSincronia } from "@/lib/client/conta";
import { montarMockups } from "@/lib/mockups";
import type { Preferencias } from "@/lib/motor/contrato";
import { itensDoArquivo } from "@/lib/virais";
import { construirCatalogo, padroesDoNicho } from "@/lib/virais/catalogo";
import type { BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

const brand = recallo as BrandProfile;
const DADOS: DadosFormulario = { url: "recallo.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };
const CHAVE_LOCAL = "socialai:preferencias:recallo.com.br";
const entendimento = { negocio: "Lembretes de consulta por WhatsApp", segmento: "Saúde", publico: "Clínicas", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" };

/** Preferências salvas como a tela grava (o localStorage e a conta guardam o mesmo formato). */
function salvas(extra: Partial<Preferencias> = {}): Preferencias {
  return {
    founder: {},
    objetivos: ["gerar_clientes"],
    formatos_permitidos: ["carrossel"],
    proibicoes: [],
    inspiracoes: [],
    concorrentes: [],
    noticias: [],
    ...extra,
  } as Preferencias;
}

type Resposta = { status?: number; corpo: unknown };
/** fetch de mentira que responde por caminho e guarda o que foi pedido. */
function rotas(mapa: Record<string, Resposta | ((init?: RequestInit) => Resposta)>) {
  const chamadas: { caminho: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    const caminho = String(entrada);
    chamadas.push({ caminho, init });
    const r = mapa[caminho];
    const resp = typeof r === "function" ? r(init) : (r ?? { status: 404, corpo: { erro: "não achei" } });
    const status = resp.status ?? 200;
    return { ok: status >= 200 && status < 300, status, headers: new Headers({ "content-type": "application/json" }), json: async () => resp.corpo, text: async () => JSON.stringify(resp.corpo) };
  });
  vi.stubGlobal("fetch", fn);
  return { fn, chamadas };
}

const rotasDaTela = () =>
  rotas({
    "/api/brand": { corpo: brand },
    "/api/inferir": { corpo: {} },
    "/api/concorrentes": { corpo: { sugestoes: [] } },
    "/api/contexto": { corpo: { entendimento } },
  });

function contaFalsa(daConta: DaConta | null, fase: FaseConta = "dentro"): ControleConta {
  return {
    fase,
    email: "ana@recallo.com.br",
    entrou: vi.fn(),
    sair: vi.fn(async () => {}),
    esperarConta: vi.fn(async () => daConta),
    salvar: vi.fn(),
    salvarAgora: vi.fn(async () => {}),
    salvarPerfis: vi.fn(),
  };
}

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  localStorage.clear();
  window.history.replaceState(null, "", "/app?url=recallo.com.br");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// A tela de entrar (e-mail e senha, Google, criar conta) tem os testes em tests/conta-entrar-tela.test.tsx.

describe("useConta", () => {
  it("desligada não chama nada e resolve sem conta", async () => {
    const { fn } = rotas({});
    const { result } = renderHook(() => useConta(false));
    expect(result.current.fase).toBe("desligada");
    await expect(result.current.esperarConta()).resolves.toBeNull();
    expect(fn).not.toHaveBeenCalled();
  });

  it("servidor sem conta segue como desligada", async () => {
    rotas({ "/api/auth/session": { corpo: { enabled: false, authenticated: false } } });
    const { result } = renderHook(() => useConta(true));
    await waitFor(() => expect(result.current.fase).toBe("desligada"));
    await expect(result.current.esperarConta()).resolves.toBeNull();
  });

  it("logado: carrega contexto e perfis; fora: espera o login", async () => {
    let logado = false;
    rotas({
      "/api/auth/session": () => ({ corpo: { enabled: true, authenticated: logado, ...(logado ? { user: { email: "a@b.co" } } : {}) } }),
      "/api/conta/contexto": { corpo: { dados: salvas({ publico_alvo: "Clínicas" }), versao: 3 } },
      "/api/conta/perfis": { corpo: { perfis: [{ tipo: "founder", perfil: { nome: "Ana", pilares: ["vendas"] }, atualizado_em: "x" }] } },
    });
    const { result } = renderHook(() => useConta(true));
    await waitFor(() => expect(result.current.fase).toBe("fora"));
    const espera = result.current.esperarConta();
    logado = true;
    act(() => result.current.entrou("a@b.co"));
    const daConta = await espera;
    expect(result.current.fase).toBe("dentro");
    expect(daConta?.contexto?.versao).toBe(3);
    expect(daConta?.contexto?.dados?.publico_alvo).toBe("Clínicas");
    expect(daConta?.perfis.founder?.nome).toBe("Ana");
  });
});

describe("contexto salvo na conta", () => {
  it("só vale para o mesmo site (ou quando ainda não tem site confirmado)", () => {
    expect(contaValePara(salvas(), "recallo.com.br")).toBe(true);
    expect(contaValePara(salvas({ contexto_empresa: { empresa: "recallo.com.br" } as Preferencias["contexto_empresa"] }), "recallo.com.br")).toBe(true);
    expect(contaValePara(salvas({ contexto_empresa: { empresa: "outra.com" } as Preferencias["contexto_empresa"] }), "recallo.com.br")).toBe(false);
    expect(contaValePara(null, "recallo.com.br")).toBe(false);
  });

  it("grava com debounce e, em conflito, recarrega e reaplica as mudanças daqui", async () => {
    vi.useFakeTimers();
    const puts: { versaoEsperada: number; dados: Preferencias }[] = [];
    rotas({
      "/api/conta/contexto": (init) => {
        if (init?.method !== "PUT") return { corpo: { dados: salvas({ objetivo_livre: "de outro aparelho", publico_alvo: "antigo" }), versao: 7 } };
        const corpo = JSON.parse(init.body as string);
        puts.push(corpo);
        return corpo.versaoEsperada === 2 ? { status: 409, corpo: { codigo: "version_conflict", erro: "mudou" } } : { corpo: { dados: corpo.dados, versao: corpo.versaoEsperada + 1 } };
      },
    });
    const s = criarSincronia(2, { espera: 500 });
    s.agendar(salvas({ publico_alvo: "primeiro" }));
    s.agendar(salvas({ publico_alvo: "segundo" }));
    await vi.advanceTimersByTimeAsync(499);
    expect(puts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await s.descarregar();
    expect(puts).toHaveLength(2);
    expect(puts[0]).toMatchObject({ versaoEsperada: 2, dados: { publico_alvo: "segundo" } });
    expect(puts[1]).toMatchObject({ versaoEsperada: 7, dados: { publico_alvo: "segundo", objetivo_livre: "de outro aparelho" } });
    expect(s.versao()).toBe(8);
  });
});

/** Espera a leitura do site e da conta e passa das três perguntas. */
async function passarDasPerguntas(pular: boolean) {
  await waitFor(() => expect((document.getElementById("saber-problema_cliente") as HTMLTextAreaElement | null)?.value).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: pular ? "Pular por agora" : /^Continuar/ }));
  await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
}

describe("tela de ajustes com a conta", () => {
  it("flag desligada: sem login, e o 'quem assina' continua nos detalhes", async () => {
    rotasDaTela();
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Três perguntas sobre o seu negócio" })).toBeTruthy();
    expect(screen.queryByText("Entre para guardar suas respostas")).toBeNull();
    fireEvent.change(screen.getByLabelText(/Qual problema você resolve/), { target: { value: "Paciente esquece consulta" } });
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: "Você" })).toBeNull();
  });

  it("conta ligada e fora: pede o login antes das perguntas", () => {
    rotasDaTela();
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={contaFalsa(null, "fora")} />);
    expect(screen.getByRole("heading", { name: "Entre para guardar suas respostas" })).toBeTruthy();
    expect(screen.queryByText("Três perguntas sobre o seu negócio")).toBeNull();
  });

  it("o que está na conta vale mais que o localStorage", async () => {
    rotasDaTela();
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify(salvas({ conhecimento_founder: { problema_cliente: "do aparelho" } })));
    const conta = contaFalsa({ contexto: { dados: salvas({ conhecimento_founder: { problema_cliente: "da conta" } }), versao: 4 }, perfis: {} });
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    await waitFor(() => expect((document.getElementById("saber-problema_cliente") as HTMLTextAreaElement).value).toBe("da conta"));
    expect(conta.salvarAgora).not.toHaveBeenCalled();
  });

  it("conta vazia com localStorage: usa o local e leva para a conta", async () => {
    rotasDaTela();
    const local = salvas({ conhecimento_founder: { problema_cliente: "do aparelho" } });
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify(local));
    const conta = contaFalsa({ contexto: { dados: null, versao: 0 }, perfis: {} });
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    await waitFor(() => expect((document.getElementById("saber-problema_cliente") as HTMLTextAreaElement).value).toBe("do aparelho"));
    expect(conta.salvarAgora).toHaveBeenCalledWith(local);
  });

  it("'para quem' sem padrão: pergunta, mostra os perfis e manda `perfis`; 'Pular' não apaga as respostas", async () => {
    rotasDaTela();
    const antigas = { problema_cliente: "Paciente esquece consulta", diferencial: "Configura em um dia" };
    const conta = contaFalsa({
      contexto: { dados: salvas({ conhecimento_founder: antigas }), versao: 2 },
      perfis: { founder: { pilares: [], tom: { formal_descontraido: 0.9, tecnico_simples: 0.5, serio_humor: 0.3, cauteloso_provocador: 0.4 } } },
    });
    const onGerar = vi.fn();
    render(<TelaAjustes dados={DADOS} onGerar={onGerar} conta={conta} />);
    await passarDasPerguntas(true);

    for (const nome of ["Você", "A empresa", "Os dois"]) expect(screen.getByRole("button", { name: nome }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByLabelText("Seu nome")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    expect(screen.getByRole("alert").textContent).toBe("Escolha uma das três opções para seguir.");
    expect(screen.getByRole("heading", { name: "Para quem é e o que você quer" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Os dois" }));
    fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "Ana Souza" } });
    fireEvent.change(screen.getByLabelText(/Seu Instagram/), { target: { value: "@anasouza" } });
    fireEvent.change(screen.getByLabelText(/Seu LinkedIn/), { target: { value: "linkedin.com/in/ana" } });
    fireEvent.change(screen.getByLabelText("Tema 1"), { target: { value: "lembrete que funciona" } });
    expect((screen.getByLabelText("Nome da empresa") as HTMLInputElement).value).toBe("Recallo");
    fireEvent.change(document.getElementById("ajuste-empresa")!, { target: { value: "@recallo" } });

    // Para quem, Materiais, Tom, Redes, Resumo; a última etapa (Exemplos) tem o Gerar.
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.click(screen.getByRole("button", { name: /Gerar minha pauta|Terminando/ }));
    await waitFor(() => expect(onGerar).toHaveBeenCalled(), { timeout: 6000 });

    const [p, , redes] = onGerar.mock.calls[0] as [Preferencias, BrandProfile, Partial<DadosFormulario>];
    expect(p.perfil_alvo).toBe("ambos");
    expect(p.conhecimento_founder).toBeUndefined();
    expect(p.founder).toMatchObject({ nome: "Ana Souza", instagram: "@anasouza", linkedin: "linkedin.com/in/ana" });
    expect(p.perfis?.founder).toMatchObject({ nome: "Ana Souza", instagram: "@anasouza", linkedin_url: "https://linkedin.com/in/ana", pilares: ["lembrete que funciona"] });
    // O tom que já estava no perfil da conta não se perde.
    expect(p.perfis?.founder?.tom?.formal_descontraido).toBe(0.9);
    expect(p.perfis?.empresa).toMatchObject({ nome: "Recallo", instagram: "@recallo" });
    expect(redes).toMatchObject({ instagram: "@recallo", perfil: "ambos", founder: "@anasouza", redeFounder: "instagram" });

    // Guardado com as respostas antigas, na conta e no aparelho; a geração foi sem elas.
    const guardado = vi.mocked(conta.salvar).mock.calls.at(-1)![0];
    expect(guardado.conhecimento_founder).toMatchObject(antigas);
    expect(JSON.parse(localStorage.getItem(CHAVE_LOCAL)!).conhecimento_founder).toMatchObject(antigas);
    expect(conta.salvarPerfis).toHaveBeenCalledWith(p.perfis);
  }, 15000);

  it("'para quem' já escolhido da última vez vem marcado e só mostra o perfil envolvido", async () => {
    rotasDaTela();
    const conta = contaFalsa({
      contexto: { dados: salvas({ perfil_alvo: "empresa", conhecimento_founder: { problema_cliente: "x" } }), versao: 1 },
      perfis: { empresa: { nome: "Recallo Saúde", instagram: "@recallo.saude", pilares: [] } },
    });
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    await passarDasPerguntas(false);
    expect(screen.getByRole("button", { name: "A empresa" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Seu nome")).toBeNull();
    expect((screen.getByLabelText("Nome da empresa") as HTMLInputElement).value).toBe("Recallo Saúde");
    expect((document.getElementById("ajuste-empresa") as HTMLInputElement).value).toBe("@recallo.saude");
  });
});

describe("onboarding com a conta: gravar a cada etapa, nome do founder e perguntas novas", () => {
  const contextoAntigo = { versao: 1, empresa: "recallo.com.br", revisao: 1, entendimento, materiais: [] } as unknown as Preferencias["contexto_empresa"];

  it("cada etapa concluída já fica guardada na conta, sem apagar o contexto confirmado da última vez", async () => {
    rotasDaTela();
    const conta = contaFalsa({ contexto: { dados: salvas({ contexto_empresa: contextoAntigo, conhecimento_founder: { problema_cliente: "antiga" } }), versao: 3 }, perfis: {} });
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    await waitFor(() => expect((document.getElementById("saber-problema_cliente") as HTMLTextAreaElement).value).toBe("antiga"));
    fireEvent.change(document.getElementById("saber-problema_cliente")!, { target: { value: "Paciente esquece consulta" } });
    expect(conta.salvar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
    await waitFor(() => expect(conta.salvar).toHaveBeenCalledTimes(1));
    const primeira = vi.mocked(conta.salvar).mock.calls[0][0];
    expect(primeira.conhecimento_founder).toMatchObject({ problema_cliente: "Paciente esquece consulta" });
    expect(primeira.contexto_empresa).toEqual(contextoAntigo);
    // "Para quem" ainda não foi escolhido: nada de perfis.
    expect(primeira.perfis).toBeUndefined();
    expect(conta.salvarPerfis).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "A empresa" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Tem algum material da empresa?" });
    await waitFor(() => expect(conta.salvar).toHaveBeenCalledTimes(2));
    expect(vi.mocked(conta.salvar).mock.calls[1][0]).toMatchObject({ perfil_alvo: "empresa", perfis: { empresa: { nome: "Recallo" } } });
    expect(conta.salvarPerfis).toHaveBeenCalledWith({ empresa: expect.objectContaining({ nome: "Recallo" }) });

    fireEvent.click(screen.getByRole("button", { name: "Pular por agora" }));
    await screen.findByRole("heading", { name: "Como a sua marca fala" });
    await waitFor(() => expect(conta.salvar).toHaveBeenCalledTimes(3));
    expect(conta.salvarPerfis).toHaveBeenCalledTimes(1);
  });

  it("gravação antes de escolher 'para quem' não faz a empresa parecer escolhida na volta", async () => {
    rotasDaTela();
    // O servidor completa perfil_alvo com "empresa"; sem perfil da empresa guardado, a escolha continua em aberto.
    const conta = contaFalsa({ contexto: { dados: salvas({ perfil_alvo: "empresa", conhecimento_founder: { problema_cliente: "x" } }), versao: 1 }, perfis: {} });
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    await passarDasPerguntas(false);
    for (const nome of ["Você", "A empresa", "Os dois"]) expect(screen.getByRole("button", { name: nome }).getAttribute("aria-pressed")).toBe("false");
  });

  it("conta desligada: nada é gravado etapa por etapa", async () => {
    rotasDaTela();
    const conta = contaFalsa(null, "desligada");
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    fireEvent.change(screen.getByLabelText(/Qual problema você resolve/), { target: { value: "Paciente esquece consulta" } });
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Tem algum material da empresa?" });
    expect(conta.salvar).not.toHaveBeenCalled();
  });

  it("com o founder no post, o nome é obrigatório; @, LinkedIn e temas seguem opcionais", async () => {
    rotasDaTela();
    const conta = contaFalsa({ contexto: { dados: salvas({ conhecimento_founder: { problema_cliente: "x" } }), versao: 1 }, perfis: {} });
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} conta={conta} />);
    await passarDasPerguntas(false);
    await waitFor(() => expect(conta.salvar).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Você" }));
    expect(screen.getByText(/Só o nome é obrigatório\. Instagram, LinkedIn e temas deixam os posts mais a sua cara\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    expect(screen.getByRole("alert").textContent).toBe("Escreva seu nome para seguir. Ele assina os seus posts.");
    expect(screen.getByLabelText("Seu nome").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("heading", { name: "Para quem é e o que você quer" })).toBeTruthy();
    expect(conta.salvar).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "Ana Souza" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Tem algum material da empresa?" });
    await waitFor(() => expect(conta.salvarPerfis).toHaveBeenCalledWith({ founder: expect.objectContaining({ nome: "Ana Souza", pilares: [] }) }));
  });

  it("as perguntas novas aparecem depois das três e chegam nas preferências", async () => {
    rotasDaTela();
    const onGerar = vi.fn();
    render(<TelaAjustes dados={DADOS} onGerar={onGerar} />);
    const respostas = {
      problema_cliente: "Paciente esquece consulta",
      objecao_cliente: "Se precisa trocar de sistema",
      diferencial: "Configura em um dia",
      historia: "Uma clínica quase cancelou no primeiro mês e hoje indica a gente",
      crenca_contraria: "Lembrete por SMS não funciona mais",
      caso_com_numero: "Uma clínica reduziu as faltas de 30% para 8% em dois meses",
    };
    fireEvent.change(screen.getByLabelText(/Qual problema você resolve/), { target: { value: respostas.problema_cliente } });
    expect(screen.queryByRole("heading", { name: "Para seus posts terem a sua cara" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Próxima pergunta/ }));
    fireEvent.change(screen.getByLabelText(/Qual dúvida mais aparece/), { target: { value: respostas.objecao_cliente } });
    fireEvent.click(screen.getByRole("button", { name: /Próxima pergunta/ }));
    fireEvent.change(screen.getByLabelText(/Por que o cliente escolhe/), { target: { value: respostas.diferencial } });

    expect(screen.getByRole("heading", { name: "Para seus posts terem a sua cara" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Conte uma história real de um cliente ou do seu negócio"), { target: { value: respostas.historia } });
    fireEvent.change(screen.getByLabelText("No que você discorda do que todo mundo no seu mercado fala?"), { target: { value: respostas.crenca_contraria } });
    fireEvent.change(screen.getByLabelText("Um resultado real, com número, que você já entregou"), { target: { value: respostas.caso_com_numero } });

    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
    // Para quem, Materiais, Tom, Redes, Resumo; a última etapa (Exemplos) tem o Gerar.
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.click(screen.getByRole("button", { name: /Gerar minha pauta|Terminando/ }));
    await waitFor(() => expect(onGerar).toHaveBeenCalled(), { timeout: 6000 });
    const [p] = onGerar.mock.calls[0] as [Preferencias];
    expect(p.conhecimento_founder).toEqual(respostas);
    expect(JSON.parse(localStorage.getItem(CHAVE_LOCAL)!).conhecimento_founder).toEqual(respostas);
  }, 15000);
});

describe("exemplos no fim do onboarding (Rodada 5)", () => {
  // Montar os exemplos custa ~0,4 s sozinho (e muito mais com a suíte cheia): fica fora do tempo do teste, uma vez só.
  let mockups: ReturnType<typeof montarMockups>;
  beforeAll(() => {
    mockups = montarMockups(brand, null, padroesDoNicho(construirCatalogo(itensDoArquivo()), "healthtech", 20), 6);
  });

  it("pede os exemplos com a marca e as preferências; o que foi marcado chega em preferencias.mockups", async () => {
    const { chamadas } = rotas({
      "/api/brand": { corpo: brand },
      "/api/inferir": { corpo: {} },
      "/api/concorrentes": { corpo: { sugestoes: [] } },
      "/api/contexto": { corpo: { entendimento } },
      "/api/mockups": { corpo: { mockups } },
    });
    const onGerar = vi.fn();
    render(<TelaAjustes dados={DADOS} onGerar={onGerar} />);
    fireEvent.change(screen.getByLabelText(/Qual problema você resolve/), { target: { value: "Paciente esquece consulta" } });
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));

    expect(screen.getByRole("heading", { name: "Quais destes você postaria?" })).toBeTruthy();
    await screen.findByRole("list", { name: "Exemplos de post com a sua marca" });
    const pedido = JSON.parse(chamadas.find((c) => c.caminho === "/api/mockups")!.init!.body as string);
    expect(pedido.brand.dominio).toBe("recallo.com.br");
    expect(pedido.preferencias.conhecimento_founder.problema_cliente).toBe("Paciente esquece consulta");

    const nome = nomeDoMockup;
    fireEvent.click(screen.getByRole("button", { name: `Gostei: ${nome(mockups[0])}` }));
    fireEvent.click(screen.getByRole("button", { name: `Não quero: ${nome(mockups[1])}` }));
    fireEvent.click(screen.getByRole("button", { name: /Gerar minha pauta|Terminando/ }));
    await waitFor(() => expect(onGerar).toHaveBeenCalled(), { timeout: 6000 });
    const [p] = onGerar.mock.calls[0] as [Preferencias];
    expect(p.mockups?.gostei.map((e) => e.padrao_id)).toEqual([mockups[0].padrao_id]);
    expect(p.mockups?.nao_quero.map((e) => e.padrao_id)).toEqual([mockups[1].padrao_id]);
    // Fica guardado para a próxima pauta.
    expect(JSON.parse(localStorage.getItem(CHAVE_LOCAL)!).mockups.gostei[0].padrao_id).toBe(mockups[0].padrao_id);
  }, 20000);

  it("sem os exemplos (erro no servidor), dá para gerar assim mesmo, sem o campo", async () => {
    rotas({
      "/api/brand": { corpo: brand },
      "/api/inferir": { corpo: {} },
      "/api/concorrentes": { corpo: { sugestoes: [] } },
      "/api/contexto": { corpo: { entendimento } },
      "/api/mockups": { status: 500, corpo: { erro: "Não deu para montar os exemplos agora. Você pode pular esta etapa." } },
    });
    const onGerar = vi.fn();
    render(<TelaAjustes dados={DADOS} onGerar={onGerar} />);
    fireEvent.change(screen.getByLabelText(/Qual problema você resolve/), { target: { value: "Paciente esquece consulta" } });
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    await screen.findByRole("heading", { name: "Para quem é e o que você quer" }, { timeout: 3000 });
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/pular esta etapa/);
    fireEvent.click(screen.getByRole("button", { name: /Gerar minha pauta|Terminando/ }));
    await waitFor(() => expect(onGerar).toHaveBeenCalled(), { timeout: 6000 });
    expect((onGerar.mock.calls[0] as [Preferencias])[0].mockups).toBeUndefined();
  }, 20000);
});
