// Rodada 13 (Lente): a coleta dá prioridade aos nichos com menos de MIN_MODELOS_NICHO modelos (vão na frente da fila,
// depois dos nunca lidos, e são relidos a cada HORAS_NICHO_FRACO), até terem modelos próprios.
import { describe, expect, it, vi } from "vitest";
import { coletarRadar, HORAS_NICHO_FRACO, MIN_MODELOS_NICHO, nichosFracos } from "@/lib/radar/coleta";
import { fonteSimulada } from "@/lib/radar/fontes/simulada";
import { repositorioEmMemoria } from "./radar-memoria";

const AGORA = Date.parse("2026-10-02T12:00:00Z");
const horasAtras = (h: number) => new Date(AGORA - h * 3_600_000).toISOString();

async function radar() {
  const repo = repositorioEmMemoria();
  const perfil = async (nicho: "fintech" | "autoescola" | "pets", usuario: string, horas: number) => {
    const p = await repo.salvarPerfil({ nicho, usuario, origem: "curadoria" });
    Object.assign(repo.m.perfis.get(p.id)!, { ultima_coleta: horasAtras(horas), posts_lidos: 12 });
    return p;
  };
  return { repo, perfil };
}

describe("nichos fracos na coleta", () => {
  it("nichosFracos: menos de MIN_MODELOS_NICHO modelos, o de menos modelos primeiro", () => {
    expect(MIN_MODELOS_NICHO).toBe(3);
    const fracos = nichosFracos({ fintech: 5, pets: 2, autoescola: 0 });
    expect(fracos).not.toContain("fintech");
    expect(fracos.indexOf("autoescola")).toBeLessThan(fracos.indexOf("pets"));
    // Nicho sem nenhuma análise conta como zero modelos.
    expect(fracos).toContain("musica");
  });

  it("com orçamento curto, o perfil do nicho fraco vai antes do perfil atrasado de nicho forte", async () => {
    const { repo, perfil } = await radar();
    await perfil("fintech", "forte.atrasado", 40);
    await perfil("autoescola", "fraco", 37);
    repo.modelosPorNicho = async () => ({ fintech: 5 });
    const fonte = fonteSimulada({ agora: AGORA });
    const varrer = vi.spyOn(fonte, "varrer");
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 1 });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["fraco"]);
  });

  it(`nicho fraco é relido a cada ${HORAS_NICHO_FRACO} h; o forte espera o intervalo de sempre`, async () => {
    const { repo, perfil } = await radar();
    await perfil("fintech", "forte.recente", HORAS_NICHO_FRACO + 1);
    await perfil("pets", "fraco.recente", HORAS_NICHO_FRACO + 1);
    repo.modelosPorNicho = async () => ({ fintech: 5, pets: 1 });
    const fonte = fonteSimulada({ agora: AGORA });
    const varrer = vi.spyOn(fonte, "varrer");
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["fraco.recente"]);
  });

  it("sem a contagem de modelos (falha ou repositório sem o método), a fila é a de sempre", async () => {
    const { repo, perfil } = await radar();
    await perfil("fintech", "forte.atrasado", 40);
    await perfil("autoescola", "fraco", 37);
    repo.modelosPorNicho = async () => {
      throw new Error("banco");
    };
    const fonte = fonteSimulada({ agora: AGORA });
    const varrer = vi.spyOn(fonte, "varrer");
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 1 });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["forte.atrasado"]);
  });
});
