// @vitest-environment jsdom
// Rodada 17, Fase 2 (Vitral), Frente C: o aviso por lote pedindo fotos. Quando o motor não achou foto que sirva para a
// capa (pedido_rosto "sem_foto") ou a foto é pequena demais ("foto_pequena"), a pauta mostra UM aviso no topo, não um
// por post, com o caminho para Suas fotos. Se a pauta também pede o kit de fotos, os dois viram um aviso só. Só o
// founder vê: nada vai para a arte nem para o público.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ANCORA_PERGUNTA_FOTO, AvisoRostoDoLote, TEXTO_FOTO_PEQUENA, TEXTO_PERGUNTA_FOTO, TEXTO_PERGUNTA_JUNTO, TEXTO_SEM_FOTO } from "@/components/estudio/AvisoRostoDoLote";
import { esquecerCacheDoRosto } from "@/lib/client/rosto-no-cartao";
import { OrigensContexto } from "@/components/estudio/origens-contexto";
import { Painel } from "@/components/estudio/Painel";
import { DEMOS } from "@/lib/engine/demo";
import type { PedidoKit } from "@/lib/motor/contrato";
import type { Analise, PostGerado } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  esquecerCacheDoRosto();
});

type PedidoRosto = "sem_foto" | "foto_pequena";
/** A análise de exemplo com o pedido_rosto (e o pedido de kit) nos posts indicados. */
function pauta(pedidos: (PedidoRosto | undefined)[], kit: (PedidoKit | undefined)[] = []): Analise {
  const base = DEMOS[0];
  return {
    ...base,
    id: "lote-1",
    posts: base.posts.map((p, i) => ({ ...p, ...(pedidos[i] ? { pedido_rosto: pedidos[i] } : {}), ...(kit[i] ? { pedido_kit: kit[i] } : {}) }) as PostGerado),
  };
}
/** O pedido de foto e, no primeiro post, a oferta de criar fotos por IA (a conta autorizou e não tem foto que sirva). */
const comOferta = (analise: Analise): Analise => ({ ...analise, posts: analise.posts.map((p, i) => (i === 0 ? ({ ...p, oferecer_foto_ia: true } as PostGerado) : p)) });
const aviso = (analise: Analise, irPara?: (a: string) => void) =>
  render(
    <OrigensContexto.Provider value={{ origens: {}, irPara }}>
      <AvisoRostoDoLote analise={analise} />
    </OrigensContexto.Provider>,
  );

describe("aviso do rosto no topo do lote", () => {
  it("sem pedido_rosto em nenhum post, não aparece nada", () => {
    const { container } = aviso(pauta([]), vi.fn());
    expect(container.textContent).toBe("");
  });

  it("sem foto que sirva: pede uma foto de rosto, com 'Mandar foto' para Suas fotos", () => {
    const irPara = vi.fn();
    aviso(pauta(["sem_foto"]), irPara);
    expect(screen.getByText(TEXTO_SEM_FOTO)).toBeTruthy();
    expect(TEXTO_SEM_FOTO).toBe("Para a capa mostrar você, mande uma foto sua de rosto, tirada no celular. Sem ela, a capa sai com uma cena do seu trabalho.");
    fireEvent.click(screen.getByRole("button", { name: "Mandar foto" }));
    expect(irPara).toHaveBeenCalledWith("fotos-envio");
  });

  it("um aviso só por lote, mesmo com vários posts pedindo; foto pequena vale mais que sem foto", () => {
    aviso(pauta(["sem_foto", "foto_pequena", "sem_foto"]), vi.fn());
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText(TEXTO_FOTO_PEQUENA)).toBeTruthy();
    expect(TEXTO_FOTO_PEQUENA).toBe("Essa foto é pequena para a capa. Mande a original do celular, sem captura de tela.");
    expect(screen.queryByText(TEXTO_SEM_FOTO)).toBeNull();
  });

  it("com o kit de fotos pedido na mesma pauta, é um aviso só, com as duas coisas", () => {
    const kit: PedidoKit = { fotos: 3, numero: true, para: "o post de bastidor", texto: "Mande 3 fotos e 1 número." };
    aviso(pauta(["sem_foto"], [kit]), vi.fn());
    const caixa = screen.getAllByRole("status");
    expect(caixa).toHaveLength(1);
    expect(caixa[0].textContent).toContain(TEXTO_SEM_FOTO);
    expect(caixa[0].textContent).toContain("Esta semana ajuda: 3 fotos e 1 número");
    expect(screen.getAllByRole("button", { name: "Mandar foto" })).toHaveLength(1);
  });

  it("sem a aba Sobre você (sem irPara), o aviso aparece sem o botão", () => {
    aviso(pauta(["sem_foto"]));
    expect(screen.getByText(TEXTO_SEM_FOTO)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mandar foto" })).toBeNull();
  });

  it("conta que autorizou foto por IA e não tem foto que sirva: a mesma caixa oferece criar fotos, sem gerar nada sozinha", () => {
    const irPara = vi.fn();
    const chamadas = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", chamadas);
    aviso(comOferta(pauta(["sem_foto"])), irPara);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("Ou crie fotos novas suas com IA: você aprova cada uma antes de usar.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Criar fotos com IA" }));
    expect(irPara).toHaveBeenCalledWith("titulo-fotos-ia");
    // nada é pedido ao servidor além de ler a biblioteca: nenhuma foto é criada sozinha
    const pedidos = (chamadas.mock.calls as unknown as [string, RequestInit?][]).map(([url, init]) => `${init?.method ?? "GET"} ${String(url).split("?")[0]}`);
    expect(pedidos.filter((p) => p !== "GET /api/conta/midias")).toEqual([]);
  });

  it("sem a oferta do motor (conta sem autorização), não oferece foto por IA", () => {
    aviso(pauta(["sem_foto"]), vi.fn());
    expect(screen.queryByRole("button", { name: "Criar fotos com IA" })).toBeNull();
  });

  it("o texto é só para o founder: sem travessão, selo, metadado ou jargão", () => {
    const { container } = aviso(pauta(["sem_foto"]), vi.fn());
    expect(container.textContent).not.toMatch(/—|selo|metadado|pedido_rosto|sem_foto|foto_pequena/i);
  });
});

describe("aviso do rosto dentro da pauta", () => {
  function painel(aba: "hoje" | "calendario", analise: Analise) {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<Painel analise={analise} aba={aba} onAba={() => {}} />);
  }

  it("aparece no topo de Hoje e do Calendário, uma vez", () => {
    for (const aba of ["hoje", "calendario"] as const) {
      painel(aba, pauta(["sem_foto", "sem_foto"]));
      expect(screen.getAllByText(TEXTO_SEM_FOTO), aba).toHaveLength(1);
      cleanup();
    }
  });

  it("pauta sem pedido_rosto não ganha o aviso", () => {
    painel("hoje", pauta([]));
    expect(screen.queryByText(TEXTO_SEM_FOTO)).toBeNull();
    expect(screen.queryByText(TEXTO_FOTO_PEQUENA)).toBeNull();
  });
});

/** A biblioteca de mentira: as fotos que a pauta consulta para saber se há "é você?" esperando. */
function biblioteca(midias: { id: string; pergunta_founder?: true }[] | "fora") {
  const chamadas: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      chamadas.push(String(url));
      if (String(url).startsWith("/api/conta/midias?")) return midias === "fora" ? new Response("{}", { status: 401 }) : new Response(JSON.stringify({ midias: midias.map((m) => ({ origem: "instagram", url: `https://exemplo.test/${m.id}.jpg`, largura: 1080, altura: 1350, status: "analisada", erro: null, analise: null, marcacao: null, usada_em: 0, criado_em: "2026-10-06T00:00:00Z", ...m })) }), { status: 200 });
      return new Promise<Response>(() => {});
    }),
  );
  return chamadas;
}

describe("aviso do lote: foto do Instagram esperando 'é você?'", () => {
  it("sem pedido de foto, a pergunta pendente vira o aviso do lote, com 'Confirmar foto' até a pergunta em Suas fotos", async () => {
    biblioteca([{ id: "i1", pergunta_founder: true }]);
    const irPara = vi.fn();
    aviso(pauta([]), irPara);
    expect(await screen.findByText(TEXTO_PERGUNTA_FOTO)).toBeTruthy();
    expect(TEXTO_PERGUNTA_FOTO).toBe("Uma foto do seu Instagram parece ser você. Confirme em Suas fotos: só as que você confirmar entram nos posts.");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar foto" }));
    expect(irPara).toHaveBeenCalledWith(ANCORA_PERGUNTA_FOTO);
    expect(screen.queryByRole("button", { name: "Mandar foto" })).toBeNull();
  });

  it("com pedido de foto e pergunta pendente, é UMA caixa só, com as duas coisas e os dois caminhos", async () => {
    biblioteca([{ id: "i1", pergunta_founder: true }]);
    const irPara = vi.fn();
    aviso(pauta(["sem_foto"]), irPara);
    expect(await screen.findByText(TEXTO_PERGUNTA_JUNTO)).toBeTruthy();
    const caixas = screen.getAllByRole("status");
    expect(caixas).toHaveLength(1);
    expect(caixas[0].textContent).toContain(TEXTO_SEM_FOTO);
    expect(screen.queryByText(TEXTO_PERGUNTA_FOTO)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mandar foto" }));
    expect(irPara).toHaveBeenLastCalledWith("fotos-envio");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar foto" }));
    expect(irPara).toHaveBeenLastCalledWith(ANCORA_PERGUNTA_FOTO);
  });

  it("fotos do Instagram sem pergunta pendente, ou biblioteca fora do ar: sem aviso", async () => {
    const c = biblioteca([{ id: "i1" }]);
    const { unmount } = aviso(pauta([]), vi.fn());
    await waitFor(() => expect(c.some((u) => u.startsWith("/api/conta/midias?"))).toBe(true));
    await new Promise((ok) => setTimeout(ok, 30));
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    esquecerCacheDoRosto();
    biblioteca("fora");
    aviso(pauta([]), vi.fn());
    await new Promise((ok) => setTimeout(ok, 50));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sem a aba Sobre você (sem irPara), nem consulta a biblioteca", async () => {
    const c = biblioteca([{ id: "i1", pergunta_founder: true }]);
    aviso(pauta([]));
    await new Promise((ok) => setTimeout(ok, 50));
    expect(c).toEqual([]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a pergunta aparece também no topo da pauta (Painel com a aba Sobre você), no mesmo lugar do aviso de foto", async () => {
    biblioteca([{ id: "i1", pergunta_founder: true }]);
    render(<Painel analise={pauta([])} aba="hoje" onAba={() => {}} memoria aprender />);
    expect(await screen.findByText(TEXTO_PERGUNTA_FOTO)).toBeTruthy();
    expect(screen.getAllByText(TEXTO_PERGUNTA_FOTO)).toHaveLength(1);
  });
});
