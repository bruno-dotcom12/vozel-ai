// @vitest-environment jsdom
// O editor aberto pelo cartão: abre a cena salva ou a do modelo, salva sozinho (conta ou este navegador), avisa
// conflito, devolve o texto mudado para o post e manda para o aprendizado só o que o founder mudou à mão.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CenasContexto, type Cenas } from "@/components/editor/cenas-contexto";
import { cenaDoPost, EditorDoPost } from "@/components/editor/EditorDoPost";
import { edicaoDaCena, hashCena, lerCenaLocal } from "@/components/editor/salvar";
import { PostCard } from "@/components/estudio/PostCard";
import type { Cena } from "@/lib/editor/cena";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise } from "@/lib/types";

vi.mock("@/components/gravacao/Gravador", () => ({ Gravador: () => null }));

class ObservadorFalso {
  constructor(private cb: ResizeObserverCallback) {}
  observe() {
    this.cb([{ contentRect: { width: 800, height: 900 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
}

const analise = { ...DEMOS[0], id: "lote-1", origem: "ia" } as Analise;
const post = analise.posts[0];

type Resp = { status?: number; corpo: unknown };
function servidor(rotas: Record<string, (metodo: string, corpo: unknown) => Resp>) {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (caminho: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      chamadas.push({ metodo, caminho: String(caminho), corpo });
      const chave = Object.keys(rotas).find((k) => String(caminho).startsWith(k));
      if (!chave) return new Promise(() => {}); // fontes, artes
      const r = rotas[chave](metodo, corpo);
      const status = r.status ?? 200;
      return { ok: status < 300, status, json: async () => r.corpo, blob: async () => new Blob(["png"]) };
    }),
  );
  return chamadas;
}

function comContexto(ui: React.ReactNode, cenas: Partial<Cenas> = {}) {
  const valor: Cenas = { cenas: {}, guardar: vi.fn(), conta: false, ...cenas };
  return { valor, ...render(<CenasContexto.Provider value={valor}>{ui}</CenasContexto.Provider>) };
}

/**
 * Anda o relógio falso e deixa as respostas e os renders assentarem. O editor grava 1 s depois da última mudança; com
 * esperas reais, os testes davam 3 s para isso e caíam com a suíte cheia. Aqui o tempo é exato: nada antes, uma vez na
 * hora.
 */
const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Com o relógio falso, o findBy/waitFor não anda sozinho: avança de 50 em 50 ms até a condição valer (até 5 s). */
async function ate(condicao: () => unknown) {
  for (let t = 0; t < 5000 && !condicao(); t += 50) await passar(50);
  expect(condicao()).toBeTruthy();
}
const dialogo = () => screen.queryByRole("dialog", { name: /Editar arte/ });

const alvo = (id: string) => document.querySelector(`[data-alvo="${id}"]`) as HTMLElement;
const palco = () => document.querySelector("[data-palco]") as HTMLElement;
/** Primeira caixa ligada ao post na capa (no carrossel, o título do primeiro slide). */
const idLigado = (c: Cena) => c.laminas[0].camadas.find((x) => x.tipo === "texto" && x.vinculo)!.id;
/** A edição esperada quando o título do primeiro slide muda para `t`. */
const comTitulo = (t: string) => ({ slides: post.slides.map((x, i) => ({ titulo: i ? x.titulo : t, texto: x.texto })) });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ObservadorFalso);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("texto da arte de volta para o post", () => {
  it("a caixa ligada ao post vira a edição do post; nada mudou, null", () => {
    const cena = cenaDoPost(analise, post);
    expect(edicaoDaCena(cena, post)).toBeNull();
    const id = idLigado(cena);
    const mudada: Cena = { ...cena, laminas: cena.laminas.map((l, i) => (i ? l : { ...l, camadas: l.camadas.map((c) => (c.id === id && c.tipo === "texto" ? { ...c, texto: "Gancho novo" } : c)) })) };
    expect(edicaoDaCena(mudada, post)).toEqual(comTitulo("Gancho novo"));
  });
});

describe("editor do post sem conta", () => {
  it("abre pelo modelo, salva neste navegador 1 s depois e, ao fechar, devolve o texto mudado", async () => {
    vi.useFakeTimers();
    servidor({});
    const onFechar = vi.fn();
    const { valor } = comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={onFechar} />);
    await ate(dialogo);
    const id = idLigado(cenaDoPost(analise, post));
    await ate(() => alvo(id));
    fireEvent.pointerDown(alvo(id), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.doubleClick(alvo(id));
    const campo = screen.getByRole("textbox", { name: "Editar o texto" });
    campo.innerText = "Cobrar sem ficar chato";
    fireEvent.blur(campo);
    await passar(999);
    expect(lerCenaLocal(analise.id, post.id)).toBeNull();
    await passar(1);
    expect(lerCenaLocal(analise.id, post.id)).not.toBeNull();
    expect(valor.guardar).toHaveBeenCalledWith(post.id, expect.objectContaining({ cena: expect.anything() }));
    expect(screen.getByText("Salvo neste aparelho")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await passar(0);
    expect(onFechar).toHaveBeenCalledWith({ edicao: comTitulo("Cobrar sem ficar chato") });
    // Sem conta, nada vai para o aprendizado nem para a conta.
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).startsWith("/api/conta/"))).toBe(false);
  });

  it("reabre a cena guardada neste navegador", async () => {
    servidor({});
    const cena = cenaDoPost(analise, post);
    const outra: Cena = { ...cena, laminas: [cena.laminas[0]] };
    localStorage.setItem(`socialai:cena:${analise.id}:${post.id}`, JSON.stringify(outra));
    comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={() => {}} />);
    await screen.findByRole("dialog", { name: /Editar arte/ });
    expect(screen.getAllByRole("listitem").filter((li) => li.closest('[aria-label="Lâminas"]'))).toHaveLength(1);
  });
});

describe("editor do post com conta", () => {
  it("abre a cena da conta, grava com a versão lida e avisa conflito de outra aba", async () => {
    vi.useFakeTimers();
    const cena = cenaDoPost(analise, post);
    let versao = 3;
    const chamadas = servidor({
      [`/api/conta/cenas/${post.id}`]: (metodo) => {
        if (metodo === "GET") return { corpo: { cena, versao } };
        if (versao === 4) return { status: 409, corpo: { codigo: "scene_conflict", erro: "Mudada em outra aba." } };
        versao += 1;
        return { corpo: { versao, atualizado_em: "agora" } };
      },
    });
    const { valor } = comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={() => {}} />, { conta: true });
    await ate(dialogo);
    const id = idLigado(cena);
    await ate(() => alvo(id));
    fireEvent.pointerDown(alvo(id), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Aumentar o tamanho" }));
    await passar(999);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    await passar(1);
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toMatchObject({ versao: 3, cena: { versao: 1 } });
    expect(valor.guardar).toHaveBeenCalledWith(post.id, { versao: 4, laminas: cena.laminas.length });
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })));
    await passar(1000);
    expect(screen.getByText("Mudada em outra aba. Recarregue")).toBeTruthy();
  });

  it("Pedir ajuste no editor troca a cena e o aprendizado só recebe o que foi mudado à mão", async () => {
    const cena = cenaDoPost(analise, post);
    const id = idLigado(cena);
    const ajustada: Cena = { ...cena, laminas: cena.laminas.map((l, i) => (i ? l : { ...l, camadas: l.camadas.map((c) => (c.id === id && c.tipo === "texto" ? { ...c, texto: "Gancho da IA" } : c)) })) };
    const chamadas = servidor({
      [`/api/conta/cenas/ajustar`]: () => ({ corpo: { status: "ok", cena: ajustada, mudancas: ["Título mais curto"] } }),
      [`/api/conta/cenas/${post.id}`]: (metodo) => (metodo === "GET" ? { corpo: { cena: null, versao: 0 } } : { corpo: { versao: 1, atualizado_em: "agora" } }),
      [`/api/conta/decisoes`]: () => ({ status: 201, corpo: { ok: true, id: "d1" } }),
    });
    const onFechar = vi.fn();
    comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={onFechar} />, { conta: true });
    await screen.findByRole("dialog", { name: /Editar arte/ });
    fireEvent.click(screen.getByRole("button", { name: /Pedir ajuste/ }));
    fireEvent.change(screen.getByLabelText("O que você quer mudar"), { target: { value: "título mais curto" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
    expect(await screen.findByText("Título mais curto")).toBeTruthy();
    expect(chamadas.find((c) => c.caminho === "/api/conta/cenas/ajustar")!.corpo).toMatchObject({ analise_id: analise.id, post_id: post.id, lamina_atual: 0, instrucao: "título mais curto" });
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(onFechar).toHaveBeenCalledWith({ edicao: comTitulo("Gancho da IA") }));
    // O texto da IA o servidor já registrou: o editor não manda decisão de novo.
    expect(chamadas.some((c) => c.caminho === "/api/conta/decisoes")).toBe(false);
  });
});

describe("cartão com arte editada", () => {
  it("desenha a arte da cena salva, o Editar texto fica só com a legenda e o cartão tem Voltar ao modelo com confirmação", async () => {
    const chamadas = servidor({ [`/api/conta/cenas/${post.id}`]: () => ({ corpo: { ok: true } }), "/api/canva/estado": () => ({ corpo: { ligado: false, conectado: false } }) });
    const guardar = vi.fn();
    comContexto(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />, {
      conta: true,
      guardar,
      cenas: { [post.id]: { versao: 7, laminas: 2 } },
    });
    const img = screen.getByAltText(/Arte do post/) as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(`/api/conta/cenas/${post.id}/png?analise_id=${analise.id}&lamina=0&v=7`);
    // Arte da cena desenhada inteira (a cena pode ter outro formato que o 4:5 do modelo).
    expect(img.className).toMatch(/object-contain/);
    fireEvent.click(screen.getByRole("button", { name: "Editar texto" }));
    expect(screen.getByText(/A arte deste post foi editada no editor/)).toBeTruthy();
    expect(screen.queryByLabelText("Modelo da arte")).toBeNull();
    expect(screen.getByText(/Legenda do/)).toBeTruthy();
    expect(screen.getByText("Arte editada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao modelo" }));
    // Pede confirmação antes de apagar a arte editada.
    expect(guardar).not.toHaveBeenCalled();
    expect(screen.getByText(/Isso apaga o que você mudou no editor/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao modelo" }));
    await waitFor(() => expect(guardar).toHaveBeenCalledWith(post.id, null));
    expect(chamadas.some((c) => c.metodo === "DELETE" && c.caminho.startsWith(`/api/conta/cenas/${post.id}`))).toBe(true);
  });
});

describe("revisão: salvar sem loop, falha ao abrir e conflito", () => {
  /** Recria o valor do contexto a cada render, como o painel fazia antes: o editor não pode salvar de novo por isso. */
  function Instavel({ children }: { children: React.ReactNode }) {
    const [, setN] = React.useState(0);
    React.useEffect(() => {
      const t = setInterval(() => setN((n) => n + 1), 200);
      return () => clearInterval(t);
    }, []);
    return <CenasContexto.Provider value={{ cenas: {}, conta: true, guardar: () => {} }}>{children}</CenasContexto.Provider>;
  }

  it("abrir sem mexer não grava; uma mudança grava uma vez só", async () => {
    vi.useFakeTimers();
    const cena = cenaDoPost(analise, post);
    let versao = 1;
    const chamadas = servidor({
      [`/api/conta/cenas/${post.id}`]: (metodo) => (metodo === "GET" ? { corpo: { cena, versao } } : { corpo: { versao: ++versao, atualizado_em: "agora" } }),
    });
    render(
      <Instavel>
        <EditorDoPost analise={analise} post={post} pers={{}} onFechar={() => {}} />
      </Instavel>,
    );
    await ate(dialogo);
    // 2,2 s de tela redesenhando a cada 200 ms: nada grava.
    await passar(2200);
    expect(chamadas.filter((c) => c.metodo === "PUT")).toHaveLength(0);
    const id = idLigado(cena);
    await ate(() => alvo(id));
    fireEvent.pointerDown(alvo(id), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Aumentar o tamanho" }));
    await passar(1000);
    expect(chamadas.filter((c) => c.metodo === "PUT")).toHaveLength(1);
    await passar(2200);
    expect(chamadas.filter((c) => c.metodo === "PUT")).toHaveLength(1);
  });

  it("se a arte salva não carrega, mostra o erro com Tentar de novo em vez de abrir por cima", async () => {
    const cena = cenaDoPost(analise, post);
    let falhar = true;
    const chamadas = servidor({ [`/api/conta/cenas/${post.id}`]: () => (falhar ? { status: 500, corpo: {} } : { corpo: { cena, versao: 5 } }) });
    comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={() => {}} />, { conta: true });
    expect(await screen.findByRole("heading", { name: "Não deu para abrir a arte agora" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: /Editar arte/ })).toBeNull();
    falhar = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("dialog", { name: /Editar arte/ })).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it("conflito: a cena daqui fica guardada e a pessoa escolhe; 'ficar com a desta aba' grava com a versão nova", async () => {
    vi.useFakeTimers();
    const cena = cenaDoPost(analise, post);
    let versaoServidor = 2;
    const chamadas = servidor({
      [`/api/conta/cenas/${post.id}`]: (metodo, corpo) => {
        if (metodo === "GET") return { corpo: { cena, versao: versaoServidor } };
        const c = corpo as { versao: number };
        if (c.versao !== versaoServidor) return { status: 409, corpo: { codigo: "scene_conflict", erro: "x" } };
        return { corpo: { versao: ++versaoServidor, atualizado_em: "agora" } };
      },
    });
    const onFechar = vi.fn();
    comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={onFechar} />, { conta: true });
    await ate(dialogo);
    versaoServidor = 3; // outra aba gravou
    const id = idLigado(cena);
    await ate(() => alvo(id));
    fireEvent.pointerDown(alvo(id), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Aumentar o tamanho" }));
    await passar(1000);
    const aviso = screen.getByRole("alertdialog", { name: "Esta arte mudou em outra aba" });
    // Fechar não descarta nada enquanto a escolha está aberta.
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onFechar).not.toHaveBeenCalled();
    fireEvent.click(within(aviso).getByRole("button", { name: "Ficar com a desta aba" }));
    await passar(0);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const puts = chamadas.filter((c) => c.metodo === "PUT");
    expect(puts.at(-1)!.corpo).toMatchObject({ versao: 3 });
    const tamanho = (puts.at(-1)!.corpo as { cena: Cena }).cena.laminas[0].camadas.find((c) => c.id === id) as { tamanho: number };
    expect(tamanho.tamanho).toBe((cena.laminas[0].camadas.find((c) => c.id === id) as { tamanho: number }).tamanho + 2);
  });
});

describe("chave da miniatura sem conta", () => {
  it("muda com o conteúdo, mesmo com o mesmo tamanho", async () => {
    const cena = cenaDoPost(analise, post);
    const trocado: Cena = JSON.parse(JSON.stringify(cena).replace("#", "#").replace(/"x":0\.(\d)/, (_, d) => `"x":0.${(Number(d) + 1) % 10}`));
    expect(JSON.stringify(trocado).length).toBe(JSON.stringify(cena).length);
    expect(hashCena(trocado)).not.toBe(hashCena(cena));
    expect(hashCena(cena)).toBe(hashCena(JSON.parse(JSON.stringify(cena))));
  });
});

describe("painel do Pedir ajuste no editor", () => {
  function abrirAjuste(celular: boolean) {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: celular && q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    servidor({ [`/api/conta/cenas/${post.id}`]: () => ({ corpo: { cena: null, versao: 0 } }) });
    comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={() => {}} />, { conta: true });
  }

  it("no celular abre como folha de baixo, fora do cabeçalho, com o campo e o Ajustar à vista", async () => {
    abrirAjuste(true);
    await screen.findByRole("dialog", { name: /Editar arte/ });
    fireEvent.click(screen.getByRole("button", { name: /Ajuste/ }));
    const painel = screen.getByRole("dialog", { name: "Pedir ajuste" });
    expect(painel.parentElement).toBe(document.body);
    expect(painel.closest("header")).toBeNull();
    expect(painel.style.position).toBe("fixed");
    expect(painel.style.bottom).toBe("0px");
    expect(painel.style.left).toBe("0px");
    expect(within(painel).getByLabelText("O que você quer mudar")).toBeTruthy();
    expect(within(painel).getByRole("button", { name: "Ajustar" })).toBeTruthy();
  });

  it("no computador abre à direita, inteiro na tela", async () => {
    abrirAjuste(false);
    await screen.findByRole("dialog", { name: /Editar arte/ });
    fireEvent.click(screen.getByRole("button", { name: /Ajuste/ }));
    const painel = screen.getByRole("dialog", { name: "Pedir ajuste" });
    expect(painel.style.position).toBe("fixed");
    expect(painel.style.right).toBe("16px");
    expect(painel.style.maxHeight).toBe("calc(100vh - 80px)");
  });
});

describe("auditoria de UX: editor e cartão", () => {
  it("o editor abre no formato do cartão (4:5) mesmo num post do LinkedIn", () => {
    const doLinkedin = { ...post, rede_principal: "linkedin" as const };
    expect(cenaDoPost(analise, doLinkedin).tamanho).toBe("feed");
  });

  it("baixar sem mexer, com conta e sem cena salva, não grava a cena", async () => {
    vi.useFakeTimers();
    const chamadas = servidor({
      [`/api/conta/cenas/${post.id}`]: (metodo) => (metodo === "GET" ? { corpo: { cena: null, versao: 0 } } : { corpo: { versao: 1, atualizado_em: "agora" } }),
    });
    comContexto(<EditorDoPost analise={analise} post={post} pers={{}} onFechar={() => {}} />, { conta: true });
    await ate(dialogo);
    fireEvent.click(screen.getByRole("button", { name: "Baixar" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Esta lâmina/ }));
    await passar(1500);
    expect(chamadas.filter((c) => c.metodo === "PUT")).toHaveLength(0);
  });

  it("abre com o foco em Voltar, Esc sem seleção fecha e o foco volta para quem abriu", async () => {
    servidor({});
    const onFechar = vi.fn();
    function Abre() {
      const [aberto, setAberto] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setAberto(true)}>
            Abrir editor
          </button>
          {aberto && (
            <EditorDoPost
              analise={analise}
              post={post}
              pers={{}}
              onFechar={(r) => {
                onFechar(r);
                setAberto(false);
              }}
            />
          )}
        </>
      );
    }
    comContexto(<Abre />);
    const abrir = screen.getByRole("button", { name: "Abrir editor" });
    abrir.focus();
    fireEvent.click(abrir);
    await screen.findByRole("dialog", { name: /Editar arte/ });
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Voltar"));
    // O resto da página fica inerte enquanto o editor está aberto.
    expect((abrir.closest("body > div") as HTMLElement).inert).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Editar arte/ })).toBeNull());
    expect(document.activeElement).toBe(abrir);
    expect((abrir.closest("body > div") as HTMLElement).inert).toBe(false);
  });

  it("cartão: a imagem que já veio do cache não fica esmaecida", async () => {
    servidor({ "/api/canva/estado": () => ({ corpo: { ligado: false, conectado: false } }) });
    const completo = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    const largura = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth");
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => true });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1080 });
    try {
      const { container } = comContexto(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
      await waitFor(() => expect(container.querySelector(".animate-pulse")).toBeNull());
    } finally {
      if (completo) Object.defineProperty(HTMLImageElement.prototype, "complete", completo);
      if (largura) Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", largura);
    }
  });

  it("cartão: duas ações à vista e o resto em Mais opções; sem Tirar imagem nem Customizar", async () => {
    servidor({ "/api/canva/estado": () => ({ corpo: { ligado: false, conectado: false } }) });
    comContexto(<PostCard analise={analise} post={post} indice={0} pers={{ foto: "/foto.jpg" }} onPers={() => {}} onBaixar={() => {}} podeAjustar />);
    expect(screen.getByRole("button", { name: "Pedir ajuste" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Editar arte" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copiar legenda" })).toBeNull();
    const mais = screen.getByRole("button", { name: "Mais opções" });
    expect(mais.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(mais);
    expect(mais.getAttribute("aria-expanded")).toBe("true");
    for (const nome of ["Editar texto", "Copiar legenda", "Baixar arte", "Usar o modelo sem foto"]) expect(screen.getByRole("button", { name: nome })).toBeTruthy();
    expect(screen.getByText("A IA cria uma imagem de fundo; leva uns 30 segundos.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Customizar|Tirar imagem|Claude|OpenAI/);
  });

  it("cartão: ao fechar o editor, o foco volta para o Editar arte do mesmo cartão", async () => {
    servidor({ "/api/canva/estado": () => ({ corpo: { ligado: false, conectado: false } }) });
    comContexto(<PostCard analise={analise} post={post} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} />);
    const editar = screen.getByRole("button", { name: "Editar arte" });
    // O Safari não foca o botão no clique: o foco fica no body.
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.click(editar);
    await screen.findByRole("dialog", { name: /Editar arte/ });
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Editar arte/ })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Editar arte" })));
  });
});

