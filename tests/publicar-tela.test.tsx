// @vitest-environment jsdom
// Rodada 5, telas: Suas redes (conectar LinkedIn e Instagram, volta do login, desconectar), publicar no cartão
// (checagem, Publicar agora com confirmação, Agendar, Eu mesmo publico, estados), abas por rede com a legenda da
// peça e o "Veio de" com link para Sobre você. Rotas da Forja com fetch falso.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AprovadosSemEdicao } from "@/components/estudio/AprovadosSemEdicao";
import { PostCard } from "@/components/estudio/PostCard";
import { SuasRedes } from "@/components/estudio/SuasRedes";
import { OrigensContexto } from "@/components/estudio/origens-contexto";
import { PublicacoesContexto, type Publicacoes } from "@/components/estudio/publicacoes-contexto";
import { carregarMetricas } from "@/lib/client/aprendizado";
import type { Publicacao } from "@/lib/client/publicar";
import { DEMOS } from "@/lib/engine/demo";
import type { PostGerado } from "@/lib/types";

const analise = { ...DEMOS[0], id: "pauta-1" };
const post = { ...analise.posts[0], rede_principal: "linkedin" } as PostGerado;

type Resp = { status?: number; corpo: unknown };
type Chamada = { metodo: string; caminho: string; corpo: unknown };
function servidor(rotas: Record<string, (metodo: string, corpo: unknown) => Resp>) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (caminho: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      chamadas.push({ metodo, caminho: String(caminho), corpo });
      const chave = Object.keys(rotas).find((k) => String(caminho).startsWith(k));
      if (!chave) return new Promise(() => {});
      const r = rotas[chave](metodo, corpo);
      const status = r.status ?? 200;
      return { ok: status < 300, status, json: async () => r.corpo };
    }),
  );
  return chamadas;
}

const CONTA_LINKEDIN = { id: "c-li", rede: "linkedin" as const, nome: "Ana Souza", usuario: "anasouza", foto: null, conectado_em: "2026-09-29T10:00:00.000Z" };

function contexto(p: Partial<Publicacoes> = {}): Publicacoes {
  return { ativo: true, analiseId: analise.id, redes: { disponivel: true, contas: [CONTA_LINKEDIN] }, lista: [], recarregar: vi.fn(), trocar: vi.fn(), irParaRedes: vi.fn(), ...p };
}

function cartao(ctx: Publicacoes, extra: Partial<React.ComponentProps<typeof PostCard>> = {}) {
  return render(
    <PublicacoesContexto.Provider value={ctx}>
      <PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} decisao="aprovado" onDecidir={() => {}} {...extra} />
    </PublicacoesContexto.Provider>,
  );
}

const pecaOk = { legenda: "Legenda pronta para o LinkedIn", laminas: 3, gerada: false, cabe: true };
const checagemOk = { problemas: [], sugestao_horario: "2030-10-02T12:00:00.000Z", conta: { id: "c-li", nome: "Ana Souza" }, peca: { legenda: "Legenda pronta para o LinkedIn", laminas: 3 } };

beforeEach(() => {
  window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Suas redes", () => {
  it("sem a publicação ligada, explica e não oferece conectar", async () => {
    servidor({ "/api/conta/redes": () => ({ corpo: { disponivel: false, motivo: "Falta ligar a publicação no servidor.", contas: [] } }) });
    render(<SuasRedes />);
    expect(await screen.findByText("Publicar pelo app ainda não está ligado aqui.")).toBeTruthy();
    expect(screen.getByText("Falta ligar a publicação no servidor.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Conectar/ })).toBeNull();
  });

  it("rota ausente também vira explicação, sem erro", async () => {
    servidor({ "/api/conta/redes": () => ({ status: 404, corpo: {} }) });
    render(<SuasRedes />);
    expect(await screen.findByText("Publicar pelo app ainda não está ligado aqui.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("mostra a conta conectada, oferece conectar a outra e pede o link do login", async () => {
    window.history.replaceState(null, "", "/app?url=cora.com.br&pauta=p1&aba=memoria&redes=erro&rede=linkedin");
    const chamadas = servidor({
      "/api/conta/redes/conectar": () => ({ corpo: { url: "https://zernio.example/oauth" } }),
      "/api/conta/redes": () => ({ corpo: { disponivel: true, contas: [CONTA_LINKEDIN] } }),
    });
    render(<SuasRedes />);
    const lista = await screen.findByRole("list", { name: "Redes para publicar" });
    expect(within(lista).getByText(/Ana Souza · @anasouza/)).toBeTruthy();
    fireEvent.click(within(lista).getByRole("button", { name: "Conectar o Instagram da empresa" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/api/conta/redes/conectar")).toBe(true));
    // A volta é a página de onde saiu (site, pauta, aba Sobre você), para o login da rede trazer de volta aqui.
    expect(chamadas.find((c) => c.caminho === "/api/conta/redes/conectar")!.corpo).toEqual({ rede: "instagram", papel: "empresa", volta: "/app?url=cora.com.br&pauta=p1&aba=memoria" });
    expect(document.body.textContent).not.toMatch(/grátis|—/i);
  });

  it("Rodada 8: o Instagram pessoal é um lugar à parte, e a conta que a rede derrubou pede para conectar de novo", async () => {
    const chamadas = servidor({
      "/api/conta/redes/conectar": () => ({ corpo: { url: "https://zernio.example/oauth" } }),
      "/api/conta/redes": () => ({
        corpo: { disponivel: true, contas: [{ ...CONTA_LINKEDIN, papel: "pessoal", situacao: "reconectar", situacao_motivo: "O acesso venceu." }] },
      }),
    });
    render(<SuasRedes />);
    const lista = await screen.findByRole("list", { name: "Redes para publicar" });
    expect(within(lista).getByText("Instagram pessoal")).toBeTruthy();
    expect(within(lista).getByText(/O acesso venceu\. Enquanto isso, os agendados dela não saem\./)).toBeTruthy();
    expect(within(lista).queryByRole("button", { name: "Desconectar" })).toBeNull();
    fireEvent.click(within(lista).getByRole("button", { name: "Conectar o Instagram pessoal" }));
    await waitFor(() => expect(chamadas.some((c) => c.caminho === "/api/conta/redes/conectar")).toBe(true));
    expect((chamadas.find((c) => c.caminho === "/api/conta/redes/conectar")!.corpo as { papel: string }).papel).toBe("pessoal");
    expect(within(lista).getByRole("button", { name: "Conectar de novo o LinkedIn pessoal" })).toBeTruthy();
  });

  it("desconectar pede confirmação e apaga pela rota", async () => {
    const chamadas = servidor({ "/api/conta/redes": (m) => (m === "DELETE" ? { corpo: { ok: true } } : { corpo: { disponivel: true, contas: [CONTA_LINKEDIN] } }) });
    render(<SuasRedes />);
    fireEvent.click(await screen.findByRole("button", { name: "Desconectar" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desconectar" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "DELETE" && c.caminho === "/api/conta/redes/c-li")).toBe(true));
    expect(await screen.findByText(/foi desconectado/)).toBeTruthy();
  });

  it("a volta do login com erro avisa com o motivo e limpa a URL", async () => {
    window.history.replaceState(null, "", "/app?url=cora.com.br&aba=memoria&redes=erro&rede=instagram&motivo=A%20conta%20não%20é%20profissional.");
    const rolou = vi.fn();
    Element.prototype.scrollIntoView = rolou;
    servidor({ "/api/conta/redes": () => ({ corpo: { disponivel: true, contas: [] } }) });
    render(<SuasRedes />);
    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para conectar o Instagram. A conta não é profissional. Tente de novo.");
    expect(window.location.search).toBe("?url=cora.com.br&aba=memoria");
    await waitFor(() => expect(rolou).toHaveBeenCalled());
  });
});

describe("publicar no cartão", () => {
  it("aprovado: confere, mostra a legenda da peça na aba e publica agora depois de confirmar", async () => {
    const publicacao: Publicacao = { id: "p1", post_id: post.id, rede: "linkedin", estado: "publicando", agendado_para: null, publicado_em: null, link: null, motivo: null };
    const chamadas = servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }),
      "/api/conta/publicacoes": () => ({ status: 201, corpo: { publicacao } }),
    });
    const ctx = contexto();
    cartao(ctx);
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    await waitFor(() => expect(screen.getByText("Legenda pronta para o LinkedIn")).toBeTruthy());
    // A legenda vem da peça (primeira etapa); o "Vai 3 imagens" vem da checagem, que só começa no efeito do Publicar,
    // montado depois da peça. Com a máquina ocupada, o React roda esse efeito numa tarefa seguinte: espera a checagem.
    expect(await within(bloco).findByText(/Vai 3 imagens com a legenda do LinkedIn/)).toBeTruthy();
    expect(chamadas.find((c) => c.caminho.startsWith("/api/conta/publicacoes/checar"))!.caminho).toContain(`post_id=${post.id}`);
    fireEvent.click(within(bloco).getByRole("button", { name: "Publicar agora" }));
    expect(within(bloco).getByText(/Publicar agora no LinkedIn de Ana Souza/)).toBeTruthy();
    fireEvent.click(within(bloco).getByRole("button", { name: "Sim, publicar" }));
    await waitFor(() => expect(ctx.trocar).toHaveBeenCalledWith(publicacao));
    expect(chamadas.find((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes")!.corpo).toEqual({ analise_id: analise.id, post_id: post.id, rede: "linkedin", quando: null, conta: "c-li" });
  });

  it("o que bloqueia aparece explicado e os botões não publicam", async () => {
    servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }),
      "/api/conta/publicacoes/checar": () => ({
        corpo: { ...checagemOk, problemas: [{ codigo: "preencher", mensagem: "Falta um número: preencha o [PREENCHER] da legenda.", bloqueia: true }, { codigo: "tique_ia", mensagem: "Tem um jeito de escrever que soa como IA.", bloqueia: false }] },
      }),
    });
    cartao(contexto());
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    expect(await within(bloco).findByText(/preencha o \[PREENCHER\]/)).toBeTruthy();
    expect(within(bloco).getByText(/soa como IA/)).toBeTruthy();
    expect((within(bloco).getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(bloco).getByRole("button", { name: "Agendar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(bloco).getByRole("button", { name: "Eu mesmo publico" })).toBeTruthy();
  });

  it("agendar abre com a sugestão de horário e manda a data escolhida", async () => {
    const chamadas = servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }),
      "/api/conta/publicacoes": () => ({ status: 201, corpo: { publicacao: { id: "p2", post_id: post.id, rede: "linkedin", estado: "agendado", agendado_para: checagemOk.sugestao_horario, publicado_em: null, link: null, motivo: null } } }),
    });
    cartao(contexto());
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    await waitFor(() => expect((within(bloco).getByRole("button", { name: "Agendar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(bloco).getByRole("button", { name: "Agendar" }));
    expect(within(bloco).getByText(/Sugestão: .* um bom horário para o LinkedIn/)).toBeTruthy();
    fireEvent.click(within(bloco).getByRole("button", { name: /^Agendar para / }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes")).toBe(true));
    expect((chamadas.find((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes")!.corpo as { quando: string }).quando).toBe(checagemOk.sugestao_horario);
  });

  it("a sugestão diz de onde veio o horário (público do founder, nicho, pauta)", async () => {
    for (const [fonte, texto] of [
      ["seu_publico", /o horário em que o seu público mais responde no LinkedIn/],
      ["nicho", /o horário em que mais saem virais no seu nicho/],
      ["calendario", /o dia e a hora da sua pauta/],
      ["qualquer", /um bom horário para o LinkedIn/],
    ] as const) {
      servidor({
        "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }),
        "/api/conta/publicacoes/checar": () => ({ corpo: { ...checagemOk, sugestao_fonte: fonte } }),
      });
      cartao(contexto());
      const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
      await waitFor(() => expect((within(bloco).getByRole("button", { name: "Agendar" }) as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(within(bloco).getByRole("button", { name: "Agendar" }));
      expect(within(bloco).getByText(texto)).toBeTruthy();
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("estados: publicado com link, agendado com cancelar e não publicou com tentar de novo", async () => {
    const chamadas = servidor({ "/api/conta/publicacoes/": () => ({ corpo: { ok: true } }) });
    const base = { post_id: post.id, agendado_para: null, publicado_em: null, link: null, motivo: null };
    const { unmount } = cartao(contexto({ lista: [{ ...base, id: "a", rede: "linkedin", estado: "publicado", publicado_em: "2026-09-29T12:00:00.000Z", link: "https://linkedin.com/post/1" }] }));
    expect(screen.getByRole("link", { name: "Ver o post" }).getAttribute("href")).toBe("https://linkedin.com/post/1");
    expect(screen.getByText("(publicado)")).toBeTruthy();
    unmount();

    const ctx = contexto({ lista: [{ ...base, id: "b", rede: "linkedin", estado: "agendado", agendado_para: "2030-10-02T12:00:00.000Z" }] });
    const r2 = cartao(ctx);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar agendamento" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "DELETE" && c.caminho === "/api/conta/publicacoes/b")).toBe(true));
    await waitFor(() => expect(ctx.recarregar).toHaveBeenCalled());
    r2.unmount();

    cartao(contexto({ lista: [{ ...base, id: "c", rede: "linkedin", estado: "falhou", motivo: "O LinkedIn recusou a imagem." }] }));
    expect(screen.getByText(/O LinkedIn recusou a imagem/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes/c/tentar")).toBe(true));
  });

  it("sem conta da rede: leva a Suas redes; no X, só Eu mesmo publico; sem conta no app, nada", async () => {
    servidor({});
    const ctx = contexto({ redes: { disponivel: true, contas: [] } });
    const { unmount } = cartao(ctx);
    fireEvent.click(screen.getByRole("button", { name: "Conectar em Suas redes" }));
    expect(ctx.irParaRedes).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: /^X/ }));
    expect(screen.getByText("No X, por enquanto, você publica pelo app.")).toBeTruthy();
    unmount();
    cartao(contexto({ ativo: false }));
    expect(screen.queryByRole("region", { name: /Publicar no/ })).toBeNull();
    expect(screen.queryByText(/publica pelo app/)).toBeNull();
  });

  it("post não aprovado não oferece publicar", () => {
    servidor({});
    cartao(contexto(), { decisao: undefined });
    expect(screen.queryByRole("region", { name: /Publicar no/ })).toBeNull();
  });
});

describe("Veio de", () => {
  it("mostra a origem real e leva ao item em Sobre você", () => {
    servidor({});
    const irPara = vi.fn();
    const comOrigem = { ...post, veio_de: [{ tipo: "entrevista", rotulo: "entrevista de 28/09", data: "2026-09-28", item: { aba: "memoria", ancora: "memoria-abc" } }, { tipo: "site", rotulo: "seu site" }] } as PostGerado;
    render(
      <OrigensContexto.Provider value={{ origens: {}, irPara }}>
        <PostCard analise={analise} post={comOrigem} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />
      </OrigensContexto.Provider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "entrevista de 28/09" }));
    expect(irPara).toHaveBeenCalledWith("memoria-abc");
    expect(screen.getByText("seu site")).toBeTruthy();
  });

  it("post antigo usa a origem que veio do servidor", () => {
    servidor({});
    render(
      <OrigensContexto.Provider value={{ origens: { [post.id]: [{ tipo: "fala", rotulo: "sua fala de 27/09" }] } }}>
        <PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />
      </OrigensContexto.Provider>,
    );
    expect(screen.getByText("sua fala de 27/09")).toBeTruthy();
  });
});

describe("aprovados sem edição", () => {
  it("o cliente lê sem_edicao das métricas e a tela mostra o número, a frase e as semanas", async () => {
        const sem_edicao = {
      taxa: 0.42,
      aprovados_sem_edicao: 5,
      total_decididos: 12,
      semanas: [
        { semana: "2026-09-21", taxa: 0.3, aprovados_sem_edicao: 2, total: 6 },
        { semana: "2026-09-28", taxa: 0.5, aprovados_sem_edicao: 3, total: 6 },
      ],
      frase: "42% dos posts que você decidiu saíram prontos, sem mudar nada (5 de 12). Subiu de 30% para 50% na última semana.",
    };
    const sem_edicao_pauta = { escopo: "pauta", total_posts: 8, taxa: 0.25, aprovados: 2, aprovados_sem_edicao: 2, recusados: 1, total_decididos: 3, semanas: [], frase: "Nesta pauta: 2 de 8 aprovados, todos sem mudar nada." };
    const chamadas = servidor({ "/api/conta/metricas": () => ({ corpo: { aprovados_de_primeira: 6, total_decididos: 12, taxa_edicao: 0.3, regeneracoes_medias: 0, periodo_dias: 30, sem_edicao, sem_edicao_pauta } }) });
    const m = await carregarMetricas("pauta-1");
    expect(chamadas[0].caminho).toBe("/api/conta/metricas?analise_id=pauta-1");
    expect(m.sem_edicao).toEqual(sem_edicao);
    expect(m.sem_edicao_pauta).toEqual(sem_edicao_pauta);
    const { unmount } = render(<AprovadosSemEdicao dados={m.sem_edicao!} />);
    expect(screen.getByText("42%")).toBeTruthy();
    expect(screen.getByText(/Subiu de 30% para 50%/)).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Por semana" })).getAllByRole("listitem")).toHaveLength(2);
    unmount();
    const onVer = vi.fn();
    const pauta = { escopo: "pauta" as const, total_posts: 8, taxa: 0.25, aprovados: 2, aprovados_sem_edicao: 2, recusados: 1, total_decididos: 3, semanas: [], frase: "Nesta pauta: 2 de 8 aprovados, todos sem mudar nada." };
    render(<AprovadosSemEdicao dados={pauta} compacto onVer={onVer} />);
    expect(screen.getByText("Nesta pauta: 2 de 8 aprovados, todos sem mudar nada.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver em todas as pautas" }));
    expect(onVer).toHaveBeenCalled();
  });

  it("sem decisão, só a frase que convida a decidir; servidor antigo sem o campo, nada", async () => {
        servidor({ "/api/conta/metricas": () => ({ corpo: { total_decididos: 0 } }) });
    expect((await carregarMetricas()).sem_edicao).toBeNull();
    render(<AprovadosSemEdicao dados={{ taxa: 0, aprovados_sem_edicao: 0, total_decididos: 0, semanas: [], frase: "Aprove ou recuse os posts da semana para ver quantos saem prontos." }} />);
    expect(screen.getByText(/Aprove ou recuse/)).toBeTruthy();
    expect(screen.queryByText("0%")).toBeNull();
  });
});

describe("peça de cada rede", () => {
  it("legenda longa: a IA encurta uma vez, a aba mostra a curta, avisa e a edição do post acompanha", async () => {
    const onPers = vi.fn();
    const chamadas = servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: { legenda: "Legenda encurtada", laminas: 2, gerada: true, cabe: true } } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: { ...checagemOk, peca: { legenda: "Legenda encurtada", laminas: 2 } } }),
    });
    cartao(contexto(), { onPers });
    expect(await screen.findByText("Legenda encurtada")).toBeTruthy();
    expect(screen.getByText(/passava do limite do LinkedIn: encurtamos/)).toBeTruthy();
    expect(onPers).toHaveBeenCalledWith({ edicao: { legendas: { linkedin: "Legenda encurtada" } } });
    expect(chamadas.find((c) => c.caminho === "/api/conta/publicacoes/peca")!.corpo).toEqual({ analise_id: analise.id, post_id: post.id, rede: "linkedin" });
    // A checagem só roda depois da peça pronta. Ela começa no efeito do Publicar, que o React pode rodar numa tarefa
    // depois da que mostrou a legenda (máquina ocupada): espera a chamada, e só então confere a ordem.
    await waitFor(() => expect(chamadas.some((c) => c.caminho.startsWith("/api/conta/publicacoes/checar"))).toBe(true));
    const ordem = chamadas.map((c) => c.caminho.split("?")[0]).filter((c) => c.startsWith("/api/conta/publicacoes"));
    expect(ordem.indexOf("/api/conta/publicacoes/peca")).toBeLessThan(ordem.indexOf("/api/conta/publicacoes/checar"));
  });

  it("não coube nem encurtando: pede para encurtar à mão", async () => {
    servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: { legenda: "x".repeat(3100), laminas: 2, gerada: false, cabe: false } } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: { ...checagemOk, problemas: [{ codigo: "legenda_longa", mensagem: "A legenda passa do limite.", bloqueia: true }] } }),
    });
    cartao(contexto());
    expect((await screen.findByText(/Encurte em Editar texto/)).textContent).toMatch(/3\.000 caracteres/);
  });

  it("sem a rede conectada, não pede a peça (encurtar custa IA)", () => {
    const chamadas = servidor({});
    cartao(contexto({ redes: { disponivel: true, contas: [] } }));
    expect(chamadas.some((c) => c.caminho === "/api/conta/publicacoes/peca")).toBe(false);
  });
});


describe("auditoria da Rodada 5", () => {
  const publicadoIG: Publicacao = { id: "pub", post_id: post.id, rede: "instagram", estado: "publicado", agendado_para: null, publicado_em: "2026-09-29T20:11:00.000Z", link: "https://instagram.com/p/1", motivo: null };

  it("R1: publicado vira estado final: Publicado dd/mm no lugar de Postar, sem Recusar, e Já postei vira Colocar os números", () => {
    servidor({});
    cartao(contexto({ lista: [publicadoIG] }), {
      agenda: { data: "2026-10-13", dia_semana: "ter", horario: "19:00" },
      onResultado: () => {},
      resultado: { alcance: null, curtidas: null, comentarios: null, salvamentos: null, compartilhamentos: null, link: "https://instagram.com/p/1" },
    });
    expect(screen.getByText("Publicado 29/09")).toBeTruthy();
    expect(screen.queryByText(/^Postar /)).toBeNull();
    expect(screen.queryByRole("button", { name: "Recusar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Colocar os números" })).toBeTruthy();
    // Um link só para o post publicado: na aba do LinkedIn, o do resumo; na do Instagram (onde saiu), o "Ver o post".
    expect(screen.getAllByRole("link", { name: /ver (o )?post/i })).toHaveLength(1);
    fireEvent.click(screen.getByRole("tab", { name: /^Instagram/ }));
    expect(screen.getAllByRole("link", { name: /ver (o )?post/i }).map((l) => l.textContent)).toEqual(["Ver o post"]);
  });

  it("R1: o publicado pelo app conta como postado no feedback", async () => {
    const { renderHook } = await import("@testing-library/react");
    const { useFeedback } = await import("@/components/estudio/useFeedback");
    localStorage.clear();
    const { result } = renderHook(() => useFeedback(analise, { publicados: [{ post_id: post.id, rede: "instagram", link: "https://instagram.com/p/1", publicado_em: publicadoIG.publicado_em }] }));
    expect(result.current.resultados[post.id]).toMatchObject({ link: "https://instagram.com/p/1", pelo_app: { rede: "instagram" }, alcance: null });
    // Conta em Postados (Resultados), mesmo sem "Já postei" neste navegador.
    expect(result.current.resumo.formatos.reduce((n, f) => n + f.publicados, 0)).toBe(1);
  });

  it("R4: conta do Instagram de outra marca ganha aviso no bloco e em Suas redes", async () => {
    const outra = { id: "c-ig", rede: "instagram" as const, nome: "Pod Clips", usuario: "poddclipsss", foto: null, conectado_em: "2026-09-29T10:00:00.000Z" };
    servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }),
      "/api/conta/redes": () => ({ corpo: { disponivel: true, contas: [outra] } }),
    });
    const ctx = contexto({ redes: { disponivel: true, contas: [outra] }, marca: { nome: "Método Claro", dominio: "metodo-claro.com" } });
    const { unmount } = render(
      <PublicacoesContexto.Provider value={ctx}>
        <PostCard analise={analise} post={{ ...post, rede_principal: "instagram" }} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} decisao="aprovado" onDecidir={() => {}} />
      </PublicacoesContexto.Provider>,
    );
    const bloco = await screen.findByRole("region", { name: "Publicar no Instagram" });
    expect(within(bloco).getByText("Esta conta é Pod Clips, não Método Claro. Confira antes de publicar.")).toBeTruthy();
    expect(within(bloco).getByText(/@poddclipsss/)).toBeTruthy();
    unmount();
    render(
      <PublicacoesContexto.Provider value={ctx}>
        <SuasRedes />
      </PublicacoesContexto.Provider>,
    );
    expect(await screen.findByText(/Esta conta é Pod Clips, não Método Claro/)).toBeTruthy();
  });

  it("R4: a conta da própria marca não avisa", async () => {
    const { contaDeOutraMarca } = await import("@/lib/client/publicar");
    const marca = { nome: "Método Claro", dominio: "metodo-claro.com" };
    expect(contaDeOutraMarca({ rede: "instagram", nome: "Método Claro", usuario: "metodoclaro.oficial" }, marca)).toBe(false);
    expect(contaDeOutraMarca({ rede: "instagram", nome: "MC", usuario: "metodoclaro" }, marca)).toBe(false);
    expect(contaDeOutraMarca({ rede: "linkedin", nome: "Ana Souza", usuario: "anasouza" }, marca)).toBe(false);
    expect(contaDeOutraMarca({ rede: "instagram", nome: "Pod Clips", usuario: "poddclipsss" }, marca)).toBe(true);
  });

  it("R5: Precisa revisar bloqueia até marcar Revisei; depois reconfere com revisado e publica com revisado", async () => {
    const chamadas = servidor({
      "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }),
      "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }),
      "/api/conta/publicacoes": () => ({ status: 201, corpo: { publicacao: { id: "p9", post_id: post.id, rede: "linkedin", estado: "publicando", agendado_para: null, publicado_em: null, link: null, motivo: null } } }),
    });
    const onPers = vi.fn();
    cartao(contexto(), { post: { ...post, precisa_revisao: ["O número de 40 vagas está sem fonte: confirme a vaga e o canal."] } as PostGerado, onPers });
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    expect(within(bloco).getByText("O número de 40 vagas está sem fonte: confirme a vaga e o canal.")).toBeTruthy();
    await waitFor(() => expect(chamadas.some((c) => c.caminho.startsWith("/api/conta/publicacoes/checar"))).toBe(true));
    expect((within(bloco).getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(bloco).getByRole("checkbox", { name: "Revisei estes pontos" }));
    expect(onPers).toHaveBeenCalledWith({ revisado: true });
    await waitFor(() => expect(chamadas.some((c) => c.caminho.includes("revisado=1"))).toBe(true));
    await waitFor(() => expect((within(bloco).getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(bloco).getByRole("button", { name: "Publicar agora" }));
    fireEvent.click(within(bloco).getByRole("button", { name: "Sim, publicar" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes")).toBe(true));
    expect(chamadas.find((c) => c.metodo === "POST" && c.caminho === "/api/conta/publicacoes")!.corpo).toMatchObject({ revisado: true });
  });

  it("R8.1: sugestão não pede 'Revisei' nem trava o Publicar (só o que bloqueia trava)", async () => {
    servidor({ "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }), "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }) });
    cartao(contexto(), { post: { ...post, precisa_revisao: ["Se tiver um caso real, acrescente na legenda."] } as PostGerado });
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    expect(within(bloco).queryByRole("checkbox", { name: "Revisei estes pontos" })).toBeNull();
    await waitFor(() => expect((within(bloco).getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(false));
    // A sugestão continua à vista no cartão, como opcional.
    expect(screen.getByText("Se tiver um caso real, acrescente na legenda.")).toBeTruthy();
  });

  it("R17: a sugestão fica junto do campo e o confirmar diz para quando", async () => {
    servidor({ "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }), "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }) });
    cartao(contexto());
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    await waitFor(() => expect((within(bloco).getByRole("button", { name: "Agendar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(bloco).getByRole("button", { name: "Agendar" }));
    expect(within(bloco).getByLabelText(/Quando.*Sugestão/)).toBeTruthy();
    expect(within(bloco).getByRole("button", { name: /^Agendar para / })).toBeTruthy();
  });

  it("R5: revisado guardado na personalização já abre marcado e libera", async () => {
    servidor({ "/api/conta/publicacoes/peca": () => ({ corpo: { peca: pecaOk } }), "/api/conta/publicacoes/checar": () => ({ corpo: checagemOk }) });
    cartao(contexto(), { post: { ...post, precisa_revisao: ["O número de 40 vagas está sem fonte."] } as PostGerado, pers: { revisado: true } });
    const bloco = await screen.findByRole("region", { name: "Publicar no LinkedIn" });
    expect((within(bloco).getByRole("checkbox", { name: "Revisei estes pontos" }) as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect((within(bloco).getByRole("button", { name: "Publicar agora" }) as HTMLButtonElement).disabled).toBe(false));
  });
});
