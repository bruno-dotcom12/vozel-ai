// @vitest-environment jsdom
// Rodada 19, Onda 2 (Vitral): no cartão do post, antes de aprovar, "Tem uma fala de verdade neste caso?". A frase vai para o contexto da conta
// ligada ao caso do post (origem "aprovacao" e a história da memória de onde o post veio). Mais, discreto, as falas que o post podia citar
// (`falas_usadas`). Tudo só com a conta ligada.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PostCard } from "@/components/estudio/PostCard";
import { limparFalasReais } from "@/components/estudio/useFalasReais";
import { DEMOS } from "@/lib/engine/demo";
import type { FalaReal } from "@/lib/motor/contrato";
import type { Analise, PostGerado } from "@/lib/types";

class ObservadorFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const TRECHO = "A cliente chegou com a cadeira de rodas quebrada e a gente consertou na hora. Ela voltou no mês seguinte com a irmã.";
const ORIGEM = { memoria_id: "item-42", trecho: TRECHO };
const FALA: FalaReal = { id: "f-cadeira", caso: "A cliente da cadeira de rodas quebrada", fala: "Achei que ia ficar sem sair de casa a semana inteira.", quem: "uma cliente", pode_citar_nome: false, origem: "aprovacao" };
const MEMORIA = {
  itens: [
    { id: "item-42", perfil: "founder", tipo: "historia", texto: TRECHO, texto_original: null, fonte: "manual", fonte_id: null, usado_em_posts: 1, ultimo_uso: null, ativo: true, criado_em: "2026-10-01", atualizado_em: "2026-10-01" },
  ],
  estilo: {},
};

const analise = { ...DEMOS[0], id: "lote-1", origem: "ia" } as Analise;
const post = (extra: Partial<PostGerado> = {}) => ({ ...analise.posts[0], origem_tema: "site", ...extra }) as PostGerado;
const cartao = (p: PostGerado, props: Partial<React.ComponentProps<typeof PostCard>> = {}) => (
  <PostCard analise={analise} post={p} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} onDecidir={() => {}} {...props} />
);

/** A conta de mentira: contexto (lê e grava), memória; o resto (artes, fontes, Canva) fica esperando. */
function servidor(falas: FalaReal[] = []) {
  let atual = { dados: { objetivos: ["gerar_clientes"], ...(falas.length ? { falas_reais: falas } : {}) } as Record<string, unknown>, versao: 5 };
  const puts: { versaoEsperada: number; dados: Record<string, unknown> }[] = [];
  const chamadas: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const caminho = String(url);
      chamadas.push(`${init?.method ?? "GET"} ${caminho}`);
      const ok = (corpo: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => corpo });
      if (caminho.startsWith("/api/conta/contexto")) {
        if (init?.method === "PUT") {
          const corpo = JSON.parse(String(init.body));
          puts.push(corpo);
          atual = { dados: corpo.dados, versao: atual.versao + 1 };
        }
        return ok(atual);
      }
      if (caminho.startsWith("/api/conta/memoria")) return ok(MEMORIA);
      return new Promise(() => {});
    }),
  );
  return { puts, chamadas };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
  vi.stubGlobal("ResizeObserver", ObservadorFalso);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  limparFalasReais();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const pergunta = () => screen.getByRole("group", { name: "Fala de verdade neste caso" });
const acrescentar = () => within(pergunta()).getByRole("button", { name: /^Acrescentar (a fala|outra)$/ });

describe("aprovação: tem uma fala de verdade neste caso?", () => {
  it("pergunta no post que conta uma história, junto de Aprovar e Recusar", () => {
    servidor();
    render(cartao(post({ origem_caso: ORIGEM })));
    expect(within(pergunta()).getByText("Tem uma fala de verdade neste caso?")).toBeTruthy();
    expect(acrescentar().textContent).toBe("Acrescentar a fala");
    expect(screen.getByRole("button", { name: "Aprovar" })).toBeTruthy();
  });

  it("aparece também no post da memória sem trecho e no que veio do que o founder contou", () => {
    servidor();
    const { unmount } = render(cartao(post({ memoria_usada: ["item-42"] })));
    expect(pergunta()).toBeTruthy();
    unmount();
    render(cartao(post({ origem_tema: "founder" })));
    expect(pergunta()).toBeTruthy();
  });

  it("não aparece em post sem caso, sem a conta, nem em post já publicado", () => {
    servidor();
    const { unmount } = render(cartao(post()));
    expect(screen.queryByRole("group", { name: "Fala de verdade neste caso" })).toBeNull();
    unmount();
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    render(cartao(post({ origem_caso: ORIGEM })));
    expect(screen.queryByRole("group", { name: "Fala de verdade neste caso" })).toBeNull();
  });

  it("na aba Hoje (foco, sem Aprovar no cartão), a pergunta também está no cartão", () => {
    servidor();
    render(cartao(post({ origem_caso: ORIGEM }), { foco: true, onDecidir: undefined }));
    expect(pergunta()).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aprovar" })).toBeNull();
  });

  it("abre o formulário com o caso e a história do post já postos, e explica por que pedimos", async () => {
    servidor();
    render(cartao(post({ origem_caso: ORIGEM })));
    fireEvent.click(acrescentar());
    const g = pergunta();
    expect(within(g).getByLabelText("De que história é esta frase?")).toHaveProperty("value", "A cliente chegou com a cadeira de rodas quebrada e a gente consertou na hora.");
    expect(g.textContent).toContain("O post não inventa o que um cliente disse. Com uma frase de verdade, ele fica mais vivo.");
    expect(g.textContent).toContain("A frase só volta em posts que contam essa mesma história.");
    const lista = within(g).getByLabelText(/qual história que você já contou/) as HTMLSelectElement;
    await waitFor(() => expect(within(lista).getAllByRole("option").map((o) => o.textContent)).toContain(TRECHO.slice(0, 70).replace(/\s+\S*$/, "") + "…"));
    expect(lista.value).toBe("item-42");
  });

  it("guarda com origem 'aprovacao' ligada à história do post, sem tocar no resto do contexto", async () => {
    const { puts } = servidor();
    render(cartao(post({ origem_caso: ORIGEM })));
    fireEvent.click(acrescentar());
    const g = pergunta();
    fireEvent.change(within(g).getByLabelText("O que a pessoa disse, do jeito que disse"), { target: { value: FALA.fala } });
    fireEvent.change(within(g).getByLabelText("Quem disse?"), { target: { value: "uma cliente" } });
    fireEvent.click(within(g).getByRole("button", { name: "Guardar a frase" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].versaoEsperada).toBe(5);
    expect(puts[0].dados.objetivos).toEqual(["gerar_clientes"]);
    const [gravada] = puts[0].dados.falas_reais as FalaReal[];
    expect(gravada).toMatchObject({ fala: FALA.fala, quem: "uma cliente", pode_citar_nome: false, origem: "aprovacao", memoria_id: "item-42", caso: "A cliente chegou com a cadeira de rodas quebrada e a gente consertou na hora." });
    expect(await within(pergunta()).findByRole("status")).toHaveProperty("textContent", "Pronto, a fala está guardada. A frase só volta em posts que contam essa mesma história.");
    expect(acrescentar().textContent).toBe("Acrescentar outra");
    expect(within(pergunta()).queryByLabelText("Quem disse?")).toBeNull();
  });

  it("cancelar fecha sem guardar", async () => {
    const { puts } = servidor();
    render(cartao(post({ origem_caso: ORIGEM })));
    fireEvent.click(acrescentar());
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Cancelar" }));
    expect(within(pergunta()).queryByLabelText("Quem disse?")).toBeNull();
    expect(puts).toHaveLength(0);
  });

  it("a pergunta não trava Aprovar nem Recusar: o founder decide sem responder", () => {
    servidor();
    const onDecidir = vi.fn();
    render(cartao(post({ origem_caso: ORIGEM }), { onDecidir }));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar" }));
    expect(onDecidir).toHaveBeenCalledWith("aprovado");
  });

  it("o texto da pergunta não traz travessão nem a palavra grátis", () => {
    servidor();
    render(cartao(post({ origem_caso: ORIGEM })));
    fireEvent.click(acrescentar());
    expect(pergunta().textContent).not.toMatch(/—|gr[aá]tis|free/i);
  });
});

describe("no post: as falas que ele podia citar", () => {
  it("mostra, discreta, a fala real ligada ao post (falas_usadas) e quem disse", async () => {
    servidor([FALA, { ...FALA, id: "f-outra", fala: "Outra frase que não é deste post." }]);
    render(cartao(post({ falas_usadas: ["f-cadeira"] })));
    const linha = await screen.findByText(/Fala real que este post podia citar:/);
    expect(linha.textContent).toBe(`Fala real que este post podia citar: “${FALA.fala}” (uma cliente)`);
    expect(screen.queryByText(/Outra frase que não é deste post/)).toBeNull();
  });

  it("duas falas: no plural, separadas", async () => {
    servidor([FALA, { ...FALA, id: "f-dois", fala: "Foi o jeito que resolveram na hora.", quem: "o gestor" }]);
    render(cartao(post({ falas_usadas: ["f-cadeira", "f-dois"] })));
    expect((await screen.findByText(/Falas reais que este post podia citar:/)).textContent).toContain(`“${FALA.fala}” (uma cliente) · “Foi o jeito que resolveram na hora.” (o gestor)`);
  });

  it("id que já não existe (a fala foi apagada): nada aparece", async () => {
    const { chamadas } = servidor([FALA]);
    render(cartao(post({ falas_usadas: ["f-apagada"] })));
    await waitFor(() => expect(chamadas.some((c) => c === "GET /api/conta/contexto")).toBe(true));
    await new Promise((ok) => setTimeout(ok, 30));
    expect(screen.queryByText(/Fala real que este post podia citar/)).toBeNull();
  });

  it("post sem falas_usadas nem pergunta pelas falas da conta; sem a conta, também não", async () => {
    const { chamadas } = servidor([FALA]);
    const { unmount } = render(cartao(post()));
    await new Promise((ok) => setTimeout(ok, 30));
    expect(chamadas.some((c) => c.includes("/api/conta/contexto"))).toBe(false);
    unmount();
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    render(cartao(post({ falas_usadas: ["f-cadeira"] })));
    await new Promise((ok) => setTimeout(ok, 30));
    expect(chamadas.some((c) => c.includes("/api/conta/contexto"))).toBe(false);
    expect(screen.queryByText(/Fala real que este post podia citar/)).toBeNull();
  });
});
