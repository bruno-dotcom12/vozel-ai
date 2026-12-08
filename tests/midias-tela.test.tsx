// @vitest-environment jsdom
// Fotos do founder: o cliente das rotas da Lente (lotes, arquivo grande, linguagem simples) e a tela "Suas fotos".
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PainelFotos } from "@/components/editor/PaineisPost";
import { cenaDeExemplo } from "@/components/editor/cena-exemplo";
import { SuasFotos } from "@/components/estudio/SuasFotos";
import { DEMOS } from "@/lib/engine/demo";
import { descreverMidia, emLotes, enviarFotos, MAX_CORPO_ENVIO, resumoDoEnvio, selosDaMidia, type Midia } from "@/lib/client/midias";

const midia = (n: number, extra: Partial<Midia> = {}): Midia => ({
  id: `m${n}`,
  origem: "upload",
  url: `https://exemplo.supabase.co/m${n}.jpg`,
  largura: 1600,
  altura: 2000,
  status: "analisada",
  erro: null,
  analise: {
    pessoas: "desconhecido",
    quantas_pessoas: 1,
    ambiente: "consultório",
    marca_visivel: false,
    clima: "calmo",
    descricao: `Pessoa atendendo no consultório ${n}`,
    rosto: { x: 0.4, y: 0.2, w: 0.2, h: 0.2 },
    foco: { x: 0.5, y: 0.3 },
    serve_para: ["capa", "bastidor"],
    qualidade: 4,
    texto_na_imagem: null,
    ideia_de_post: "Contar como é o primeiro atendimento",
  },
  marcacao: null,
  usada_em: 0,
  criado_em: "2026-09-29T10:00:00.000Z",
  ...extra,
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("cliente das mídias", () => {
  it("junta em lotes de até 10 fotos e 4 MB", () => {
    const itens = Array.from({ length: 23 }, (_, i) => ({ i, tamanho: 500_000 }));
    const lotes = emLotes(itens);
    expect(lotes.map((l) => l.length)).toEqual([8, 8, 7]);
    expect(emLotes(Array.from({ length: 12 }, () => ({ tamanho: 10 }))).map((l) => l.length)).toEqual([10, 2]);
    expect(emLotes([{ tamanho: MAX_CORPO_ENVIO + 1 }])).toHaveLength(1);
  });

  it("descreve a foto em linguagem simples, com a marcação do founder por cima da IA", () => {
    expect(descreverMidia(midia(1))).toEqual({
      titulo: "Pessoa atendendo no consultório 1",
      detalhes: ["Alguém que a gente não reconhece", "Boa para capa", "Combina com: capa, bastidores"],
      ideia: "Contar como é o primeiro atendimento",
    });
    expect(descreverMidia(midia(1, { marcacao: "founder" })).detalhes[0]).toBe("Você aparece");
    expect(descreverMidia(midia(1, { status: "pendente", analise: null })).titulo).toBe("Analisando a foto…");
  });

  it("selos: quem aparece vem do servidor (com a marcação valendo), foto pessoal e marca de fora", () => {
    expect(selosDaMidia(midia(1, { analise: { ...midia(1).analise!, marca_outra: "NOZ" } })).map((x) => x.texto)).toEqual(["Aparece a marca NOZ"]);
    expect(selosDaMidia(midia(1, { analise: { ...midia(1).analise!, marca_outra: "NOZ", marca_liberada: true } })).map((x) => x.texto)).toEqual([]);
    expect(selosDaMidia(midia(3, { pessoas: "founder", combina: 0.8, analise: { ...midia(3).analise!, cena: "pessoal" } })).map((x) => x.texto)).toEqual(["Você", "Foto pessoal", "Combina"]);
    expect(selosDaMidia(midia(4, { pessoas: "equipe" })).map((x) => x.texto)).toEqual(["Equipe"]);
    expect(descreverMidia(midia(5, { analise: { ...midia(5).analise!, serve_para: ["capa", "fundo"] } })).detalhes).toContain("Combina com: capa, fundo para texto");
  });

  it("foto repetida conta como 'já estava na biblioteca', não como enviada", () => {
    expect(resumoDoEnvio({ midias: [midia(1), midia(2, { repetida: true })], recusadas: [] })).toEqual({
      tipo: "ok",
      texto: "1 foto enviada. A IA está olhando o que tem nela. 1 já estava na biblioteca.",
      novas: 1,
    });
    expect(resumoDoEnvio({ midias: [midia(2, { repetida: true })], recusadas: [{ nome: "a.gif", codigo: "formato", motivo: "formato não aceito" }] }).texto).toBe(
      "1 já estava na biblioteca. Não entraram: a.gif (formato não aceito).",
    );
  });

  it("foto que o navegador não abre vai crua; a grande vai pelo envio direto", async () => {
    const pedidos: { caminho: string; metodo: string; corpo: unknown; tipo?: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (caminho: string, init?: RequestInit) => {
        const tipo = (init?.headers as Record<string, string> | undefined)?.["content-type"];
        pedidos.push({ caminho: String(caminho), metodo: init?.method ?? "GET", corpo: init?.body, tipo });
        if (caminho === "/api/conta/midias/envio") return { ok: true, status: 200, json: async () => ({ id: "e1", url_envio: "https://bucket.exemplo/envio/e1" }) };
        if (String(caminho).startsWith("https://bucket.exemplo/")) return { ok: true, status: 200, json: async () => ({}) };
        if (caminho === "/api/conta/midias") {
          const json = typeof init?.body === "string";
          return { ok: true, status: 201, json: async () => ({ midias: [midia(json ? 2 : 1)], recusadas: [] }) };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );
    const pequena = new File(["x".repeat(1000)], "a.heic", { type: "image/heic" });
    const grande = new File([new Uint8Array(MAX_CORPO_ENVIO + 10)], "b.heic", { type: "image/heic" });
    const enorme = new File([new Uint8Array(16 * 1024 * 1024)], "c.heic", { type: "image/heic" });
    const r = await enviarFotos([pequena, grande, enorme]);
    expect(r.midias.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(r.recusadas).toEqual([{ nome: "c.heic", codigo: "grande", motivo: "Passa de 15 MB. Mande uma versão menor." }]);
    const pedidoMultipart = pedidos.find((p) => p.caminho === "/api/conta/midias" && p.corpo instanceof FormData)!;
    const multipart = pedidoMultipart.corpo as FormData;
    expect(multipart.getAll("arquivos")).toHaveLength(1);
    // O formulário não pode sair como JSON: a rota leria como JSON de 4 KB e devolveria 413.
    expect(pedidoMultipart.tipo).toBeUndefined();
    expect(pedidos.find((p) => p.caminho === "/api/conta/midias" && typeof p.corpo === "string")!.tipo).toBe("application/json");
    expect(pedidos.find((p) => p.caminho === "https://bucket.exemplo/envio/e1")?.metodo).toBe("PUT");
    expect(JSON.parse(pedidos.find((p) => p.caminho === "/api/conta/midias" && typeof p.corpo === "string")!.corpo as string)).toEqual({ envios: ["e1"] });
  });
});

/** Toca na miniatura e devolve os detalhes da foto. */
/**
 * Anda o relógio falso e deixa as respostas e os renders assentarem. A tela consulta a cada 2,5 s (análise) e 3 s
 * (reanálise); com esperas reais, três consultas davam 7,5 s num limite de 9 s e caíam com a suíte cheia.
 */
const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function abrir(descricao: string) {
  fireEvent.click(screen.getByRole("button", { name: `Ver a foto: ${descricao}` }));
  return screen.getByRole("dialog", { name: `Foto: ${descricao}` });
}

describe("tela Suas fotos", () => {
  function servidor(inicial: Midia[], opcoes: { semRota?: boolean; analisarEm?: number } = {}) {
    let midias = [...inicial];
    let consultas = 0;
    const chamadas: { metodo: string; caminho: string; corpo?: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string, init?: RequestInit) => {
        const caminho = String(entrada);
        const metodo = init?.method ?? "GET";
        const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
        chamadas.push({ metodo, caminho, corpo });
        const ok = (c: unknown, status = 200) => ({ ok: status < 300, status, json: async () => c });
        if (opcoes.semRota) return ok({}, 404);
        if (caminho.startsWith("/api/conta/midias?")) return ok({ midias });
        const id = caminho.split("/").pop()!;
        const atual = midias.find((m) => m.id === id);
        if (!atual) return ok({}, 404);
        if (metodo === "GET") {
          consultas++;
          if (opcoes.analisarEm && consultas >= opcoes.analisarEm) midias = midias.map((m) => (m.id === id ? midia(Number(id.slice(1))) : m));
          return ok({ midia: midias.find((m) => m.id === id) });
        }
        if (metodo === "PATCH" && corpo && "usar_mesmo_assim" in corpo) {
          midias = midias.map((m) => (m.id === id ? { ...m, fora_do_negocio: !corpo.usar_mesmo_assim, analise: { ...m.analise!, negocio_liberado: corpo.usar_mesmo_assim || undefined } } : m));
          return ok({ midia: midias.find((m) => m.id === id) });
        }
        if (metodo === "PATCH") {
          midias = midias.map((m) => (m.id === id ? { ...m, marcacao: corpo.marcacao } : m));
          return ok({ midia: midias.find((m) => m.id === id) });
        }
        if (metodo === "DELETE") {
          midias = midias.filter((m) => m.id !== id);
          return ok({ ok: true });
        }
        return ok({}, 405);
      }),
    );
    return chamadas;
  }

  it("grade de miniaturas; tocar abre o que a IA viu, marcar 'Sou eu' e apagar com confirmação", async () => {
    const chamadas = servidor([midia(1, { usada_em: 2 }), midia(2)]);
    render(<SuasFotos />);
    const grade = await screen.findByRole("list", { name: "Fotos guardadas" });
    expect(grade.className).toMatch(/grid-cols-2/);
    expect(grade.className).toMatch(/md:grid-cols-4/);
    expect(within(grade).getByText("2 posts")).toBeTruthy();
    const detalhe = abrir("Pessoa atendendo no consultório 1");
    expect(within(detalhe).getByText(/Contar como é o primeiro atendimento/)).toBeTruthy();
    fireEvent.click(within(detalhe).getByRole("button", { name: "Sou eu" }));
    await waitFor(() => expect(within(detalhe).getByRole("button", { name: "Sou eu" }).getAttribute("aria-pressed")).toBe("true"));
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ caminho: "/api/conta/midias/m1", corpo: { marcacao: "founder" } });
    expect(within(detalhe).getByText(/Você aparece/)).toBeTruthy();
    fireEvent.click(within(detalhe).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // O foco volta para a miniatura que abriu o detalhe.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ver a foto: Pessoa atendendo no consultório 1" })));
    // A miniatura mostra o selo "Você".
    expect(within(grade).getByText("Você")).toBeTruthy();

    const outro = abrir("Pessoa atendendo no consultório 2");
    fireEvent.click(within(outro).getByRole("button", { name: "Apagar" }));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    fireEvent.click(within(outro).getByRole("button", { name: "Sim, apagar" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Ver a foto: Pessoa atendendo no consultório 2/ })).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Rodada 8.1: foto do site que não combina com o negócio fica no fim, recolhida, com selo e 'Usar mesmo assim'", async () => {
    const roupa = midia(7, { origem: "site", fora_do_negocio: true, analise: { ...midia(7).analise!, descricao: "Homem de camiseta preta em estúdio" } });
    const chamadas = servidor([midia(1), roupa, midia(2)]);
    render(<SuasFotos />);
    const grade = await screen.findByRole("list", { name: "Fotos guardadas" });
    expect(within(grade).queryByRole("button", { name: /camiseta preta/ })).toBeNull();
    const secao = screen.getByText(/Não combinam com o seu negócio \(1\)/).closest("details")!;
    expect(secao.open).toBe(false);
    fireEvent.click(screen.getByText(/Não combinam com o seu negócio \(1\)/));
    const fora = within(secao).getByRole("list", { name: "Fotos que não combinam com o seu negócio" });
    expect(within(fora).getByText("Do site · não combina")).toBeTruthy();
    const detalhe = abrir("Homem de camiseta preta em estúdio");
    expect(within(detalhe).getByText(/Veio do site e não fala do que você faz/)).toBeTruthy();
    fireEvent.click(within(detalhe).getByRole("button", { name: "Usar mesmo assim" }));
    await waitFor(() => expect(within(detalhe).getByRole("button", { name: "Voltar a evitar" })).toBeTruthy());
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ caminho: "/api/conta/midias/m7", corpo: { usar_mesmo_assim: true } });
    // Liberada, sobe para a grade principal e a seção some.
    expect(within(screen.getByRole("list", { name: "Fotos guardadas" })).getByRole("button", { name: /camiseta preta/ })).toBeTruthy();
    expect(screen.queryByText(/Não combinam com o seu negócio/)).toBeNull();
  });

  it("só fotos fora do negócio: a mensagem diz que ainda não há foto que combine", async () => {
    servidor([midia(8, { origem: "instagram", fora_do_negocio: true })]);
    render(<SuasFotos />);
    expect(await screen.findByText(/Ainda não há foto que combine com o seu negócio/)).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Fotos guardadas" })).toBeNull();
    expect(selosDaMidia(midia(8, { origem: "instagram", fora_do_negocio: true })).map((s) => s.texto)).toContain("Do Instagram · não combina");
  });

  it("foto em análise mostra 'Analisando' e atualiza sozinha quando termina", async () => {
    vi.useFakeTimers();
    const chamadas = servidor([midia(3, { status: "pendente", analise: null })], { analisarEm: 1 });
    render(<SuasFotos />);
    await passar(0);
    expect(screen.getByText("Analisando")).toBeTruthy();
    // Consulta no intervalo, não antes.
    await passar(2400);
    expect(chamadas.filter((c) => c.caminho === "/api/conta/midias/m3")).toHaveLength(0);
    await passar(100);
    expect(screen.getByRole("button", { name: /Pessoa atendendo no consultório 3/ })).toBeTruthy();
    expect(screen.queryByText("Analisando")).toBeNull();
  });

  it("análise que demora: continua consultando até terminar", async () => {
    vi.useFakeTimers();
    const chamadas = servidor([midia(4, { status: "pendente", analise: null })], { analisarEm: 3 });
    render(<SuasFotos />);
    await passar(0);
    expect(screen.getByText("Analisando")).toBeTruthy();
    // Cada consulta só é agendada depois que a anterior responde: um intervalo de cada vez.
    await passar(2500);
    await passar(2500);
    // Duas consultas e ainda em análise: segue consultando.
    expect(chamadas.filter((c) => c.caminho === "/api/conta/midias/m4")).toHaveLength(2);
    expect(screen.getByText("Analisando")).toBeTruthy();
    await passar(2500);
    expect(screen.getByRole("button", { name: /Pessoa atendendo no consultório 4/ })).toBeTruthy();
    expect(screen.queryByText("Analisando")).toBeNull();
  });

  it("depois de marcar 'Sou eu', as outras fotos reanalisadas mudam na tela sem recarregar", async () => {
    vi.useFakeTimers();
    let midias = [midia(1), midia(2)];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string, init?: RequestInit) => {
        const caminho = String(entrada);
        const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
        if (caminho.startsWith("/api/conta/midias?")) return ok({ midias });
        if (init?.method === "PATCH") {
          const corpo = JSON.parse(String(init.body));
          midias = midias.map((m) => (m.id === "m1" ? { ...m, marcacao: corpo.marcacao } : m));
          // A reanálise no servidor: a outra foto passa a ser do founder um pouco depois.
          setTimeout(() => (midias = midias.map((m) => (m.id === "m2" ? { ...m, analise: { ...m.analise!, pessoas: "founder" as const } } : m))), 500);
          return ok({ midia: midias[0] });
        }
        return ok({});
      }),
    );
    render(<SuasFotos />);
    await passar(0);
    expect(screen.getByRole("list", { name: "Fotos guardadas" })).toBeTruthy();
    const primeira = abrir("Pessoa atendendo no consultório 1");
    fireEvent.click(within(primeira).getByRole("button", { name: "Sou eu" }));
    await passar(0);
    expect(within(primeira).getByText(/Você aparece/)).toBeTruthy();
    fireEvent.click(within(primeira).getByRole("button", { name: "Fechar" }));
    await passar(0);
    const outra = abrir("Pessoa atendendo no consultório 2");
    expect(within(outra).getByText(/Alguém que a gente não reconhece/)).toBeTruthy();
    // A reanálise termina no servidor em 0,5 s; a tela consulta a lista de novo em 3 s e muda sem recarregar.
    await passar(3000);
    expect(within(outra).getByText(/Você aparece/)).toBeTruthy();
  });

  it("marca de outra empresa: mostra qual e deixa liberar; ideia vazia não aparece", async () => {
    const comMarca = midia(5, { analise: { ...midia(5).analise!, marca_outra: "Nike", marcas: ["Nike"], ideia_de_post: "", cena: "pessoal" } });
    let atual = comMarca;
    const pedidos: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string, init?: RequestInit) => {
        const ok = (c: unknown) => ({ ok: true, status: 200, json: async () => c });
        if (String(entrada).startsWith("/api/conta/midias?")) return ok({ midias: [atual] });
        const corpo = JSON.parse(String(init?.body));
        pedidos.push(corpo);
        atual = { ...atual, analise: { ...atual.analise!, marca_liberada: corpo.usar_marca || undefined } };
        return ok({ midia: atual });
      }),
    );
    render(<SuasFotos />);
    const grade = await screen.findByRole("list", { name: "Fotos guardadas" });
    expect(within(grade).getByText("Aparece a marca Nike")).toBeTruthy();
    const cartao = abrir("Pessoa atendendo no consultório 5");
    expect(within(cartao).getByText("Nike")).toBeTruthy();
    expect(within(cartao).getByText(/Foto pessoal/)).toBeTruthy();
    expect(within(cartao).queryByText(/Ideia de post/)).toBeNull();
    fireEvent.click(within(cartao).getByRole("button", { name: "Usar mesmo assim" }));
    await waitFor(() => expect(within(cartao).getByText(/Você liberou/)).toBeTruthy());
    expect(pedidos).toEqual([{ usar_marca: true }]);
    expect(within(cartao).getByRole("button", { name: "Não usar com essa marca" })).toBeTruthy();
  });

  it("sem fotos, convida a mandar; sem a rota no servidor, a seção some", async () => {
    servidor([]);
    const { unmount } = render(<SuasFotos />);
    expect(await screen.findByText(/Nenhuma foto ainda/)).toBeTruthy();
    unmount();
    servidor([], { semRota: true });
    const { container } = render(<SuasFotos />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("painel Fotos do editor", () => {
  it("mostra as fotos na ordem do post, com selos e 'Usar de fundo' em texto", async () => {
    const analise = DEMOS[0];
    // Já na ordem do servidor: a foto com marca de fora vem por último.
    const lista = [midia(2, { combina: 0.5, pessoas: "founder" }), midia(1, { combina: 0.95, analise: { ...midia(1).analise!, marca_outra: "NOZ" } })];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: string) => (String(entrada).startsWith("/api/conta/midias?") ? { ok: true, status: 200, json: async () => ({ midias: lista }) } : new Promise(() => {}))),
    );
    const api = { cena: cenaDeExemplo(), lamina: 0, selecao: null, trocarCena: vi.fn(), acrescentar: vi.fn(), mudarSelecao: vi.fn(), mudarFundo: vi.fn(), trocarLamina: vi.fn(), fecharPainel: vi.fn(), abrirPainel: vi.fn() };
    render(<PainelFotos api={api} analise={analise} post={analise.posts[0]} pers={{}} conta />);
    const grade = await screen.findByRole("list", { name: "Suas fotos" });
    const itens = within(grade).getAllByRole("button", { name: /^Pôr na lâmina a foto/ });
    expect(itens.map((b) => b.getAttribute("aria-label"))).toEqual(["Pôr na lâmina a foto: Pessoa atendendo no consultório 2", "Pôr na lâmina a foto: Pessoa atendendo no consultório 1"]);
    expect(within(grade).getByText("Você")).toBeTruthy();
    expect(within(grade).getByText("Aparece a marca NOZ")).toBeTruthy();
    expect(within(grade).getByRole("button", { name: "Usar mesmo assim" })).toBeTruthy();
    expect(within(grade).queryByRole("button", { name: /^Fundo$/ })).toBeNull();
    fireEvent.click(within(grade).getAllByRole("button", { name: /^Usar de fundo/ })[0]);
    expect(api.mudarFundo).toHaveBeenCalledWith(expect.objectContaining({ tipo: "imagem", src: "midia:m2" }));
  });
});
