// @vitest-environment jsdom
// R22 telas: "Prefiro pôr a música no Instagram ou no TikTok". O vídeo sai sem a nossa trilha e a tela mostra de 5 a 8
// músicas dos apps, no clima e na energia do vídeo e no que o tipo de conta do founder pode usar. Sem player, sem link.
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MusicaDoVideo } from "@/components/estudio/video/MusicaDoVideo";
import { TelaVideo } from "@/components/estudio/video/TelaVideo";
import { VIDEO_EXEMPLO } from "@/components/estudio/video/exemplo";
import { videoMusicaAppsNaTela } from "@/lib/client/video";
import type { EdicaoVideo, Transcricao, VideoDetalhe } from "@/lib/video/contrato";
import type { TipoContaRedes } from "@/lib/video/musicas-apps";

const HOJE = new Date("2026-10-12T12:00:00Z");
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function Tela({ tipoConta, inicial = false, hoje = HOJE, onSemTrilha = vi.fn() }: { tipoConta?: TipoContaRedes; inicial?: boolean; hoje?: Date; onSemTrilha?: (v: boolean) => void }) {
  const [sem, setSem] = useState(inicial);
  return (
    <MusicaDoVideo
      semTrilha={sem}
      onSemTrilha={(v) => {
        setSem(v);
        onSemTrilha(v);
      }}
      tipoConta={tipoConta}
      entrada={{ energia: "media", clima: "inspirador" }}
      hoje={hoje}
    />
  );
}
const chave = () => screen.getByRole("switch", { name: /Prefiro pôr a música no Instagram ou no TikTok/ }) as HTMLInputElement;

describe("escolha", () => {
  it("começa desligada: o vídeo fica com a nossa trilha e nenhuma sugestão aparece", () => {
    render(<Tela tipoConta={{ instagram: "criador" }} />);
    expect(chave().checked).toBe(false);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText(/O vídeo sai sem a trilha da gente/)).toBeTruthy();
  });

  it("ligar avisa a tela e mostra de 5 a 8 músicas", () => {
    const onSemTrilha = vi.fn();
    render(<Tela tipoConta={{ instagram: "criador", tiktok: "criador" }} onSemTrilha={onSemTrilha} />);
    fireEvent.click(chave());
    expect(onSemTrilha).toHaveBeenCalledWith(true);
    const itens = within(screen.getByRole("list", { name: "Músicas que combinam com o seu vídeo" })).getAllByRole("listitem");
    expect(itens.length).toBeGreaterThanOrEqual(5);
    expect(itens.length).toBeLessThanOrEqual(8);
    fireEvent.click(chave());
    expect(onSemTrilha).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("cada música", () => {
  it("título, artista, app, selo 'a confirmar' e como achar no app", () => {
    render(<Tela tipoConta={{ instagram: "criador", tiktok: "criador" }} inicial />);
    const itens = screen.getAllByRole("listitem");
    for (const li of itens) {
      expect(within(li).getByText("a confirmar")).toBeTruthy();
      expect(within(li).getAllByText(/^(Instagram|TikTok)$/).length).toBeGreaterThan(0);
      expect(li.textContent).toMatch(/No (Instagram|TikTok), /);
    }
  });

  it("sem player e sem baixar: só texto e link para a página oficial", () => {
    const { container } = render(<Tela tipoConta={{ instagram: "criador", tiktok: "criador" }} inicial />);
    expect(container.querySelector("audio, video, source, iframe")).toBeNull();
    // Link só para a página oficial do som, em outra aba.
    for (const a of container.querySelectorAll("a")) {
      expect(a.getAttribute("href")).toMatch(/^https:\/\/(www\.)?(tiktok\.com\/music\/|instagram\.com\/reels\/audio\/)/);
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toContain("noopener");
    }
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.getByText(/não toca nem baixa/)).toBeTruthy();
  });

  it("diz de que dia é a lista", () => {
    render(<Tela tipoConta={{ instagram: "criador" }} inicial />);
    expect(screen.getByText(/Lista de 11\/10/)).toBeTruthy();
  });
});

describe("tipo da conta", () => {
  it("empresa: só as comerciais e o aviso", () => {
    render(<Tela tipoConta={{ instagram: "empresa", tiktok: "empresa" }} inicial />);
    expect(screen.getByText(/Sua conta é de empresa/)).toBeTruthy();
    expect(screen.getAllByText(/Sound Collection|Commercial Music Library/).length).toBeGreaterThan(0);
    // Patient Zero é restrita para empresa.
    expect(screen.queryByText("Patient Zero")).toBeNull();
  });

  it("sem resposta no onboarding: mesmo cuidado e diz como responder", () => {
    render(<Tela inicial />);
    expect(screen.getByText(/Não sabemos o tipo da sua conta/)).toBeTruthy();
    expect(screen.queryByText("Patient Zero")).toBeNull();
  });

  it("criador: sem aviso de empresa", () => {
    render(<Tela tipoConta={{ instagram: "criador", tiktok: "criador" }} inicial />);
    expect(screen.queryByText(/Sua conta é de empresa/)).toBeNull();
    expect(screen.queryByText(/Não sabemos o tipo/)).toBeNull();
  });
});

describe("lista velha", () => {
  it("passou de duas semanas: não mostra música e manda procurar no app", () => {
    render(<Tela tipoConta={{ instagram: "criador" }} inicial hoje={new Date("2026-11-20T12:00:00Z")} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText(/lista desta semana ficou velha/)).toBeTruthy();
  });
});

describe("texto da tela", () => {
  it("sem travessão, 'grátis' nem 'free'", () => {
    const { container } = render(<Tela tipoConta={{ instagram: "empresa", tiktok: "criador" }} inicial />);
    expect(container.textContent ?? "").not.toMatch(/—|grátis|gratis|\bfree\b/i);
    expect(container.textContent ?? "").not.toMatch(/não é .{1,40}, é /i);
  });
});

describe("dentro da tela do vídeo", () => {
  const DETALHE = VIDEO_EXEMPLO as VideoDetalhe & { edicao: EdicaoVideo; transcricao: Transcricao };
  const acoes = () => ({
    salvar: vi.fn(async (e: EdicaoVideo) => ({ edicao: e, transcricao: DETALHE.transcricao, duracao_final_s: 38 })),
    recarregar: vi.fn(async () => DETALHE),
    gerar: vi.fn(async () => "https://r2.test/final.mp4"),
    checar: vi.fn(async () => ({ problemas: [], sugestao_horario: null, sugestao_fonte: null, conta: { id: "c1", nome: "@x" }, peca: { legenda: "", laminas: 0 } })),
    cancelarAgendamento: vi.fn(async () => {}),
    reagendar: vi.fn(),
    ajustar: vi.fn(),
    publicar: vi.fn(),
  });

  it("sem a escolha, a tela do vídeo é a de sempre", () => {
    render(<TelaVideo detalhe={DETALHE} acoes={acoes() as never} legenda="" src={null} />);
    expect(screen.queryByRole("switch", { name: /Prefiro pôr a música/ })).toBeNull();
  });

  it("com a escolha, vem a seção de sugestões antes de 'Pronto para postar'; ligar mostra as sugestões", () => {
    vi.stubEnv("NEXT_PUBLIC_VIDEO_ENABLED", "1");
    const onSemTrilha = vi.fn();
    render(<TelaVideo detalhe={DETALHE} acoes={acoes() as never} legenda="" src={null} musica={{ tipoConta: { instagram: "criador" }, onSemTrilha, hoje: HOJE }} />);
    const secao = screen.getByRole("region", { name: "Sugeridas do TikTok e do Instagram, de acordo com a sua marca e o seu vídeo" });
    const pronto = screen.getByRole("region", { name: "Pronto para postar" });
    expect(secao.compareDocumentPosition(pronto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(secao).getByRole("switch"));
    expect(onSemTrilha).toHaveBeenCalledWith(true);
    expect(within(secao).getAllByRole("listitem").length).toBeGreaterThanOrEqual(5);
  });
});

describe("liga e desliga", () => {
  it("fica escondido até NEXT_PUBLIC_VIDEO_MUSICA_APPS=1", () => {
    expect(videoMusicaAppsNaTela()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_VIDEO_MUSICA_APPS", "1");
    expect(videoMusicaAppsNaTela()).toBe(true);
  });
});
