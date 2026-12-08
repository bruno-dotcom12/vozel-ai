import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { arquivoNotasSchema } from "@/lib/regras-motor/contrato";
import { converterNotasR16, type ArquivoAntigo } from "@/lib/regras-motor/notas-da-r16";

const lerFixture = (f: string) => JSON.parse(readFileSync(path.join(__dirname, "__fixtures__/r17-notas-r16", f), "utf8")) as ArquivoAntigo;
const v2 = lerFixture("avaliacoes-amostra-r16-v2.json");
const texto = lerFixture("avaliacoes-texto-r16.json");

describe("as 16 notas da R16 no formato notas-pagina-v1 (insumo do teste real e do replay)", () => {
  const arquivo = converterNotasR16([v2, texto], { amostra: "data/qualidade/r16/amostra" });

  it("passa no schema do arquivo de notas, com as 16 notas e ids que não se repetem", () => {
    const lido = arquivoNotasSchema.parse(arquivo);
    expect(lido.notas).toHaveLength(16);
    expect(new Set(lido.notas.map((n) => n.id)).size).toBe(16);
    expect(lido.amostra).toBe("data/qualidade/r16/amostra");
    expect(lido.versao).toBe("notas-pagina-v1");
  });

  it("o post de cada nota é o id da amostra, a frase é a do Bruno inteira e o nicho e o formato vêm junto", () => {
    const pets = arquivo.notas.find((n) => n.post_id === "r16-0f72c3c041")!;
    expect(pets).toMatchObject({ nicho: "pets", formato: "carrossel", vaga: 1 });
    expect(pets.frase).toBe(v2.avaliacoes[0].frase);
    const roteiro = arquivo.notas.filter((n) => n.formato === "roteiro");
    expect(roteiro.length).toBe(2);
  });

  it("as da leitura de texto usam o balde que o Maestro inferiu; as da v2 usam o balde lido pela Forja", () => {
    const doTexto = arquivo.notas.find((n) => n.post_id === "r16-b38c20a9c5")!;
    expect(doTexto.balde).toBe("postaria");
    const referencia = arquivo.notas.find((n) => n.post_id === "r16-959d833882")!;
    expect(referencia).toMatchObject({ balde: "postaria", referencia_design: true });
    expect(arquivo.notas.every((n) => ["postaria", "editaria", "jogaria"].includes(n.balde))).toBe(true);
  });

  it("diz no arquivo que os baldes da v2 foram inferidos, porque o Bruno não marcou", () => {
    expect(arquivo.geral).toMatch(/inferid/i);
    expect(arquivo.geral).toMatch(/não marcou/i);
  });

  it("uma avaliação da v2 de uma vaga que a tabela não conhece vira erro claro, nunca balde inventado", () => {
    const estranha: ArquivoAntigo = { avaliacoes: [{ id: "r16-xx", vaga: 99, nicho: "pets", formato: "carrossel", frase: "gostei" }] };
    expect(() => converterNotasR16([estranha], { amostra: "a" })).toThrow(/balde/i);
  });
});
