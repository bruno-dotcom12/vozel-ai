// @vitest-environment jsdom
// Rodada 6, cartão do post: "Por que este post" (frase do motor, prova do servidor, gatilhos de salvar e de mandar)
// e "Ver virais parecidos" (3 exemplos reais do nicho, com miniatura ou gancho desenhado, número e link). Rota da
// Forja (GET /api/virais/parecidos) com fetch falso. Também o ViralMini em grade, que Resultados usa.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PostCard } from "@/components/estudio/PostCard";
import { NotaDaOrigem, ViralMini, perfilCurto } from "@/components/estudio/ViralMini";
import { esquecerParecidos, haQuanto, lerResposta, rotuloDoLink, numeroCurto, pedidoDoPost, textoDoNumero, urlParecidos } from "@/lib/client/virais";
import { DEMOS } from "@/lib/engine/demo";
import type { RespostaVirais, ViralParecido } from "@/lib/radar/contrato";
import type { PostGerado } from "@/lib/types";

const analise = { ...DEMOS[0], id: "pauta-1", nicho: "fintech" as const };
const antigo = { ...analise.posts[0], padrao_inspirador: "carrossel--erro-comum", por_que: "Erro comum que o público reconhece." } as PostGerado;
const novo = {
  ...antigo,
  por_que_este: { frase: "Checklist em carrossel: o formato que mais salvou em fintech nas últimas 4 semanas.", prova: "9 virais no seu nicho em 90 dias, em média 6x o normal do perfil." },
  gatilho_salvar: "checklist",
  gatilho_compartilhar: "mande_para_quem",
  virais_ref: ["ig-1", "cur-7"],
} as PostGerado;

function viral(p: Partial<ViralParecido> = {}): ViralParecido {
  return {
    id: "ig-1",
    origem: "radar",
    perfil: "@contasemcrise",
    rede: "instagram",
    formato: "carrossel",
    gancho: "5 erros que travam o caixa da sua empresa",
    miniatura: "https://supa.example/storage/v1/object/sign/radar/fintech/ig-1.webp?token=x",
    multiplo: 6.2,
    numero: null,
    link: "https://www.instagram.com/p/abc/",
    data: "2026-09-10",
    por_que: "Lista curta que dá vontade de guardar.",
    gatilho_salvar: "checklist",
    gatilho_compartilhar: "identidade",
    ...p,
  };
}

const RADAR: RespostaVirais = {
  virais: [
    viral(),
    viral({ id: "ig-2", perfil: "@financasdobem", multiplo: 7, miniatura: null, gancho: "O que ninguém te conta sobre fluxo de caixa" }),
    viral({ id: "cur-7", origem: "curadoria", perfil: "Nubank", multiplo: null, numero: { rotulo: "curtidas", valor: 12400 }, miniatura: null, link: "https://www.linkedin.com/posts/x", rede: "linkedin" }),
    viral({ id: "ig-4" }),
  ],
  origem: "radar",
  radar_ligado: true,
  frase_nicho: null,
};

function servidor(resposta: () => { status?: number; corpo: unknown }) {
  const chamadas: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (caminho: string) => {
      chamadas.push(String(caminho));
      if (!String(caminho).startsWith("/api/virais/parecidos")) return new Promise(() => {});
      const r = resposta();
      const status = r.status ?? 200;
      return { ok: status < 300, status, json: async () => r.corpo };
    }),
  );
  return chamadas.filter.bind(chamadas, (c) => c.startsWith("/api/virais/parecidos"));
}

function cartao(post: PostGerado) {
  return render(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} onDecidir={() => {}} />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  esquecerParecidos();
});

describe("números e pedido", () => {
  it("diz o número em português simples, sem porcentagem", () => {
    expect(textoDoNumero({ multiplo: 6.24, numero: null })).toBe("6,2x o normal do perfil");
    expect(textoDoNumero({ multiplo: 7, numero: null })).toBe("7x o normal do perfil");
    expect(textoDoNumero({ multiplo: null, numero: { rotulo: "curtidas", valor: 12400 } })).toBe("12,4 mil curtidas");
    expect(textoDoNumero({ multiplo: null, numero: null })).toBeNull();
    // Número fraco não aparece: "49 curtidas" tira a credibilidade do exemplo.
    expect(textoDoNumero({ multiplo: null, numero: { rotulo: "curtidas", valor: 49 } })).toBeNull();
    expect(textoDoNumero({ multiplo: null, numero: { rotulo: "comentários", valor: 275 } })).toBe("275 comentários");
    expect(numeroCurto(850)).toBe("850");
    expect(numeroCurto(1250000)).toBe("1,3 mi");
    const agora = Date.parse("2026-09-29T12:00:00");
    expect(haQuanto("2026-09-17", agora)).toBe("há 12 dias");
    expect(haQuanto("2026-09-28", agora)).toBe("ontem");
    expect(haQuanto(null, agora)).toBeNull();
  });

  it("pede pelo nicho, pelo padrão e pelas referências do motor", () => {
    expect(urlParecidos(pedidoDoPost("fintech", novo))).toBe("/api/virais/parecidos?nicho=fintech&padrao=carrossel--erro-comum&ids=ig-1%2Ccur-7&limite=3");
    // Padrão fora do molde não vai para a URL.
    expect(urlParecidos(pedidoDoPost("fintech", { ...antigo, padrao_inspirador: "qualquer coisa" }))).toBe("/api/virais/parecidos?nicho=fintech&limite=3");
  });

  it("só diz 'Ver no Instagram' quando o link é do post na rede", () => {
    expect(rotuloDoLink({ rede: "instagram", link: "https://www.instagram.com/p/abc/" })).toBe("Ver no Instagram");
    expect(rotuloDoLink({ rede: "x", link: "https://twitter.com/levelsio/status/1" })).toBe("Ver no X");
    expect(rotuloDoLink({ rede: "linkedin", link: "https://chatterbubble.co/resources/linkedin-marketing" })).toBe("Ver a fonte");
    expect(rotuloDoLink({ rede: "instagram", link: "https://instagram.com.golpe.io/p/x" })).toBe("Ver a fonte");
  });

  it("descarta item sem link https ou sem gancho", () => {
    const r = lerResposta({ virais: [viral(), viral({ id: "x", link: "javascript:alert(1)" }), viral({ id: "y", gancho: " " })], origem: "radar", radar_ligado: true });
    expect(r.virais.map((v) => v.id)).toEqual(["ig-1"]);
    expect(r.frase_nicho).toBeNull();
  });
});

describe("Por que este post", () => {
  it("mostra a frase, a prova e os gatilhos, no lugar do nome do padrão", () => {
    servidor(() => ({ corpo: RADAR }));
    cartao(novo);
    const bloco = screen.getByRole("region", { name: "Por que este post" });
    expect(within(bloco).getByText(novo.por_que_este!.frase)).toBeTruthy();
    expect(within(bloco).getByText(novo.por_que_este!.prova!)).toBeTruthy();
    // Os gatilhos ficam dentro do "Ver virais parecidos": à vista, só a frase e a prova.
    expect(within(bloco).queryByText("Checklist")).toBeNull();
    fireEvent.click(within(bloco).getByRole("button", { name: "Ver virais parecidos" }));
    expect(within(bloco).getByText("Checklist")).toBeTruthy();
    expect(within(bloco).getByText("Dá vontade de mandar para alguém")).toBeTruthy();
    // Um porquê só: sai a linha "Por que funciona" do topo e o "Mais sobre esta ideia".
    expect(screen.queryByText("Por que funciona")).toBeNull();
    expect(screen.queryByText("Mais sobre esta ideia")).toBeNull();
    expect(bloco.textContent).not.toMatch(/%|garantid|—/i);
  });

  it("a limitação da prova fica fora do destaque, junto dos exemplos", () => {
    servidor(() => ({ corpo: RADAR }));
    const nota = "Ainda estamos juntando mais casos como este no seu nicho.";
    cartao({ ...novo, por_que_este: { ...novo.por_que_este!, nota_prova: nota } } as PostGerado);
    const bloco = screen.getByRole("region", { name: "Por que este post" });
    expect(within(bloco).queryByText(nota)).toBeNull();
    fireEvent.click(within(bloco).getByRole("button", { name: "Ver virais parecidos" }));
    expect(within(bloco).getByText(nota)).toBeTruthy();
  });

  it("gatilho 'nenhum' e prova ausente não aparecem", () => {
    servidor(() => ({ corpo: RADAR }));
    cartao({ ...novo, por_que_este: { frase: "Opinião forte: o que mais circula em fintech." }, gatilho_salvar: "nenhum", gatilho_compartilhar: undefined } as PostGerado);
    const bloco = screen.getByRole("region", { name: "Por que este post" });
    fireEvent.click(within(bloco).getByRole("button", { name: "Ver virais parecidos" }));
    expect(within(bloco).queryByText(/Por que salvam/)).toBeNull();
    expect(within(bloco).queryByText(/Por que compartilham/)).toBeNull();
  });

  it("pauta antiga segue como antes e ganha o Ver virais parecidos", () => {
    servidor(() => ({ corpo: RADAR }));
    cartao(antigo);
    expect(screen.queryByRole("region", { name: "Por que este post" })).toBeNull();
    expect(screen.getByText("Por que funciona")).toBeTruthy();
    expect(screen.getByText("Mais sobre esta ideia")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver virais parecidos" })).toBeTruthy();
  });
});

describe("Ver virais parecidos", () => {
  it("só busca ao abrir e mostra 3 exemplos com número, perfil e link", async () => {
    const pedidos = servidor(() => ({ corpo: RADAR }));
    cartao(novo);
    expect(pedidos()).toEqual([]);
    const botao = screen.getByRole("button", { name: "Ver virais parecidos" });
    fireEvent.click(botao);
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    const lista = await screen.findByRole("list", { name: "Virais parecidos do seu nicho" });
    const links = within(lista).getAllByRole("link");
    expect(links).toHaveLength(3);
    expect(pedidos()).toEqual(["/api/virais/parecidos?nicho=fintech&padrao=carrossel--erro-comum&ids=ig-1%2Ccur-7&limite=3"]);
    expect(links[0].getAttribute("href")).toBe("https://www.instagram.com/p/abc/");
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].getAttribute("rel")).toContain("noopener");
    expect(within(links[0]).getByText("6,2x o normal do perfil")).toBeTruthy();
    expect(within(links[0]).getByText(/@contasemcrise · Carrossel/)).toBeTruthy();
    expect(links[0].querySelector("img")?.getAttribute("src")).toBe(RADAR.virais[0].miniatura);
    // Sem miniatura: o gancho desenhado, sem imagem quebrada.
    expect(links[1].querySelector("img")).toBeNull();
    expect(within(links[2]).getByText("12,4 mil curtidas")).toBeTruthy();
    expect(within(links[2]).getByText(/Ver no LinkedIn/)).toBeTruthy();
    // A nota vem em cima da lista, com o nicho dito e a origem item por item (2 do radar e 1 da base).
    const nota = screen.getByText(/os “da nossa base” trazem/);
    expect(nota.textContent).toMatch(/posts reais de Fintech/);
    expect(nota.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(links[2]).getByText(/da nossa base/)).toBeTruthy();
  });

  it("miniatura que não carrega vira o gancho desenhado", async () => {
    servidor(() => ({ corpo: { ...RADAR, virais: [viral()] } }));
    cartao(novo);
    fireEvent.click(screen.getByRole("button", { name: "Ver virais parecidos" }));
    const lista = await screen.findByRole("list", { name: "Virais parecidos do seu nicho" });
    fireEvent.error(lista.querySelector("img")!);
    expect(lista.querySelector("img")).toBeNull();
  });

  it("sem radar, explica que são da base curada", async () => {
    servidor(() => ({ corpo: { virais: [RADAR.virais[2]], origem: "curadoria", radar_ligado: false, frase_nicho: null } }));
    cartao(novo);
    fireEvent.click(screen.getByRole("button", { name: "Ver virais parecidos" }));
    expect(await screen.findByText(/^Posts fortes de Fintech da nossa base/)).toBeTruthy();
  });

  it("sem exemplos, diz com calma", async () => {
    servidor(() => ({ corpo: { virais: [], origem: "curadoria", radar_ligado: true, frase_nicho: null } }));
    cartao(novo);
    fireEvent.click(screen.getByRole("button", { name: "Ver virais parecidos" }));
    expect(await screen.findByText("Ainda juntando exemplos do seu nicho.")).toBeTruthy();
    expect(screen.getByText("O radar lê perfis de Fintech toda noite; os primeiros aparecem aqui.")).toBeTruthy();
  });

  it("falhou: avisa e tenta de novo", async () => {
    let vez = 0;
    const pedidos = servidor(() => (vez++ === 0 ? { status: 429, corpo: {} } : { corpo: RADAR }));
    cartao(novo);
    fireEvent.click(screen.getByRole("button", { name: "Ver virais parecidos" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Espere um minuto/);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("list", { name: "Virais parecidos do seu nicho" })).toBeTruthy();
    expect(pedidos()).toHaveLength(2);
  });

  it("dois cartões do mesmo padrão fazem um pedido só", async () => {
    const pedidos = servidor(() => ({ corpo: RADAR }));
    cartao(novo);
    cartao(novo);
    for (const b of screen.getAllByRole("button", { name: "Ver virais parecidos" })) fireEvent.click(b);
    await waitFor(() => expect(screen.getAllByRole("list", { name: "Virais parecidos do seu nicho" })).toHaveLength(2));
    expect(pedidos()).toHaveLength(1);
  });
});

describe("ViralMini em grade (Resultados)", () => {
  it("perfil com nome e @ mostra só o @", () => {
    expect(perfilCurto("Calm (@calm)")).toBe("@calm");
    expect(perfilCurto("Pieter Levels")).toBe("Pieter Levels");
    expect(perfilCurto(null)).toBeNull();
  });

  it("mostra o selo do múltiplo, o número e o link; sem link seguro, some", () => {
    const { container } = render(<ViralMini viral={viral()} variante="grade" />);
    const link = screen.getByRole("link");
    // O nome do link é o texto que se vê (WCAG 2.5.3), com o gancho e o aviso da aba nova para o leitor de tela.
    expect(link.getAttribute("aria-label")).toBeNull();
    expect(link.textContent).toMatch(/6,2x o normal do perfil.*5 erros que travam o caixa.*Ver no Instagram.*abre em outra aba/);
    expect(within(link).getByText("6,2x").getAttribute("aria-hidden")).toBe("true");
    expect(within(link).getByText(/Ver no Instagram/)).toBeTruthy();
    cleanup();
    render(<ViralMini viral={viral({ link: "javascript:alert(1)" })} variante="grade" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(container).toBeTruthy();
  });
});

describe("NotaDaOrigem", () => {
  it("diz a janela que a tela usa (90 dias no cartão, 30 em Resultados)", () => {
    render(<NotaDaOrigem origem="radar" radar_ligado dias={30} />);
    expect(screen.getByText(/nos últimos 30 dias/)).toBeTruthy();
  });

  it("fala item por item: todos do radar, misturados ou só da base, com o nicho dito", () => {
    const { rerender } = render(<NotaDaOrigem virais={[{ origem: "radar" }, { origem: "radar" }]} radar_ligado nicho="healthtech" />);
    expect(screen.getByText(/^Posts reais de Healthtech nos últimos 90 dias/)).toBeTruthy();
    rerender(<NotaDaOrigem virais={[{ origem: "radar" }, { origem: "curadoria" }]} radar_ligado nicho="healthtech" />);
    expect(screen.getByText(/os “da nossa base” trazem/)).toBeTruthy();
    rerender(<NotaDaOrigem virais={[{ origem: "curadoria" }]} radar_ligado nicho="healthtech" recorte="nicho" />);
    expect(screen.getByText(/^O radar ainda não achou posts recentes de Healthtech\. Estes são da nossa base/)).toBeTruthy();
    rerender(<NotaDaOrigem virais={[{ origem: "curadoria" }]} radar_ligado={false} nicho="healthtech" />);
    expect(screen.getByText(/^Posts fortes de Healthtech da nossa base/)).toBeTruthy();
  });
});
