// @vitest-environment jsdom
// Rodada 19, Onda 2 (Vitral): "Frases que clientes já disseram" em Sobre você. O founder acrescenta, edita e apaga a frase que um cliente
// disse de verdade, ligada à história dela; a tela grava `falas_reais` no contexto da conta (PUT /api/conta/contexto) sem tocar no resto.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SuasFalas } from "@/components/estudio/SuasFalas";
import { limparFalasReais } from "@/components/estudio/useFalasReais";
import type { ItemMemoria } from "@/lib/client/memoria";
import type { FalaReal } from "@/lib/motor/contrato";

afterEach(() => {
  cleanup();
  limparFalasReais();
  vi.unstubAllGlobals();
});

const FALA: FalaReal = { id: "f-aparelho", caso: "A cliente que ia trocar o aparelho que pingava", fala: "Eu já ia comprar outro, achei que tinha acabado.", quem: "uma cliente", pode_citar_nome: false, origem: "aprovacao" };

function servidor(falas: FalaReal[] | undefined, extra: Record<string, unknown> = { objetivos: ["gerar_clientes"] }, falhaNaLeitura = false) {
  let atual = { dados: { ...extra, ...(falas ? { falas_reais: falas } : {}) } as Record<string, unknown>, versao: 3 };
  const puts: { versaoEsperada: number; dados: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const corpo = JSON.parse(String(init.body));
        puts.push(corpo);
        atual = { dados: corpo.dados, versao: atual.versao + 1 };
        return { ok: true, status: 200, json: async () => atual };
      }
      if (falhaNaLeitura) return { ok: false, status: 401, json: async () => ({ erro: "Sua sessão acabou." }) };
      return { ok: true, status: 200, json: async () => atual };
    }),
  );
  return puts;
}

const item = (id: string, tipo: ItemMemoria["tipo"], texto: string, ativo = true): ItemMemoria => ({
  id,
  perfil: "founder",
  tipo,
  texto,
  texto_original: null,
  fonte: "manual",
  fonte_id: null,
  usado_em_posts: 0,
  ultimo_uso: null,
  ativo,
  criado_em: "2026-10-01T10:00:00Z",
  atualizado_em: "2026-10-01T10:00:00Z",
});
const MEMORIA = [
  item("m-hist", "historia", "A cliente que quase desistiu no primeiro mês e hoje indica a gente para as amigas."),
  item("m-op", "opiniao", "Desconto na primeira compra atrai o cliente errado."),
  item("m-velha", "historia", "Uma história desativada que não deve aparecer na lista.", false),
];

const falasGravadas = (put: { dados: Record<string, unknown> }) => put.dados.falas_reais as FalaReal[];
async function abrir(falas: FalaReal[] | undefined, memoria: ItemMemoria[] = [], extra?: Record<string, unknown>) {
  const puts = servidor(falas, extra);
  const r = render(<SuasFalas memoria={memoria} />);
  await screen.findByRole("heading", { name: "Frases que clientes já disseram" });
  await waitFor(() => expect(screen.queryByRole("status", { name: "Carregando as suas frases" })).toBeNull());
  return { puts, ...r };
}
function preencher(campos: { caso?: string; fala?: string; quem?: string }) {
  if (campos.caso !== undefined) fireEvent.change(screen.getByLabelText("De que história é esta frase?"), { target: { value: campos.caso } });
  if (campos.fala !== undefined) fireEvent.change(screen.getByLabelText("O que a pessoa disse, do jeito que disse"), { target: { value: campos.fala } });
  if (campos.quem !== undefined) fireEvent.change(screen.getByLabelText("Quem disse?"), { target: { value: campos.quem } });
}

describe("Sobre você: frases de clientes", () => {
  it("sem nenhuma frase, explica por que pedimos e oferece acrescentar", async () => {
    const { container } = await abrir(undefined);
    expect(container.textContent).toContain("O post não inventa o que um cliente disse. Com uma frase de verdade, ele fica mais vivo.");
    expect(container.textContent).toContain("A frase só volta em posts que contam essa mesma história.");
    expect(screen.getByRole("button", { name: "Acrescentar uma frase" })).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("acrescentar: pede o caso, a fala e quem disse, guarda no contexto sem apagar o resto e mostra a frase", async () => {
    const { puts } = await abrir(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    expect(screen.getByLabelText("De que história é esta frase?")).toBeTruthy();
    expect(screen.getByText(/Conte em uma linha, como: a cliente que achou que o aparelho tinha acabado\./)).toBeTruthy();
    expect(screen.getByText(/Copie as palavras dela, sem arrumar\./)).toBeTruthy();
    expect(screen.getByText("Uma cliente, o gestor, um paciente. Sem o nome.")).toBeTruthy();
    // nome só abre com a caixa
    expect(screen.queryByLabelText("Nome")).toBeNull();
    preencher({ caso: FALA.caso, fala: FALA.fala, quem: "uma cliente" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].versaoEsperada).toBe(3);
    expect(puts[0].dados.objetivos).toEqual(["gerar_clientes"]);
    const [gravada] = falasGravadas(puts[0]);
    expect(gravada).toMatchObject({ caso: FALA.caso, fala: FALA.fala, quem: "uma cliente", pode_citar_nome: false });
    expect(gravada.id).toBeTruthy();
    expect("origem" in gravada).toBe(false);
    expect("nome" in gravada).toBe(false);
    expect(await screen.findByText(`“${FALA.fala}”`)).toBeTruthy();
    // o formulário fechou e o botão voltou
    expect(screen.queryByLabelText("De que história é esta frase?")).toBeNull();
    expect(screen.getByRole("button", { name: "Acrescentar outra frase" })).toBeTruthy();
  });

  it("falta preencher: não grava, diz o que falta e leva o foco ao primeiro campo", async () => {
    const { puts } = await abrir(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    expect((await screen.findAllByRole("alert")).map((a) => a.textContent)).toEqual([
      "Conte em uma linha de que história é esta frase.",
      "Escreva a frase do jeito que foi dita.",
      "Diga quem falou, sem o nome: uma cliente, o gestor.",
    ]);
    expect(document.activeElement).toBe(screen.getByLabelText("De que história é esta frase?"));
    expect(screen.getByLabelText("De que história é esta frase?").getAttribute("aria-invalid")).toBe("true");
    expect(puts).toHaveLength(0);
  });

  it("a caixa do nome abre o campo, pede o nome marcada, e grava pode_citar_nome com o nome", async () => {
    const { puts } = await abrir(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    preencher({ caso: FALA.caso, fala: FALA.fala, quem: "uma cliente" });
    const caixa = screen.getByRole("checkbox", { name: "Posso citar este cliente pelo nome" }) as HTMLInputElement;
    expect(caixa.checked).toBe(false);
    fireEvent.click(caixa);
    expect(screen.getByText("Se você marcar, o post pode dizer o nome. Se não marcar, o post diz só “uma cliente”.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Escreva o nome ou desmarque a caixa.");
    expect(puts).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Marina" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(falasGravadas(puts[0])[0]).toMatchObject({ nome: "Marina", pode_citar_nome: true });
    expect((await screen.findByRole("list")).textContent).toContain("uma cliente, Marina");
  });

  it("avisa quando o nome está na frase e a caixa não está marcada", async () => {
    await abrir(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    preencher({ caso: FALA.caso, fala: "A Marina disse que já ia comprar outro.", quem: "uma cliente" });
    expect(screen.queryByText(/Sem marcar a caixa/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Posso citar este cliente pelo nome" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Marina" } });
    expect(screen.queryByText(/Sem marcar a caixa/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Posso citar este cliente pelo nome" }));
    expect(screen.getByText("O nome aparece na frase. Sem marcar a caixa, esta frase não entra nos posts.")).toBeTruthy();
  });

  it("liga a frase a uma história já contada: só as ativas que contam história, e grava o memoria_id", async () => {
    const { puts } = await abrir(undefined, MEMORIA);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    const lista = screen.getByLabelText(/Esta frase é de qual história que você já contou\?/) as HTMLSelectElement;
    const opcoes = within(lista).getAllByRole("option").map((o) => o.textContent);
    expect(opcoes).toHaveLength(2);
    expect(opcoes[0]).toBe("Nenhuma em especial");
    expect(opcoes[1]).toMatch(/^A cliente que quase desistiu/);
    preencher({ caso: "A cliente que quase desistiu", fala: "Quase cancelei no primeiro mês.", quem: "uma cliente" });
    fireEvent.change(lista, { target: { value: "m-hist" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(falasGravadas(puts[0])[0].memoria_id).toBe("m-hist");
    expect((await screen.findByRole("list")).textContent).toContain("Ligada a: A cliente que quase desistiu");
  });

  it("sem história contada na memória, o campo da ligação nem aparece", async () => {
    await abrir(undefined, [item("m-op", "opiniao", "Desconto atrai o cliente errado.")]);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    expect(screen.queryByLabelText(/qual história que você já contou/)).toBeNull();
  });

  it("mostra as frases guardadas: a fala entre aspas, quem disse, a história e de onde veio", async () => {
    const { container } = await abrir([FALA, { ...FALA, id: "f2", fala: "Pode me chamar de Paulo, eu indico.", quem: "o gestor", nome: "Paulo", pode_citar_nome: true, origem: "onboarding" }]);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.textContent).toContain(`“${FALA.fala}”`);
    expect(container.textContent).toContain("uma cliente. Na história: A cliente que ia trocar o aparelho que pingava");
    expect(container.textContent).toContain("Sem o nome nos posts · Contada ao aprovar um post");
    expect(container.textContent).toContain("o gestor, Paulo.");
    expect(container.textContent).toContain("Pode citar o nome · Contada ao montar a sua conta");
  });

  it("editar: abre a frase no formulário, troca só o que mudou, mantém o id e a origem", async () => {
    const { puts } = await abrir([FALA]);
    fireEvent.click(screen.getByRole("button", { name: /^Editar: / }));
    expect(screen.getByLabelText("O que a pessoa disse, do jeito que disse")).toHaveProperty("value", FALA.fala);
    preencher({ fala: "Achei que o aparelho tinha acabado, ia comprar outro." });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    const lista = falasGravadas(puts[0]);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: "f-aparelho", origem: "aprovacao", fala: "Achei que o aparelho tinha acabado, ia comprar outro.", caso: FALA.caso });
    expect(await screen.findByText("“Achei que o aparelho tinha acabado, ia comprar outro.”")).toBeTruthy();
  });

  it("cancelar a edição não grava e devolve o foco ao Editar", async () => {
    const { puts } = await abrir([FALA]);
    fireEvent.click(screen.getByRole("button", { name: /^Editar: / }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(puts).toHaveLength(0);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Editar: / })));
  });

  it("apagar pede confirmação na própria linha e só então grava a lista sem a frase", async () => {
    const { puts } = await abrir([FALA, { ...FALA, id: "f2", fala: "Outra frase de outro cliente." }]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Apagar: / })[0]);
    expect(puts).toHaveLength(0);
    expect(screen.getByText("Apagar esta frase?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(falasGravadas(puts[0]).map((f) => f.id)).toEqual(["f2"]);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
  });

  it("manter desfaz a confirmação sem gravar", async () => {
    const { puts } = await abrir([FALA]);
    fireEvent.click(screen.getByRole("button", { name: /^Apagar: / }));
    fireEvent.click(screen.getByRole("button", { name: "Manter" }));
    expect(screen.queryByText("Apagar esta frase?")).toBeNull();
    expect(puts).toHaveLength(0);
  });

  it("falha ao gravar: mantém o formulário aberto com o que escreveu e diz o que houve", async () => {
    const puts = servidor(undefined);
    (fetch as unknown as { mockImplementation: (f: unknown) => void }).mockImplementation(async (_u: string, init?: RequestInit) => {
      if (init?.method === "PUT") return { ok: false, status: 503, json: async () => ({ erro: "fora do ar" }) };
      return { ok: true, status: 200, json: async () => ({ dados: {}, versao: 1 }) };
    });
    render(<SuasFalas />);
    fireEvent.click(await screen.findByRole("button", { name: "Acrescentar uma frase" }));
    preencher({ caso: FALA.caso, fala: FALA.fala, quem: "uma cliente" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para guardar agora. Tente de novo.");
    expect(screen.getByLabelText("O que a pessoa disse, do jeito que disse")).toHaveProperty("value", FALA.fala);
    expect(puts).toHaveLength(0);
  });

  it("no máximo 30: com 30 guardadas, o botão vira o aviso", async () => {
    const cheia = Array.from({ length: 30 }, (_, i) => ({ ...FALA, id: `f${i}`, fala: `Frase número ${i} de um cliente` }));
    const { container } = await abrir(cheia);
    expect(screen.queryByRole("button", { name: /Acrescentar/ })).toBeNull();
    expect(container.textContent).toContain("Você guardou o máximo, 30 frases. Apague alguma para acrescentar outra.");
  });

  it("sem sessão ou sem a rota (a leitura falha), o bloco não aparece", async () => {
    servidor(undefined, {}, true);
    const { container } = render(<SuasFalas />);
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("o texto da tela não traz travessão nem a palavra grátis", async () => {
    const { container } = await abrir([FALA], MEMORIA);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar outra frase" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Posso citar este cliente pelo nome" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    expect(container.textContent).not.toMatch(/—|gr[aá]tis|free/i);
  });
});
