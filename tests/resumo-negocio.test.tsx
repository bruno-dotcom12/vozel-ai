// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { paletaAutomatica, useResumoNegocio } from "@/components/onboarding/ResumoNegocio";
import type { EntradaEntendimento } from "@/lib/contexto/base";
import type { Material } from "@/lib/contexto/contrato";
import type { BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

const brand = recallo as BrandProfile;
const material = { id: "m", nome: "Notas", origem: "notion", fatos: [], cores: [], avisos: [], texto_manual: "Ensino de inglês" } as Material;
const respostaIa = { negocio: "Segredo exclusivo do documento", segmento: "Idiomas", publico: "Adultos", nicho: "edtech", evidencias: [{ fonte: "m", trecho: "Segredo exclusivo do documento" }], duvidas: [], fonte: "ia" };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * Anda o relógio (falso) e deixa as promessas e os renders assentarem. O hook espera 900 ms antes de analisar; com
 * esperas reais o teste somava 5,5 s e estourava o limite na suíte cheia.
 */
const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

type Props = { entrada: EntradaEntendimento | null; chaveEntrada: string; pendente: boolean; ativo: boolean; revisao: number };
function montarHook(inicial: Props, onAnalisado = vi.fn()) {
  return renderHook((p: Props) => useResumoNegocio({ ...p, onAnalisado }), { initialProps: inicial });
}

it("analisa sozinho quando fica ativo, espera material em leitura e não repete a mesma chave", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ entendimento: respostaIa }) }));
  vi.stubGlobal("fetch", fetch);
  const onAnalisado = vi.fn();
  const entrada = { brand, founder: {}, materiais: [material] };
  const { result, rerender } = montarHook({ entrada, chaveEntrada: "a", pendente: false, ativo: false, revisao: 1 }, onAnalisado);
  await passar(1000);
  expect(fetch).not.toHaveBeenCalled();
  rerender({ entrada, chaveEntrada: "a", pendente: true, ativo: true, revisao: 1 });
  await passar(1000);
  expect(fetch).not.toHaveBeenCalled();
  expect(result.current.pronto).toBe(false);
  rerender({ entrada, chaveEntrada: "a", pendente: false, ativo: true, revisao: 1 });
  // Espera um instante antes de analisar (quem digita não dispara uma análise por letra).
  await passar(800);
  expect(fetch).not.toHaveBeenCalled();
  await passar(200);
  expect(fetch).toHaveBeenCalledOnce();
  expect(result.current.draft?.negocio).toBe("Segredo exclusivo do documento");
  expect(result.current.pronto).toBe(true);
  expect(onAnalisado).toHaveBeenCalledOnce();
  expect(onAnalisado.mock.calls[0][0].entendimento.nicho).toBe("edtech");
  rerender({ entrada, chaveEntrada: "a", pendente: false, ativo: true, revisao: 1 });
  await passar(1000);
  expect(fetch).toHaveBeenCalledOnce();
});

it("gera com o que a pessoa corrigiu, sem botão de confirmar", () => {
  const { result } = montarHook({ entrada: { brand, founder: {}, materiais: [] }, chaveEntrada: "1", pendente: false, ativo: false, revisao: 1 });
  act(() => result.current.editar({ negocio: "Preparação para exames de inglês" }));
  const c = result.current.montar();
  if (typeof c === "string") throw new Error(c);
  expect(c.entendimento.negocio).toBe("Preparação para exames de inglês");
  expect(c.materiais).toEqual([]);
});

it("remover a fonte tira o resumo e as citações derivados dela", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ entendimento: respostaIa }) }));
  const { result, rerender } = montarHook({ entrada: { brand, founder: {}, materiais: [material] }, chaveEntrada: "com", pendente: false, ativo: true, revisao: 1 });
  await passar(1000);
  expect(result.current.draft?.evidencias).toHaveLength(1);
  rerender({ entrada: { brand, founder: {}, materiais: [] }, chaveEntrada: "sem", pendente: false, ativo: false, revisao: 2 });
  const c = result.current.montar();
  if (typeof c === "string") throw new Error(c);
  expect(JSON.stringify(c)).not.toContain("Segredo exclusivo");
  expect(c.entendimento.evidencias).toEqual([]);
});

it("negócio vazio usa a descrição do site em vez de travar a geração", () => {
  const semDescricao = { ...brand, description: null, title: "Recallo inglês" } as BrandProfile;
  const { result } = montarHook({ entrada: { brand: semDescricao, founder: {}, materiais: [] }, chaveEntrada: "1", pendente: false, ativo: false, revisao: 0 });
  act(() => result.current.editar({ negocio: "" }));
  const c = result.current.montar();
  if (typeof c === "string") throw new Error(c);
  expect(c.entendimento.negocio).toBe("Recallo inglês");
});

it("cores da logo viram a paleta sozinhas e só entram no contexto quando diferem do site", () => {
  const logo = { ...material, id: "logo", nome: "logo.png", origem: "logo", cores: [{ hex: "#e11d48", origem: "estimada", evidencia: "" }, { hex: "#0f766e", origem: "estimada", evidencia: "" }] } as unknown as Material;
  expect(paletaAutomatica(brand, [logo])).toEqual({ primaria: "#e11d48", secundaria: "#0f766e", destaque: brand.paleta.destaque });
  expect(paletaAutomatica(brand, [material])).toEqual({ primaria: brand.paleta.primaria, secundaria: brand.paleta.secundaria, destaque: brand.paleta.destaque });

  const { result } = montarHook({ entrada: { brand, founder: {}, materiais: [] }, chaveEntrada: "1", pendente: false, ativo: false, revisao: 0 });
  const semLogo = result.current.montar();
  if (typeof semLogo === "string") throw new Error(semLogo);
  expect(semLogo.paleta).toBeUndefined();
  act(() => result.current.escolherCor("primaria", "#e11d48"));
  const escolhida = result.current.montar();
  if (typeof escolhida === "string") throw new Error(escolhida);
  expect(escolhida.paleta?.primaria).toBe("#e11d48");
  expect(result.current.origemPaleta).toBe("escolhida");
});
