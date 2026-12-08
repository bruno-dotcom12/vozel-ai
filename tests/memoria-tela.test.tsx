// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TelaMemoria } from "@/components/estudio/Memoria";
import { AbasBaixo, abasDoPainel } from "@/components/estudio/abas";
import type { ItemMemoria } from "@/lib/memoria/contrato";

const ID = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;

function item(n: number, extra: Partial<ItemMemoria>): ItemMemoria {
  return {
    id: ID(n),
    perfil: "founder",
    tipo: "historia",
    texto: `Item ${n}`,
    texto_original: null,
    fonte: "manual",
    fonte_id: null,
    usado_em_posts: 0,
    ultimo_uso: null,
    ativo: true,
    criado_em: "2026-09-28T12:00:00.000Z",
    atualizado_em: "2026-09-28T12:00:00.000Z",
    ...extra,
  };
}

const HISTORIA = item(1, { texto: "Perdi um cliente grande por demorar a responder", fonte: "onboarding", usado_em_posts: 2 });
const OPINIAO = item(2, { tipo: "opiniao", texto: "Post todo dia não adianta", fonte: "fala", usado_em_posts: 1 });
const NUMERO = item(3, { tipo: "dado", perfil: "empresa", texto: "Faltas caíram de 30% para 8%", fonte: "material" });

type Resposta = { status?: number; corpo: unknown };
/** Servidor de mentira da memória: guarda os itens e responde como as rotas /api/conta/memoria. */
function servidor(inicial: ItemMemoria[], opcoes: { estilo?: unknown; aoContar?: (texto: string) => ItemMemoria[] } = {}) {
  let itens = [...inicial];
  const chamadas: { metodo: string; caminho: string; corpo?: unknown }[] = [];
  const responder = (r: Resposta) => {
    const status = r.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => r.corpo };
  };
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    const caminho = String(entrada);
    const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ metodo, caminho, corpo });
    // "Perfis que você admira" (Rodada 6) lê o contexto da conta.
    if (caminho === "/api/conta/contexto") return responder({ corpo: { dados: null, versao: 0 } });
    if (caminho.startsWith("/api/conta/memoria?") && metodo === "GET") return responder({ corpo: { itens, estilo: opcoes.estilo ?? {} } });
    if (caminho === "/api/conta/memoria" && metodo === "POST") {
      const novos = opcoes.aoContar?.(corpo.texto) ?? [];
      itens = [...novos, ...itens];
      return responder({ status: 201, corpo: { extraidos: novos.length, inseridos: novos.length, ids: novos.map((i) => i.id), estilo: false } });
    }
    const id = caminho.split("/").pop()!;
    const atual = itens.find((i) => i.id === id);
    if (!atual) return responder({ status: 404, corpo: { codigo: "not_found", erro: "Item não encontrado." } });
    if (metodo === "PATCH") {
      if (corpo.texto && itens.some((i) => i.id !== id && i.texto === corpo.texto)) return responder({ status: 409, corpo: { codigo: "duplicate_memory", erro: "x" } });
      const novo = { ...atual, ...corpo };
      itens = itens.map((i) => (i.id === id ? novo : i));
      return responder({ corpo: { item: novo } });
    }
    if (metodo === "DELETE") {
      itens = itens.filter((i) => i.id !== id);
      return responder({ corpo: { ok: true } });
    }
    return responder({ status: 405, corpo: {} });
  });
  vi.stubGlobal("fetch", fn);
  return { chamadas, itens: () => itens };
}

const linha = (texto: string) => screen.getByText(texto).closest("li") as HTMLElement;

/** Os grupos da memória começam recolhidos: abre todos os que estão na tela. */
function abrir() {
  for (const b of screen.queryAllByRole("button").filter((b) => b.getAttribute("aria-controls")?.startsWith("itens-") && b.getAttribute("aria-expanded") === "false")) fireEvent.click(b);
}
async function carregadaEAberta() {
  await screen.findByRole("heading", { name: "O que você já contou" });
  abrir();
}
const abrirLivre = () => fireEvent.click(screen.getByRole("button", { name: /Prefere falar livre/ }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("tela 'O que sabemos sobre você'", () => {
  it("lista por tipo, com a origem em linguagem simples, o uso em posts e o estilo só para ler", async () => {
    servidor([HISTORIA, OPINIAO, NUMERO], {
      estilo: { founder: { tom: "direto e informal", palavras_que_usa: ["cliente", "na real"], palavras_proibidas: ["disruptivo"], ganchos_preferidos: [], tamanho_frase: "curta", emojis: false } },
    });
    render(<TelaMemoria />);
    expect(screen.getByRole("heading", { name: "O que sabemos sobre você" })).toBeTruthy();
    await carregadaEAberta();

    expect(screen.getByRole("heading", { name: /^Histórias/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Opiniões/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Números/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Objeções/ })).toBeNull();

    expect(within(linha(HISTORIA.texto)).getByText("do onboarding")).toBeTruthy();
    expect(within(linha(HISTORIA.texto)).getByText("Entrou em 2 posts")).toBeTruthy();
    expect(within(linha(OPINIAO.texto)).getByText("da sua fala")).toBeTruthy();
    expect(within(linha(OPINIAO.texto)).getByText("Entrou em 1 post")).toBeTruthy();
    expect(within(linha(NUMERO.texto)).getByText("de um material")).toBeTruthy();
    expect(within(linha(NUMERO.texto)).getByText("Ainda não entrou em post")).toBeTruthy();

    // O que aprendemos e o jeito de escrever ficam recolhidos no fim da página.
    expect(screen.queryByRole("heading", { name: "Seu jeito de escrever" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "O que aprendemos com as suas escolhas" }));
    expect(screen.getByRole("heading", { name: "Seu jeito de escrever" })).toBeTruthy();
    expect(screen.getByText("direto e informal")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Palavras que você usa" })).getByText("na real")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Palavras que você evita" })).getByText("disruptivo")).toBeTruthy();
    // Estilo é só para ler: nenhum campo nele.
    expect(within(screen.getByRole("heading", { name: "Seu jeito de escrever" }).closest("section")!).queryByRole("textbox")).toBeNull();
  });

  it("filtra entre você e a empresa", async () => {
    servidor([HISTORIA, OPINIAO, NUMERO]);
    render(<TelaMemoria />);
    await carregadaEAberta();
    fireEvent.click(screen.getByRole("button", { name: /^Empresa/ }));
    abrir();
    expect(screen.queryByText(HISTORIA.texto)).toBeNull();
    expect(screen.getByText(NUMERO.texto)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Você/ }));
    abrir();
    expect(screen.getByText(HISTORIA.texto)).toBeTruthy();
    expect(screen.getByText(OPINIAO.texto)).toBeTruthy();
    expect(screen.queryByText(NUMERO.texto)).toBeNull();
    expect(screen.getByRole("button", { name: /^Você/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("edita o texto no lugar e mostra o aviso de item repetido", async () => {
    const s = servidor([HISTORIA, OPINIAO]);
    render(<TelaMemoria />);
    await carregadaEAberta();

    fireEvent.click(within(linha(HISTORIA.texto)).getByRole("button", { name: "Editar" }));
    const campo = screen.getByLabelText("Corrigir o item") as HTMLTextAreaElement;
    expect(campo.value).toBe(HISTORIA.texto);
    fireEvent.change(campo, { target: { value: OPINIAO.texto } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Já existe um item com esse texto.");

    fireEvent.change(campo, { target: { value: "Perdi um cliente grande porque demorei dois dias" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByText("Perdi um cliente grande porque demorei dois dias");
    expect(screen.queryByLabelText("Corrigir o item")).toBeNull();
    expect(s.chamadas.at(-1)).toEqual({ metodo: "PATCH", caminho: `/api/conta/memoria/${HISTORIA.id}`, corpo: { texto: "Perdi um cliente grande porque demorei dois dias" } });

    // Cancelar volta ao texto salvo sem chamar o servidor.
    const antes = s.chamadas.length;
    fireEvent.click(within(linha(OPINIAO.texto)).getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Corrigir o item"), { target: { value: "outra coisa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText(OPINIAO.texto)).toBeTruthy();
    expect(s.chamadas.length).toBe(antes);
  });

  it("desativa e ativa de novo", async () => {
    const s = servidor([HISTORIA]);
    render(<TelaMemoria />);
    await carregadaEAberta();
    fireEvent.click(screen.getByRole("button", { name: "Desativar" }));
    await within(linha(HISTORIA.texto)).findByText("desativado, fica fora dos posts");
    expect(s.chamadas.at(-1)).toMatchObject({ metodo: "PATCH", corpo: { ativo: false } });
    fireEvent.click(screen.getByRole("button", { name: "Ativar" }));
    await waitFor(() => expect(screen.queryByText("desativado, fica fora dos posts")).toBeNull());
    expect(s.chamadas.at(-1)).toMatchObject({ metodo: "PATCH", corpo: { ativo: true } });
  });

  it("apaga só depois de confirmar na própria linha", async () => {
    const confirmar = vi.spyOn(window, "confirm");
    const s = servidor([HISTORIA, OPINIAO]);
    render(<TelaMemoria />);
    await carregadaEAberta();

    fireEvent.click(within(linha(HISTORIA.texto)).getByRole("button", { name: "Apagar" }));
    expect(within(linha(HISTORIA.texto)).getByText(/Apagar de vez\?/)).toBeTruthy();
    fireEvent.click(within(linha(HISTORIA.texto)).getByRole("button", { name: "Cancelar" }));
    expect(s.chamadas.some((c) => c.metodo === "DELETE")).toBe(false);

    fireEvent.click(within(linha(HISTORIA.texto)).getByRole("button", { name: "Apagar" }));
    fireEvent.click(within(linha(HISTORIA.texto)).getByRole("button", { name: "Sim, apagar" }));
    await waitFor(() => expect(screen.queryByText(HISTORIA.texto)).toBeNull());
    expect(s.chamadas.at(-1)).toMatchObject({ metodo: "DELETE", caminho: `/api/conta/memoria/${HISTORIA.id}` });
    expect(screen.getByText(OPINIAO.texto)).toBeTruthy();
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("vazio: convida a contar; contar algo novo guarda e mostra os itens novos", async () => {
    const novo = item(9, { tipo: "cliente", texto: "Uma clínica voltou depois de testar a planilha" });
    const s = servidor([], { aoContar: () => [novo] });
    render(<TelaMemoria />);
    expect(await screen.findByRole("heading", { name: "Ainda não guardamos nada sobre você" })).toBeTruthy();

    const guardar = screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);
    // A porta principal é a entrevista em conversa: com uma pergunta aberta, "Contar a primeira" leva até a resposta.
    fireEvent.click(screen.getByRole("button", { name: "Contar a primeira" }));
    expect(document.activeElement?.closest("#parte-entrevista")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Grave o que quiser"), { target: { value: "Uma clínica cancelou e voltou depois de testar a planilha dela." } });
    fireEvent.click(guardar);
    expect(await screen.findByText("Pronto. Guardamos 1 item novo.")).toBeTruthy();
    expect(within(linha(novo.texto)).getByText("novo")).toBeTruthy();
    expect(within(linha(novo.texto)).getByText("você escreveu")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Clientes/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ainda não guardamos nada sobre você" })).toBeNull();
    expect(s.chamadas.find((c) => c.metodo === "POST")?.corpo).toEqual({ texto: "Uma clínica cancelou e voltou depois de testar a planilha dela." });
    expect((screen.getByLabelText("Grave o que quiser") as HTMLTextAreaElement).value).toBe("");
  });

  it("texto que não rende item novo avisa sem erro; falha no servidor vira mensagem clara", async () => {
    servidor([HISTORIA], { aoContar: () => [] });
    render(<TelaMemoria />);
    await carregadaEAberta();
    abrirLivre();
    fireEvent.change(screen.getByLabelText("Grave o que quiser"), { target: { value: "Perdi um cliente grande por demorar a responder" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/Nada novo entrou/)).toBeTruthy();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    fireEvent.change(screen.getByLabelText("Grave o que quiser"), { target: { value: "Outra coisa que aconteceu" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Sem conexão/);
  });
});

describe("aba 'Sobre você'", () => {
  it("só entra na barra com a conta", () => {
    render(<AbasBaixo aba="hoje" onAba={vi.fn()} pendentes={0} abas={abasDoPainel(false)} />);
    expect(screen.queryByRole("button", { name: /Sobre você/ })).toBeNull();
    cleanup();
    const onAba = vi.fn();
    render(<AbasBaixo aba="hoje" onAba={onAba} pendentes={0} abas={abasDoPainel(true)} />);
    fireEvent.click(screen.getByRole("button", { name: /Sobre você/ }));
    expect(onAba).toHaveBeenCalledWith("memoria");
  });
});

describe("aba 'Sobre você' redesenhada", () => {
  it("o topo diz o que já sabemos em números simples", async () => {
    servidor([HISTORIA, OPINIAO, NUMERO]);
    render(<TelaMemoria />);
    await carregadaEAberta();
    expect(screen.getByRole("heading", { name: "O que sabemos sobre você" }).parentElement!.textContent).toContain("Guardamos 3 coisas que você contou, e 2 já entraram em posts.");
    expect(screen.getByRole("button", { name: "Contar mais" })).toBeTruthy();
  });

  it("'Grave o que quiser' tem sugestões de assunto que mudam o exemplo do campo", async () => {
    servidor([HISTORIA]);
    render(<TelaMemoria />);
    await carregadaEAberta();
    abrirLivre();
    const campo = screen.getByLabelText("Grave o que quiser") as HTMLTextAreaElement;
    fireEvent.click(screen.getByRole("button", { name: "Um cliente desta semana" }));
    expect(campo.placeholder).toMatch(/quase cancelou/);
    expect(screen.getByRole("button", { name: "Um cliente desta semana" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("página curta: atalhos para as três partes, grupos e 'falar livre' recolhidos até pedir", async () => {
    servidor([HISTORIA, OPINIAO, NUMERO]);
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "O que você já contou" });
    const partes = screen.getByRole("navigation", { name: "Partes desta página" });
    expect(within(partes).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["#parte-entrevista", "#ficha", "#marca", "#parte-fotos", "#parte-redes", "#parte-admirados", "#pauta-domingo", "#parte-contou"]);
    expect(screen.queryByText(HISTORIA.texto)).toBeNull();
    expect(screen.queryByLabelText("Grave o que quiser")).toBeNull();
    const grupo = screen.getByRole("button", { name: /^Histórias/ });
    fireEvent.click(grupo);
    expect(grupo.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(HISTORIA.texto)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Contar mais" }));
    expect(await screen.findByLabelText("Grave o que quiser")).toBeTruthy();
  });

  it("link #memoria-<id> (o Veio de do cartão) abre o grupo do item, mesmo além do Ver mais", async () => {
    const opinioes = [1, 2, 3, 4, 5].map((n) => item(20 + n, { texto: `Opinião ${n}`, tipo: "opiniao" }));
    servidor(opinioes);
    window.history.replaceState(null, "", `/app?aba=memoria#memoria-${ID(25)}`);
    render(<TelaMemoria />);
    const alvo = await screen.findByText("Opinião 5");
    expect(alvo.closest("li")!.id).toBe(`memoria-${ID(25)}`);
    expect(screen.getByRole("button", { name: /^Opiniões/ }).getAttribute("aria-expanded")).toBe("true");
    window.history.replaceState(null, "", "/");
  });

  it("o Veio de do cartão (evento do painel) abre o grupo do item e ele fica na tela", async () => {
    const { EVENTO_IR_PARA } = await import("@/components/estudio/SuasFotos");
    const opinioes = [1, 2, 3, 4, 5].map((n) => item(30 + n, { texto: `Opinião ${n}`, tipo: "opiniao" }));
    servidor([HISTORIA, ...opinioes]);
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "O que você já contou" });
    expect(screen.queryByText("Opinião 5")).toBeNull();
    window.dispatchEvent(new CustomEvent(EVENTO_IR_PARA, { detail: `memoria-${ID(35)}` }));
    const alvo = await screen.findByText("Opinião 5");
    expect(alvo.closest("li")!.id).toBe(`memoria-${ID(35)}`);
    expect(screen.getByRole("button", { name: /^Opiniões/ }).getAttribute("aria-expanded")).toBe("true");
    // Outros grupos seguem recolhidos.
    expect(screen.queryByText(HISTORIA.texto)).toBeNull();
  });

  it("grupo com muitos itens abre com 'Ver mais'", async () => {
    servidor([1, 2, 3, 4, 5].map((n) => item(10 + n, { texto: `Opinião ${n}`, tipo: "opiniao" })));
    render(<TelaMemoria />);
    await carregadaEAberta();
    expect(screen.queryByText("Opinião 5")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver mais 1" }));
    expect(screen.getByText("Opinião 5")).toBeTruthy();
  });
});
