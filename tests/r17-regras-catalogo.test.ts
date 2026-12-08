import { describe, expect, it } from "vitest";
import { catalogoDeArquivo, catalogoDoMotor, type ItemDoCatalogo } from "@/lib/regras-motor/catalogo";
import { DESCRICAO_DOS_PORTOES } from "@/lib/regras-motor/catalogo-portoes";
import { CLASSE_DO_CODIGO } from "@/lib/qualidade/portao";
import { PERGUNTAS } from "@/lib/qualidade/avaliador/perguntas";
import type { Etapa } from "@/lib/regras-motor/contrato";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

describe("descrição de cada portão em código", () => {
  const codigos = Object.keys(CLASSE_DO_CODIGO);

  it("todo código de portão tem a sua descrição, e não sobra descrição de código que não existe mais", () => {
    expect(codigos.length).toBeGreaterThan(100);
    expect(codigos.filter((c) => !DESCRICAO_DOS_PORTOES[c])).toEqual([]);
    expect(Object.keys(DESCRICAO_DOS_PORTOES).filter((c) => !(c in CLASSE_DO_CODIGO))).toEqual([]);
  });

  it("cada descrição é uma frase curta, numa linha só, sem travessão", () => {
    for (const [codigo, texto] of Object.entries(DESCRICAO_DOS_PORTOES)) {
      expect(texto.length, codigo).toBeGreaterThanOrEqual(15);
      expect(texto.length, codigo).toBeLessThanOrEqual(160);
      expect(texto, codigo).not.toMatch(/\n|—|–/);
    }
  });
});

describe("o catálogo do que o motor já tem", () => {
  const catalogo = catalogoDoMotor();
  const porId = new Map(catalogo.map((i) => [i.id, i]));

  it("não repete id e cada item é uma linha só, com tamanho de linha", () => {
    expect(porId.size).toBe(catalogo.length);
    for (const i of catalogo) {
      expect(i.texto, i.id).not.toMatch(/\n/);
      expect(i.texto.length, i.id).toBeGreaterThan(10);
      expect(i.texto.length, i.id).toBeLessThanOrEqual(720);
    }
  });

  it("traz a régua, as seções do sistema, o estrategista, as perguntas do avaliador e os portões", () => {
    const tipos = new Set(catalogo.map((i) => i.tipo));
    expect([...tipos].sort()).toEqual(["estrategista", "pergunta", "portao", "regua", "sistema"]);
    expect(porId.get("REGRA_DO_PAPEL")?.tipo).toBe("regua");
    expect(porId.get("REGRA_DA_CHAMADA.salvar")?.tipo).toBe("regua");
    expect(porId.get("titulo-cortado")?.tipo).toBe("portao");
    expect(catalogo.filter((i) => i.tipo === "pergunta")).toHaveLength(PERGUNTAS.length);
    expect(porId.get("H12")?.texto).toContain(PERGUNTAS.find((p) => p.id === "H12")!.texto.slice(0, 40));
    expect(catalogo.filter((i) => i.tipo === "sistema").length).toBeGreaterThanOrEqual(15);
    // a seção do formato de saída (JSON) não é regra: fica de fora
    expect(catalogo.filter((i) => i.tipo === "sistema" && /JSON|saída/i.test(i.id))).toEqual([]);
    expect(catalogo.filter((i) => i.tipo === "estrategista").length).toBeGreaterThanOrEqual(10);
    expect(catalogo.filter((i) => i.tipo === "portao")).toHaveLength(Object.keys(CLASSE_DO_CODIGO).length);
  });

  it("o texto da régua é o da régua, inteiro", () => {
    expect(porId.get("REGRA_DO_PAPEL")!.texto).toContain("narração pelo papel");
    expect(porId.get("REGRA_DA_LAMINA")!.texto).toContain("até 15 palavras");
  });

  it("junta as regras ligadas, com o princípio vigente, e só as ligadas", () => {
    const etapas: Etapa[] = ["escritor"];
    const ligada = novaRegra({ estado: "ligada", principio: "O leitor precisa saber, na primeira lâmina, quem age e o que está em jogo.", alcance: { etapas, formatos: [] }, proposta: propostaExemplo(), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });
    const aprovada = novaRegra({ estado: "aprovada", decidida_em: "2026-10-07T10:00:00.000Z" });
    const com = catalogoDoMotor([ligada, aprovada]);
    const novas = com.filter((i: ItemDoCatalogo) => i.tipo === "regra_ligada");
    expect(novas).toEqual([{ id: ligada.id, tipo: "regra_ligada", texto: ligada.principio }]);
    expect(catalogo.filter((i) => i.tipo === "regra_ligada")).toEqual([]);
  });

  it("é o mesmo a cada chamada", () => {
    expect(catalogoDoMotor()).toEqual(catalogo);
  });
});

describe("catalogoDeArquivo: o catálogo de outro momento do motor (teste do replay, sem as regras da R16)", () => {
  const itens = [
    { id: "REGRA_DA_CHAMADA.direct", tipo: "regua", texto: "Chamada direct: humana, ligada à dor do post" },
    { id: "G2", tipo: "pergunta", texto: "[gancho] O gancho diz a situação?" },
  ];

  it("lê { itens } ou a lista pura, e devolve os itens como o catálogo do motor os tem", () => {
    expect(catalogoDeArquivo({ origem: "c8cac26a", itens })).toEqual(itens);
    expect(catalogoDeArquivo(itens)).toEqual(itens);
  });

  it("recusa item sem id, com tipo desconhecido, com texto de mais de uma linha ou id repetido, dizendo qual", () => {
    expect(() => catalogoDeArquivo({ itens: [{ id: "", tipo: "regua", texto: "x" }] })).toThrow(/catálogo/i);
    expect(() => catalogoDeArquivo({ itens: [{ id: "A", tipo: "outro", texto: "x" }] })).toThrow(/catálogo/i);
    expect(() => catalogoDeArquivo({ itens: [{ id: "A", tipo: "regua", texto: "uma\nduas" }] })).toThrow(/uma linha/i);
    expect(() => catalogoDeArquivo({ itens: [...itens, itens[0]] })).toThrow(/repetido.*REGRA_DA_CHAMADA\.direct/);
    expect(() => catalogoDeArquivo({ itens: [] })).toThrow(/vazio/i);
    expect(() => catalogoDeArquivo("nada")).toThrow(/catálogo/i);
  });
});
