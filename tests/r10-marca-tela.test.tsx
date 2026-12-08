// @vitest-environment jsdom
// Rodada 10 (decisão do Maestro, regra do Bruno): a ficha da marca (brand/ficha.ts, da Forja) visível e editável em
// Sobre você, junto de Sua história. O interruptor "Posso citar concorrentes pelo nome" começa desligado: ligado, é o
// pedido por escrito que libera a guarda do portão. Grava pelo contexto da conta (PUT /api/conta/contexto).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SuaMarca } from "@/components/estudio/SuaMarca";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ENTENDIMENTO = {
  negocio: "Oficina de bicicletas no bairro.", segmento: "Serviços", publico: "Ciclistas da cidade", nicho: "outro",
  evidencias: [], duvidas: [], fonte: "ia",
  ficha: { posicionamento: "Oficina de bairro que explica o conserto.", tom: "Direto e próximo", porte: "pequena empresa", nunca_faria: ["Prometer conserto em 1 hora", "Falar mal de outra oficina"], concorrentes: ["Bike Center"] },
};
const dados = (ficha: Record<string, unknown> | null = ENTENDIMENTO.ficha) => ({
  objetivos: ["gerar_clientes"],
  frequencia_escolhida: "constante",
  contexto_empresa: { versao: 1, empresa: "Pedal Bom", revisao: 2, materiais: [], entendimento: { ...ENTENDIMENTO, ficha: ficha ?? undefined } },
});

function servidor(inicial: Record<string, unknown> | null, opcoes: { conflito?: Record<string, unknown> } = {}) {
  let atual = { dados: inicial, versao: 3 };
  let conflitar = !!opcoes.conflito;
  const puts: { versaoEsperada: number; dados: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const corpo = JSON.parse(String(init.body));
        puts.push(corpo);
        if (conflitar) {
          // Outra tela gravou antes: a versão mudou e a frequência também.
          conflitar = false;
          atual = { dados: { ...atual.dados, ...opcoes.conflito }, versao: 4 };
          return { ok: false, status: 409, json: async () => ({ codigo: "conflict", erro: "Versão mudou." }) };
        }
        atual = { dados: corpo.dados, versao: atual.versao + 1 };
        return { ok: true, status: 200, json: async () => atual };
      }
      return { ok: true, status: 200, json: async () => atual };
    }),
  );
  return puts;
}

const fichaGravada = (put: { dados: Record<string, unknown> }) =>
  (put.dados.contexto_empresa as { entendimento: { ficha: Record<string, unknown> } }).entendimento.ficha;

describe("Sua marca", () => {
  it("mostra posicionamento, tom e o que a marca nunca faria; o interruptor começa desligado", async () => {
    servidor(dados());
    const { container } = render(<SuaMarca />);
    expect(await screen.findByLabelText("Como a marca se posiciona")).toHaveProperty("value", ENTENDIMENTO.ficha.posicionamento);
    expect(screen.getByLabelText("Jeito de falar")).toHaveProperty("value", "Direto e próximo");
    const lista = screen.getByRole("list", { name: "O que a marca nunca faria" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
    const chave = screen.getByRole("switch", { name: "Posso citar concorrentes pelo nome" });
    expect(chave.getAttribute("aria-checked")).toBe("false");
    expect(container.querySelector("section#marca")).toBeTruthy();
    expect(container.textContent).not.toMatch(/—|grátis/i);
  });

  it("edita a lista e liga o interruptor; grava só a ficha, sem apagar o resto do contexto", async () => {
    const puts = servidor(dados());
    render(<SuaMarca />);
    await screen.findByLabelText("Jeito de falar");
    fireEvent.click(screen.getByRole("button", { name: "Tirar: Falar mal de outra oficina" }));
    fireEvent.change(screen.getByLabelText("Acrescentar à lista"), { target: { value: "Usar gíria pesada" } });
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar" }));
    fireEvent.click(screen.getByRole("switch", { name: "Posso citar concorrentes pelo nome" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].versaoEsperada).toBe(3);
    expect(fichaGravada(puts[0])).toEqual({ ...ENTENDIMENTO.ficha, nunca_faria: ["Prometer conserto em 1 hora", "Usar gíria pesada"], cita_concorrente: true, editada_pelo_founder: true });
    expect(puts[0].dados.frequencia_escolhida).toBe("constante");
    expect((puts[0].dados.contexto_empresa as { entendimento: { negocio: string } }).entendimento.negocio).toBe(ENTENDIMENTO.negocio);
    expect((await screen.findByRole("status")).textContent).toMatch(/Pronto/);
  });

  it("outra tela gravou antes: relê e grava a ficha por cima do que mudou", async () => {
    const puts = servidor(dados(), { conflito: { frequencia_escolhida: "intenso" } });
    render(<SuaMarca />);
    fireEvent.change(await screen.findByLabelText("Jeito de falar"), { target: { value: "Calmo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1].versaoEsperada).toBe(4);
    expect(puts[1].dados.frequencia_escolhida).toBe("intenso");
    expect(fichaGravada(puts[1]).tom).toBe("Calmo");
  });

  it("até 6 itens na lista", async () => {
    servidor(dados({ ...ENTENDIMENTO.ficha, nunca_faria: ["a", "b", "c", "d", "e", "f"] }));
    render(<SuaMarca />);
    await screen.findByLabelText("Jeito de falar");
    expect((screen.getByRole("button", { name: "Acrescentar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("contexto sem ficha: os campos aparecem vazios para escrever", async () => {
    servidor(dados(null));
    render(<SuaMarca />);
    expect(await screen.findByLabelText("Como a marca se posiciona")).toHaveProperty("value", "");
    expect(screen.getByRole("switch", { name: "Posso citar concorrentes pelo nome" }).getAttribute("aria-checked")).toBe("false");
  });

  it("sem empresa confirmada (ou sem conta), a seção não aparece", async () => {
    servidor({ objetivos: ["gerar_clientes"] });
    const { container } = render(<SuaMarca />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("Sua marca no celular (auditoria da noite, A7)", () => {
  it("campos de várias linhas com cantos normais (a borda de pílula cortava a 2ª linha)", async () => {
    servidor(dados());
    render(<SuaMarca />);
    const posiciona = await screen.findByLabelText("Como a marca se posiciona");
    const jeito = screen.getByLabelText("Jeito de falar");
    expect(jeito.tagName).toBe("TEXTAREA");
    for (const c of [posiciona, jeito]) expect(c.className).not.toMatch(/rounded-full|rounded-3xl/);
  });

  it("sem site, não fala em 'o que lemos do seu site'", async () => {
    servidor({ ...dados(), contexto_empresa: { ...dados().contexto_empresa, empresa: "sem-site.social.ai/pata-mansa" } });
    render(<SuaMarca />);
    await screen.findByLabelText("Jeito de falar");
    expect(screen.queryByText(/lemos do seu site/)).toBeNull();
    expect(screen.getByText(/O que você contou da sua marca/)).toBeTruthy();
  });

  it("com o interruptor, 'citar concorrente pelo nome' sai da lista 'nunca faria' (e não volta ao salvar)", async () => {
    const puts = servidor(dados({ ...ENTENDIMENTO.ficha, nunca_faria: ["Prometer conserto em 1 hora", "Citar concorrente pelo nome"] }));
    render(<SuaMarca />);
    const lista = await screen.findByRole("list", { name: "O que a marca nunca faria" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(1);
    expect(within(lista).queryByText(/concorrente/i)).toBeNull();
    fireEvent.change(screen.getByLabelText("Jeito de falar"), { target: { value: "Calmo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).nunca_faria).toEqual(["Prometer conserto em 1 hora"]);
  });

  it("os interruptores (citar concorrente e fala regional) têm área de toque de 44 px", async () => {
    servidor(dados());
    render(<SuaMarca />);
    const chaves = await screen.findAllByRole("switch");
    expect(chaves).toHaveLength(2);
    for (const chave of chaves) {
      expect(chave.className).toMatch(/\bmin-h-11\b|\bh-11\b/);
      expect(chave.className).toMatch(/\bmin-w-11\b|\bw-1[2-9]\b/);
    }
  });
});
