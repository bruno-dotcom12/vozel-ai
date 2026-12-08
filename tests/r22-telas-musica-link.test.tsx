// @vitest-environment jsdom
// R22 telas: botão "Ouvir no TikTok" / "Ouvir no Instagram" abre a página oficial do som em outra aba. Sem player. Sem url_som
// (ou com link que não é da página oficial), o botão não aparece: nunca link inventado.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/video/musicas-apps.json", async (original) => {
  const base = (await original<{ default: { faixas: Record<string, unknown>[] } }>()).default;
  const urls: Record<string, unknown> = {
    m01: { tiktok: "https://www.tiktok.com/music/Insomniac-7123456789" },
    m08: { instagram: "https://www.instagram.com/reels/audio/1234567890/" },
    m09: { instagram: "https://www.instagram.com/reel/abc/" }, // não é página de som: não vale
    m10: { instagram: "https://evil.com/reels/audio/1/" },
  };
  return { default: { ...base, faixas: base.faixas.map((f) => ({ ...f, url_som: urls[f.id as string] ?? {} })) } };
});

import { MusicaDoVideo } from "@/components/estudio/video/MusicaDoVideo";

afterEach(cleanup);
const tela = () => render(<MusicaDoVideo semTrilha onSemTrilha={() => {}} tipoConta={{ instagram: "empresa", tiktok: "empresa" }} hoje={new Date("2026-10-12T12:00:00Z")} />);

describe("botão Ouvir", () => {
  it("só nas músicas com página oficial, com o nome do app, em nova aba e sem opener", () => {
    tela();
    const tt = screen.getByRole("link", { name: "Ouvir no TikTok" }) as HTMLAnchorElement;
    expect(tt.href).toBe("https://www.tiktok.com/music/Insomniac-7123456789");
    expect(tt.target).toBe("_blank");
    expect(tt.rel).toContain("noopener");
    const ig = screen.getByRole("link", { name: "Ouvir no Instagram" }) as HTMLAnchorElement;
    expect(ig.href).toBe("https://www.instagram.com/reels/audio/1234567890/");
    expect(ig.rel).toContain("noopener");
  });

  it("link que não é de som oficial não vira botão", () => {
    tela();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("continua sem player nem áudio", () => {
    const { container } = tela();
    expect(container.querySelector("audio, video, source, iframe")).toBeNull();
  });
});
