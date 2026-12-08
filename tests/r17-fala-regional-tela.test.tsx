// @vitest-environment jsdom
// Rodada 17, Fase 2 (Vitral): "Uso expressões da minha região" em Sobre você, na seção Sua marca. O founder marca se a
// marca fala com regionalismo e qual jeito; a tela grava fala_regional { usa, jeito } na ficha (brand/ficha.ts), que o
// motor lê por regionalismoDaMarca (motor/marca-voz.ts: a marcação do founder vence o que o sistema detecta). Mostra
// também o que o sistema detectou no contexto da marca, para ele confirmar ou corrigir. Grava pelo PUT /api/conta/contexto.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SuaMarca } from "@/components/estudio/SuaMarca";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FICHA = { posicionamento: "Oficina de bairro que explica o conserto.", tom: "Direto e próximo", nunca_faria: ["Prometer conserto em 1 hora"] };
const dados = (ficha: Record<string, unknown> = FICHA) => ({
  objetivos: ["gerar_clientes"],
  contexto_empresa: {
    versao: 1,
    empresa: "Pedal Bom",
    revisao: 2,
    materiais: [],
    entendimento: { negocio: "Oficina de bicicletas no bairro.", segmento: "Serviços", publico: "Ciclistas da cidade", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia", ficha },
  },
});

/** /api/conta/contexto de mentira: devolve o contexto e guarda o que a tela gravou. */
function servidor(inicial: Record<string, unknown>, pautas: { status?: number; lista?: unknown[] } = {}) {
  let atual = { dados: inicial, versao: 3 };
  const puts: { versaoEsperada: number; dados: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      // As pautas da conta: a mais recente leva o jeito que o motor leu nas legendas (regionalismo_lido).
      if (String(url).startsWith("/api/conta/pautas")) {
        const status = pautas.status ?? 200;
        return { ok: status < 300, status, json: async () => ({ pautas: pautas.lista ?? [] }) };
      }
      if (init?.method === "PUT") {
        const corpo = JSON.parse(String(init.body));
        puts.push(corpo);
        atual = { dados: corpo.dados, versao: atual.versao + 1 };
      }
      return { ok: true, status: 200, json: async () => atual };
    }),
  );
  return puts;
}
const fichaGravada = (put: { dados: Record<string, unknown> }) => (put.dados.contexto_empresa as { entendimento: { ficha: Record<string, unknown> } }).entendimento.ficha;
const chave = () => screen.getByRole("switch", { name: "Uso expressões da minha região" });
async function abrir(ficha?: Record<string, unknown>, pautas?: { status?: number; lista?: unknown[] }) {
  const puts = servidor(dados(ficha), pautas);
  const r = render(<SuaMarca />);
  await screen.findByLabelText("Jeito de falar");
  return { puts, ...r };
}
const salvar = () => fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

describe("fala regional em Sobre você", () => {
  it("começa desligada, sem campo de jeito, e salvar outra coisa não grava fala_regional", async () => {
    const { puts, container } = await abrir();
    expect(chave().getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByLabelText("Qual jeito?")).toBeNull();
    expect(container.textContent).toContain("Desligado: os posts usam um português que qualquer brasileiro entende.");
    fireEvent.change(screen.getByLabelText("Jeito de falar"), { target: { value: "Calmo" } });
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect("fala_regional" in fichaGravada(puts[0])).toBe(false);
  });

  it("ligar pede o jeito (até 60 caracteres, exemplo neutro) e grava { usa: true, jeito }", async () => {
    const { puts, container } = await abrir();
    fireEvent.click(chave());
    expect(chave().getAttribute("aria-checked")).toBe("true");
    const campo = screen.getByLabelText("Qual jeito?") as HTMLInputElement;
    expect(campo.maxLength).toBe(60);
    expect(campo.placeholder).toBe("Ex.: o jeito da minha cidade");
    expect(container.textContent).toContain("Ligado: os posts podem usar o seu jeito de falar. Se o post fala com gente de fora da sua região, a fala fica neutra.");
    fireEvent.change(campo, { target: { value: "  o jeito da minha cidade " } });
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0])).toEqual({ ...FICHA, fala_regional: { usa: true, jeito: "o jeito da minha cidade" }, editada_pelo_founder: true, cita_concorrente: false });
    expect((await screen.findByRole("status")).textContent).toMatch(/Pronto/);
  });

  it("ligada, sem dizer o jeito, grava só { usa: true }", async () => {
    const { puts } = await abrir();
    fireEvent.click(chave());
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).fala_regional).toEqual({ usa: true });
  });

  it("volta com o que o founder já marcou, e desligar grava { usa: false } (a marcação dele vale mais que a leitura)", async () => {
    const { puts } = await abrir({ ...FICHA, fala_regional: { usa: true, jeito: "o jeito da minha cidade" } });
    expect(chave().getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Qual jeito?")).toHaveProperty("value", "o jeito da minha cidade");
    fireEvent.click(chave());
    expect(screen.queryByLabelText("Qual jeito?")).toBeNull();
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).fala_regional).toEqual({ usa: false });
  });

  it("uma marcação 'não' que já estava salva continua desligada e não mostra a leitura do sistema", async () => {
    await abrir({ ...FICHA, tom: "Fala com sotaque gaúcho, bem próximo", fala_regional: { usa: false } });
    expect(chave().getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(/Pelo que lemos da sua marca/)).toBeNull();
  });
});

describe("fala regional: o que o sistema detectou", () => {
  const COM_JEITO = { ...FICHA, tom: "Fala com sotaque gaúcho, bem próximo" };

  it("mostra a leitura do contexto e deixa confirmar: 'É isso' liga com o jeito detectado", async () => {
    const { puts } = await abrir(COM_JEITO);
    expect(screen.getByText("Pelo que lemos da sua marca, ela fala com jeito gaúcho.")).toBeTruthy();
    expect(chave().getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "É isso" }));
    expect(chave().getAttribute("aria-checked")).toBe("true");
    expect(screen.getByLabelText("Qual jeito?")).toHaveProperty("value", "gaúcho");
    expect(screen.queryByText(/Pelo que lemos da sua marca/)).toBeNull();
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).fala_regional).toEqual({ usa: true, jeito: "gaúcho" });
  });

  it("'Não uso' corrige: grava { usa: false } e a leitura some", async () => {
    const { puts } = await abrir(COM_JEITO);
    fireEvent.click(screen.getByRole("button", { name: "Não uso" }));
    expect(screen.queryByText(/Pelo que lemos da sua marca/)).toBeNull();
    expect(chave().getAttribute("aria-checked")).toBe("false");
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).fala_regional).toEqual({ usa: false });
  });

  it("sem nada detectado, não mostra a leitura", async () => {
    await abrir();
    expect(screen.queryByText(/Pelo que lemos da sua marca/)).toBeNull();
  });

  it("o texto da tela não traz travessão nem a palavra regionalismo", async () => {
    const { container } = await abrir(COM_JEITO);
    fireEvent.click(chave());
    expect(container.textContent).not.toMatch(/—|regionalismo|gr[aá]tis/i);
  });
});

describe("fala regional: o que o motor leu nas legendas da conta", () => {
  const pauta = (regionalismo_lido: unknown) => ({ id: "p1", site: "pedalbom.com.br", nome: "Pedal Bom", criado_em: "2026-10-06T10:00:00Z", posts: 6, capa: "Gancho", aprovados: 0, recusados: 0, editados: 0, regionalismo_lido });
  const DAS_LEGENDAS = { jeito: "gaúcho", marcas: ["bah", "tri", "guri", "chimarrear", "tchê"], origem: "conta" };

  it("sem nada no contexto, mostra o jeito lido nas legendas, com as palavras que a conta usa, e deixa confirmar", async () => {
    const { puts } = await abrir(undefined, { lista: [pauta(DAS_LEGENDAS)] });
    expect(await screen.findByText("Pelo que lemos das suas legendas, a marca fala com jeito gaúcho (usa: bah, tri, guri, chimarrear).")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "É isso" }));
    expect(screen.getByLabelText("Qual jeito?")).toHaveProperty("value", "gaúcho");
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).fala_regional).toEqual({ usa: true, jeito: "gaúcho" });
  });

  it("'Não uso' corrige a leitura das legendas: grava { usa: false }", async () => {
    const { puts } = await abrir(undefined, { lista: [pauta(DAS_LEGENDAS)] });
    fireEvent.click(await screen.findByRole("button", { name: "Não uso" }));
    salvar();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(fichaGravada(puts[0]).fala_regional).toEqual({ usa: false });
  });

  it("o contexto da marca vem antes das legendas (a mesma ordem do motor)", async () => {
    await abrir({ ...FICHA, tom: "Fala com sotaque nordestino" }, { lista: [pauta(DAS_LEGENDAS)] });
    expect(await screen.findByText("Pelo que lemos da sua marca, ela fala com jeito nordestino.")).toBeTruthy();
    expect(screen.queryByText(/das suas legendas/)).toBeNull();
  });

  it("a marcação do founder vale mais: com fala_regional na ficha, a leitura das legendas não aparece", async () => {
    await abrir({ ...FICHA, fala_regional: { usa: false } }, { lista: [pauta(DAS_LEGENDAS)] });
    await new Promise((ok) => setTimeout(ok, 50));
    expect(screen.queryByText(/Pelo que lemos/)).toBeNull();
    // e a tela nem pergunta pelas pautas: a leitura não ia valer
    const chamadas = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map(([u]) => String(u));
    expect(chamadas.some((u) => u.startsWith("/api/conta/pautas"))).toBe(false);
  });

  it("sem leitura (nulo, sem pauta, só 'founder' ou 'contexto', ou a rota fora do ar): nada aparece e a tela segue", async () => {
    for (const pautas of [{ lista: [pauta(null)] }, { lista: [] }, { lista: [pauta({ jeito: "gaúcho", marcas: [], origem: "founder" })] }, { status: 500 }]) {
      const { unmount } = await abrir(undefined, pautas);
      await new Promise((ok) => setTimeout(ok, 30));
      expect(screen.queryByText(/Pelo que lemos/), JSON.stringify(pautas)).toBeNull();
      expect(chave()).toBeTruthy();
      unmount();
    }
  });
});
