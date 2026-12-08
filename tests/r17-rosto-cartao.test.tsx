// @vitest-environment jsdom
// Rodada 17, Fase 2 (Vitral), Frente C: o aviso no cartão do post quando a capa (ou a chamada final) usa uma foto do
// founder criada com IA. Só para ele: sem selo na arte, nada para o público. "Trocar foto" escolhe a próxima foto dele
// que nenhum outro post do lote mostra (zero custo, pela regra da Lente em rosto/no-post.ts); "Sem rosto neste post" pede
// uma capa nova com a cena (custa uma capa por IA, então confirma antes). A IA é lida da mídia, não da resposta da rota.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PostCard } from "@/components/estudio/PostCard";
import type { Personalizacao } from "@/lib/client/artes";
import { esquecerCacheDoRosto } from "@/lib/client/rosto-no-cartao";
import { CONTATO_CREDITOS, PRECOS_PADRAO } from "@/lib/creditos/contrato";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, PostGerado } from "@/lib/types";

class ObservadorFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let n = 0;
/** Uma foto da biblioteca como a rota devolve: do founder, de frente, grande, com rosto legível. */
function foto(extra: Record<string, unknown> = {}) {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  return {
    id, origem: "upload", url: `https://exemplo.test/${id}.jpg`, largura: 1200, altura: 1600, status: "analisada", erro: null,
    analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.25 }, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
    marcacao: "founder", pessoas: "founder", usada_em: 0, criado_em: "2026-10-06T00:00:00Z", ...extra,
  };
}
const real = (extra = {}) => foto(extra);
const ia = (extra = {}) => foto({ origem: "gerada_ia", marcacao: null, largura: 1024, altura: 1536, ...extra });

const analise = { ...DEMOS[0], id: "lote-1", origem: "ia" } as Analise;
const post = (extra: Partial<PostGerado> = {}) => ({ ...analise.posts[0], template: "capa-gancho", trilho: "founder", gancho: "Todo dono de empresa adia esta conversa", ...extra }) as PostGerado;

type Chamada = { metodo: string; caminho: string; corpo?: Record<string, unknown> };
function servidor(opcoes: { midias?: unknown[]; bibliotecaFora?: boolean; consentimento?: boolean } = {}) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const caminho = String(url);
      chamadas.push({ metodo: init?.method ?? "GET", caminho, corpo: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      const ok = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });
      if (caminho.startsWith("/api/conta/midias?")) return opcoes.bibliotecaFora ? new Response("{}", { status: 401 }) : ok({ midias: opcoes.midias ?? [] });
      if (caminho === "/api/conta/rosto") return ok({ consentimento: { dado: opcoes.consentimento ?? true, em: "2026-10-01T00:00:00Z", versao: 1 } });
      if (caminho === "/api/conta/contexto") return ok({ dados: { quem_aparece: "automatico" }, versao: 1 });
      if (caminho === "/api/imagem") return ok({ url: "https://exemplo.test/capa-sem-rosto.png", direcao: "cena do trabalho" });
      if (caminho.startsWith("/api/conta/creditos")) return ok({ saldo: { saldo: 50, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 50 }, precos: PRECOS_PADRAO, contato: CONTATO_CREDITOS, acao: { acao: "capa_ia", creditos: 2, cabe: true } });
      return new Promise<Response>(() => {}); // artes, fontes e Canva ficam esperando
    }),
  );
  return chamadas;
}
const chamouBiblioteca = (c: Chamada[]) => c.some((x) => x.caminho.startsWith("/api/conta/midias?"));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ObservadorFalso);
  localStorage.clear();
  esquecerCacheDoRosto();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function cartao(p: PostGerado, pers: Personalizacao = {}, onPers = vi.fn()) {
  const r = render(<PostCard analise={analise} post={p} indice={0} pers={pers} onPers={onPers} onBaixar={() => {}} />);
  return { onPers, ...r };
}
const TEXTO_CAPA = "A capa usa uma foto sua criada com IA que você aprovou.";
const TEXTO_FECHO = "A última lâmina usa uma foto sua criada com IA que você aprovou.";
const TEXTO_AMBAS = "A capa e a última lâmina usam fotos suas criadas com IA que você aprovou.";

describe("aviso da foto de IA no cartão", () => {
  it("capa com foto de IA: o aviso (só para o founder), com Trocar foto e Sem rosto neste post", async () => {
    const x = ia();
    servidor({ midias: [x] });
    const { container } = cartao(post({ rosto_midia_id: x.id }));
    const aviso = (await screen.findByText(TEXTO_CAPA)).closest("[role=status]") as HTMLElement;
    expect(within(aviso).getByRole("button", { name: "Trocar foto" })).toBeTruthy();
    expect(within(aviso).getByRole("button", { name: "Sem rosto neste post" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/—|selo|metadado/i);
  });

  it("foto de verdade na capa: nenhum aviso", async () => {
    const r = real();
    const c = servidor({ midias: [r] });
    cartao(post({ rosto_midia_id: r.id }));
    await waitFor(() => expect(chamouBiblioteca(c)).toBe(true));
    expect(screen.queryByText(/criada com IA/)).toBeNull();
  });

  it("chamada final com foto de IA: diz a última lâmina; capa e chamada juntas, as duas", async () => {
    const x = ia();
    const y = ia();
    const r = real();
    servidor({ midias: [x, y, r] });
    const { unmount } = cartao(post({ rosto_midia_id: r.id, rosto_fecho_midia_id: x.id }));
    expect(await screen.findByText(TEXTO_FECHO)).toBeTruthy();
    unmount();
    cartao(post({ rosto_midia_id: y.id, rosto_fecho_midia_id: x.id }));
    expect(await screen.findByText(TEXTO_AMBAS)).toBeTruthy();
  });

  it("a foto que o founder escolheu no painel Fotos também conta: de IA avisa e some a legenda 'Sua foto'; de verdade só mantém a legenda", async () => {
    const x = ia();
    const r = real();
    servidor({ midias: [x, r] });
    const { unmount } = cartao(post(), { foto: `midia:${x.id}` });
    expect(await screen.findByText(TEXTO_CAPA)).toBeTruthy();
    expect(screen.queryByText("Sua foto, texto do seu post.")).toBeNull();
    unmount();
    esquecerCacheDoRosto();
    const c = servidor({ midias: [x, r] });
    cartao(post(), { foto: `midia:${r.id}` });
    await waitFor(() => expect(chamouBiblioteca(c)).toBe(true));
    expect(screen.getByText("Sua foto, texto do seu post.")).toBeTruthy();
    expect(screen.queryByText(/criada com IA/)).toBeNull();
  });

  it("post sem rosto escolhido e sem foto da biblioteca: nem consulta a biblioteca", async () => {
    const c = servidor();
    cartao(post());
    await new Promise((ok) => setTimeout(ok, 50));
    expect(chamouBiblioteca(c)).toBe(false);
  });

  it("biblioteca fora do ar: sem aviso e sem quebrar o cartão", async () => {
    const c = servidor({ bibliotecaFora: true });
    cartao(post({ rosto_midia_id: "00000000-0000-4000-8000-0000000000ff" }));
    await waitFor(() => expect(chamouBiblioteca(c)).toBe(true));
    expect(screen.queryByText(/criada com IA/)).toBeNull();
    expect(screen.getByRole("article")).toBeTruthy();
  });

  it("depois do 'Sem rosto neste post' (rosto_midia_id nulo na personalização), o aviso some", async () => {
    const x = ia();
    const c = servidor({ midias: [x] });
    cartao(post({ rosto_midia_id: x.id, rosto_fecho_midia_id: x.id }), { rosto_midia_id: null });
    await new Promise((ok) => setTimeout(ok, 50));
    expect(c.length).toBeGreaterThanOrEqual(0);
    expect(screen.queryByText(/criada com IA/)).toBeNull();
  });
});

describe("Trocar foto", () => {
  it("escolhe a próxima foto dele que nenhum outro post mostra e grava só pers.foto, sem pedir imagem nova", async () => {
    const x = ia();
    const r = real();
    const c = servidor({ midias: [r, x] });
    const { onPers } = cartao(post({ rosto_midia_id: x.id }));
    fireEvent.click(await screen.findByRole("button", { name: "Trocar foto" }));
    await waitFor(() => expect(onPers).toHaveBeenCalled());
    expect(onPers.mock.calls[0][0]).toMatchObject({ foto: `midia:${r.id}` });
    expect(c.some((x) => x.caminho === "/api/imagem")).toBe(false);
  });

  it("não troca por foto que outro post do lote já mostra", async () => {
    const x = ia();
    const r1 = real();
    const r2 = real();
    servidor({ midias: [r1, r2, x] });
    const outro = { ...analise.posts[1], rosto_midia_id: r1.id } as PostGerado;
    const lote = { ...analise, posts: [post({ rosto_midia_id: x.id }), outro, ...analise.posts.slice(2)] } as Analise;
    const onPers = vi.fn();
    render(<PostCard analise={lote} post={lote.posts[0]} indice={0} pers={{}} onPers={onPers} onBaixar={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Trocar foto" }));
    await waitFor(() => expect(onPers).toHaveBeenCalled());
    expect(onPers.mock.calls[0][0]).toMatchObject({ foto: `midia:${r2.id}` });
  });

  it("sem outra foto que sirva, diz isso e não muda nada", async () => {
    const x = ia();
    servidor({ midias: [x] });
    const { onPers } = cartao(post({ rosto_midia_id: x.id }));
    fireEvent.click(await screen.findByRole("button", { name: "Trocar foto" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não há outra foto sua que sirva para esta capa.");
    expect(onPers).not.toHaveBeenCalled();
  });
});

describe("Sem rosto neste post", () => {
  it("pergunta antes (a capa nova custa créditos), e Cancelar não pede nada", async () => {
    const x = ia();
    const c = servidor({ midias: [x] });
    cartao(post({ rosto_midia_id: x.id }));
    fireEvent.click(await screen.findByRole("button", { name: "Sem rosto neste post" }));
    expect(await screen.findByText(/A imagem usa 2 créditos/)).toBeTruthy();
    expect(screen.getByText(/uma cena do seu trabalho, sem o seu rosto/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("button", { name: "Criar capa sem rosto" })).toBeNull();
    expect(c.some((x) => x.caminho === "/api/imagem")).toBe(false);
  });

  it("confirmado: pede a capa com rosto_midia_id nulo e grava a personalização sem rosto", async () => {
    const x = ia();
    const c = servidor({ midias: [x] });
    const { onPers } = cartao(post({ rosto_midia_id: x.id }), { foto: `midia:${x.id}` });
    fireEvent.click(await screen.findByRole("button", { name: "Sem rosto neste post" }));
    fireEvent.click(await screen.findByRole("button", { name: "Criar capa sem rosto" }));
    await waitFor(() => expect(onPers).toHaveBeenCalled());
    const pedido = c.find((x) => x.caminho === "/api/imagem")!;
    expect((pedido.corpo!.post as Record<string, unknown>).rosto_midia_id).toBeNull();
    expect(onPers.mock.calls.at(-1)![0]).toMatchObject({ rosto_midia_id: null, foto: "https://exemplo.test/capa-sem-rosto.png" });
  });
});
