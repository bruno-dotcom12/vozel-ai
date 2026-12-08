// Rodada 19, Onda 5 (Forja, item A1 com a Vitral): o teto de 24 palavras por tweet no fio (carrossel de prints). A arte mede o fio inteiro e a letra
// depende do maior tweet; o motor garante o teto. Só com NOTAS_R19=1: sem a chave o tweet vai até 25, como sempre foi (o gabarito
// tests/golden-r19-alternancia.json guarda o pedido e o portão do fio de antes).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { blocoDoFio } from "@/lib/motor/paralelo";
import { MAX_PALAVRAS_TWEET_DO_FIO } from "@/lib/motor/regua";
import { portao } from "@/lib/qualidade/portao";

const chave = process.env.NOTAS_R19;
beforeEach(() => {
  delete process.env.NOTAS_R19;
});
afterEach(() => {
  if (chave === undefined) delete process.env.NOTAS_R19;
  else process.env.NOTAS_R19 = chave;
});

const lg = (t: string) => ({ instagram: t, linkedin: t, x: t, facebook: t });
/** Um tweet de exatamente n palavras, uma frase só. */
const tweetDe = (n: number) => `${Array.from({ length: n - 1 }, (_, i) => ["conferi", "a", "planilha", "do", "mês", "com", "o", "extrato", "do", "banco"][i % 10]).join(" ")} hoje.`;
const fio = (n: number, tweets = 1) =>
  ({
    id: "f1", rede_principal: "instagram", formato: "print-tweet", template: "print-x", fio: true, gancho: "Sexta à noite eu ainda conferia o extrato", hashtags: [], legendas: lg("Legenda."),
    slides: [{ titulo: "", texto: "Sexta à noite eu ainda conferia o extrato" }, ...Array.from({ length: tweets }, () => ({ titulo: "", texto: tweetDe(n) })), { titulo: "", texto: "Me chama no direct que eu mostro." }],
  }) as unknown as PostGerado;
const longas = (p: PostGerado) => portao(p, {}).filter((r) => r.codigo === "lamina-longa");
/** O índice das lâminas que o achado aponta (o portão o põe no objeto; o tipo exportado não o declara). */
const laminasDe = (r: unknown) => (r as { laminas?: number[] }).laminas;

describe("o teto do tweet no fio", () => {
  it("o teto é 24 palavras (a mesma conta que a arte usa para medir o fio)", () => {
    expect(MAX_PALAVRAS_TWEET_DO_FIO).toBe(24);
  });
  it("sem a chave o tweet vai até 25 palavras, como sempre foi", () => {
    expect(longas(fio(24))).toEqual([]);
    expect(longas(fio(25))).toEqual([]);
    expect(longas(fio(26))).toHaveLength(1);
  });
  it("com a chave o tweet de 25 palavras já é longo, e o de 24 passa", () => {
    process.env.NOTAS_R19 = "1";
    expect(longas(fio(24))).toEqual([]);
    const r = longas(fio(25));
    expect(r).toHaveLength(1);
    expect(r[0].corrigir).toMatch(/até 24 palavras de corpo/);
    expect(laminasDe(r[0])).toEqual([1]);
  });
  it("cada tweet longo é um achado com o índice dele (a cirurgia conserta lâmina a lâmina)", () => {
    process.env.NOTAS_R19 = "1";
    expect(longas(fio(25, 2)).map(laminasDe)).toEqual([[1], [2]]);
  });
  it("o carrossel comum não muda com a chave: o teto de lâmina dele é outro", () => {
    const carrossel = (n: number) =>
      ({ id: "c1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Por que eu tinha vergonha de cobrar?", hashtags: [], legendas: lg("Legenda."),
        slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: tweetDe(n) }, { titulo: "Salve", texto: "Salve para conferir antes do vencimento." }] }) as unknown as PostGerado;
    const antes = longas(carrossel(20)).map((r) => [r.codigo, laminasDe(r)]);
    expect(antes).toHaveLength(1);
    process.env.NOTAS_R19 = "1";
    expect(longas(carrossel(20)).map((r) => [r.codigo, laminasDe(r)])).toEqual(antes.map(([c, l]) => [c, l ?? [1]]));
  });
});

describe("o pedido do fio ao escritor", () => {
  it("sem a chave diz '~25 palavras'; com a chave diz o teto de 24 por tweet", () => {
    for (const trilho of ["founder", "empresa"] as const) {
      expect(blocoDoFio(trilho)).toContain("(~25 palavras)");
      expect(blocoDoFio(trilho)).not.toContain("no máximo 24 palavras por tweet");
    }
    process.env.NOTAS_R19 = "1";
    for (const trilho of ["founder", "empresa"] as const) {
      const b = blocoDoFio(trilho);
      expect(b).toContain(`no máximo ${MAX_PALAVRAS_TWEET_DO_FIO} palavras por tweet`);
      expect(b).not.toContain("(~25 palavras)");
    }
  });
});
