// Rodada 22, banca 11: o gancho só é pergunta se ele a diz, nunca insinua fraqueza, é trecho dito e abre a fala.
import { describe, expect, it } from "vitest";
import { candidatosDaAbertura, ganchoSeguro, regrasDoGancho } from "@/lib/video/gancho-regras";
import type { PalavraFinal } from "@/lib/video/legenda";

const FALA = "Quando tá frio, o cuidado com a pele não pode esperar. Eu vejo isso todo inverno na clínica. O protocolo certo muda o resultado em duas semanas. Depois vem o resto do tratamento todo dia.";
const palavras: PalavraFinal[] = FALA.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 1000 + indice * 380, fim_ms: 1000 + indice * 380 + 340 }));

describe("regras do gancho", () => {
  it("pergunta que ele não diz é recusada; trecho dito passa", () => {
    expect(regrasDoGancho("O material substitui o seu médico?", palavras)).toContain("pergunta que ele não diz");
    expect(regrasDoGancho("Quando tá frio, o cuidado com a pele não pode esperar", palavras)).toEqual([]);
  });
  it("insinuar fraqueza da marca é recusado", () => {
    const f: PalavraFinal[] = "Quando tá frio, o protocolo não vende nada. Por isso eu mudei o cuidado".split(" ").map((texto, indice) => ({ indice, texto, ini_ms: indice * 400, fim_ms: indice * 400 + 300 }));
    expect(regrasDoGancho("Quando tá frio, o protocolo não vende nada", f)).toContain("insinua fraqueza da marca");
  });
  it("o gancho tem de abrir a fala (não vir do meio ou do fim)", () => {
    const longa = Array.from({ length: 60 }, (_, i) => (i === 50 ? "Vamos" : i === 51 ? "convencer" : i === 52 ? "alguém" : i === 53 ? "em" : i === 54 ? "noventa" : i === 55 ? "segundos" : `p${i}`)).map((texto, indice) => ({ indice, texto, ini_ms: indice * 400, fim_ms: indice * 400 + 300 }));
    expect(regrasDoGancho("Vamos convencer alguém em noventa segundos", longa)).toContain("não abre a fala");
  });
  it("gancho que falha é trocado pelo primeiro trecho da abertura que passa (todos ditos)", () => {
    const r = ganchoSeguro("Quando tá frio, o protocolo não vende nada", palavras);
    expect(r.trocado).toBe(true);
    expect(r.motivos.length).toBeGreaterThan(0);
    expect(regrasDoGancho(r.texto, palavras)).toEqual([]);
    expect(candidatosDaAbertura(palavras)[0]).toMatch(/^Quando/);
  });
  it("gancho que passa fica como está", () => {
    expect(ganchoSeguro("Quando tá frio, o cuidado com a pele não pode esperar", palavras)).toMatchObject({ trocado: false, motivos: [] });
  });
});
