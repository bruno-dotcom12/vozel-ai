// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QuadroDaReuniao, QuadroDoPlacar, celulasDoPlacar, mostrarPlacar, useReuniao } from "@/components/estudio/PlacarDaSemana";
import { placarSemanal, type MetricaParaPlacar } from "@/lib/reuniao/placar";
import type { ReuniaoSexta } from "@/lib/reuniao/sexta";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const agora = new Date("2026-10-02T15:00:00Z");
const dia = (d: number) => new Date(agora.getTime() - d * 86_400_000).toISOString();
const m = (over: Partial<MetricaParaPlacar>): MetricaParaPlacar => ({
  publicado_em: dia(1),
  rede: "instagram",
  alcance: 1000,
  comentarios: 4,
  salvamentos: 20,
  compartilhamentos: 10,
  ...over,
});

describe("placar da semana na tela", () => {
  it("quatro números em português, com a comparação da semana anterior, sem curtida", () => {
    const p = placarSemanal(
      [
        m({ skip_rate: 0.4, retencao_aprox: 0.5, visitas_perfil: 6 }),
        m({ publicado_em: dia(2), alcance: 1000, salvamentos: 10, compartilhamentos: 0, comentarios: 2, visitas_perfil: 0 }),
        m({ publicado_em: dia(9), skip_rate: 0.5, alcance: 1000, salvamentos: 10, compartilhamentos: 0, comentarios: 1 }),
      ],
      { agora, sinais: [{ tipo: "lead", criado_em: dia(1) }, { tipo: "cliente", criado_em: dia(3) }] },
    );
    const [gancho, ressonancia, conversas, negocio] = celulasDoPlacar(p);
    expect(gancho).toMatchObject({ valor: "60%", explica: "passaram dos 3 primeiros segundos e viram 50% do vídeo, em média", compara: "+10 pontos que na semana anterior", melhorou: true });
    expect(ressonancia).toMatchObject({ valor: "2", compara: "+1 que na semana anterior" });
    expect(conversas).toMatchObject({ valor: "12", explica: "6 comentários, 6 visitas ao perfil" });
    expect(negocio.valor).toBe("2");
    expect(negocio.explica).toContain("1 contato e 1 cliente");

    render(<QuadroDoPlacar placar={p} />);
    expect(screen.queryByText(/curtida/i)).toBeNull();
    expect(screen.getByText("A semana em 4 números")).toBeTruthy();
  });

  it("sem leitura não vira zero: diz 'ainda sem leitura' e quando chega", () => {
    const p = placarSemanal([], { agora });
    render(<QuadroDoPlacar placar={p} />);
    const gancho = screen.getByText("Gancho").parentElement!;
    expect(within(gancho).getByText("ainda sem leitura")).toBeTruthy();
    expect(within(gancho).getByText("Chega com o primeiro vídeo publicado pelo app.")).toBeTruthy();
    expect(within(screen.getByText("Conversas").parentElement!).getByText("ainda sem leitura")).toBeTruthy();
  });

  it("leitura de 24 h do Instagram avisa que os números sobem", () => {
    render(<QuadroDoPlacar placar={placarSemanal([m({ parcial: true })], { agora })} />);
    expect(screen.getByText(/últimas 24 horas ainda estão sendo medidos/)).toBeTruthy();
  });
});

describe("reunião de sexta na tela", () => {
  const r: ReuniaoSexta = {
    tipo: "reuniao",
    semana: "2026-09-28",
    funcionou: "O carrossel sobre preço foi o que mais salvaram: 3,1 a cada 100.",
    porque: "Ele respondeu uma dúvida que os clientes trazem na primeira conversa.",
    muda: "A próxima pauta traz mais um carrossel de dúvida de cliente.",
    aprovar: [
      { texto: "4 posts da pauta nova esperam você", aba: "pauta", quantos: 4 },
      { texto: "2 respostas esperam você", aba: "caixa", quantos: 2 },
    ],
    numeros: { publicados: 3, medidos: 3, alcance: 2400, comentarios: 9, negocio: 1 },
    parcial: false,
  };

  it("três frases com rótulo e os atalhos para a pauta e para as conversas", () => {
    const onIr = vi.fn();
    render(<QuadroDaReuniao reuniao={r} onIr={onIr} />);
    expect(screen.getByText("O que muda na próxima pauta")).toBeTruthy();
    expect(screen.getByText(r.porque)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /2 respostas esperam você/ }));
    fireEvent.click(screen.getByRole("button", { name: /4 posts da pauta nova/ }));
    expect(onIr.mock.calls).toEqual([["conversas"], ["calendario"]]);
  });

  it("empurrão: semana sem post publicado vira um cartão curto com o botão para a pauta, sem as 3 frases nem números", () => {
    const onIr = vi.fn();
    const empurrao: ReuniaoSexta = {
      ...r,
      tipo: "empurrao",
      funcionou: "5 posts da sua pauta estão prontos, com capa e legenda. Quando der, é só revisar e aprovar: leva poucos minutos.",
      porque: "",
      muda: "",
      aprovar: [{ texto: "Revisar os 5 posts", aba: "pauta", quantos: 5 }],
      numeros: { publicados: 0, medidos: 0, alcance: null, comentarios: null, negocio: 0 },
    };
    render(<QuadroDaReuniao reuniao={empurrao} onIr={onIr} />);
    expect(screen.getByText(/5 posts da sua pauta estão prontos/)).toBeTruthy();
    expect(screen.queryByText("Reunião de sexta")).toBeNull();
    expect(screen.queryByText("Por quê")).toBeNull();
    expect(screen.queryByText("O que muda na próxima pauta")).toBeNull();
    expect(screen.queryByText(/não publicou/i)).toBeNull();
    expect(screen.queryByText("Revisar os 5 posts")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver os posts prontos" }));
    expect(onIr).toHaveBeenCalledWith("calendario");
    expect(mostrarPlacar(empurrao)).toBe(false);
    expect(mostrarPlacar(r)).toBe(true);
    expect(mostrarPlacar(null)).toBe(true);
  });

  function Tela() {
    const reuniao = useReuniao(true);
    return reuniao ? <QuadroDaReuniao reuniao={reuniao} onIr={() => {}} /> : <p>sem reunião</p>;
  }

  it("rota devolve reuniao: null (nem post nem peça pronta): nada aparece; reunião antiga sem tipo conta como reunião", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ reuniao: null, enviada_em: null, previa: true }), { status: 200 })));
    await act(async () => {
      render(<Tela />);
    });
    expect(screen.getByText("sem reunião")).toBeTruthy();
    cleanup();
    const { tipo: _sem, ...antiga } = r;
    void _sem;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ reuniao: antiga, enviada_em: null }), { status: 200 })));
    await act(async () => {
      render(<Tela />);
    });
    expect(screen.getByText("Reunião de sexta")).toBeTruthy();
  });
});
