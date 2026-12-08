// Rodada 17, Frente C (Lente): criarImagensDoPost com o rosto de quem conta: a capa e a chamada final são fotos da
// biblioteca (nada de gerar, nada a reservar nem cobrar), e o resultado vai para fotos_laminas como "midia:<uuid>".
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { criarImagensDoPost } from "@/lib/imagem";

const FOTO1 = "midia:00000000-0000-4000-8000-000000000001";
const FOTO2 = "midia:00000000-0000-4000-8000-000000000002";
const JPEG = sharp({ create: { width: 16, height: 20, channels: 3, background: "#884400" } }).jpeg().toBuffer();
const marca = { nome: "Conciliaí", dominio: "conciliai.com.br", paleta: { primaria: "#2F4A2B", secundaria: "#C8A24A", destaque: "#F3EBDD", fundo: "#f7f6f2", texto: "#16130f" } };
const slides = [
  { titulo: "Todo dono adia esta conversa", texto: "E paga caro por isso" },
  { titulo: "Três óticas e uma suspeita", texto: "Ela achava que a maquininha cobrava demais" },
  { titulo: "Manda para quem tem maquininha", texto: "" },
];
const post = { id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram", trilho: "founder" } as never;

function deps(extra: object = {}) {
  const img = async (..._a: unknown[]) => ({ bytes: await JPEG, tipo: "image/jpeg" as const, uso: { entrada: 1, saida: 1 } });
  const g = { openai: vi.fn(img), editar: vi.fn(img), gemini: vi.fn(img) };
  const reservar = vi.fn(async () => true);
  const arm = { urlPublica: (c: string) => `https://cdn/${c}`, existe: vi.fn(async () => false), subir: vi.fn(async () => undefined) };
  return { g, reservar, d: { maxInternas: 0, armazenamento: arm, chaveOpenAI: "k", conferidor: null, reserva: null, llm: null, geradores: g, lerReferencia: null, buscarDna: null, reservar, ...extra } as never };
}

describe("criarImagensDoPost com o rosto de quem conta", () => {
  it("capa e chamada final saem da biblioteca: nada é gerado, reservado nem cobrado", async () => {
    const { g, reservar, d } = deps();
    const r = await criarImagensDoPost({ post, brand: marca, gente: { rostoDoPost: { capa: { src: FOTO1 }, fecho: { src: FOTO2 } } } } as never, d);
    expect(r.fotos_laminas).toEqual({ "0": FOTO1, "2": FOTO2 });
    expect(r.capa).toMatchObject({ url: FOTO1, modelo: "biblioteca", cache: true });
    expect(r.novas).toBe(0);
    expect(reservar).not.toHaveBeenCalled();
    expect(g.openai).not.toHaveBeenCalled();
    expect(g.editar).not.toHaveBeenCalled();
    expect(r.estilo).toBe("foto_real");
  });

  it("sem foto que sirva, a capa é gerada como cena sem rosto: a conferência trata como lâmina sem gente", async () => {
    const { g, d } = deps({ maxInternas: 0, llm: null });
    const r = await criarImagensDoPost({ post, brand: marca, gente: { rostoDoPost: { semRosto: true } } } as never, d);
    expect(r.novas).toBe(1);
    expect(String(g.openai.mock.calls[0][0])).toMatch(/No identifiable person and no face/);
    expect(String(g.openai.mock.calls[0][0])).not.toMatch(/invented, anonymous, ordinary Brazilian adult/);
  });
});
