import { afterEach, describe, expect, it, vi } from "vitest";
import { REGRAS_TEXTO_ROTINA_R20 } from "@/lib/motor/texto-rotina-r20";
import { montarPromptMotor, sistemaMotor, SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { sistemaBaseDoEstrategista, sistemaDoEstrategista, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { sistemaDaReescritaCiclo, SISTEMA_REESCRITA_CICLO } from "@/lib/motor/ciclo";
import { sistemaDaCirurgia, SISTEMA_CIRURGIA } from "@/lib/motor/cirurgia";
import type { ContextoMotor } from "@/lib/motor/contexto";

afterEach(() => vi.unstubAllEnvs());
const entrada = (): EntradaEstrategista => ({ ctx: {} as ContextoMotor, pauta: [], candidatos: [], servem: [], concorrentes: [], regras: [] });

describe("feedback 10/10: OFF mantém os sistemas originais", () => {
 it.each([undefined, "0", "true", "on"])("somente DECISOES_BRUNO_R20=1 habilita: %s", flag => {
  vi.stubEnv("DECISOES_BRUNO_R20", flag);
  vi.stubEnv("NOTAS_R19", "0");
  // A antiga proposta de chave separada não pode habilitar o comportamento.
  vi.stubEnv("TEXTO_ROTINA_R20", "1");
  expect(sistemaMotor()).toBe(SISTEMA_MOTOR);
  expect(sistemaBaseDoEstrategista(false)).toBe(SISTEMA_ESTRATEGISTA);
  expect(sistemaDoEstrategista(entrada())).toBe(SISTEMA_ESTRATEGISTA);
  expect(sistemaDaReescritaCiclo()).toBe(SISTEMA_REESCRITA_CICLO);
  expect(sistemaDaCirurgia()).toBe(SISTEMA_CIRURGIA);
  expect(montarPromptMotor({} as ContextoMotor)).toBe("CONTEXTO:\n{}");
 });
});

describe("feedback 10/10: regras compartilhadas chegam aos consumidores runtime", () => {
 it.each([
  ["escritor", sistemaMotor],
  ["pedido do escritor", () => montarPromptMotor({} as ContextoMotor)],
  ["estrategista", () => sistemaDoEstrategista(entrada())],
  ["conserto do ciclo", sistemaDaReescritaCiclo],
  ["cirurgia", sistemaDaCirurgia],
 ] as const)("%s recebe clareza e fidelidade juntas", (_nome, sistema) => {
  vi.stubEnv("DECISOES_BRUNO_R20", "1");
  expect(sistema()).toContain(REGRAS_TEXTO_ROTINA_R20);
 });
 it("o texto dos dados continua intacto no pedido; não substitui sinônimos no rascunho", () => {
  vi.stubEnv("DECISOES_BRUNO_R20", "1");
  const ctx = { contexto_confirmado: { descricao: "O cliente conta com as palavras dele." } } as unknown as ContextoMotor;
  const antes = JSON.stringify(ctx);
  expect(montarPromptMotor(ctx)).toContain(`CONTEXTO:\n${antes}`);
  expect(JSON.stringify(ctx)).toBe(antes);
 });
 it("não injeta marca, nicho ou exemplos da banca no prompt genérico", () => {
  expect(REGRAS_TEXTO_ROTINA_R20).not.toMatch(/recallo|mocot[oó]|tecer|pedir (?:uma )?água|mcdonald|aluno|escola|restaurante|painel/i);
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("mecanismo da referência viral");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("contexto confirmado");
 });
 it("não permite tornar um exemplo inventado em caso real nem inventar uma prova viral", () => {
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("não autorizam ficção apresentada como fato real");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("Preserve a natureza da fonte");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("fatos reais do contexto");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("não invente desempenho");
 });
 it("clareza exige sujeito/ação e leitura literal, sem apoio na capa e sem repetição", () => {
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("Nomeie o sujeito e a ação");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("Teste a leitura literal");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("sem repetir a mesma frase");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("deixe o apoio vazio");
  expect(REGRAS_TEXTO_ROTINA_R20).toContain("os campos técnicos do JSON continuam com seus nomes");
 });
});
