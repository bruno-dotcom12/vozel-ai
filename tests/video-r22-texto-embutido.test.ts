// Rodada 22, auditoria da banca 14: vídeo com legenda/título queimados não recebe segunda legenda/gancho.
import { describe, expect, it } from "vitest";
import { decidirTextoEmbutido, lerQuadro, limparAss } from "@/lib/video/texto-embutido";

const q = (legenda: boolean, titulo = false, onde = "alto") => ({ legenda_de_fala: legenda, titulo_ou_gancho: titulo, onde });
describe("texto embutido", () => {
  it("lê o JSON da visão e cai no seguro (nada embutido) se a resposta vier torta", () => {
    expect(lerQuadro('{"legenda_de_fala":true,"titulo_ou_gancho":false,"onde":"baixo"}').legenda_de_fala).toBe(true);
    expect(lerQuadro("lixo")).toEqual({ legenda_de_fala: false, titulo_ou_gancho: false, onde: "nenhum" });
  });
  it("legenda em 2 ou mais dos 6 quadros = já tem legenda; título nos 2 primeiros = já tem gancho", () => {
    expect(decidirTextoEmbutido([q(true, true), q(true), q(true), q(false), q(true), q(false)])).toMatchObject({ legenda_embutida: true, titulo_embutido: true });
    expect(decidirTextoEmbutido([q(false), q(false), q(true), q(false), q(false), q(false)])).toMatchObject({ legenda_embutida: false, titulo_embutido: false });
    expect(decidirTextoEmbutido([q(false), q(false), q(true), q(false), q(true), q(false)]).legenda_embutida).toBe(true);
    expect(decidirTextoEmbutido([q(false), q(false), q(false), q(false), q(false), q(false, true)]).titulo_embutido).toBe(false);
  });
  it("título no meio do quadro não impede o nosso gancho no alto", () => {
    expect(decidirTextoEmbutido([q(false, true, "meio"), q(false, true, "meio"), q(false), q(false), q(false), q(false)]).titulo_embutido).toBe(false);
    expect(decidirTextoEmbutido([q(false, true, "alto"), q(false), q(false), q(false), q(false), q(false)]).titulo_embutido).toBe(true);
  });
  it("tira do .ass só os estilos que o vídeo já tem", () => {
    const ass = ["[Events]", "Dialogue: 0,0:00:00.00,0:00:02.00,Gancho,,0,0,0,,oi", "Dialogue: 0,0:00:02.00,0:00:03.00,Legenda,,0,0,0,,palavra", "Dialogue: 1,0:00:02.00,0:00:03.00,Impacto,,0,0,0,,X"].join("\n");
    expect(limparAss(ass, { legenda_embutida: true, titulo_embutido: false })).toContain("Gancho,,0,0,0,,oi");
    expect(limparAss(ass, { legenda_embutida: true, titulo_embutido: false })).not.toContain("Legenda,");
    expect(limparAss(ass, { legenda_embutida: false, titulo_embutido: true })).not.toContain("Gancho,");
    expect(limparAss(ass, { legenda_embutida: false, titulo_embutido: false })).toBe(ass);
  });
});
