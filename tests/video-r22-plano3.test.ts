// Rodada 22, banca 3 do Bruno: velocidade pelos virais (foto e IA de 0,8 a 1,2 s; vídeo de apoio de 1,2 a 2,0 s; ~10 apoios por minuto) e a ordem das fontes
// (clipe do founder > vídeo de banco que se assemelha > imagem IA curta com movimento > elemento).
import { describe, expect, it } from "vitest";
import {
  CURVA_NARRATIVA, GANCHO_IMAGEM, DUR_FOTO_MS, DUR_VIDEO_APOIO_MS, ESTILOS_BROLL, LIMIAR_CASA_BANCO, limiteDeApoiosDoMomento, MIN_CLIPE_MS, momentoDaNarrativa, planejarInsercoes, promptDoPlano, tiposDeApoio,
  type EscolhaDoModelo, type ItemDaBiblioteca,
} from "@/lib/video/broll/plano";
import type { PalavraFinal } from "@/lib/video/legenda";

const palavras: PalavraFinal[] = Array.from({ length: 260 }, (_, i) => ({ indice: i, texto: `p${i}`, ini_ms: 500 + i * 500, fim_ms: 500 + i * 500 + 400 }));
const ia = (palavra_indice: number): EscolhaDoModelo => ({ palavra_indice, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "ia", pedido: "a coffee mug on a table" } });
const video = (palavra_indice: number, id = "v"): EscolhaDoModelo => ({ palavra_indice, categoria: "objeto_ou_lugar", mostra: "x", fonte: { tipo: "biblioteca", midia_id: id }, eh_video: true });
const base = { estilo: "mesclado" as const, duracaoFinalMs: 120_000, fimGanchoMs: 3000, biblioteca: new Set(["v"]), duracaoDoVideo: new Map([["v", 6000]]) };
const dur = (i: { ini_ms: number; fim_ms: number }) => i.fim_ms - i.ini_ms;

describe("velocidade pelos virais", () => {
  it("os números: foto e IA de 0,8 a 1,2 s, vídeo de apoio de 1,2 a 2,0 s, 9 a 12 por minuto", () => {
    expect(DUR_FOTO_MS).toEqual({ min: 1000, max: 2000 }); // banca 6
    expect(DUR_VIDEO_APOIO_MS).toEqual({ min: 1200, max: 2000 });
    expect(MIN_CLIPE_MS).toBe(1200);
    expect(ESTILOS_BROLL.mesclado.porMinuto).toEqual({ min: 12, max: 18 });
    expect(ESTILOS_BROLL.mesclado.duracaoMs).toEqual({ min: 1000, max: 2000 });
  });
  it("imagem IA e foto: sempre entre 0,8 e 1,2 s, mesmo com a duração pedida maior", () => {
    const r = planejarInsercoes(Array.from({ length: 12 }, (_, k) => ({ ...ia(16 + k * 16), duracao_ms: 3000 })), palavras, base);
    expect(r.insercoes.length).toBeGreaterThan(5);
    for (const i of r.insercoes) {
      expect(dur(i)).toBeGreaterThanOrEqual(1000);
      expect(dur(i)).toBeLessThanOrEqual(2000);
    }
  });
  it("vídeo de apoio: entre 1,2 e 2,0 s e nunca mais que o clipe", () => {
    const r = planejarInsercoes(Array.from({ length: 12 }, (_, k) => ({ ...video(16 + k * 16), duracao_ms: 5000 })), palavras, base);
    for (const i of r.insercoes) {
      expect(dur(i)).toBeGreaterThanOrEqual(1200);
      expect(dur(i)).toBeLessThanOrEqual(2000);
    }
    const curto = planejarInsercoes(Array.from({ length: 6 }, (_, k) => video(16 + k * 16)), palavras, { ...base, duracaoDoVideo: new Map([["v", 1500]]) });
    for (const i of curto.insercoes) expect(dur(i)).toBeLessThanOrEqual(1500);
  });
  it("clipe menor que 1,2 s não serve de apoio", () => {
    const r = planejarInsercoes([video(20)], palavras, { ...base, duracaoDoVideo: new Map([["v", 1000]]) });
    expect(r.insercoes).toHaveLength(0);
    expect(r.descartadas[0].motivo).toBe("clipe_curto");
  });
  it("até 18 apoios por minuto", () => {
    const r = planejarInsercoes(Array.from({ length: 80 }, (_, k) => video(8 + k * 3)), palavras, base);
    expect(r.insercoes.length).toBeLessThanOrEqual(36);
    expect(r.insercoes.length).toBeGreaterThanOrEqual(18);
  });
});

describe("ordem das fontes", () => {
  const banco = (palavra_indice: number, casa: number, alternativa_ia?: string): EscolhaDoModelo => ({ ...video(palavra_indice, "pixabay:1"), casa, ...(alternativa_ia ? { alternativa_ia } : {}) });
  const op = { ...base, biblioteca: new Set(["v", "pixabay:1"]), bancoIds: new Set(["pixabay:1"]), duracaoDoVideo: new Map([["v", 6000], ["pixabay:1", 6000]]) };
  it("o limiar do banco é 'se assemelha' (6), não 'exatamente igual'", () => {
    expect(LIMIAR_CASA_BANCO).toBe(6);
    expect(planejarInsercoes([banco(20, 6)], palavras, op).insercoes[0].fonte).toEqual({ tipo: "biblioteca", midia_id: "pixabay:1" });
  });
  it("vídeo de banco que se assemelha vence a imagem IA proposta de reserva", () => {
    const r = planejarInsercoes([banco(20, 7, "a hand holding a phone")], palavras, op);
    expect(r.insercoes[0].fonte.tipo).toBe("biblioteca");
  });
  it("só quando nenhum vídeo se assemelha entra a imagem IA curta, com movimento", () => {
    const r = planejarInsercoes([banco(20, 4, "a hand holding a phone")], palavras, op);
    expect(r.insercoes[0].fonte).toEqual({ tipo: "ia", pedido: "a hand holding a phone" });
    expect(r.insercoes[0].movimento).not.toBe("nenhum");
    expect(dur(r.insercoes[0])).toBeLessThanOrEqual(2000);
  });
  it("genérico que não valida e sem reserva segura não entra (a pessoa fica)", () => {
    const r = planejarInsercoes([banco(20, 3), banco(40, 4, "a person smiling at the camera")], palavras, op);
    expect(r.insercoes).toHaveLength(0);
    expect(r.descartadas.map((d) => d.motivo)).toEqual(["banco_fraco", "banco_fraco"]);
  });
  it("o prompt diz a ordem: clipe do founder, vídeo que se assemelha, IA curta, elemento", () => {
    const lib: ItemDaBiblioteca[] = [
      { id: "c1", tipo: "video", descricao: "balcão da loja", duracao_ms: 8000, origem: "clipe" },
      { id: "pixabay:1", tipo: "video", descricao: "coffee, cup", duracao_ms: 8000, origem: "banco" },
    ];
    const p = promptDoPlano({ palavras, estilo: "mesclado", duracaoFinalMs: 120_000, fimGanchoMs: 3000, biblioteca: lib });
    expect(p).toMatch(/clipe do founder/);
    expect(p).toMatch(/se assemelha/);
    expect(p.indexOf("clipe do founder")).toBeLessThan(p.indexOf("se assemelha"));
    expect(p).toMatch(/sempre vence imagem de IA/);
    expect(p).toContain("0,8");
    expect(p).toContain("1,2");
  });
});

describe("quantos apoios foram vídeo, IA e elemento", () => {
  it("conta por origem: clipe do founder, vídeo de banco, foto do founder, IA e elementos", () => {
    const ins = (fonte: EscolhaDoModelo["fonte"]) => ({ ini_ms: 0, fim_ms: 1000, palavra_indice: 0, palavra: "x", categoria: "outro" as const, mostra: "x", fonte, cobertura: "tela_cheia" as const, movimento: "nenhum" as const });
    const t = tiposDeApoio(
      [ins({ tipo: "biblioteca", midia_id: "c1" }), ins({ tipo: "biblioteca", midia_id: "pixabay:9" }), ins({ tipo: "biblioteca", midia_id: "pixabay:8" }), ins({ tipo: "biblioteca", midia_id: "f1" }), ins({ tipo: "ia", pedido: "x" })],
      { clipes: new Set(["c1"]), banco: new Set(["pixabay:9", "pixabay:8"]), videos: new Set(["c1", "pixabay:9", "pixabay:8"]) },
      3,
    );
    expect(t).toEqual({ clipe_founder: 1, video_banco: 2, foto_founder: 1, ia: 1, elemento: 3, total_imagens: 5, pct_video: 60 });
  });
});

describe("curva da narrativa pelos virais", () => {
  it("os cinco momentos: gancho (0 a 3 s), contexto, virada, prova (o meio em três partes) e fecho (os últimos 12%, no mínimo 4 s)", () => {
    const m = (ms: number) => momentoDaNarrativa(ms, 100_000, 3000);
    expect([m(0), m(2999), m(3000), m(30_000), m(50_000), m(70_000), m(87_999), m(88_000), m(99_000)]).toEqual(["gancho", "gancho", "contexto", "contexto", "virada", "prova", "prova", "fecho", "fecho"]);
    expect(momentoDaNarrativa(28_000, 30_000, 3000)).toBe("fecho"); // vídeo curto: o fecho tem pelo menos 4 s
  });
  it("a curva medida na metade mais viral (20 Reels de 15 a 90 s): apoios por minuto relativos ao meio e elementos por minuto", () => {
    expect(CURVA_NARRATIVA.apoios).toEqual({ gancho: 1, contexto: 1.1, virada: 1, prova: 0.95, fecho: 0.35 });
    expect(CURVA_NARRATIVA.elementos_por_min).toEqual({ gancho: 0, contexto: 2.6, virada: 3.1, prova: 1, fecho: 5.9 });
  });
  it("o plano segue a curva: o fecho recebe poucos apoios e nenhum passa do limite do momento", () => {
    const todas = Array.from({ length: 100 }, (_, k) => video(8 + k * 2));
    const r = planejarInsercoes(todas, palavras, base);
    const por = { gancho: 0, contexto: 0, virada: 0, prova: 0, fecho: 0 };
    for (const i of r.insercoes) por[momentoDaNarrativa(i.ini_ms, base.duracaoFinalMs, base.fimGanchoMs)]++;
    for (const k of Object.keys(por) as (keyof typeof por)[]) expect(por[k]).toBeLessThanOrEqual(limiteDeApoiosDoMomento(k, base.duracaoFinalMs, base.fimGanchoMs));
    expect(por.gancho).toBe(0); // as escolhas do teste começam depois de 3 s; o gancho tem o teste próprio abaixo
    expect(por.fecho).toBeLessThan(por.virada);
    expect(r.descartadas.some((d) => d.motivo === "acima_do_limite")).toBe(true);
  });
});

describe("uma imagem rápida no gancho (decisão do Bruno, 11/10)", () => {
  it("o gancho aceita UMA imagem, entre 1 s e 2 s, de menos de 1 s, ligada ao assunto; a pessoa volta logo", () => {
    expect(GANCHO_IMAGEM).toEqual({ de_ms: 1000, ate_ms: 2000, max_ms: 1000 });
    const r = planejarInsercoes([video(2), video(3), ia(0), ia(1), video(4)], palavras, base);
    const dentro = r.insercoes.filter((i) => i.ini_ms < base.fimGanchoMs);
    expect(dentro).toHaveLength(1);
    expect(dentro[0].ini_ms).toBeGreaterThanOrEqual(1000);
    expect(dur(dentro[0])).toBeLessThanOrEqual(1000);
    expect(r.descartadas.filter((d) => d.motivo === "no_comeco").map((d) => d.palavra_indice).sort()).toEqual([0, 4]); // banca 7: o apoio entra NA palavra (sem antecipação), então a palavra em 1 s já cabe na janela do gancho
  });
  it("não esticam a imagem do gancho depois de planejar", () => {
    const r = planejarInsercoes([video(2), ...Array.from({ length: 10 }, (_, k) => video(16 + k * 16))], palavras, base);
    expect(dur(r.insercoes[0])).toBeLessThanOrEqual(1000);
  });
  it("o prompt marca as palavras do gancho e pede a imagem rápida", () => {
    const lib: ItemDaBiblioteca[] = [{ id: "v", tipo: "video", descricao: "x", duracao_ms: 5000, origem: "banco" }];
    const p = promptDoPlano({ palavras, estilo: "mesclado", duracaoFinalMs: 120_000, fimGanchoMs: 3000, biblioteca: lib });
    expect(p).toContain("[2] p2");
    expect(p).not.toContain("[0] p0");
    expect(p).toMatch(/no gancho/i);
  });
});
