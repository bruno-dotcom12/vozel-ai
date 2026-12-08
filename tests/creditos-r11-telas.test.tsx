// @vitest-environment jsdom
// Rodada 11 (Forja): créditos nas telas que chamam ações cobradas. Pesquisa de concorrentes: o 402 não vira mais
// "não achamos concorrentes": aparece o aviso com o contato. Desde a auditoria da noite (A1), a pesquisa entra no custo
// da primeira pauta: o botão de buscar não mostra custo nem vira aviso.
import React, { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { CampoConcorrentes, useConcorrentes, type ControleConcorrentes } from "@/components/onboarding/Concorrentes";
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS } from "@/lib/creditos/contrato";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import type { BrandProfile } from "@/lib/types";

const PRECOS = { primeira_pauta: { nome: "Primeira pauta", creditos: 15 }, pauta_nova: { nome: "Pauta nova", creditos: 10 }, capa_ia: { nome: "Capa por IA", creditos: 2 }, foto_founder_ia: { nome: "Foto sua por IA", creditos: 2 }, pesquisa_concorrentes: { nome: "Pesquisa de concorrentes", creditos: 4 }, ajuste_post: { nome: "Ajuste", creditos: 1 }, video: { nome: "Vídeo", creditos: 3 }, analise_site: { nome: "Análise", creditos: 1 } };
import { avisarCreditosMudaram as zerarCreditos } from "@/lib/client/creditos";
import recallo from "./fixtures/marcas/recallo.json";

const frase = `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`;
const brand = { dominio: "padaria.com.br", url: "https://padaria.com.br", nome: "Padaria" } as never;
const creditos = (saldo: number) => ({ saldo: { saldo, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 0 }, precos: PRECOS, contato: CONTATO_CREDITOS, acao: { acao: "pesquisa_concorrentes", creditos: 4, cabe: saldo >= 4 } });

function servidor(saldo: number, concorrentes: () => Response) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).startsWith("/api/conta/creditos") ? new Response(JSON.stringify(creditos(saldo)), { status: 200 }) : concorrentes())));
}

const ref: { atual: ControleConcorrentes | null } = { atual: null };
function Tela() {
  const c = useConcorrentes();
  useEffect(() => {
    ref.atual = c;
  });
  return <CampoConcorrentes controle={c} titulo="Concorrentes" publico={{ valor: "vizinhos", onChange: () => {}, onBuscar: () => {} }} />;
}

afterEach(() => {
  cleanup();
  // A busca do saldo é dividida pela tela (cache curto): cada teste começa do zero.
  zerarCreditos();
  vi.unstubAllGlobals();
  ref.atual = null;
});

describe("pesquisa de concorrentes sem crédito", () => {
  it("o 402 mostra o aviso com o contato, não 'não achamos concorrentes'", async () => {
    servidor(10, () => new Response(JSON.stringify({ erro: frase, codigo: "sem_creditos" }), { status: 402 }));
    render(<Tela />);
    act(() => ref.atual!.buscar(brand, "vizinhos"));
    await waitFor(() => expect(screen.getAllByText(new RegExp(MSG_SEM_CREDITOS)).length).toBeGreaterThan(0));
    expect(screen.queryByText(/não achamos concorrentes/i)).toBeNull();
  });

  it("a pesquisa faz parte do onboarding (um custo só): com saldo curto, o botão segue e não mostra custo (auditoria da noite, A1)", async () => {
    servidor(2, () => new Response(JSON.stringify({ sugestoes: [] }), { status: 200 }));
    render(<Tela />);
    act(() => ref.atual!.buscar(brand, "vizinhos"));
    expect(await screen.findByRole("button", { name: /buscar concorrentes/i })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/usa 4 créditos/)).toBeNull();
    expect(screen.queryByText(new RegExp(MSG_SEM_CREDITOS))).toBeNull();
  });
});

describe("pauta nova (Gerar a pauta)", () => {
  const DADOS = { url: "recallo.com.br", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };
  const salvas = { founder: {}, objetivos: ["gerar_clientes"], formatos_permitidos: ["carrossel"], proibicoes: [], inspiracoes: [], concorrentes: [], noticias: [], conhecimento_founder: { problema_cliente: "Paciente esquece consulta" } };
  function rotas(saldo: number) {
    const respostas: Record<string, unknown> = {
      "/api/brand": recallo as BrandProfile,
      "/api/inferir": {},
      "/api/concorrentes": { sugestoes: [] },
      "/api/contexto": { entendimento: { negocio: "Lembretes", segmento: "Saúde", publico: "Clínicas", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" } },
      "/api/conta/creditos": creditos(saldo),
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(respostas[String(url)] ?? { erro: "não achei" }), { status: respostas[String(url)] ? 200 : 404 })));
  }

  it("com saldo: 'Esta pauta usa 10 créditos.' perto do botão", async () => {
    localStorage.setItem("socialai:preferencias:recallo.com.br", JSON.stringify(salvas));
    rotas(50);
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} rapido />);
    expect(await screen.findByText("Esta pauta usa 10 créditos.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /gerar a pauta/i })).toBeTruthy();
  });

  it("sem saldo: o botão vira o aviso com o contato", async () => {
    localStorage.setItem("socialai:preferencias:recallo.com.br", JSON.stringify(salvas));
    rotas(3);
    render(<TelaAjustes dados={DADOS} onGerar={vi.fn()} rapido />);
    expect((await screen.findAllByText(new RegExp(MSG_SEM_CREDITOS))).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /gerar a pauta/i })).toBeNull();
  });
});
