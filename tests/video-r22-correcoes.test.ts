// Rodada 22: correções que as bancas pediram. (1) cartão nunca abre o vídeo nem fica em tela cheia vazia; (2) vídeo de banco só quando casa com o tema; (3) mais escolhas
// espalhadas (segunda chamada nos buracos); (4) a pessoa volta logo depois de cada tela cheia e nunca fica mais de ~3 s fora no começo.
import { describe, expect, it } from "vitest";
import { LIMIAR_CASA_BANCO, lerEscolhasDoModelo, planejarInsercoes, promptDoPlano, type EscolhaDoModelo, type ItemDaBiblioteca } from "@/lib/video/broll/plano";
import type { PalavraFinal } from "@/lib/video/legenda";

const palavras: PalavraFinal[] = Array.from({ length: 260 }, (_, i) => ({ indice: i, texto: `p${i}`, ini_ms: 500 + i * 500, fim_ms: 500 + i * 500 + 400 }));
const ia = (palavra_indice: number, extra: Partial<EscolhaDoModelo> = {}): EscolhaDoModelo => ({ palavra_indice, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "ia", pedido: "a coffee mug on a table" }, ...extra });
const base = { estilo: "mesclado" as const, duracaoFinalMs: 120_000, fimGanchoMs: 3000, biblioteca: new Set<string>() };

describe("2. vídeo de banco só quando casa com o tema", () => {
  const banco = new Set(["banco:a"]);
  const op = { ...base, biblioteca: new Set(["banco:a", "f1"]), bancoIds: banco };
  const doBanco = (casa: number | undefined, alt?: string): EscolhaDoModelo => ({ ...ia(30), fonte: { tipo: "biblioteca", midia_id: "banco:a" }, eh_video: true, ...(casa !== undefined ? { casa } : {}), ...(alt ? { alternativa_ia: alt } : {}) });
  it("o limiar é 6 de 10 ('se assemelha', regra do Bruno de 11/10)", () => {
    expect(LIMIAR_CASA_BANCO).toBe(6);
  });
  it("casa bem: entra o vídeo de banco", () => {
    expect(planejarInsercoes([doBanco(9)], palavras, op).insercoes[0].fonte).toEqual({ tipo: "biblioteca", midia_id: "banco:a" });
  });
  it("não casa: cai na cena gerada sem rosto (alternativa); sem alternativa, fica a pessoa (a escolha sai)", () => {
    const r = planejarInsercoes([doBanco(4, "an empty shop shelf")], palavras, op);
    expect(r.insercoes[0].fonte).toEqual({ tipo: "ia", pedido: "an empty shop shelf" });
    const r2 = planejarInsercoes([doBanco(4)], palavras, op);
    expect(r2.insercoes).toHaveLength(0);
    expect(r2.descartadas[0].motivo).toBe("banco_fraco");
    expect(planejarInsercoes([doBanco(undefined)], palavras, op).insercoes).toHaveLength(0); // sem nota, não confia
  });
  it("a alternativa também passa pela regra de rosto", () => {
    const r = planejarInsercoes([doBanco(3, "a smiling woman looking at the camera")], palavras, op);
    expect(r.insercoes).toHaveLength(0);
  });
  it("foto ou vídeo do founder não depende da nota", () => {
    const f: EscolhaDoModelo = { ...ia(30), fonte: { tipo: "biblioteca", midia_id: "f1" } };
    expect(planejarInsercoes([f], palavras, op).insercoes).toHaveLength(1);
  });
  it("o modelo devolve a nota e a alternativa, e o pedido manda dar nota e oferecer alternativa", () => {
    const lidas = lerEscolhasDoModelo(JSON.stringify({ insercoes: [{ palavra_indice: 3, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "biblioteca", midia_id: "banco:a" }, casa: 8, alternativa_ia: "a coffee mug" }] }));
    expect(lidas[0]).toMatchObject({ casa: 8, alternativa_ia: "a coffee mug" });
    const itens: ItemDaBiblioteca[] = [{ id: "banco:a", tipo: "video", descricao: "vitrine de loja", duracao_ms: 6000, origem: "banco" }];
    const p = promptDoPlano({ palavras, estilo: "mesclado", duracaoFinalMs: 60_000, fimGanchoMs: 3000, biblioteca: itens });
    expect(p).toMatch(/"casa"/);
    expect(p).toMatch(/alternativa_ia/);
    expect(p).toMatch(/nota de 0 a 10/);
  });
});

