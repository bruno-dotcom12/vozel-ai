// @vitest-environment jsdom
// Rodada 17 (Vitral): a tela /admin/regras, onde o Bruno aprova, edita ou recusa as regras que saíram das notas dele.
// O teste monta a tela inteira com um servidor de mentira no lugar de /api/admin/regras (a fronteira do sistema) e confere
// o que ela mostra e o que ela manda: as abas, as ações de cada estado, os limites do contrato e o comentário ao recusar.
// As transições do servidor de mentira são as da Forja (docs na parte de cima de src/lib/client/regras-motor.ts).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RegrasAdmin } from "@/app/admin/regras/RegrasAdmin";
import { decidirNoExemplo, EXEMPLOS } from "@/app/admin/regras/exemplos";
import { regraDaTelaSchema, type PedidoDecisao, type RegraDaTela } from "@/lib/client/regras-motor";
import { ESTADOS_REGRA, LIMITE_FRASE_NOTA, LIMITE_PERGUNTA, LIMITE_PRINCIPIO, regraMotorSchema } from "@/lib/regras-motor/contrato";

type Resposta = { status?: number; corpo: unknown };
const responder = (r: Resposta) => {
  const status = r.status ?? 200;
  return { ok: status >= 200 && status < 300, status, json: async () => r.corpo };
};

/** /api/admin/regras de mentira: guarda o que a tela mandou e responde como a Forja combinou. */
function servidor(opcoes: { regras?: RegraDaTela[]; get?: Resposta; post?: (pedido: PedidoDecisao) => Resposta | undefined } = {}) {
  let regras = [...(opcoes.regras ?? EXEMPLOS)];
  const pedidos: PedidoDecisao[] = [];
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    if (String(entrada) !== "/api/admin/regras") return responder({ status: 404, corpo: {} });
    if (!init?.method || init.method === "GET") return responder(opcoes.get ?? { corpo: { regras, armazenamento: "banco", aviso: "" } });
    const pedido = JSON.parse(String(init.body)) as PedidoDecisao;
    pedidos.push(pedido);
    const forcada = opcoes.post?.(pedido);
    if (forcada) return responder(forcada);
    const atual = regras.find((r) => r.id === pedido.id);
    if (!atual) return responder({ status: 404, corpo: { erro: "Não achei esta regra." } });
    const feito = decidirNoExemplo(atual, pedido, "2026-10-07T03:00:00.000Z");
    if ("erro" in feito) return responder({ status: feito.status, corpo: { erro: feito.erro, regra: feito.regra } });
    regras = regras.map((r) => (r.id === atual.id ? feito.regra : r));
    return responder({ corpo: { regra: feito.regra } });
  });
  vi.stubGlobal("fetch", fn);
  return { pedidos, fn };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.pushState({}, "", "/");
});

const aba = (nome: string) => screen.getByRole("tab", { name: new RegExp(`^${nome}`) });
const painel = () => screen.getByRole("tabpanel");
const cartoes = () => within(painel()).queryAllByRole("article");
const nomesDosBotoes = (el: HTMLElement) => within(el).queryAllByRole("button").map((b) => b.textContent);
// As propostas de exemplo: a dos números (seguir, com pergunta) e a do papel (segurar, duplicada).
const P_NUMERO = /Todo número do post diz o que mede/;
const P_PAPEL = /Dizer quem age pelo papel/;
const cartao = (principio: RegExp) => screen.getByRole("article", { name: principio });
const clicar = (el: HTMLElement, nome: string) => fireEvent.click(within(el).getByRole("button", { name: nome }));
const abas = () => screen.getAllByRole("tab").map((a) => a.textContent);
async function abrirTela() {
  render(<RegrasAdmin />);
  await screen.findAllByRole("tab");
}

describe("a tela /admin/regras: abas", () => {
  it("mostra as abas por estado, Propostas primeiro, com o número em cada uma", async () => {
    servidor();
    render(<RegrasAdmin />);
    const abas = await screen.findAllByRole("tab");
    expect(abas.map((a) => a.textContent)).toEqual(["Propostas 2", "Aprovadas 1", "Ligadas 1", "Reprovadas na prova 1", "Recusadas 1", "Desligadas 1"]);
    expect(abas[0].getAttribute("aria-selected")).toBe("true");
    expect(cartoes()).toHaveLength(2);
  });

  it("cada estado mostra as ações certas, em cada regra", async () => {
    servidor();
    render(<RegrasAdmin />);
    await screen.findAllByRole("tab");
    const esperadas: Record<string, string[]> = {
      Propostas: ["Aprovar", "Editar e aprovar", "Recusar"],
      Aprovadas: ["Recusar"],
      Ligadas: ["Desligar"],
      "Reprovadas na prova": [],
      Recusadas: [],
      Desligadas: [],
    };
    for (const [nome, acoes] of Object.entries(esperadas)) {
      fireEvent.click(aba(nome));
      expect(cartoes().length, nome).toBeGreaterThan(0);
      for (const c of cartoes()) expect(nomesDosBotoes(c), nome).toEqual(acoes);
    }
  });
});

describe("a tela /admin/regras: a aba na URL", () => {
  it("a aba escolhida vai para a URL e volta ao abrir o link; ?exemplo continua junto", async () => {
    servidor();
    await abrirTela();
    fireEvent.click(aba("Ligadas"));
    expect(window.location.search).toBe("?aba=ligada");
    cleanup();

    servidor();
    await abrirTela();
    expect(aba("Ligadas").getAttribute("aria-selected")).toBe("true");
    expect(aba("Propostas").getAttribute("aria-selected")).toBe("false");
    cleanup();

    window.history.pushState({}, "", "/admin/regras?exemplo=1");
    render(<RegrasAdmin />);
    await screen.findAllByRole("tab");
    fireEvent.click(aba("Recusadas"));
    expect(new URLSearchParams(window.location.search).get("exemplo")).toBe("1");
    expect(new URLSearchParams(window.location.search).get("aba")).toBe("recusada");
  });

  it("aba desconhecida na URL cai em Propostas", async () => {
    window.history.pushState({}, "", "/admin/regras?aba=qualquer");
    servidor();
    await abrirTela();
    expect(aba("Propostas").getAttribute("aria-selected")).toBe("true");
  });
});

describe("a tela /admin/regras: o que cada regra mostra", () => {
  it("de onde veio, onde vale, a pergunta, a trava e a validação, em palavras do Bruno", async () => {
    servidor();
    await abrirTela();
    const c = cartao(P_NUMERO);
    const texto = c.textContent ?? "";
    expect(texto).toContain("Etapas: texto do post e legenda.");
    expect(texto).toContain("Formatos: carrossel.");
    expect(texto).toContain("fintech · carrossel · você marcou: editaria");
    expect(texto).toContain("“O 40% apareceu e eu não sei 40% do quê.”");
    expect(texto).toContain("Lâmina 3: “Aqui o número aparece solto.”");
    expect(texto).toContain("Todo número do post diz o que ele mede na própria lâmina em que aparece?");
    expect(texto).toContain("Mede: história. Responder não tira ponto do post.");
    expect(texto).toContain("Passou. A regra é geral");
    expect(texto).toContain("Seguir.");
    expect(texto).toContain("A pergunta acertou o seu lado em 7 de 9 posts que você já avaliou.");
    expect(texto).toContain("Reprovaria 2 de 40 textos escritos por gente");
    expect(within(c).queryByRole("note")).toBeNull();
  });

  it("a regra que a validação manda segurar mostra o aviso em destaque, com o motivo", async () => {
    servidor();
    await abrirTela();
    const c = cartao(P_PAPEL);
    const aviso = within(c).getByRole("note");
    expect(aviso.textContent).toContain("A validação recomenda segurar esta regra");
    expect(aviso.textContent).toContain("Diz quase o mesmo que uma regra que o motor já tem, e a pergunta reprovaria 2 posts que você aprovou.");
    expect(c.textContent).toContain("Segurar.");
    expect(c.textContent).toContain("Reprovaria 2 posts que você aprovou.");
    expect(c.textContent).toContain("Etapas: texto do post e roteiro do vídeo.");
    expect(c.textContent).toContain("Formatos: todos.");
    // o aviso vem antes da regra
    expect(aviso.compareDocumentPosition(within(c).getByRole("heading")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a trava que não passou mostra os trechos achados", async () => {
    const reprovada: RegraDaTela = { ...EXEMPLOS[0], sob_medida: { passou: false, achados: [{ trecho: "o 40% apareceu", de_onde: "frase da sua nota" }] } };
    servidor({ regras: [reprovada] });
    await abrirTela();
    expect(cartoes()[0].textContent).toContain("Não passou. A regra parece feita sob medida para um post.");
    expect(cartoes()[0].textContent).toContain("“o 40% apareceu” (frase da sua nota)");
  });

  it("a prova mostra os pares, quem venceu e por quê; a aprovada espera a prova; a recusada mostra o recado", async () => {
    servidor();
    await abrirTela();
    fireEvent.click(aba("Ligadas"));
    let t = cartoes()[0].textContent ?? "";
    expect(t).toContain("Ligou. O post com a regra ganhou ou empatou em todos os pares.");
    expect(t).toContain("Pauta de cliente que voltou a treinar");
    expect(t).toContain("Ganhou o post com a regra (certeza alta). Com a regra, o texto mostra a cena antes e depois");
    expect(t).toContain("Empate (certeza média).");
    fireEvent.click(aba("Reprovadas na prova"));
    t = cartoes()[0].textContent ?? "";
    expect(t).toContain("Reprovou. O post com a regra perdeu em pelo menos um par.");
    expect(t).toContain("Ganhou o post sem a regra (certeza alta). Com a regra, todas as lâminas viraram pergunta");
    fireEvent.click(aba("Aprovadas"));
    expect(cartoes()[0].textContent).toContain("Esperando a prova curta.");
    fireEvent.click(aba("Recusadas"));
    expect(cartoes()[0].textContent).toContain("Seu recado");
    expect(cartoes()[0].textContent).toContain("Isso é gosto deste post só. Não serve para todo nicho.");
  });

  it("nenhuma aba mostra id, nome cru de etapa ou de estado, travessão ou palavra proibida", async () => {
    servidor();
    const { container } = render(<RegrasAdmin />);
    await screen.findAllByRole("tab");
    for (const nome of ["Propostas", "Aprovadas", "Ligadas", "Reprovadas na prova", "Recusadas", "Desligadas"]) {
      fireEvent.click(aba(nome));
      const t = container.textContent ?? "";
      expect(t, nome).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
      expect(t, nome).not.toMatch(/estrategista|escritor|jsonb|nota_id|post_id|ruim_se_sim|reprovada_na_prova|compartilhavel/);
      expect(t, nome).not.toContain("—");
      expect(t, nome).not.toMatch(/gr[aá]tis|\bfree\b|gratuito/i);
    }
  });

  it("uma regra com muitas notas de origem mostra duas e guarda as outras numa sanfona", async () => {
    const origem = ["a", "b", "c", "d"].map((x) => ({ ...EXEMPLOS[0].origem[0], nota_id: `n-${x}`, frase: `Frase da nota ${x}.` }));
    servidor({ regras: [{ ...EXEMPLOS[0], origem }] });
    await abrirTela();
    const c = cartoes()[0];
    expect(within(c).getByText("Mais 2 notas")).toBeTruthy();
    expect(c.querySelectorAll("details li").length).toBe(2);
    expect(c.querySelectorAll("dl > div:nth-child(2) > dd > ul > li").length).toBe(2);
  });
});

describe("a tela /admin/regras: aprovar", () => {
  it("manda a ação, a regra vai para Aprovadas e o número das abas acompanha", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    clicar(cartao(P_NUMERO), "Aprovar");
    expect(await screen.findByText("Regra aprovada. Ela foi para Aprovadas e espera a prova curta.")).toBeTruthy();
    expect(pedidos).toEqual([{ id: EXEMPLOS[0].id, acao: "aprovar" }]);
    expect(abas()).toEqual(["Propostas 1", "Aprovadas 2", "Ligadas 1", "Reprovadas na prova 1", "Recusadas 1", "Desligadas 1"]);
    expect(screen.queryByRole("article", { name: P_NUMERO })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver aprovadas" }));
    expect(cartoes()).toHaveLength(2);
    expect(cartao(P_NUMERO).textContent).toContain("Esperando a prova curta.");
  });
});

describe("a tela /admin/regras: editar e aprovar", () => {
  it("respeita os limites do contrato e manda o texto editado, a pergunta e o recado", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    const c = cartao(P_NUMERO);
    clicar(c, "Editar e aprovar");
    const regra = within(c).getByLabelText("A regra que o motor vai seguir") as HTMLTextAreaElement;
    const pergunta = within(c).getByLabelText("Pergunta do avaliador") as HTMLTextAreaElement;
    expect(regra.maxLength).toBe(LIMITE_PRINCIPIO);
    expect(pergunta.maxLength).toBe(LIMITE_PERGUNTA);
    expect((within(c).getByLabelText(/Recado/) as HTMLTextAreaElement).maxLength).toBe(LIMITE_FRASE_NOTA);
    expect(within(c).getByText(`${EXEMPLOS[0].principio.length} de ${LIMITE_PRINCIPIO} caracteres`)).toBeTruthy();

    const enviar = within(c).getByRole("button", { name: "Aprovar com esta edição" }) as HTMLButtonElement;
    fireEvent.change(regra, { target: { value: "curta demais" } });
    expect(enviar.disabled).toBe(true);
    expect(within(c).getByText(/Precisa de pelo menos 20/)).toBeTruthy();
    fireEvent.change(regra, { target: { value: "  Todo número diz o que mede, na própria lâmina.  " } });
    fireEvent.change(pergunta, { target: { value: "  Cada número diz o que mede na lâmina?  " } });
    fireEvent.click(within(c).getByLabelText("Sim é o defeito. Tira ponto do post."));
    fireEvent.change(within(c).getByLabelText(/Recado/), { target: { value: " Encurtei. " } });
    expect(enviar.disabled).toBe(false);
    fireEvent.click(enviar);

    expect(await screen.findByText(/Regra editada e aprovada/)).toBeTruthy();
    expect(pedidos).toEqual([
      {
        id: EXEMPLOS[0].id,
        acao: "editar_e_aprovar",
        principio: "Todo número diz o que mede, na própria lâmina.",
        pergunta: { texto: "Cada número diz o que mede na lâmina?", criterio: "historia", ruim_se_sim: true },
        comentario: "Encurtei.",
      },
    ]);
  });

  it("pergunta curta demais trava o envio; dá para aprovar só a regra, e a pergunta sai (null)", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    const c = cartao(P_NUMERO);
    clicar(c, "Editar e aprovar");
    const enviar = within(c).getByRole("button", { name: "Aprovar com esta edição" }) as HTMLButtonElement;
    fireEvent.change(within(c).getByLabelText("Pergunta do avaliador"), { target: { value: "curta" } });
    expect(enviar.disabled).toBe(true);
    fireEvent.click(within(c).getByLabelText("Aprovar só a regra, sem a pergunta do avaliador"));
    expect(within(c).queryByLabelText("Pergunta do avaliador")).toBeNull();
    expect(enviar.disabled).toBe(false);
    fireEvent.click(enviar);
    await screen.findByText(/Regra editada e aprovada/);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toHaveProperty("pergunta", null);
  });

  it("regra sem pergunta não mostra campo de pergunta nem manda o campo", async () => {
    const { pedidos } = servidor({ regras: [{ ...EXEMPLOS[0], pergunta: null }] });
    await abrirTela();
    const c = cartoes()[0];
    clicar(c, "Editar e aprovar");
    expect(within(c).queryByLabelText("Pergunta do avaliador")).toBeNull();
    fireEvent.click(within(c).getByRole("button", { name: "Aprovar com esta edição" }));
    await screen.findByText(/Regra editada e aprovada/);
    expect("pergunta" in pedidos[0]).toBe(false);
    expect("comentario" in pedidos[0]).toBe(false);
  });

  it("Cancelar e Esc fecham a edição sem mandar nada", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    const c = cartao(P_NUMERO);
    clicar(c, "Editar e aprovar");
    clicar(c, "Cancelar");
    expect(nomesDosBotoes(c)).toEqual(["Aprovar", "Editar e aprovar", "Recusar"]);
    clicar(c, "Editar e aprovar");
    fireEvent.keyDown(within(c).getByLabelText("A regra que o motor vai seguir"), { key: "Escape" });
    expect(nomesDosBotoes(c)).toEqual(["Aprovar", "Editar e aprovar", "Recusar"]);
    expect(pedidos).toEqual([]);
  });
});

describe("a tela /admin/regras: recusar e desligar", () => {
  it("Recusar manda o comentário; sem comentário, não manda o campo", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    clicar(cartao(P_NUMERO), "Recusar");
    expect(pedidos).toEqual([]);
    fireEvent.change(within(cartao(P_NUMERO)).getByLabelText("Quer dizer por quê? (opcional)"), { target: { value: "  Serve só para esse post.  " } });
    clicar(cartao(P_NUMERO), "Recusar esta regra");
    expect(await screen.findByText(/Regra recusada/)).toBeTruthy();

    clicar(cartao(P_PAPEL), "Recusar");
    clicar(cartao(P_PAPEL), "Recusar esta regra");
    await waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[0]).toEqual({ id: EXEMPLOS[0].id, acao: "recusar", comentario: "Serve só para esse post." });
    expect(pedidos[1]).toEqual({ id: EXEMPLOS[1].id, acao: "recusar" });
    expect("comentario" in pedidos[1]).toBe(false);
    await waitFor(() => expect(abas()[0]).toBe("Propostas 0"));
    expect(abas()[4]).toBe("Recusadas 3");
    expect(screen.getByText(/Nenhuma proposta esperando você/)).toBeTruthy();
  });

  it("uma regra aprovada, ainda sem prova, também pode ser recusada", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    fireEvent.click(aba("Aprovadas"));
    clicar(cartoes()[0], "Recusar");
    clicar(cartoes()[0], "Recusar esta regra");
    await screen.findByText(/Regra recusada/);
    expect(pedidos).toEqual([{ id: EXEMPLOS[2].id, acao: "recusar" }]);
  });

  it("Desligar pede confirmação, e só manda depois dela", async () => {
    const { pedidos } = servidor();
    await abrirTela();
    fireEvent.click(aba("Ligadas"));
    const c = cartoes()[0];
    clicar(c, "Desligar");
    expect(within(c).getByText("Desligar esta regra? O motor deixa de usá-la em até 1 minuto, em todas as contas.")).toBeTruthy();
    expect(pedidos).toEqual([]);
    fireEvent.change(within(c).getByLabelText("Quer dizer por quê? (opcional)"), { target: { value: "Piorou o roteiro." } });
    clicar(c, "Desligar esta regra");
    expect(await screen.findByText("Regra desligada. O motor deixa de usá-la em até 1 minuto.")).toBeTruthy();
    expect(pedidos).toEqual([{ id: EXEMPLOS[3].id, acao: "desligar", comentario: "Piorou o roteiro." }]);
    expect(abas()).toEqual(["Propostas 2", "Aprovadas 1", "Ligadas 0", "Reprovadas na prova 1", "Recusadas 1", "Desligadas 2"]);
  });
});

describe("a tela /admin/regras: quando algo dá errado", () => {
  it("409: a regra já foi decidida em outro lugar; a tela atualiza e avisa", async () => {
    const jaRecusada = { ...EXEMPLOS[0], estado: "recusada" as const, decidida_em: "2026-10-07T02:00:00.000Z" };
    servidor({ post: () => ({ status: 409, corpo: { erro: "Esta regra já foi decidida em outra aba.", regra: jaRecusada } }) });
    await abrirTela();
    clicar(cartao(P_NUMERO), "Aprovar");
    expect((await screen.findByRole("alert")).textContent).toContain("Esta regra já foi decidida em outra aba.");
    expect(screen.queryByRole("article", { name: P_NUMERO })).toBeNull();
    expect(abas()[0]).toBe("Propostas 1");
    expect(abas()[4]).toBe("Recusadas 2");
  });

  it("422: a edição caiu na trava; mostra os trechos e deixa o texto para corrigir", async () => {
    servidor({ post: () => ({ status: 422, corpo: { erro: "A regra traz um pedaço do post. Troque por uma regra geral.", achados: [{ trecho: "o 40% apareceu", de_onde: "frase da sua nota" }] } }) });
    await abrirTela();
    const c = cartao(P_NUMERO);
    clicar(c, "Editar e aprovar");
    fireEvent.change(within(c).getByLabelText("A regra que o motor vai seguir"), { target: { value: "O 40% apareceu e ninguém sabe do quê, então diga." } });
    clicar(c, "Aprovar com esta edição");
    const alerta = await within(c).findByRole("alert");
    expect(alerta.textContent).toContain("A regra traz um pedaço do post. Troque por uma regra geral.");
    expect(alerta.textContent).toContain("“o 40% apareceu” (frase da sua nota)");
    expect((within(c).getByLabelText("A regra que o motor vai seguir") as HTMLTextAreaElement).value).toBe("O 40% apareceu e ninguém sabe do quê, então diga.");
    expect((within(c).getByRole("button", { name: "Aprovar com esta edição" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("sem conexão ao decidir: avisa na regra e deixa tentar de novo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) => {
        if (init?.method === "POST") throw new TypeError("Failed to fetch");
        return responder({ corpo: { regras: EXEMPLOS, armazenamento: "banco", aviso: "" } });
      }),
    );
    await abrirTela();
    const c = cartao(P_NUMERO);
    clicar(c, "Aprovar");
    expect((await within(c).findByRole("alert")).textContent).toBe("Sem conexão. Tente de novo.");
    expect((within(c).getByRole("button", { name: "Aprovar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("rota ainda fora do ar: diz isso, em vez de mostrar uma lista vazia", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => Promise.reject(new Error("não é JSON")) })));
    render(<RegrasAdmin />);
    expect((await screen.findByRole("alert")).textContent).toBe("A rota de regras ainda não está no ar neste ambiente.");
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("banco sem a tabela: mostra a mensagem do servidor", async () => {
    servidor({ get: { status: 503, corpo: { erro: "A tabela de regras ainda não foi criada neste banco (migração 202610070220)." } } });
    render(<RegrasAdmin />);
    expect((await screen.findByRole("alert")).textContent).toContain("migração 202610070220");
  });
});

describe("a tela /admin/regras: avisos e vazio", () => {
  it("mostra o aviso do servidor (sem repetir o aviso padrão) e quantas regras ficaram de fora", async () => {
    servidor({ get: { corpo: { regras: [...EXEMPLOS, { id: "quebrada" }], armazenamento: "local", aviso: "As regras estão num arquivo local (sem banco): só valem neste computador." } } });
    const { container } = render(<RegrasAdmin />);
    await screen.findAllByRole("tab");
    expect(container.textContent).toContain("As regras estão num arquivo local (sem banco): só valem neste computador.");
    expect(container.textContent).not.toContain("Sem Supabase configurado");
    expect(container.textContent).toContain("1 regra veio num formato que a tela não entende e ficou de fora.");
    expect(abas()[0]).toBe("Propostas 2");
  });

  it("armazenamento local sem aviso do servidor mostra o aviso padrão do admin", async () => {
    servidor({ get: { corpo: { regras: EXEMPLOS, armazenamento: "local", aviso: "" } } });
    const { container } = render(<RegrasAdmin />);
    await screen.findAllByRole("tab");
    expect(container.textContent).toContain("Sem Supabase configurado");
  });

  it("aba vazia explica o que vai aparecer ali", async () => {
    servidor({ regras: [] });
    await abrirTela();
    expect(abas().every((a) => a?.endsWith(" 0"))).toBe(true);
    expect(screen.getByText(/Nenhuma proposta esperando você/)).toBeTruthy();
    fireEvent.click(aba("Ligadas"));
    expect(screen.getByText(/Nenhuma regra ligada ainda/)).toBeTruthy();
  });
});

describe("a tela /admin/regras: exemplos e menu", () => {
  it("os exemplos estão no formato do contrato e cobrem todos os estados", () => {
    for (const r of EXEMPLOS) {
      expect(regraMotorSchema.safeParse(r).success, r.principio).toBe(true);
      expect(regraDaTelaSchema.safeParse(r).success, r.principio).toBe(true);
    }
    expect(new Set(EXEMPLOS.map((r) => r.estado))).toEqual(new Set(ESTADOS_REGRA));
  });

  it("com ?exemplo=1, usa as regras de exemplo sem chamar a API, e dá para decidir nelas", async () => {
    window.history.pushState({}, "", "/admin/regras?exemplo=1");
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);
    render(<RegrasAdmin />);
    expect(await screen.findByText("Dados de exemplo: nada que você fizer aqui é salvo.")).toBeTruthy();
    await screen.findAllByRole("tab");
    clicar(cartao(P_NUMERO), "Aprovar");
    await screen.findByText(/Regra aprovada/);
    expect(abas()[0]).toBe("Propostas 1");
    expect(fn).not.toHaveBeenCalled();
  });

  it("o menu do admin tem o link Regras", async () => {
    const { AdminShell } = await import("@/components/admin/AdminShell");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
    render(
      <AdminShell titulo="Regras" subtitulo="">
        <p>conteúdo</p>
      </AdminShell>,
    );
    const link = within(screen.getByRole("navigation")).getByRole("link", { name: "Regras" });
    expect(link.getAttribute("href")).toBe("/admin/regras");
  });
});
