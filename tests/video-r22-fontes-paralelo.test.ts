// Rodada 22, banca 3 do Bruno: "não demorar tanto para entregar". As fontes (clipes e imagens de IA) são buscadas ao mesmo tempo, com um teto de tempo para a etapa inteira; a que
// não chega a tempo sai do plano (o vídeo sai com as outras).
import { describe, expect, it } from "vitest";
import { fontesDoBroll, IA_TETO_MS, type DependenciasDeFontes } from "@/lib/video/broll/fontes";
import type { Insercao } from "@/lib/video/broll/plano";

const ins = (i: number, fonte: Insercao["fonte"]): Insercao => ({
  ini_ms: 5000 + i * 4000, fim_ms: 6200 + i * 4000, palavra_indice: 10 + i, palavra: `p${i}`, categoria: "objeto_ou_lugar", mostra: "x", fonte, cobertura: "tela_cheia", movimento: "zoom-lento",
});
const ia = (pedido: string) => ({ tipo: "ia" as const, pedido });
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
function deps(extra: Partial<DependenciasDeFontes> = {}) {
  const enviados: string[] = [];
  const d: DependenciasDeFontes = {
    lerFoto: async () => null,
    gerarCena: async (p) => Buffer.from(p),
    enviar: async (chave) => { enviados.push(chave); },
    link: (chave) => `https://r2/${chave}`,
    pasta: "broll",
    ...extra,
  };
  return { d, enviados };
}

describe("fontes em paralelo, com teto de tempo", () => {
  it("as cenas de IA são geradas ao mesmo tempo, não uma depois da outra", async () => {
    let simultaneas = 0, pico = 0;
    const { d } = deps({ gerarCena: async (p) => { simultaneas++; pico = Math.max(pico, simultaneas); await espera(40); simultaneas--; return Buffer.from(p); } });
    const t0 = Date.now();
    const r = await fontesDoBroll([0, 1, 2, 3].map((i) => ins(i, ia(`a coffee mug number ${i} on a table`))), d, { maxIA: 6 });
    expect(r.broll.insercoes).toHaveLength(4);
    expect(pico).toBeGreaterThanOrEqual(3);
    expect(Date.now() - t0).toBeLessThan(150);
  });
  it("a ordem do plano e os nomes dos arquivos não mudam, mesmo que uma termine antes da outra", async () => {
    const { d, enviados } = deps({ gerarCena: async (p) => { await espera(p.includes("slow") ? 60 : 5); return Buffer.from(p); } });
    const r = await fontesDoBroll([ins(0, ia("a slow coffee mug")), ins(1, ia("a fast cup of tea"))], d, { maxIA: 6 });
    expect(r.broll.insercoes.map((x) => x.ini_ms)).toEqual([5000, 9000]);
    expect(enviados).toEqual(["broll/b0.jpg", "broll/b1.jpg"]);
  });
  it("o máximo de IA vale na ordem do plano (as primeiras ficam, as outras saem)", async () => {
    const { d } = deps();
    const r = await fontesDoBroll([0, 1, 2].map((i) => ins(i, ia(`a coffee mug number ${i} on a table`))), d, { maxIA: 2 });
    expect(r.broll.insercoes).toHaveLength(2);
    expect(r.descartadas).toEqual([{ palavra_indice: 12, motivo: "acima_do_maximo_de_ia" }]);
  });
  it("estourou o teto da etapa: fica o que já chegou e o resto sai com o motivo tempo_esgotado", async () => {
    const { d } = deps({ gerarCena: async (p) => { await espera(p.includes("demorada") ? 400 : 5); return Buffer.from(p); } });
    const t0 = Date.now();
    const r = await fontesDoBroll([ins(0, ia("a quick coffee mug on a table")), ins(1, ia("a demorada cup of tea"))], d, { maxIA: 6, tetoMs: 80 });
    expect(Date.now() - t0).toBeLessThan(300);
    expect(r.broll.insercoes).toHaveLength(1);
    expect(r.descartadas).toEqual([{ palavra_indice: 11, motivo: "tempo_esgotado" }]);
  });
  it("o teto padrão da etapa de imagens é de 30 s", () => {
    expect(IA_TETO_MS).toBe(30_000);
  });
});
