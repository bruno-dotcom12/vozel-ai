// Rodada 22, Onda 2: o gancho nos 3 primeiros segundos é trecho inteiro e literal da fala, e (quando o motor pede) nunca fica vazio.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { trechoSeSustenta } from "@/lib/video/gancho";
import { aplicarGanchoPelaIa, fidelidadeDoGancho, trechoLiteral, type GanchoDoNicho } from "@/lib/video/gancho-ia";
import { palavrasFinais } from "@/lib/video/legenda";
import { fixtureReal } from "./helpers-r22";

const GANCHOS: GanchoDoNicho[] = [
  { usuario: "x", multiplo: 3, visualizacoes: null, permalink: null, tipo_gancho: "erro-comum", fala: "O erro que toda clínica comete", texto: null, modelo: true },
];
const llmNenhum = (): LLM => ({ nome: "claude:claude-haiku-4-5", gerar: async () => JSON.stringify({ nenhum: true, motivo: "nada se sustenta" }) });
const cliente = () => {
  throw new Error("sem banco: só SELECT e aqui nem isso");
};

describe("o que o fallback aceita (G3): frase inteira, literal, que se sustenta", () => {
  it("o fallback nunca devolve trecho que termina em palavra de ligação, artigo ou preposição", async () => {
    const { transcricao, edicao } = fixtureReal("bruno-img2613");
    const r = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "consultoria", temRoteiro: false, cliente, llm: llmNenhum(), ganchos: GANCHOS, semVazio: true });
    expect(r.edicao.gancho_tela.texto).not.toMatch(/\b(como|de|do|da|que|e|o|a|um|uma|porque|mas|em|no|na)[.,!?]*$/i);
  });
});

describe("gancho nunca vazio (semVazio, ligado pela banca)", () => {
  const { transcricao, edicao } = fixtureReal("ia-dev-gabcodes-18115345174800580");
  const fala = palavrasFinais(edicao, transcricao).map((p) => p.texto).join(" ");
  it("sem semVazio nada muda: a IA diz que nenhum serve e o gancho fica vazio para o founder escrever", async () => {
    const r = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "ia-dev", temRoteiro: false, cliente, llm: llmNenhum(), ganchos: GANCHOS });
    expect(r.gancho?.fonte).toBe("pedir");
    expect(r.edicao.gancho_tela.texto).toBe("");
  });
  it("com semVazio: o melhor trecho literal da fala inteira, até 42 caracteres, inteiro e que se sustenta", async () => {
    const r = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "ia-dev", temRoteiro: false, cliente, llm: llmNenhum(), ganchos: GANCHOS, semVazio: true });
    const texto = r.edicao.gancho_tela.texto;
    expect(r.gancho?.fonte).toBe("melhor_trecho");
    expect(texto.length).toBeGreaterThan(0);
    expect(trechoLiteral(texto, fala)).toBe(true);
    expect(fidelidadeDoGancho(texto, fala).ok).toBe(true);
    expect(trechoSeSustenta(texto).ok).toBe(true);
    expect(r.edicao.capa.texto).toBe(texto);
  });
  it("sem fala não inventa: continua vazio", async () => {
    const vazia = { ...transcricao, palavras: [] };
    const r = await aplicarGanchoPelaIa(edicao, vazia, { nicho: "ia-dev", temRoteiro: false, cliente, llm: llmNenhum(), ganchos: GANCHOS, semVazio: true });
    expect(r.edicao.gancho_tela.texto).toBe("");
  });
});

describe("gancho nunca vazio: os dois casos que a banca deixou vazios (fala sem pontuação e apresentação)", () => {
  for (const slug of ["bruno-8b50", "bruno-9579"]) {
    it(`${slug}: sai um trecho literal, curto, que não termina em palavra solta e não é saudação`, async () => {
      const { transcricao, edicao } = fixtureReal(slug);
      const fala = palavrasFinais(edicao, transcricao).map((p) => p.texto).join(" ");
      const r = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "consultoria", temRoteiro: false, cliente, llm: llmNenhum(), ganchos: GANCHOS, semVazio: true });
      const texto = r.edicao.gancho_tela.texto;
      expect(texto.length).toBeGreaterThan(0);
      expect(texto.length).toBeLessThanOrEqual(42);
      expect(trechoLiteral(texto, fala)).toBe(true);
      expect(texto).not.toMatch(/\b(boa noite|bom dia|galera|me chamo)\b/i);
      expect(texto).not.toMatch(/\b(como|de|do|da|que|e|o|a|um|uma|porque|mas|em|no|na|pra|pro)[.,!?]*$/i);
      expect(r.gancho?.fonte).toBe("melhor_trecho");
    });
  }
  it("a ordem de preferência: um trecho que fecha frase vence o que só termina numa pausa", async () => {
    const { transcricao, edicao } = fixtureReal("ia-dev-gabcodes-18115345174800580");
    const r = await aplicarGanchoPelaIa(edicao, transcricao, { nicho: "ia-dev", temRoteiro: false, cliente, llm: llmNenhum(), ganchos: GANCHOS, semVazio: true });
    expect(r.edicao.gancho_tela.texto).toBe("Mas como foi que eu consegui?"); // o mesmo de antes: nada mudou onde o primeiro nível já achava
  });
});
