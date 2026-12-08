import { describe, expect, it } from "vitest";
import { itensDoArquivo, BASE_ARQUIVO } from "@/lib/virais";
import { viralItemSchema } from "@/lib/virais/schema";
import { construirCatalogo, padroesDoNicho } from "@/lib/virais/catalogo";
import { IDS_NICHO, NICHOS } from "@/lib/types";

/** Os 8 nichos com base curada; os da Rodada 7 começam sem base (os padrões vêm do radar). */
const COM_BASE = IDS_NICHO.filter((n) => !NICHOS.find((x) => x.id === n)?.grupo);

describe("base de virais", () => {
  const itens = itensDoArquivo();
  it("tem de 10 a 70 itens por nicho com base curada; os da Rodada 7 começam vazios", () => {
    for (const [nicho, lista] of Object.entries(BASE_ARQUIVO)) {
      if (!(COM_BASE as string[]).includes(nicho)) {
        expect(lista, nicho).toEqual([]);
        continue;
      }
      expect(lista.length, nicho).toBeGreaterThanOrEqual(10);
      expect(lista.length, nicho).toBeLessThanOrEqual(70);
    }
  });
  it("todos os itens passam no esquema e nas regras de curadoria", () => {
    for (const it of itens) {
      const r = viralItemSchema.safeParse(it);
      expect(r.success, `${it.id}: ${r.success ? "" : JSON.stringify(r.error.issues)}`).toBe(true);
    }
  });
  it("não tem travessão em nenhum texto", () => {
    expect(JSON.stringify(itens).includes("—")).toBe(false);
  });
  it("métrica preenchida sempre vem com fonte e observação", () => {
    for (const it of itens) {
      const m = it.metricas;
      if ([m.curtidas, m.comentarios, m.compartilhamentos, m.visualizacoes].some((v) => v !== null)) {
        expect(it.link_fonte, it.id).toBeTruthy();
        expect(m.observacao.length, it.id).toBeGreaterThan(10);
      }
    }
  });
  it("gera catálogo e seleciona padrões por nicho", () => {
    const cat = construirCatalogo(itens);
    expect(cat.length).toBeGreaterThan(10);
    const fin = padroesDoNicho(cat, "fintech", 10);
    expect(fin.length).toBe(10);
    expect(fin[0].nichos).toContain("fintech");
  });
});

describe("biblioteca de 8 nichos", () => {
  it("cada nicho com base curada tem pelo menos 40 itens e metade verificada", () => {
    for (const id of COM_BASE) {
      const itens = BASE_ARQUIVO[id];
      expect(itens.length, id).toBeGreaterThanOrEqual(40);
      expect(itens.filter((i) => i.status === "verificado").length, id).toBeGreaterThanOrEqual(Math.floor(itens.length / 2));
      expect(itens.every((i) => i.nicho === id), id).toBe(true);
    }
  });
});
