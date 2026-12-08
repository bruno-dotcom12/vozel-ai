// Rodada 15C, Fase 3 (Maestro, depois da amostra): a cena de cada lâmina sai sem rosto quando a conta não pediu
// "pessoas" (nem o founder), e sem tela ou papel legível; bastidor de founder é imagem única ou carrossel curto; a
// chamada genérica é barrada na legenda inteira e no roteiro.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { cenaSemRosto, cenaServe } from "@/lib/motor/cena-sem-rosto";
import { temGenteDeFrente } from "@/lib/imagem/dna";
import { corpoEmClose } from "@/lib/imagem/direcao";
import { portao } from "@/lib/qualidade/portao";
import { portaoRoteiro } from "@/lib/qualidade/portao-roteiro";

const post = (x: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Fechar a porta",
  slides: [
    { titulo: "Fechar a porta", texto: "", cena: "Candid phone photo: a woman in her fifties standing in front of a weight machine in a crowded gym, hands on her hips, unsure how to start. Light: cold ceiling fluorescent lights. Camera: chest height." },
    { titulo: "O sofá", texto: "A espuma no tapete.", cena: "Candid phone photo: a torn sofa cushion with stuffing on the rug, no one in the frame. Light: warm afternoon light. Camera: from above." },
  ],
  legendas: { instagram: "Fechar a porta.\n\nManda para quem divide o cachorro com você." } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", ...x,
} as PostGerado);

describe("cena sem rosto (a ferramenta; a regra do motor agora é gente anônima, tests/r15c-pessoas.test.ts)", () => {
  it("cenaSemRosto: gente de frente vira gente de costas, sem expressão; a cena sem gente fica igual", () => {
    const c = cenaSemRosto("Candid phone photo: a small shop owner in his fifties, looking at his phone with a hesitant face, at the counter of a repair shop in Recife. Light: cold fluorescent lamp. Camera: chest height.");
    expect(temGenteDeFrente(c)).toBe(false);
    expect(corpoEmClose(c)).toEqual([]);
    expect(c).not.toMatch(/hesitant/);
    expect(c).toMatch(/repair shop in Recife/);
    const sem = "Candid phone photo: a torn sofa cushion with stuffing on the rug, no one in the frame. Light: warm afternoon light. Camera: from above.";
    expect(cenaSemRosto(sem)).toBe(sem);
  });

  it("cenaServe: sem texto legível sempre; sem rosto só quando pedido", () => {
    expect(cenaServe(post().slides[1].cena!)).toBe(true);
    expect(cenaServe("Candid phone photo: hands scrolling a bank statement on a phone, a greasy rag on the counter, in a repair shop. Light: fluorescent. Camera: over the shoulder.")).toBe(false);
    expect(cenaServe(post().slides[0].cena!)).toBe(true);
    expect(cenaServe(post().slides[0].cena!, { semRosto: true })).toBe(false);
  });
});

describe("bastidor é imagem única ou carrossel curto", () => {
  it("bastidor com mais de 5 lâminas reprova; com 1 passa", () => {
    const longas = Array.from({ length: 7 }, (_, i) => ({ titulo: `Lâmina ${i + 1}`, texto: "O relatório chegou." }));
    expect(portao(post({ formato: "bastidor-founder", template: "bastidor", slides: longas })).map((r) => r.codigo)).toContain("bastidor-longo");
    expect(portao(post({ formato: "bastidor-founder", template: "bastidor", slides: [longas[0]] })).map((r) => r.codigo)).not.toContain("bastidor-longo");
  });
});

describe("chamada genérica na legenda inteira e no roteiro", () => {
  it("'comenta aqui' no meio da legenda do post reprova", () => {
    const p = post({ legendas: { instagram: "Fechar a porta.\n\nSe isso acontece com você, comenta aqui.\n\nManda para quem divide o cachorro com você." } as PostGerado["legendas"] });
    expect(portao(p).map((r) => r.codigo)).toContain("chamada-generica");
  });

  it("'comenta aqui' na legenda, na chamada final ou na última fala do roteiro reprova", () => {
    const r = {
      titulo: "Fechamento", rede: "instagram", duracao_seg: 40, gancho: "Faltavam R$ 312 no caixa.", gancho_tela: "R$ 312",
      cenas: [{ fala: "Passei dois dias procurando.", texto_tela: "Dois dias" }, { fala: "Era taxa de antecipação.", texto_tela: "Taxa" }],
      chamada_final: "Me chama no direct.", legenda: "Dois dias atrás de R$ 312.\n\nSe o seu fechamento vira madrugada, comenta aqui e me chama no direct.",
      objetivo: "gerar_clientes", origem_tema: "site",
    } as unknown as RoteiroVideo;
    expect(portaoRoteiro(r).map((x) => x.codigo)).toContain("chamada-generica");
    expect(portaoRoteiro({ ...r, legenda: "Dois dias atrás de R$ 312.\n\nMe chama no direct e conta como fecha o seu mês." }).map((x) => x.codigo)).not.toContain("chamada-generica");
  });
});

describe("conserto em código: a oração de chamada genérica sai quando a frase já tem outra chamada", () => {
  it("tira 'comenta aqui' ao lado de outra chamada; sozinha, a chamada genérica fica (o portão pede a reescrita)", async () => {
    const { semChamadaGenericaDupla, roteiroSemChamadaGenericaDupla } = await import("@/lib/qualidade/portao-consertos");
    expect(semChamadaGenericaDupla("Se o seu fechamento ainda vira madrugada, comenta aqui e me chama no direct.")).toBe("Se o seu fechamento ainda vira madrugada, me chama no direct.");
    expect(semChamadaGenericaDupla("Me chama no direct e comenta aqui.")).toBe("Me chama no direct.");
    expect(semChamadaGenericaDupla("Comenta aqui embaixo e manda para o seu sócio.")).toBe("Manda para o seu sócio.");
    expect(semChamadaGenericaDupla("Comenta aqui.")).toBe("Comenta aqui.");
    const r = { cenas: [{ fala: "Me chama no direct e comenta aqui." }], chamada_final: "Comenta aqui e me chama no direct.", legenda: "Dois dias.\n\nSe vira madrugada, comenta aqui e me chama no direct." } as unknown as RoteiroVideo;
    const o = roteiroSemChamadaGenericaDupla(r);
    expect(o.legenda).toBe("Dois dias.\n\nSe vira madrugada, me chama no direct.");
    expect(o.chamada_final).toBe("Me chama no direct.");
    expect(o.cenas[0].fala).toBe("Me chama no direct.");
    expect(portaoRoteiro(o).map((x) => x.codigo)).not.toContain("chamada-generica");
  });
});

describe("a oração genérica com complemento também sai", () => {
  it("'Comenta aqui quantos dias... e me chama no direct' vira 'Me chama no direct'", async () => {
    const { semChamadaGenericaDupla } = await import("@/lib/qualidade/portao-consertos");
    expect(semChamadaGenericaDupla("Comenta aqui quantos dias o fechamento do seu mês leva hoje e me chama no direct para a gente conversar.")).toBe("Me chama no direct para a gente conversar.");
  });
});

describe("calculadora e teclado numérico trazem números legíveis (Vitral, conferência da arte)", () => {
  it("cena com calculadora não serve", () => {
    expect(cenaServe("Candid phone photo: hands resting next to a calculator on a wooden counter in a small shop. Light: window light. Camera: from above.")).toBe(false);
  });
});
