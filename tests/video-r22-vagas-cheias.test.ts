// Rodada 22, banca 14: as vagas de cobertura viram frase-chave da fala em tela cheia (nada inventado).
import { describe, expect, it } from "vitest";
import { elementosDasVagas, fraseDaVaga } from "@/lib/video/vagas-cheias";
import { validarElemento } from "@/lib/video/broll/elementos";
import type { PalavraFinal } from "@/lib/video/legenda";

const ps = "eu trabalhei para uma empresa do Canadá sem sair do Brasil com 3 entrevistas em inglês".split(" ").map((t, i) => ({ indice: i, texto: t, ini_ms: 4000 + i * 400, fim_ms: 4000 + i * 400 + 360 }) as PalavraFinal);
describe("frase de uma vaga", () => {
  const vaga = { ini_ms: 4000, fim_ms: 6760, duracao_ms: 2760 };
  it("copia da fala, sem ligação nas pontas, em caixa alta e curta", () => {
    const f = fraseDaVaga(vaga, ps)!;
    expect(f).toBe(f.toUpperCase());
    expect(f.length).toBeLessThanOrEqual(34);
    const fala = ps.map((p) => p.texto.toUpperCase()).join(" ");
    expect(fala).toContain(f);
    expect(f.split(" ")[0]).not.toBe("EU");
  });
  it("prefere o número e o destaque", () => {
    const v = { ini_ms: 4000 + 10 * 400, fim_ms: 4000 + 14 * 400 + 360, duracao_ms: 2360 };
    expect(fraseDaVaga(v, ps)!).toContain("3");
  });
  it("vaga só de ligação: sem frase; o elemento resultante é válido", () => {
    expect(fraseDaVaga({ ini_ms: 4800, fim_ms: 5560, duracao_ms: 760 }, ps)).toBeNull();
    const e = elementosDasVagas([vaga], ps);
    expect(e).toHaveLength(1);
    expect(validarElemento(e[0].elemento)).not.toBeNull();
    expect(e[0].rect).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
  });
});

describe("auditoria 14: a vaga vira cartão de frase curta (nunca tela cheia de cor)", () => {
  it("o pedido é uma entidade de 1 a 2 palavras e até 17 caracteres, copiada da fala; que cabe 648x300 com letra mínima", async () => {
    const { pedidoDeCartaoDaVaga, FRASE_DO_CARTAO } = await import("@/lib/video/vagas-cheias");
    const { conferirFormatacao } = await import("@/lib/video/broll/formatacao");
    const vaga = { ini_ms: 4000, fim_ms: 7000, duracao_ms: 3000 };
    const p = pedidoDeCartaoDaVaga(vaga, ps)!;
    expect(p.modelo).toBe("entidade");
    expect(p.texto.length).toBeLessThanOrEqual(FRASE_DO_CARTAO.maxCaracteres);
    expect(p.texto.split(" ").length).toBeLessThanOrEqual(FRASE_DO_CARTAO.maxPalavras);
    expect(ps.map((x) => x.texto.toUpperCase()).join(" ")).toContain(p.texto);
    expect(conferirFormatacao({ modelo: "entidade", texto: p.texto } as never, { x: 216, y: 1100, w: 648, h: 300 }, "vidro", { cor: "#ff4a1c", fonte: "Montserrat" }, { minimos: true }).ok).toBe(true);
  });
});
