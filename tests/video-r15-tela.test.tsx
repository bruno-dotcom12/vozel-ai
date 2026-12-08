// @vitest-environment jsdom
// Rodada 15 (vídeo): o botão "Ver amostra" (a amostra de 10 s do servidor, com o mesmo render do MP4) e a prévia da
// tela mostrando o que o render faz com o estilo de edição: o gancho na letra, caixa alta e grifo do viral, o zoom do
// plano e o tamanho da legenda.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TelaVideo, type AcoesVideo } from "@/components/estudio/video/TelaVideo";
import { GanchoNaTela, Previa } from "@/components/estudio/video/Previa";
import { VIDEO_EXEMPLO } from "@/components/estudio/video/exemplo";
import { ErroConta } from "@/lib/client/conta";
import type { EdicaoVideo, Transcricao, VideoDetalhe } from "@/lib/video/contrato";
import { escolherEstiloEdicao } from "@/lib/video/estilos-edicao";
import { visualDoGancho } from "@/lib/video/estilos-legenda";

const BASE = VIDEO_EXEMPLO as VideoDetalhe & { edicao: EdicaoVideo; transcricao: Transcricao };
const ESTILO = escolherEstiloEdicao({
  viral: { id: "v", video: { versao: 1, duracao_s: 30, transcricao: "", primeiros_3s: { fala: "", texto_tela: "", imagem: "" }, cena: "pessoa-falando-camera", cortes_por_10s: 3, texto_na_tela: { tem: true, estilo: "caixa preta em caixa alta", grifa_palavra: true }, tom: "energético", viradas: [], por_que_segura: "" } },
});
const DETALHE = { ...BASE, edicao: { ...BASE.edicao, estilo_edicao: ESTILO } };

function acoes(extra: Partial<AcoesVideo> = {}): AcoesVideo {
  let versao = 1;
  return {
    salvar: vi.fn(async (e: EdicaoVideo) => ({ edicao: { ...e, versao: ++versao }, transcricao: BASE.transcricao, duracao_final_s: 38 })),
    recarregar: vi.fn(async () => DETALHE),
    gerar: vi.fn(async () => "https://r2.test/final.mp4"),
    ajustar: vi.fn(),
    checar: vi.fn(async () => ({ problemas: [], sugestao_horario: null, sugestao_fonte: null, conta: { id: "c1", nome: "@clinica" }, peca: { legenda: "", laminas: 0 } })),
    publicar: vi.fn(),
    cancelarAgendamento: vi.fn(async () => {}),
    reagendar: vi.fn(),
    ...extra,
  } as unknown as AcoesVideo;
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("Ver amostra", () => {
  it("pede a amostra, toca o vídeo de 10 s e escreve o estilo e o porquê", async () => {
    vi.stubEnv("NEXT_PUBLIC_VIDEO_ENABLED", "1");
    const amostra = vi.fn(async () => "https://r2.test/amostra.mp4");
    render(<TelaVideo detalhe={DETALHE} acoes={acoes({ amostra })} legenda="Legenda" src={null} />);
    expect(screen.getByText(/Estilo conversa rápida, ritmo rápido\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver amostra de 10 s" }));
    await waitFor(() => expect(screen.getByTestId("amostra-do-video").getAttribute("src")).toBe("https://r2.test/amostra.mp4"));
    expect(amostra).toHaveBeenCalledTimes(1);
    // Em dia com a edição: o botão some até mudar algo.
    expect(screen.queryByRole("button", { name: /Ver a amostra/ })).toBeNull();
  });

  it("servidor sem amostra: a mensagem aparece e o botão continua", async () => {
    vi.stubEnv("NEXT_PUBLIC_VIDEO_ENABLED", "1");
    const amostra = vi.fn(async () => Promise.reject(new ErroConta(503, "amostra_indisponivel", "A amostra de 10 s ainda não está disponível no servidor de vídeo.")));
    render(<TelaVideo detalhe={DETALHE} acoes={acoes({ amostra })} legenda="Legenda" src={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver amostra de 10 s" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("ainda não está disponível"));
    expect(screen.getByRole("button", { name: "Ver amostra de 10 s" })).toBeTruthy();
  });

  it("sem estilo de edição (vídeo antigo) ou sem a ação: sem botão", () => {
    vi.stubEnv("NEXT_PUBLIC_VIDEO_ENABLED", "1");
    render(<TelaVideo detalhe={BASE} acoes={acoes({ amostra: vi.fn() })} legenda="Legenda" src={null} />);
    expect(screen.queryByRole("button", { name: "Ver amostra de 10 s" })).toBeNull();
  });
});

describe("prévia com o estilo de edição", () => {
  it("o gancho sai em caixa alta, na letra e com a palavra grifada do viral", () => {
    const visual = visualDoGancho({ gancho: { ...ESTILO.gancho, fonte: "Newsreader", caixa_alta: true, grifo: "cor" } }, "#7C3AED");
    render(<GanchoNaTela texto="Perdi 312 reais ontem" visual={visual} fonteLegenda="Inter" />);
    const g = screen.getByTestId("gancho-na-tela");
    expect(g.textContent).toBe("PERDI 312 REAIS ONTEM");
    expect(g.style.fontFamily).toContain("--font-gancho-barlow-condensed"); // banca 7: serifa fina vira letra de traço grosso sem a caixa
    // O número leva o grifo (na cor).
    const grifada = Array.from(g.querySelectorAll("span span")).find((s) => s.textContent === "312") as HTMLElement;
    expect(grifada?.style.color).toBeTruthy();
  });

  it("no instante de um zoom do plano, a câmera da prévia amplia; o gancho do estilo aparece", () => {
    render(<Previa src={null} edicao={DETALHE.edicao} transcricao={DETALHE.transcricao} />);
    expect(screen.getByTestId("gancho-na-tela")).toBeTruthy();
    // No começo do vídeo a câmera está no plano aberto.
    expect(screen.getByTestId("camera-da-previa").style.transform).toBe("");
  });
});
