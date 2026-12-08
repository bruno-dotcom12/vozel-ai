// Rodada 22, G2: o gancho provocante é guiado pelos ganchos dos 3 primeiros segundos dos Reels virais (linha do tempo da Forja).
import { describe, expect, it } from "vitest";
import { ganchosDaLinhaDoTempo } from "@/lib/video/gancho-virais";
import { pedidoGanchoIa, sistemaGanchoIa } from "@/lib/video/gancho-ia";

const linha = (id: string, nicho: string, multiplo: number, g: { fala: string; texto_na_tela: string; tipo: string }) => ({ id, nicho, usuario: "u" + id, permalink: `https://www.instagram.com/reel/${id}/`, multiplo, valido: true, linha: { gancho_0a3: g } });

describe("ganchosDaLinhaDoTempo", () => {
  const todos = [
    linha("1", "advocacia", 10, { fala: "Tem trabalhador que começa assumindo uma função", texto_na_tela: "", tipo: "afirmacao_ousada" }),
    linha("2", "advocacia", 30, { fala: "", texto_na_tela: "De quem é a culpa?", tipo: "pergunta" }),
    linha("3", "pets", 5, { fala: "sem fala", texto_na_tela: "", tipo: "choque" }),
    { ...linha("4", "advocacia", 99, { fala: "x", texto_na_tela: "y", tipo: "pergunta" }), valido: false },
  ];
  it("lê só os válidos do nicho, o de maior múltiplo primeiro, e mapeia o tipo para o catálogo", () => {
    const g = ganchosDaLinhaDoTempo(todos, "advocacia");
    expect(g.map((x) => x.permalink)).toEqual(["https://www.instagram.com/reel/2/", "https://www.instagram.com/reel/1/"]);
    expect(g[0]).toMatchObject({ tipo_gancho: "pergunta", texto: "De quem é a culpa?", fala: null, multiplo: 30 });
    expect(g[1].tipo_gancho).toBe("polemica");
  });
  it("'sem fala' e vazio viram null; sem nada no nicho, completa com os maiores de qualquer nicho", () => {
    const g = ganchosDaLinhaDoTempo(todos, "pets");
    expect(g[0].fala).toBeNull();
    expect(ganchosDaLinhaDoTempo(todos, "nicho-sem-reels").length).toBeGreaterThan(0);
  });
});

describe("o pedido do gancho provocante", () => {
  it("diz o critério em termos gerais: abre uma pergunta ou tensão que só o resto do vídeo responde, em frase inteira", () => {
    const s = sistemaGanchoIa();
    expect(s).toMatch(/só o resto do vídeo responde/);
    expect(s).toMatch(/frase inteira|frase completa/i);
    expect(s).not.toMatch(/Hoje eu abri a clínica/);
  });
  it("os ganchos dos virais entram no pedido como exemplos de FORMA, nunca como fala a copiar", () => {
    const p = pedidoGanchoIa("Eu perdi dinheiro todo mês.", [{ usuario: "x", multiplo: 3, visualizacoes: null, permalink: null, tipo_gancho: "pergunta", fala: null, texto: "De quem é a culpa?", modelo: true }], "advocacia");
    expect(p).toContain("De quem é a culpa?");
    expect(sistemaGanchoIa()).toMatch(/forma|estrutura/i);
  });
});
