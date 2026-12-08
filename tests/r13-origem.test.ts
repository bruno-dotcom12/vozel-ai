// Rodada 13 ("cada post nasce de um viral real", docs/rodada-13-motor-de-virais.md): a escolha do viral de origem de
// cada post e de cada roteiro, o vizinho quando o nicho é fraco e o viral_origem que o código monta.
import { describe, expect, it } from "vitest";
import { IDS_NICHO } from "@/lib/types";
import type { FiltroRadarEntrada, ViralRadar } from "@/lib/radar/contrato";
import {
  MIN_MODELOS_LOTE,
  VIZINHOS_NICHO,
  escolherOrigens,
  escolherOrigensDeVideo,
  provaDaOrigem,
  viraisParaOLote,
  viralOrigemDe,
  type CandidatoOrigem,
} from "@/lib/radar/origem";
import { AGORA_R13, viral } from "./fixtures-r13";

const cand = (v: ViralRadar, emprestado = false) => ({ viral: v, emprestado }) as CandidatoOrigem;
const material = { fotosReais: 0, temNumero: true, bastidores: 0 };

describe("vizinhos de cada nicho", () => {
  it("os 45 nichos têm de 2 a 3 vizinhos, todos nichos da lista e nenhum ele mesmo", () => {
    for (const n of IDS_NICHO) {
      const vs = VIZINHOS_NICHO[n];
      expect(vs.length, n).toBeGreaterThanOrEqual(2);
      expect(vs.length, n).toBeLessThanOrEqual(3);
      expect(vs).not.toContain(n);
      for (const v of vs) expect(IDS_NICHO).toContain(v);
    }
  });
});

describe("viraisParaOLote", () => {
  /** Banco falso: devolve os virais do nicho pedido dentro do período. */
  const banco = (virais: ViralRadar[]) => {
    const pedidos: FiltroRadarEntrada[] = [];
    const buscar = async (f: FiltroRadarEntrada) => {
      pedidos.push(f);
      return virais.filter((v) => (!f.nicho || v.nicho === f.nicho) && AGORA_R13 - Date.parse(v.publicado_em!) <= (f.periodo_dias ?? 90) * 86_400_000);
    };
    return { buscar, pedidos };
  };

  it("nicho com modelos bastantes: só os dele, com receita, sem vídeo misturado e sem os que não são modelo", async () => {
    const proprios = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`f${i}`));
    const extras = [
      viral("sem-receita", { receita: null }),
      viral("nao-modelo", { modelo: false }),
      viral("reel", { formato: "video" }),
      viral("reel2", { formato: "video", multiplo: 3 }),
      viral("curadoria", { fonte: "curadoria" }),
    ];
    const { buscar, pedidos } = banco([...proprios, ...extras]);
    const r = await viraisParaOLote("fintech", { buscar, agora: AGORA_R13 });
    expect(r.posts.map((c) => c.viral.id).sort()).toEqual(proprios.map((v) => v.id).sort());
    expect(r.posts.every((c) => !c.emprestado)).toBe(true);
    expect(r.videos.map((c) => c.viral.id)).toEqual(["reel", "reel2"]);
    // Bastou o nicho: duas leituras (a do nicho e a do radar inteiro), nada emprestado.
    expect(pedidos.length).toBeLessThanOrEqual(2);
  });

  it("nicho fraco: amplia para 180 dias e depois para o radar, marcados como emprestados", async () => {
    const velho = viral("velho", { dias: 150 });
    const doVizinho = Array.from({ length: 3 }, (_, i) => viral(`viz${i}`, { nicho: VIZINHOS_NICHO.fintech[0] }));
    const { buscar } = banco([viral("f0"), velho, ...doVizinho]);
    const r = await viraisParaOLote("fintech", { buscar, agora: AGORA_R13 });
    expect(r.posts.find((c) => c.viral.id === "velho")?.emprestado).toBe(false);
    expect(r.posts.filter((c) => c.emprestado).map((c) => c.viral.id).sort()).toEqual(["viz0", "viz1", "viz2"]);
    // Os do próprio nicho vêm antes.
    expect(r.posts[0].emprestado).toBe(false);
  });

  it("faltam só Reels: do vizinho vêm só os Reels (os posts do nicho bastam)", async () => {
    const proprios = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`f${i}`));
    const vizinho = VIZINHOS_NICHO.fintech[0];
    const { buscar } = banco([...proprios, viral("vpost", { nicho: vizinho }), viral("vreel", { nicho: vizinho, formato: "video" })]);
    const r = await viraisParaOLote("fintech", { buscar, agora: AGORA_R13 });
    expect(r.posts.some((c) => c.emprestado)).toBe(false);
    expect(r.videos.map((c) => [c.viral.id, c.emprestado])).toEqual([["vreel", true]]);
  });

  it("banco fora do ar: lista vazia, sem lançar", async () => {
    const r = await viraisParaOLote("fintech", { buscar: async () => { throw new Error("caiu"); }, agora: AGORA_R13 });
    // Rodada 19: o funil registra que a leitura falhou (pool vazio por falha, não por falta de viral).
    expect(r).toMatchObject({ nicho: "fintech", posts: [], videos: [], funil: { leitura_falhou: true } });
  });
});

describe("escolherOrigens", () => {
  it("um viral por post, sem repetir, o de maior múltiplo primeiro e variando capa e gancho", () => {
    const vs = [
      viral("a", { multiplo: 20, layout: "so-tipografia", tipo: "pergunta" }),
      viral("b", { multiplo: 18, layout: "so-tipografia", tipo: "pergunta" }),
      viral("c", { multiplo: 9, layout: "foto-cheia", tipo: "contraintuitivo" }),
      viral("d", { multiplo: 8, layout: "numero-gigante", tipo: "numero" }),
    ].map((v) => cand(v));
    const r = escolherOrigens(vs, 3, { material, agora: AGORA_R13 });
    expect(r.map((c) => c?.viral.id)).toEqual(["a", "c", "d"]);
  });

  it("evita os virais usados nas últimas pautas da conta (volta a eles só se faltar)", () => {
    const vs = [viral("a", { multiplo: 20 }), viral("b", { multiplo: 5, layout: "foto-cheia" })].map((v) => cand(v));
    expect(escolherOrigens(vs, 1, { material, recentes: ["a"], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["b"]);
    expect(escolherOrigens(vs, 2, { material, recentes: ["a"], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["b", "a"]);
  });

  it("o material manda: antes e depois só com 2 fotos reais, bastidor só com história ou foto e no trilho do founder, número só com número", () => {
    const ad = cand(viral("ad", { formato: "antes-depois", multiplo: 30 }));
    const bast = cand(viral("bast", { formato: "bastidor-founder", multiplo: 25 }));
    const num = cand(viral("num", { formato: "dado-impacto", multiplo: 22 }));
    const car = cand(viral("car", { multiplo: 5 }));
    const semNada = escolherOrigens([ad, bast, num, car], 1, { material: { fotosReais: 1, temNumero: false, bastidores: 0 }, agora: AGORA_R13 });
    expect(semNada.map((c) => c?.viral.id)).toEqual(["car"]);
    const comTudo = escolherOrigens([ad, bast, num, car], 3, { material: { fotosReais: 2, temNumero: true, bastidores: 1 }, trilhos: ["founder", "founder", "founder"], agora: AGORA_R13 });
    expect(comTudo.map((c) => c?.viral.id)).toEqual(["ad", "bast", "num"]);
    // Bastidor é primeira pessoa do founder: no trilho da empresa, não.
    expect(escolherOrigens([bast, car], 1, { material: { ...material, bastidores: 1 }, trilhos: ["empresa"], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["car"]);
    // Uma história serve a um bastidor só.
    const doisBast = [bast, cand(viral("bast2", { formato: "bastidor-founder", multiplo: 24 })), car];
    expect(escolherOrigens(doisBast, 2, { material: { ...material, bastidores: 1 }, trilhos: ["founder", "founder"], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["bast", "car"]);
  });

  it("respeita os formatos que o founder permitiu e os que ele recusou nos mockups", () => {
    const vs = [cand(viral("print", { formato: "print-tweet", multiplo: 30 })), cand(viral("car", { multiplo: 4 }))];
    expect(escolherOrigens(vs, 1, { material, permitidos: ["carrossel"], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["car"]);
    expect(escolherOrigens(vs, 1, { material, recusados: ["print_de_tweet"], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["car"]);
  });

  it("os do próprio nicho antes dos emprestados; sem viral que sirva, null", () => {
    const vs = [cand(viral("viz", { multiplo: 40, nicho: "contabilidade" }), true), cand(viral("meu", { multiplo: 6 }))];
    expect(escolherOrigens(vs, 1, { material, agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["meu"]);
    expect(escolherOrigens([], 2, { material, agora: AGORA_R13 })).toEqual([null, null]);
  });
});

describe("escolherOrigensDeVideo", () => {
  it("um Reels por roteiro, sem repetir, variando o gancho", () => {
    const vs = [
      cand(viral("r1", { formato: "video", multiplo: 20, tipo: "pergunta" })),
      cand(viral("r2", { formato: "video", multiplo: 19, tipo: "pergunta" })),
      cand(viral("r3", { formato: "video", multiplo: 10, tipo: "historia-pessoal" })),
    ];
    expect(escolherOrigensDeVideo(vs, 2, { recentes: [], agora: AGORA_R13 }).map((c) => c?.viral.id)).toEqual(["r1", "r3"]);
    expect(escolherOrigensDeVideo([], 1, {})).toEqual([null]);
  });
});

describe("viral_origem e a prova", () => {
  it("o código monta o viral_origem: id, nicho, emprestado, formato, capa, número sem @, miniatura e data", () => {
    const v = viral("v1", { multiplo: 7.24, dias: 12 });
    expect(viralOrigemDe(cand(v))).toEqual({
      id: "v1", nicho: "fintech", emprestado: false, formato: "carrossel", capa: v.receita!.capa,
      numero: "7,2x o normal do perfil", miniatura: "fintech/v1.webp", publicado_em: v.publicado_em,
    });
    // Dado simulado nunca vira número (Artur Castro, PR #31).
    expect(viralOrigemDe(cand(viral("s", { fonte: "simulada" }))).numero).toBeNull();
  });

  it("a prova cita o número e a idade, nunca o @; emprestado diz que veio de um nicho vizinho", () => {
    const o = viralOrigemDe(cand(viral("v1", { multiplo: 7, dias: 12 })));
    expect(provaDaOrigem(o, "post", AGORA_R13)).toBe("Um post assim teve 7x o normal do perfil, há 12 dias.");
    expect(provaDaOrigem(o, "video", AGORA_R13)).toBe("Um vídeo assim teve 7x o normal do perfil, há 12 dias.");
    const emp = viralOrigemDe(cand(viral("v2", { multiplo: 5.5, dias: 1, nicho: "contabilidade" }), true));
    expect(provaDaOrigem(emp, "post", AGORA_R13)).toBe("Um post assim, de um nicho vizinho com o mesmo público, teve 5,5x o normal do perfil, há 1 dia.");
    expect(provaDaOrigem({ ...o, numero: null }, "post", AGORA_R13)).toBeUndefined();
  });
});
