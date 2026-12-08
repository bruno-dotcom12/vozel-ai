// @vitest-environment jsdom
// Rodada 9 (extra de tela): as duas perguntas do onboarding escolhem o estágio, com o tempo por semana ao lado de cada
// um (docs/pesquisa/frequencia-ideal.md, 5.3). A regra é do motor (estagioSugerido); a tela só pergunta e mostra.
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SeuRitmo, type GravaVideo, type TempoSemana } from "@/components/onboarding/SeuRitmo";
import { FREQUENCIAS, estagioSugerido, type Frequencia } from "@/lib/motor/constantes";
import { QuadroDaReuniao } from "@/components/estudio/PlacarDaSemana";
import { RitmoDaConta } from "@/components/estudio/RitmoDaConta";
import type { ReuniaoSexta } from "@/lib/reuniao/sexta";

afterEach(cleanup);

/** A tela como o onboarding usa: responder sugere o estágio, e a founder pode trocar depois. */
function Tela() {
  const [tempo, setTempo] = useState<TempoSemana | undefined>();
  const [grava, setGrava] = useState<GravaVideo | undefined>();
  const [frequencia, setFrequencia] = useState<Frequencia>("constante");
  return (
    <SeuRitmo
      tempo={tempo}
      grava={grava}
      frequencia={frequencia}
      onTempo={(t) => {
        setTempo(t);
        setFrequencia(estagioSugerido({ tempo_semana: t, grava_video: grava }).frequencia);
      }}
      onGrava={(g) => {
        setGrava(g);
        setFrequencia(estagioSugerido({ tempo_semana: tempo, grava_video: g }).frequencia);
      }}
      onFrequencia={setFrequencia}
    />
  );
}

const marcado = () => screen.getAllByRole("radio").find((r) => r.getAttribute("aria-checked") === "true")!;

describe("Seu ritmo no onboarding", () => {
  it("as duas perguntas aparecem, e cada estágio mostra o tempo por semana ao lado", () => {
    render(<Tela />);
    expect(screen.getByRole("group", { name: "Quanto tempo por semana você tem para isso?" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Você grava vídeo falando para a câmera?" })).toBeTruthy();
    const grupo = screen.getByRole("radiogroup", { name: "Seu ritmo" });
    for (const f of FREQUENCIAS) expect(within(grupo).getByRole("radio", { name: new RegExp(f.nome) }).textContent).toContain(f.tempo);
    expect(marcado().textContent).toContain("Constante");
  });

  it("pouco tempo sugere Começando; quem não grava fica em Começando, com carrossel no lugar do Reel", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Até 30 min" }));
    expect(marcado().textContent).toContain("Começando");
    fireEvent.click(screen.getByRole("button", { name: "Mais de 1 hora" }));
    expect(marcado().textContent).toContain("Constante");
    fireEvent.click(screen.getByRole("button", { name: "Ainda não" }));
    expect(marcado().textContent).toContain("Começando");
    expect(marcado().textContent).toContain(estagioSugerido({ grava_video: "nao" }).mix);
    expect(screen.getByText(/carrossel no lugar do Reel/)).toBeTruthy();
  });

  it("a founder pode trocar o estágio sugerido", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Até 30 min" }));
    fireEvent.click(screen.getByRole("radio", { name: /Acelerando/ }));
    expect(marcado().textContent).toContain("Acelerando");
    expect(within(screen.getByRole("radio", { name: /Começando/ })).getByText("sugerido")).toBeTruthy();
  });
});

describe("Rodada 9: ajuste de 4 semanas e Seu ritmo em Sobre você", () => {
  afterEach(() => vi.unstubAllGlobals());

  function servidorContexto(dados: Record<string, unknown>) {
    const puts: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/conta/contexto" && init?.method === "PUT") {
          const corpo = JSON.parse(String(init.body));
          puts.push(corpo);
          return new Response(JSON.stringify({ dados: corpo.dados, versao: corpo.versaoEsperada + 1 }), { status: 200 });
        }
        if (url === "/api/conta/contexto") return new Response(JSON.stringify({ dados, versao: 4 }), { status: 200 });
        return new Response("{}", { status: 404 });
      }),
    );
    return puts;
  }

  const reuniao = (extra: Partial<ReuniaoSexta> = {}): ReuniaoSexta => ({
    tipo: "reuniao",
    semana: "2026-09-28",
    funcionou: "O carrossel foi o mais salvo.",
    porque: "Respondeu uma dúvida.",
    muda: "Mais um carrossel.",
    aprovar: [{ texto: "Ajustar o ritmo", aba: "ajustes", quantos: 1, ajuste: { acao: "subir", para: "intenso", texto: "8 semanas firmes no Constante: dá para subir para o Acelerando." } }],
    numeros: { publicados: 3, medidos: 3, alcance: 2400, comentarios: 9, negocio: 1 },
    parcial: false,
    ...extra,
  });

  it("o item de ajustes mostra o texto, leva a Seu ritmo e 'Mudar para Acelerando' grava a frequência sem apagar o resto", async () => {
    const puts = servidorContexto({ perfil_alvo: "founder", objetivos: [] });
    const onIr = vi.fn();
    render(<QuadroDaReuniao reuniao={reuniao()} onIr={onIr} />);
    fireEvent.click(screen.getByRole("button", { name: /8 semanas firmes no Constante/ }));
    expect(onIr).toHaveBeenCalledWith("ajustes");
    fireEvent.click(screen.getByRole("button", { name: "Mudar para Acelerando" }));
    expect(await screen.findByText("Pronto. A próxima pauta sai no Acelerando.")).toBeTruthy();
    expect(puts).toEqual([{ versaoEsperada: 4, dados: { perfil_alvo: "founder", objetivos: [], frequencia_escolhida: "intenso" } }]);
  });

  it("no empurrão o ajuste também aparece; trocar Reel não tem botão", () => {
    const r = reuniao({
      tipo: "empurrao",
      porque: "",
      muda: "",
      aprovar: [
        { texto: "5 posts esperam você", aba: "pauta", quantos: 5 },
        { texto: "Ajustar", aba: "ajustes", quantos: 1, ajuste: { acao: "trocar_reel", texto: "Nenhum Reel gravado em 4 semanas: a pauta segue com carrossel no lugar." } },
      ],
    });
    render(<QuadroDaReuniao reuniao={r} onIr={() => {}} />);
    expect(screen.getByRole("button", { name: /Nenhum Reel gravado em 4 semanas/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Mudar para/ })).toBeNull();
  });

  it("Seu ritmo em Sobre você grava as respostas e o estágio na conta", async () => {
    const puts = servidorContexto({ frequencia_escolhida: "constante" });
    render(<RitmoDaConta />);
    fireEvent.click(await screen.findByRole("button", { name: "Ainda não" }));
    expect(await screen.findByText("Pronto. A próxima pauta sai no Começando.")).toBeTruthy();
    expect(puts.at(-1)).toEqual({ versaoEsperada: 4, dados: { frequencia_escolhida: "leve", grava_video: "nao" } });
  });
});
