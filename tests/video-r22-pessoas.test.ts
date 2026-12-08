// Rodada 22, banca 11: foto de pessoa pública só com frase neutra/benéfica e identidade por metadado (Wikidata P18 + licença no Commons), nunca por reconhecimento facial; senão nome + selo.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { resolverPessoa, type DependenciasDePessoa } from "@/lib/video/broll/pessoas";
import { elementoDeTela, validarElemento } from "@/lib/video/broll/elementos";

const JPG = Buffer.alloc(3000, 9);
const llm = (classe: string): LLM => ({ nome: "falso", gerar: async () => JSON.stringify({ classe, motivo: "x" }) });
const rotas = (r: Record<string, unknown | Buffer>, tipo = "application/json"): DependenciasDePessoa["buscar"] => async (url) => {
  const k = Object.keys(r).find((x) => url.includes(x));
  if (!k) return { status: 404, contentType: "text/plain", bytes: Buffer.from("") };
  const v = r[k];
  return { status: 200, contentType: Buffer.isBuffer(v) ? "image/jpeg" : tipo, bytes: Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v)) };
};
const humano = (arquivo?: string) => ({ claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q5" } } } }], ...(arquivo ? { P18: [{ mainsnak: { datavalue: { value: arquivo } } }] } : {}) } });
const busca = (...ids: string[]) => ({ search: ids.map((id) => ({ id, label: "Fulana de Tal" })) });
const licenca = (nome: string) => ({ query: { pages: { 1: { imageinfo: [{ descriptionurl: "https://commons.wikimedia.org/wiki/File:F.jpg", extmetadata: { LicenseShortName: { value: nome }, Artist: { value: "<a>Fotógrafo</a>" } } }] } } } });

describe("foto de pessoa pública", () => {
  it("todas as condições ok: foto, com a fonte e a licença registradas", async () => {
    const d: DependenciasDePessoa = { llm: llm("neutra"), buscar: rotas({ wbsearchentities: busca("Q1"), "entity=Q1": humano("Fulana.jpg"), "query&titles": licenca("CC0 1.0"), "Special:FilePath": JPG }) };
    const v = await resolverPessoa("Fulana de Tal", "a Fulana de Tal apresentou o programa", d);
    expect(v).toMatchObject({ veredito: "foto", ehPessoa: true, classe: "neutra", wikidata: "Q1", arquivo: "Fulana.jpg", licenca: "CC0 1.0", autor: "Fotógrafo" });
    expect(v.foto?.dataUri).toMatch(/^data:image\/jpeg;base64,/);
  });
  it("frase negativa ou polêmica: nome + selo, sem foto", async () => {
    for (const c of ["negativa", "polemica"]) {
      const v = await resolverPessoa("Fulana de Tal", "a Fulana foi acusada de algo", { llm: llm(c), buscar: rotas({ wbsearchentities: busca("Q1"), "entity=Q1": humano("F.jpg") }) });
      expect(v.veredito).toBe("nome_selo");
      expect(v.motivo).toMatch(/nem benéfica/);
    }
  });
  it("ambígua (duas pessoas com o mesmo nome), sem P18, licença não livre ou sem modelo: nome + selo", async () => {
    const base = { "query&titles": licenca("CC0 1.0"), "Special:FilePath": JPG };
    expect((await resolverPessoa("Fulana de Tal", "x", { llm: llm("neutra"), buscar: rotas({ wbsearchentities: busca("Q1", "Q2"), "entity=Q1": humano("A.jpg"), "entity=Q2": humano("B.jpg"), ...base }) })).motivo).toMatch(/ambígua/);
    expect((await resolverPessoa("Fulana de Tal", "x", { llm: llm("neutra"), buscar: rotas({ wbsearchentities: busca("Q1"), "entity=Q1": humano(), ...base }) })).motivo).toMatch(/P18/);
    expect((await resolverPessoa("Fulana de Tal", "x", { llm: llm("neutra"), buscar: rotas({ wbsearchentities: busca("Q1"), "entity=Q1": humano("A.jpg"), "query&titles": licenca("All rights reserved"), "Special:FilePath": JPG }) })).motivo).toMatch(/exige crédito/);
    expect((await resolverPessoa("Fulana de Tal", "x", { llm: null, buscar: rotas({ wbsearchentities: busca("Q1"), "entity=Q1": humano("A.jpg"), ...base }) })).veredito).toBe("nome_selo");
  });
  it("marca (não é pessoa) não entra como pessoa pública", async () => {
    const v = await resolverPessoa("Globoplay", "x", { llm: llm("neutra"), buscar: rotas({ wbsearchentities: { search: [{ id: "Q9", label: "Globoplay" }] }, "entity=Q9": { claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q4830453" } } } }] } } }) });
    expect(v).toMatchObject({ ehPessoa: false, veredito: "nome_selo" });
  });
  it("o retrato aparece redondo ao lado do nome; só vale com a imagem", () => {
    const logo = "data:image/jpeg;base64,AAAA";
    expect(validarElemento({ modelo: "entidade", texto: "Fulana de Tal", logo, retrato: true })).not.toBeNull();
    expect(validarElemento({ modelo: "entidade", texto: "Fulana de Tal", retrato: true })).toBeNull();
    const html = elementoDeTela(1, { modelo: "entidade", texto: "Fulana de Tal", logo, retrato: true }, { x: 100, y: 300, w: 840, h: 300 }, "vidro", 3, 2).html;
    expect(html).toContain("com-retrato");
    expect(html).toContain("logo retrato");
  });
});
