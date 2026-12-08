import { describe, expect, it } from "vitest";
import { candidatosDaCapa, escolherQuadroDaCapa, quadroPadrao, SISTEMA_CAPA } from "@/lib/video/capa";
import { escolherQuadrosEspalhados, lerTemposDoShowinfo, temposDosQuadros } from "@/lib/video/tarefa-midia";

const edicao = { trechos: [{ ini_ms: 2000, fim_ms: 8000 }, { ini_ms: 10_000, fim_ms: 20_000 }], aparar: { inicio_ms: 0, fim_ms: 20_000 } };

describe("quadros da capa", () => {
  it("tempos espalhados depois de 1,5 s; vídeo curto usa o vídeo todo", () => {
    expect(temposDosQuadros(22_000, 4)).toEqual([4000, 9000, 14000, 19000]);
    expect(temposDosQuadros(3000, 2)).toEqual([625, 1875]);
    expect(temposDosQuadros(0, 4)).toEqual([]);
  });

  it("candidatos só nos trechos mantidos, longe das bordas, até 12 espalhados", () => {
    const quadros = [1000, 2100, 5000, 7900, 9000, 12_000, 15_000, 19_900].map((ms, i) => ({ i, ms }));
    expect(candidatosDaCapa(quadros, edicao).map((q) => q.ms)).toEqual([5000, 12_000, 15_000]);
    const muitos = Array.from({ length: 16 }, (_, i) => ({ i, ms: 10_500 + i * 500 }));
    expect(candidatosDaCapa(muitos, edicao)).toHaveLength(12);
  });

  it("quadros-chave: lê os tempos do showinfo e espalha os que passam de 1,5 s", () => {
    const stderr = [0, 1, 2, 2.96667, 3.96667, 13.7333].map((t, n) => `[Parsed_showinfo_0 @ 0x1] n:   ${n} pts: ${t * 30} pts_time:${t} duration: 1`).join("\n");
    const tempos = lerTemposDoShowinfo(stderr + "\n[Parsed_showinfo_0 @ 0x1] config in time_base: 1/30");
    expect(tempos).toEqual([0, 1000, 2000, 2967, 3967, 13733]);
    expect(escolherQuadrosEspalhados(tempos, 16, 14_100)).toEqual([2, 3, 4, 5]);
    expect(escolherQuadrosEspalhados(tempos, 2, 14_100)).toEqual([3, 5]);
    // 13,73 s cai nos 300 ms finais de um vídeo de 14 s: fica de fora.
    expect(escolherQuadrosEspalhados(tempos, 16, 14_000)).toEqual([2, 3, 4]);
  });

  it("padrão: o candidato do meio da lista; sem candidatos, o meio do primeiro trecho", () => {
    expect(quadroPadrao(edicao)).toBe(5000);
    expect(quadroPadrao(edicao, [{ ms: 5000 }, { ms: 12_000 }, { ms: 15_000 }])).toBe(12_000);
    expect(quadroPadrao(edicao, [{ ms: 5000 }, { ms: 12_000 }, { ms: 15_000 }, { ms: 16_000 }])).toBe(12_000);
  });

  it("prompt: escolhe sempre um quadro; sem rosto, o mais nítido do assunto, nunca de costas", () => {
    expect(SISTEMA_CAPA).toMatch(/Escolha SEMPRE um quadro/);
    expect(SISTEMA_CAPA).toMatch(/Nunca escolha nuca ou pessoa de costas/);
  });

  it("IA: número do quadro vira índice; 0, fora da faixa ou falha viram null; manda as imagens em ordem", async () => {
    const chamadas: number[] = [];
    const llm = (resposta: string) => ({
      nome: "falso", gerar: async () => "",
      gerarComAnexos: async (_s: string, _p: string, anexos: unknown[]) => { chamadas.push(anexos.length); return resposta; },
    });
    const imgs = [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])];
    expect(await escolherQuadroDaCapa(llm('{"escolhido": 2, "motivo": "de frente"}'), imgs)).toEqual({ indice: 1, motivo: "de frente" });
    expect((await escolherQuadroDaCapa(llm('{"escolhido": 0, "motivo": "de costas"}'), imgs)).indice).toBeNull();
    expect((await escolherQuadroDaCapa(llm('{"escolhido": 9}'), imgs)).indice).toBeNull();
    expect((await escolherQuadroDaCapa({ nome: "x", gerar: async () => "", gerarComAnexos: async () => { throw new Error("x"); } }, imgs)).indice).toBeNull();
    expect((await escolherQuadroDaCapa(null, imgs)).indice).toBeNull();
    expect(chamadas).toEqual([3, 3, 3]);
    expect(SISTEMA_CAPA).toMatch(/nunca de costas/);
  });
});
