// @vitest-environment jsdom
// Rodada 18 (Vitral, combinado com a Lente): pedir ao founder uma foto séria e uma de perfil quando as fotos "Sou eu" da
// biblioteca só têm um tipo. A regra é a mesma que libera os estilos sérios e de perfil da IA (coberturaDasReferencias):
// séria = nenhuma foto neutra; perfil = nenhuma de perfil. Só conta foto marcada "Sou eu" (nunca criada por IA) com a leitura
// do rosto feita (leitura_rosto 1); sem nenhuma lida, não pede nada. Aparece em Suas fotos e no topo da entrevista da semana,
// com ou sem o aceite das fotos por IA. Sem rede nem banco.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { atualizarPedidoVariedade, lerPedidoVariedade, pedidoDeFotosVariadas, TEXTO_SO_PERFIL, TEXTO_SO_SERIA, TEXTO_SERIA_E_PERFIL } from "@/components/estudio/pedidoVariedade";
import { atualizarPedidoRosto } from "@/components/estudio/pedidoRosto";
import { limparPedidoKit } from "@/components/estudio/kit";
import { TelaMemoria } from "@/components/estudio/Memoria";
import { SuasFotos } from "@/components/estudio/SuasFotos";
import type { Midia } from "@/lib/client/midias";

type Expressao = "sorriso" | "neutra" | "outra";
type Angulo = "frente" | "tres_quartos" | "perfil";

const foto = (n: number, op: { expressao?: Expressao; angulo?: Angulo; lida?: boolean; marcacao?: Midia["marcacao"]; origem?: Midia["origem"] } = {}): Midia =>
  ({
    id: `m${n}`,
    origem: op.origem ?? "upload",
    url: `https://exemplo.supabase.co/m${n}.jpg`,
    largura: 1600,
    altura: 2000,
    status: "analisada",
    erro: null,
    analise: {
      pessoas: "founder",
      quantas_pessoas: 1,
      ambiente: "escritório",
      marca_visivel: false,
      clima: "calmo",
      descricao: `Foto ${n}`,
      rosto: { x: 0.4, y: 0.2, w: 0.2, h: 0.2 },
      foco: { x: 0.5, y: 0.3 },
      serve_para: ["capa"],
      qualidade: 4,
      texto_na_imagem: null,
      ideia_de_post: "",
      ...(op.expressao ? { expressao: op.expressao } : {}),
      ...(op.angulo ? { angulo: op.angulo } : {}),
      ...(op.lida === false ? {} : { leitura_rosto: 1 as const }),
    },
    marcacao: op.marcacao === undefined ? "founder" : op.marcacao,
    usada_em: 0,
    criado_em: "2026-10-07T10:00:00.000Z",
  }) as Midia;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  limparPedidoKit();
  atualizarPedidoVariedade([]);
});

describe("pedidoDeFotosVariadas: quando pedir e o que dizer", () => {
  it("só sorriso de frente: pede a séria e a de perfil (duas fotos), com o texto combinado", () => {
    const p = pedidoDeFotosVariadas([foto(1, { expressao: "sorriso", angulo: "frente" }), foto(2, { expressao: "sorriso", angulo: "tres_quartos" })]);
    expect(p).toMatchObject({ fotos: 2, numero: false, texto: TEXTO_SERIA_E_PERFIL });
    expect(TEXTO_SERIA_E_PERFIL).toBe("Mande também uma foto sua séria e uma de perfil. Assim o seu rosto não aparece sempre com o mesmo sorriso nos posts. Do celular, sem captura de tela.");
  });

  it("já tem uma de perfil, falta a séria: só pede a séria", () => {
    const p = pedidoDeFotosVariadas([foto(1, { expressao: "sorriso", angulo: "frente" }), foto(2, { expressao: "sorriso", angulo: "perfil" })]);
    expect(p).toMatchObject({ fotos: 1, texto: TEXTO_SO_SERIA });
    expect(TEXTO_SO_SERIA).toMatch(/foto sua séria/);
    expect(TEXTO_SO_SERIA).not.toMatch(/perfil/);
  });

  it("já tem uma séria, falta a de perfil: só pede a de perfil", () => {
    const p = pedidoDeFotosVariadas([foto(1, { expressao: "neutra", angulo: "frente" })]);
    expect(p).toMatchObject({ fotos: 1, texto: TEXTO_SO_PERFIL });
    expect(TEXTO_SO_PERFIL).toMatch(/de perfil/);
  });

  it("tem as duas (a séria e a de perfil podem ser fotos diferentes): não pede nada", () => {
    expect(pedidoDeFotosVariadas([foto(1, { expressao: "neutra", angulo: "frente" }), foto(2, { expressao: "sorriso", angulo: "perfil" })])).toBeNull();
    expect(pedidoDeFotosVariadas([foto(1, { expressao: "neutra", angulo: "perfil" })])).toBeNull();
  });

  it("expressão 'outra' não conta como séria (a mesma regra que libera os estilos da IA)", () => {
    expect(pedidoDeFotosVariadas([foto(1, { expressao: "outra", angulo: "perfil" })])).toMatchObject({ texto: TEXTO_SO_SERIA });
  });

  it("sem foto 'Sou eu' lida, não pede nada: o pedido de sempre já cobre quem não tem foto", () => {
    expect(pedidoDeFotosVariadas([])).toBeNull();
    expect(pedidoDeFotosVariadas([foto(1, { expressao: "sorriso", marcacao: null })])).toBeNull();
    expect(pedidoDeFotosVariadas([foto(1, { expressao: "sorriso", marcacao: "equipe" })])).toBeNull();
  });

  it("foto de análise antiga (sem leitura_rosto) ainda vai ser relida: enquanto todas forem antigas, não pede", () => {
    expect(pedidoDeFotosVariadas([foto(1, { lida: false }), foto(2, { lida: false })])).toBeNull();
  });

  it("junto de fotos lidas, a antiga não conta (não tem expressão)", () => {
    expect(pedidoDeFotosVariadas([foto(1, { lida: false, expressao: "neutra", angulo: "perfil" }), foto(2, { expressao: "sorriso", angulo: "frente" })])).toMatchObject({ fotos: 2 });
  });

  it("foto criada com IA não conta, mesmo marcada como do founder", () => {
    expect(pedidoDeFotosVariadas([foto(1, { expressao: "sorriso", angulo: "frente" }), foto(2, { expressao: "neutra", angulo: "perfil", origem: "gerada_ia" })])).toMatchObject({ fotos: 2 });
  });

  it("os textos seguem as regras da tela: sem travessão, sem grátis/free, sem 'não é X, é Y', com acento", () => {
    for (const t of [TEXTO_SERIA_E_PERFIL, TEXTO_SO_SERIA, TEXTO_SO_PERFIL]) {
      expect(t).not.toContain("—");
      expect(t).not.toMatch(/gr[aá]tis|\bfree\b|gratuit/i);
      expect(t).not.toMatch(/não é [^.,;]{1,40}, é /i);
      expect(t.length).toBeLessThan(200);
    }
    expect(TEXTO_SO_SERIA).toMatch(/séria/);
  });
});

const servidor = (midias: Midia[], rosto?: Record<string, unknown>) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.startsWith("/api/conta/rosto")) return rosto ? { ok: true, status: 200, json: async () => rosto } : { ok: false, status: 404, json: async () => ({}) };
      if (u.startsWith("/api/conta/memoria?")) return { ok: true, status: 200, json: async () => ({ itens: [], estilo: {} }) };
      if (u.startsWith("/api/conta/midias")) return { ok: true, status: 200, json: async () => ({ midias }) };
      return { ok: true, status: 200, json: async () => ({}) };
    }),
  );
const SO_SORRISO = [foto(1, { expressao: "sorriso", angulo: "frente" })];

describe("onde o pedido aparece", () => {
  it("em Suas fotos: a linha com o botão Mandar fotos e o lembrete de marcar Sou eu", async () => {
    servidor(SO_SORRISO);
    render(<SuasFotos />);
    expect(await screen.findByText(TEXTO_SERIA_E_PERFIL)).toBeTruthy();
    expect(document.body.textContent).toMatch(/Depois de enviar, marque como Sou eu/);
    expect(screen.getAllByRole("button", { name: "Mandar fotos" }).length).toBeGreaterThan(0);
  });

  it("em Suas fotos, com as duas já enviadas, a linha não aparece", async () => {
    servidor([foto(1, { expressao: "neutra", angulo: "perfil" })]);
    render(<SuasFotos />);
    await waitFor(() => expect(document.body.textContent).toMatch(/Foto 1|Sua/));
    expect(screen.queryByText(TEXTO_SERIA_E_PERFIL)).toBeNull();
    expect(screen.queryByText(TEXTO_SO_SERIA)).toBeNull();
    expect(screen.queryByText(TEXTO_SO_PERFIL)).toBeNull();
  });

  it("no topo da entrevista da semana, sem precisar do aceite das fotos por IA", async () => {
    servidor(SO_SORRISO);
    render(<TelaMemoria />);
    // O pedido aparece em dois lugares de propósito (R18): a linha do topo da entrevista (PedidoNaEntrevista) e a de Suas fotos. Os dois chegam
    // quase juntos, então a espera é pelas duas (a de antes, findByText de uma só, dependia de quem renderizava primeiro). Nenhuma terceira, e a
    // primeira fica fora da seção Suas fotos: é a do topo.
    await waitFor(() => expect(screen.getAllByText(TEXTO_SERIA_E_PERFIL)).toHaveLength(2));
    const [topo, emFotos] = screen.getAllByText(TEXTO_SERIA_E_PERFIL);
    const secaoFotos = document.getElementById("parte-fotos")!;
    expect(secaoFotos.contains(topo)).toBe(false);
    expect(secaoFotos.contains(emFotos)).toBe(true);
  });

  it("com o aceite das fotos por IA, o pedido do rosto já diz a mesma coisa: o nosso não repete", async () => {
    const falta = "Para fotos sérias e de perfil, mande 1 foto sua sem sorrir e 1 de lado.";
    servidor(SO_SORRISO, { consentimento: { dado: true, em: "2026-10-01T10:00:00.000Z", versao: "v" }, referencias: 1, limites: { por_hora: 8, por_mes: 40, usados_mes: 0 }, geradas: [], falta_para_liberar: falta });
    await atualizarPedidoRosto();
    render(<TelaMemoria />);
    await waitFor(() => expect(screen.getAllByText(falta).length).toBeGreaterThan(0));
    await waitFor(() => expect(lerPedidoVariedade()).not.toBeNull());
    expect(screen.queryByText(TEXTO_SERIA_E_PERFIL)).toBeNull();
  });

  it("ao sair de Suas fotos, o pedido guardado é limpo (outra conta no mesmo navegador não herda)", async () => {
    servidor(SO_SORRISO);
    const { unmount } = render(<SuasFotos />);
    await screen.findByText(TEXTO_SERIA_E_PERFIL);
    expect(lerPedidoVariedade()).not.toBeNull();
    await act(async () => unmount());
    expect(lerPedidoVariedade()).toBeNull();
  });
});
