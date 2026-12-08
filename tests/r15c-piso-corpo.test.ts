// Rodada 15C, Fase 2 (Vitral, item 6): o corpo nunca fica abaixo do piso (36 px na R15C, 40 desde a R19) numa lâmina de 1080 de largura; o texto que
// não cabe estoura na medição e volta para a Forja dividir a lâmina (a arte não encolhe a letra).
import { describe, expect, it } from "vitest";
import { PISO_CORPO, caixasDaCapa, caixasDeUmaImagem, caixasDoAntesDepois, caixasDoFim, caixasDoMeio, geometria, type CaixaTexto } from "@/lib/render/caixas";
import { mede } from "@/lib/render/mede";
import type { PlanoSlide } from "@/lib/render/visual";

const g = geometria(1080, 1350);
const s = { titulo: "Três óticas e uma suspeita", texto: "Ela achava que a maquininha cobrava demais" };
const corpo = (cs: CaixaTexto[]) => cs.filter((c) => c.campo === "texto" || c.campo === "item");

describe("o piso do corpo (40 px)", () => {
  it("toda caixa de corpo (texto e item) tem mínimo de PISO_CORPO em 1080", () => {
    const moldes: PlanoSlide[] = [
      { tipo: "liso" },
      { tipo: "grifo", trecho: "maquininha cobrava demais" },
      { tipo: "numero", destaque: "14%" },
      { tipo: "passo", numero: 2 },
      { tipo: "checklist", itens: ["matrícula", "certidão", "IPTU"] },
      { tipo: "comparacao", antes: "conferia no olho", depois: "o extrato mostra" },
    ];
    const caixas: CaixaTexto[] = [
      ...moldes.flatMap((m) => Object.values(caixasDoMeio(g, m, s) as Record<string, CaixaTexto>)),
      ...Object.values(caixasDoFim(g, s) as unknown as Record<string, CaixaTexto>),
      ...[true, false].flatMap((f) => Object.values(caixasDaCapa(g, { gancho: s.titulo, slides: [s, s] } as never, f) as unknown as Record<string, CaixaTexto>)),
      ...[true, false].flatMap((f) => (["citacao", "dado-impacto", "bastidor", "lista"] as const).flatMap((t) => caixasDeUmaImagem(g, { gancho: s.titulo, slides: [s, s, s] } as never, t, f))),
      ...[true, false].flatMap((f) => Object.values(caixasDoAntesDepois(g, s, "antes", f) as unknown as Record<string, CaixaTexto>)),
    ];
    const corpos = corpo(caixas.filter((c): c is CaixaTexto => !!c && typeof c === "object" && "campo" in c));
    expect(corpos.length).toBeGreaterThan(10);
    for (const c of corpos) expect(c.min, `${c.campo}: ${c.texto}`).toBeGreaterThanOrEqual(PISO_CORPO * g.u - 1e-9);
  });

  it("texto longo demais não encolhe abaixo do piso: a medição acusa e o portão devolve à Forja", () => {
    const longo = Array.from({ length: 6 }, () => "Ela achava que a maquininha cobrava demais e conferia tudo no olho").join(". ");
    const post = { gancho: "Ela pagava taxa a mais", slides: [{ titulo: "Ela pagava taxa a mais", texto: "" }, { titulo: "O que mudou", texto: longo }, { titulo: "Manda", texto: "" }] };
    const estouros = mede(post as never, "capa-gancho");
    expect(estouros.some((e) => e.slide === 1)).toBe(true);
  });
});
