// @vitest-environment jsdom
// Rodada 19, Onda 2 (Vitral): as frases que clientes já disseram (falas_reais) que a conta guarda chegam à tela de "Gerar pauta nova" e
// voltam inteiras no pedido ao motor e na gravação da conta; refazer a pauta nunca apaga as que o founder deu em Sobre você.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import type { ControleConta } from "@/components/onboarding/useConta";
import { avisarCreditosMudaram as zerarCreditos } from "@/lib/client/creditos";
import { CONTATO_CREDITOS, PRECOS_PADRAO } from "@/lib/creditos/contrato";
import type { BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const DADOS = { url: "recallo.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [], perfil: "empresa" as const };
const FALA = { id: "f-recepcao", caso: "A recepcionista que pediu o documento errado", fala: "Eu voltei três vezes e ninguém me avisou.", quem: "um cliente", pode_citar_nome: false, origem: "aprovacao" as const };

// O que a conta já guarda: o resumo confirmado da última vez (a pauta nova gera sem refazer a leitura do negócio).
const salvas = {
  founder: {},
  perfil_alvo: "empresa",
  objetivos: ["gerar_clientes"],
  formatos_permitidos: ["carrossel"],
  proibicoes: [],
  inspiracoes: [],
  concorrentes: [],
  noticias: [],
  conhecimento_founder: { problema_cliente: "Paciente esquece consulta" },
  contexto_empresa: {
    versao: 1,
    empresa: "recallo.com.br",
    revisao: 1,
    materiais: [],
    entendimento: { negocio: "Lembretes", segmento: "Saúde", publico: "Clínicas", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" },
  },
};

function contaFalsa(): ControleConta {
  return { fase: "dentro", email: "a@b.com", entrou: vi.fn(), sair: vi.fn(async () => {}), esperarConta: async () => ({ contexto: null, perfis: {} }), salvar: vi.fn(), salvarAgora: vi.fn(async () => {}), salvarPerfis: vi.fn() };
}

function servidor() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const caminho = String(url);
      const responde = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
      if (caminho.startsWith("/api/conta/creditos")) return responde({ saldo: { saldo: 50, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 50 }, precos: PRECOS_PADRAO, contato: CONTATO_CREDITOS });
      if (caminho === "/api/brand") return responde(recallo as BrandProfile);
      return responde({ erro: "não achei" }, 404);
    }),
  );
}

function guardar(falas?: unknown[]) {
  localStorage.clear();
  localStorage.setItem("socialai:preferencias:recallo.com.br", JSON.stringify({ ...salvas, ...(falas ? { falas_reais: falas } : {}) }));
}
beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  zerarCreditos();
  vi.unstubAllGlobals();
});

async function gerar(conta: ControleConta | undefined = contaFalsa()) {
  const onGerar = vi.fn();
  render(<TelaAjustes dados={DADOS} onGerar={onGerar} rapido nova conta={conta} />);
  await screen.findByText("Esta pauta usa 10 créditos.");
  fireEvent.click(screen.getByRole("button", { name: "Gerar a pauta" }));
  await waitFor(() => expect(onGerar).toHaveBeenCalledTimes(1));
  return { onGerar, conta };
}

describe("frases de clientes na pauta nova", () => {
  it("as que a conta guarda vão no pedido ao motor e na gravação da conta, inteiras", async () => {
    guardar([FALA]);
    servidor();
    const conta = contaFalsa();
    const { onGerar } = await gerar(conta);
    expect((onGerar.mock.calls[0][0] as { falas_reais?: unknown[] }).falas_reais).toEqual([FALA]);
    const gravadas = (conta.salvar as ReturnType<typeof vi.fn>).mock.calls;
    expect(gravadas.length).toBeGreaterThan(0);
    for (const [p] of gravadas) expect((p as { falas_reais?: unknown[] }).falas_reais).toEqual([FALA]);
    expect(JSON.parse(localStorage.getItem("socialai:preferencias:recallo.com.br")!).falas_reais).toEqual([FALA]);
  });

  it("sem nenhuma frase, o pedido não leva o campo", async () => {
    guardar();
    servidor();
    const { onGerar } = await gerar();
    expect("falas_reais" in (onGerar.mock.calls[0][0] as object)).toBe(false);
  });
});
