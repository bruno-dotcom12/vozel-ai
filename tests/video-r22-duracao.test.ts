// Rodada 22 (item novo do Bruno): conferir a duração final contra a pedida pelo founder; fugindo mais que a tolerância, avisar e oferecer o ajuste.
// Pictory e Lumen5 erraram isso no teste dos concorrentes.
import { describe, expect, it } from "vitest";
import { conferirDuracao, TOLERANCIA_DURACAO } from "@/lib/video/duracao";

const ed = (final_s: number, alvo = 45) => ({ trechos: [{ ini_ms: 0, fim_ms: final_s * 1000 }], aparar: { inicio_ms: 0, fim_ms: final_s * 1000 }, duracao_alvo_s: alvo });

describe("conferirDuracao", () => {
  it("a tolerância é 10% da pedida, no mínimo 3 s", () => {
    expect(TOLERANCIA_DURACAO).toEqual({ fracao: 0.1, min_s: 3 });
    expect(conferirDuracao(ed(45), { pedida_s: 45 }).tolerancia_s).toBeCloseTo(4.5);
    expect(conferirDuracao(ed(20, 20), { pedida_s: 20 }).tolerancia_s).toBe(3);
  });
  it("dentro da tolerância: ok, sem aviso e sem oferta", () => {
    for (const f of [41, 45, 49]) expect(conferirDuracao(ed(f), { pedida_s: 45 })).toMatchObject({ ok: true, aviso: null, ajuste: null, direcao: null });
  });
  it("acima da tolerância: avisa com os números e oferece encurtar para a pedida", () => {
    const c = conferirDuracao(ed(52), { pedida_s: 45 });
    expect(c).toMatchObject({ ok: false, direcao: "acima", final_s: 52, pedida_s: 45, desvio_s: 7 });
    expect(c.aviso).toMatch(/52 s/);
    expect(c.aviso).toMatch(/45 s/);
    expect(c.ajuste).toEqual({ tipo: "encurtar", para_s: 45 });
  });
  it("abaixo da tolerância: avisa e oferece manter as pausas e os trechos cortados para chegar perto da pedida", () => {
    const c = conferirDuracao(ed(36), { pedida_s: 45 });
    expect(c).toMatchObject({ ok: false, direcao: "abaixo", desvio_s: -9 });
    expect(c.aviso).toMatch(/36 s/);
    expect(c.ajuste).toEqual({ tipo: "devolver_trechos", ate_s: 45 });
  });
  it("na borda exata da tolerância ainda é ok", () => {
    expect(conferirDuracao(ed(49.5), { pedida_s: 45 }).ok).toBe(true);
    expect(conferirDuracao(ed(49.6), { pedida_s: 45 }).ok).toBe(false);
  });
  it("sem pedida explícita (o alvo é só o padrão), vídeo mais curto que o alvo não é erro", () => {
    expect(conferirDuracao(ed(30, 60), {}).ok).toBe(true);
    expect(conferirDuracao(ed(70, 60), {}).ok).toBe(false);
  });
  it("considera o aparar do founder na duração final", () => {
    const e = { trechos: [{ ini_ms: 0, fim_ms: 60_000 }], aparar: { inicio_ms: 5000, fim_ms: 50_000 }, duracao_alvo_s: 45 };
    expect(conferirDuracao(e, { pedida_s: 45 })).toMatchObject({ ok: true, final_s: 45 });
  });
});
