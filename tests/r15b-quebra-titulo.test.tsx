// Rodada 15B (pedido da Forja): a pontuação nova põe "\n" no gancho em duas batidas e no título de duas frases. O título
// quebra a linha ali, na arte sem DNA (TituloCreator, marcarDestaque, caber), na capa pelo viral (palavrasMarcadas) e na
// arte pelo DNA (texto medido por linha).
import React from "react";
import { describe, expect, it } from "vitest";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Arte, alturaTexto, caber, limpar, marcarDestaque } from "@/lib/render/templates";
import { palavrasMarcadas } from "@/lib/render/plano-capa";
import { texto } from "@/lib/render/pecas/diagrama";
import { PARES_DE_FONTE } from "@/lib/render/planta";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { fontesDaMarca } from "@/lib/render/fonts";
import { DEMOS } from "@/lib/engine/demo";
import type { PostGerado } from "@/lib/types";
import { pontuarGancho, pontuarTitulo } from "@/lib/motor/pontuacao";

const GANCHO = "Ele mordeu no terceiro dia\nHoje é o mascote da creche";

describe("a quebra de linha do gancho e do título", () => {
  it("limpar guarda a quebra e limpa cada linha", () => {
    expect(limpar("Sua planilha funcionava  \n  Até você ter vinte clientes 😀")).toBe("Sua planilha funcionava\nAté você ter vinte clientes");
    expect(limpar("Uma linha só [PREENCHER: x] aqui")).toBe("Uma linha só aqui");
  });

  it("marcarDestaque: nenhuma palavra colada, a primeira da 2ª batida abre linha, o destaque casa por cima da quebra", () => {
    const m = marcarDestaque(GANCHO, "terceiro dia Hoje");
    expect(m.map((w) => w.palavra)).not.toContain("dia\nHoje");
    expect(m.some((w) => /\n/.test(w.palavra))).toBe(false);
    expect(m.filter((w) => w.quebra).map((w) => w.palavra)).toEqual(["Hoje"]);
    expect(m.filter((w) => w.marcada).map((w) => w.palavra)).toEqual(["terceiro", "dia", "Hoje"]);
    expect(marcarDestaque("Título de uma linha").some((w) => w.quebra)).toBe(false);
  });

  it("capa pelo viral: palavrasMarcadas também marca a quebra", () => {
    const m = palavrasMarcadas("Achou um apê barato direto com o dono?\nCalma antes do pix", "Calma");
    expect(m.filter((w) => w.quebra).map((w) => w.palavra)).toEqual(["Calma"]);
    expect(m.find((w) => w.palavra === "Calma")?.marcada).toBe(true);
    expect(m.some((w) => /\n/.test(w.palavra))).toBe(false);
  });

  it("caber e alturaTexto contam a linha forçada", () => {
    const umaLinha = "Ele mordeu no terceiro dia Hoje";
    expect(alturaTexto("Ele mordeu\nHoje", 2000, 50)).toBeGreaterThan(alturaTexto(umaLinha, 2000, 50));
    expect(caber("Ele mordeu\nHoje", 2000, 60, 100, 20, 1)).toBeLessThan(caber("Ele mordeu Hoje", 2000, 60, 100, 20, 1));
  });

  it("ponta a ponta com a pontuação da Forja: gancho e título de duas frases quebram sem colar palavra", () => {
    const gancho = pontuarGancho("Ele mordeu no terceiro dia. Hoje é o mascote da creche!");
    expect(gancho).toContain("\n");
    const m = marcarDestaque(gancho, null);
    expect(m.some((w) => /\n/.test(w.palavra))).toBe(false);
    expect(m.filter((w) => w.quebra).map((w) => w.palavra)).toEqual(["Hoje"]);
    const titulo = pontuarTitulo("Sua planilha funcionava. Até você ter vinte clientes.");
    expect(palavrasMarcadas(titulo, null).filter((w) => w.quebra)).toHaveLength(titulo.includes("\n") ? 1 : 0);
  });

  it("arte pelo DNA: o título com quebra vira dois parágrafos", () => {
    const t = texto({ texto: GANCHO, w: 900, h: 600, fonte: PARES_DE_FONTE.manchete.titulo, max: 120, min: 40, cor: "#111111", alinhamento: "esquerda", campo: "titulo" } as never);
    expect(t.paragrafos).toHaveLength(2);
    expect(t.paragrafos[1]).toMatch(/^Hoje/);
  });

  it("a capa sem DNA desenha a 2ª batida embaixo (a arte muda com a quebra)", async () => {
    const brand = DEMOS[0].brand;
    const { w, h } = TAMANHOS.feed;
    const fonts = await fontesDaMarca(brand.fontes.titulo, brand.fontes.corpo, "");
    const desenhar = async (titulo: string) => {
      const post = { ...DEMOS[0].posts[0], template: "capa-gancho", gancho: titulo, slides: [{ titulo, texto: "" }, { titulo: "Fim", texto: "" }] } as PostGerado;
      const r = new ImageResponse(<Arte post={post} template="capa-gancho" slide={0} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={null} />, { width: w, height: h, fonts });
      return sharp(Buffer.from(await r.arrayBuffer())).raw().toBuffer();
    };
    const [com, sem] = await Promise.all([desenhar("Ele mordeu\nHoje é o mascote"), desenhar("Ele mordeu Hoje é o mascote")]);
    expect(com.equals(sem)).toBe(false);
  }, 30_000);
});
