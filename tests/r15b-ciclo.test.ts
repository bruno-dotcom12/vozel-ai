import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import type { Criterio, NotaGancho, ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { avisoDoCiclo, cicloDoPost, cicloLigado, escolherGanchos, pedidosDaReescrita, reescreverPost, type PedidoReescrita } from "@/lib/motor/ciclo";

const post = (gancho = "Ele mordeu no terceiro dia\nHoje é o mascote", extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho,
  slides: [{ titulo: gancho, texto: "" }, { titulo: "O Thor tinha 2 anos", texto: "Mordia quando o grupo ficava agitado." }],
  legendas: { instagram: `${gancho}\n\nManda para quem tem cachorro.` }, hashtags: [], padrao_inspirador: "", por_que: "", ...extra,
} as PostGerado);

const CRITERIOS: Criterio[] = ["gancho", "compartilhavel", "utilidade", "historia", "imagem", "voz", "chamada"];
const PESOS: Record<Criterio, number> = { gancho: 25, compartilhavel: 20, utilidade: 15, historia: 15, imagem: 15, voz: 5, chamada: 5 };
/** Avaliação com os pontos perdidos por critério. */
function nota(perdas: Partial<Record<Criterio, number>>, op: { zerado?: boolean; vozIa?: boolean; portao?: ResultadoAvaliacao["portao"] } = {}): ResultadoAvaliacao {
  const criterios = Object.fromEntries(CRITERIOS.map((c) => [c, PESOS[c] - (perdas[c] ?? 0)])) as Record<Criterio, number>;
  const descontos = CRITERIOS.filter((c) => perdas[c]).map((c) => ({ criterio: c, pontos: perdas[c]!, motivo: `motivo de ${c}.`, por: "modelo" as const }));
  const soma = CRITERIOS.reduce((s, c) => s + criterios[c], 0);
  return {
    nota: op.zerado ? 0 : soma, criterios, descontos, zerado: !!op.zerado, ...(op.zerado ? { motivo_zero: "Número sem origem: 47%." } : {}),
    reescrever: CRITERIOS.filter((c) => perdas[c]).sort((a, b) => perdas[b]! - perdas[a]!), dolares: 0.01,
    portao: [...(op.vozIa ? [{ regra: "voz_ia" as const, motivo: "Cara de IA na lâmina 2." }] : []), ...(op.portao ?? [])],
  };
}

describe("o que a reescrita ataca", () => {
  it("só os critérios de texto que perderam ponto, com os motivos, na ordem do maior desconto", () => {
    const r = nota({ gancho: 10, imagem: 8, historia: 4 });
    expect(pedidosDaReescrita(r)).toEqual([
      { criterio: "gancho", motivo: "motivo de gancho." },
      { criterio: "historia", motivo: "motivo de historia." },
    ]);
  });

  it("cara de IA (portão voz_ia) pede a voz mesmo com nota acima de 80 (Rodada 15C)", async () => {
    expect(pedidosDaReescrita(nota({}, { vozIa: true }))).toEqual([{ criterio: "voz", motivo: "Cara de IA na lâmina 2." }]);
    expect(pedidosDaReescrita(nota({ voz: 2 }, { vozIa: true }))).toEqual([{ criterio: "voz", motivo: "Cara de IA na lâmina 2. motivo de voz." }]);
    const notas = [nota({}, { vozIa: true }), nota({})];
    const reescrever = vi.fn(async (p: PostGerado) => p);
    const r = await cicloDoPost(post(), { avaliar: async () => notas.shift()!, reescrever, acabar: (p) => p, prazoMs: 200_000 });
    expect(reescrever).toHaveBeenCalledTimes(1);
    expect(r.notas).toEqual([100, 100]);
  });

  it("post zerado pede para tirar o número sem origem", () => {
    expect(pedidosDaReescrita(nota({}, { zerado: true }))[0]).toEqual({ criterio: "historia", motivo: "Número sem origem: 47%." });
  });

  it("o aviso diz o que ficou fraco, só abaixo de 80", () => {
    expect(avisoDoCiclo(nota({ gancho: 10, imagem: 9, voz: 5 }))).toMatch(/^Nota 76 de 100\. O que ficou fraco: gancho \(motivo de gancho\); imagem \(motivo de imagem\); voz \(motivo de voz\)\.$/);
    expect(avisoDoCiclo(nota({ gancho: 5 }))).toBeUndefined();
  });
});

describe("o ciclo do post", () => {
  it("reescreve até chegar a 80 e grava a avaliação com as voltas", async () => {
    const notas = [nota({ gancho: 15, historia: 10 }), nota({ gancho: 8, historia: 4 }), nota({ gancho: 4 })];
    const avaliar = vi.fn(async () => notas.shift()!);
    const reescrever = vi.fn(async (p: PostGerado, _pedidos: PedidoReescrita[]) => ({ ...p, gancho: `${p.gancho}!` }));
    const r = await cicloDoPost(post(), { avaliar, reescrever, acabar: (p) => p, prazoMs: 200_000 });
    expect(r.notas).toEqual([75, 88]);
    expect(r.post.avaliacao).toMatchObject({ nota: 88, voltas: 1, zerado: false });
    expect(r.post.avaliacao?.aviso).toBeUndefined();
    expect(reescrever).toHaveBeenCalledTimes(1);
    expect(reescrever.mock.calls[0][1]).toEqual([{ criterio: "gancho", motivo: "motivo de gancho." }, { criterio: "historia", motivo: "motivo de historia." }]);
  });

  it("no máximo 2 voltas; fica a melhor versão e o aviso do que ficou fraco", async () => {
    const notas = [nota({ gancho: 20, historia: 10 }), nota({ gancho: 14, historia: 8 }), nota({ gancho: 18, historia: 9 }), nota({})];
    let k = 0;
    const r = await cicloDoPost(post(), {
      avaliar: async () => notas.shift()!,
      reescrever: async (p) => ({ ...p, gancho: `versão ${++k}` }),
      acabar: (p) => p,
      prazoMs: 200_000,
      // Sem folga para a 3ª volta.
      terceiraSeSobrarMs: Infinity,
    });
    expect(r.notas).toEqual([70, 78, 73]);
    expect(r.post.gancho).toBe("versão 1");
    expect(r.post.avaliacao).toMatchObject({ nota: 78, voltas: 2 });
    expect(r.post.avaliacao?.aviso).toMatch(/^Nota 78 de 100/);
  });

  it("a 3ª volta só com tempo sobrando", async () => {
    const seq = () => [nota({ gancho: 22 }), nota({ gancho: 21 }), nota({ gancho: 23 }), nota({ gancho: 2 })];
    const base = { reescrever: async (p: PostGerado) => ({ ...p }), acabar: (p: PostGerado) => p };
    let notas = seq();
    const sem = await cicloDoPost(post(), { ...base, avaliar: async () => notas.shift()!, prazoMs: 200_000, terceiraSeSobrarMs: Infinity });
    expect(sem.notas).toHaveLength(3);
    notas = seq();
    const com = await cicloDoPost(post(), { ...base, avaliar: async () => notas.shift()!, prazoMs: 200_000, terceiraSeSobrarMs: 0 });
    expect(com.notas).toEqual([78, 79, 77, 98]);
    expect(com.post.avaliacao?.voltas).toBe(3);
  });

  it("sem prazo para uma volta, só avalia; sem critério de texto para reescrever, para", async () => {
    const reescrever = vi.fn(async (p: PostGerado) => p);
    const curto = await cicloDoPost(post(), { avaliar: async () => nota({ gancho: 25 }), reescrever, acabar: (p) => p, prazoMs: 5_000 });
    expect(curto.notas).toEqual([75]);
    expect(reescrever).not.toHaveBeenCalled();
    // Rodada 15C: a imagem vale 15, então só ela não leva abaixo de 80; e imagem não se resolve reescrevendo o texto.
    const soImagem = await cicloDoPost(post(), { avaliar: async () => nota({ imagem: 15 }), reescrever, acabar: (p) => p, prazoMs: 200_000 });
    expect(soImagem.notas).toEqual([85]);
    expect(reescrever).not.toHaveBeenCalled();
  });

  it("reescrita que falha (null) para o ciclo com a versão de antes", async () => {
    const r = await cicloDoPost(post(), { avaliar: async () => nota({ gancho: 25 }), reescrever: async () => null, acabar: (p) => p, prazoMs: 200_000 });
    expect(r.post.gancho).toBe(post().gancho);
    expect(r.notas).toEqual([75]);
  });
});

describe("a reescrita pelo modelo", () => {
  const llm = (resposta: unknown): LLM => ({ nome: "falso", gerar: async () => JSON.stringify(resposta) });
  const p = post("Ele mordeu no terceiro dia\nHoje é o mascote", { legendas: { instagram: "Em 2 meses mudou. Manda para quem tem cachorro." } as PostGerado["legendas"] });

  it("aplica o post reescrito com as mesmas lâminas", async () => {
    const novo = await reescreverPost(llm({ gancho: "Ele mordia todo mundo\nHoje cuida dos novatos", slides: [{ titulo: "Ele mordia todo mundo", texto: "" }, { titulo: "O Thor tinha 2 anos", texto: "Em 2 meses, parou de morder." }], legendas: { instagram: "Manda para quem tem cachorro." } }), p, [{ criterio: "gancho", motivo: "sem virada." }]);
    expect(novo?.gancho).toBe("Ele mordia todo mundo\nHoje cuida dos novatos");
    expect(novo?.slides[1].texto).toBe("Em 2 meses, parou de morder.");
  });

  it("recusa número novo, travessão, outra quantidade de lâminas ou JSON quebrado", async () => {
    const slides = p.slides;
    expect(await reescreverPost(llm({ gancho: "Em 47 dias ele parou", slides, legendas: {} }), p, [])).toBeNull();
    expect(await reescreverPost(llm({ gancho: "Ele mordia — e parou", slides, legendas: {} }), p, [])).toBeNull();
    expect(await reescreverPost(llm({ gancho: "Ele mordia", slides: slides.slice(0, 1), legendas: {} }), p, [])).toBeNull();
    expect(await reescreverPost({ nome: "x", gerar: async () => "não é json" }, p, [])).toBeNull();
    expect(await reescreverPost({ nome: "x", gerar: async () => { throw new Error("caiu"); } }, p, [])).toBeNull();
  });
});

describe("os ganchos candidatos", () => {
  const notaDe = (texto: string, arquetipo: NotaGancho["arquetipo"], n: number): NotaGancho => ({ texto, arquetipo, nota: n, motivos: [] });

  it("fica o melhor de cada vaga sem repetir o arquétipo da vaga anterior nem o último da marca", async () => {
    const vagas = [
      { id: "p1", ganchos: [{ texto: "A1", arquetipo: "historia" as const }, { texto: "B1", arquetipo: "confronto" as const }] },
      { id: "p2", ganchos: [{ texto: "A2", arquetipo: "confronto" as const }, { texto: "B2", arquetipo: "erro_comum" as const }] },
    ];
    const notas: Record<string, number> = { A1: 22, B1: 18, A2: 24, B2: 10 };
    const avaliar = vi.fn(async (gs: { texto: string; arquetipo: NotaGancho["arquetipo"] }[]) => gs.map((g) => notaDe(g.texto, g.arquetipo, notas[g.texto])));
    const r = await escolherGanchos(vagas, ["historia"], avaliar);
    // p1: história repetiria o último da marca, fica o confronto; p2: confronto repetiria p1, fica o erro comum.
    expect(r.get("p1")).toMatchObject({ texto: "B1", arquetipo: "confronto", nota: 18 });
    expect(r.get("p2")).toMatchObject({ texto: "B2", arquetipo: "erro_comum", nota: 10 });
    expect(avaliar).toHaveBeenCalledTimes(2);
  });

  it("vaga sem candidato que sirva fica de fora (o estrategista decide)", async () => {
    const r = await escolherGanchos([{ id: "p1", ganchos: [{ texto: "A", arquetipo: "historia" as const }] }], ["historia"], async (gs) => gs.map((g) => notaDe(g.texto, g.arquetipo, 20)));
    expect(r.has("p1")).toBe(false);
  });
});

describe("ligado por env", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("desligado por padrão; CICLO_AVALIADOR=1 liga", () => {
    vi.stubEnv("CICLO_AVALIADOR", "");
    expect(cicloLigado()).toBe(false);
    vi.stubEnv("CICLO_AVALIADOR", "1");
    expect(cicloLigado()).toBe(true);
  });
});

describe("Rodada 15C: a reescrita pode dividir lâmina", () => {
  it("mais lâminas (até o teto) valem; a capa e a última ficam com a cena delas", async () => {
    const p = { ...post(), slides: [{ titulo: "Capa", texto: "", cena: "capa" }, { titulo: "Meio", texto: "Mordia quando o grupo ficava agitado.", cena: "meio" }, { titulo: "Fim", texto: "Manda para quem tem cachorro.", cena: "fim" }] } as PostGerado;
    const resposta = { gancho: "Ele mordia todo mundo\nHoje cuida dos novatos", slides: [{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "Mordia no grupo agitado." }, { titulo: "", texto: "Ninguém entendia." }, { titulo: "Fim", texto: "Manda para quem tem cachorro." }], legendas: {} };
    const novo = await reescreverPost({ nome: "f", gerar: async () => JSON.stringify(resposta) }, p, []);
    // Fase 3: a lâmina que continua a mesma (mesmo título) fica com a cena dela; só a nova, sem cena devolvida, fica sem.
    expect(novo?.slides.map((s) => s.cena)).toEqual(["capa", "meio", undefined, "fim"]);
  });
});

describe("Rodada 15C (item 8): o ciclo com o portão do avaliador novo", () => {
  const base = { acabar: (p: PostGerado) => p, prazoMs: 200_000 };

  it("portão aberto reescreve mesmo com nota acima de 80; só troca se a nota subir", async () => {
    const notas = [nota({ voz: 2 }, { vozIa: true }), nota({ voz: 1, gancho: 5 }), nota({ voz: 1, gancho: 4 })];
    const reescrever = vi.fn(async (p: PostGerado, _pedidos: PedidoReescrita[]) => ({ ...p, gancho: "versão sem IA" }));
    const r = await cicloDoPost(post(), { ...base, avaliar: async () => notas.shift()!, reescrever, terceiraSeSobrarMs: Infinity });
    // Fase 3: a cara de IA aciona a reescrita, mas só troca se a nota subir (98 fica).
    expect(r.notas[0]).toBe(98);
    expect(r.notas[1]).toBe(94);
    expect(reescrever.mock.calls[0][1][0]).toMatchObject({ criterio: "voz" });
    expect(r.post.avaliacao?.nota).toBe(98);
  });

  it("auditoria: pontuação e variação não decidem entre versões; só número sem origem e cara de IA fazem perder, depois vale a nota", async () => {
    const variacao = [{ regra: "variacao" as const, motivo: "Repete o arquétipo do post anterior." }];
    const notas = [nota({ gancho: 22 }), nota({ gancho: 2 }, { portao: variacao })];
    const r = await cicloDoPost(post(), { ...base, avaliar: async () => notas.shift()!, reescrever: async (p) => ({ ...p, gancho: "melhor, com variação" }) });
    // 98 com portão de variação ganha de 78 sem portão: a variação não decide entre versões.
    expect(r.post.gancho).toBe("melhor, com variação");
  });

  it("auditoria: a variação tenta uma reescrita só; não segue até 3 voltas pagas", async () => {
    const variacao = [{ regra: "variacao" as const, motivo: "Repete o arquétipo do post anterior." }];
    const reescrever = vi.fn(async (p: PostGerado) => ({ ...p }));
    await cicloDoPost(post(), { ...base, avaliar: async () => nota({}, { portao: variacao }), reescrever, outroArquetipo: () => "confronto" });
    expect(reescrever).toHaveBeenCalledTimes(1);
  });

  it("portão de pontuação se resolve em código (sem chamada ao modelo)", async () => {
    const notas = [nota({}, { portao: [{ regra: "pontuacao", motivo: "Frase com ponto no meio da lâmina." }] }), nota({})];
    const reescrever = vi.fn(async (p: PostGerado) => p);
    const acabar = vi.fn((p: PostGerado) => ({ ...p, gancho: "pontuado" }));
    const r = await cicloDoPost(post(), { ...base, acabar, avaliar: async () => notas.shift()!, reescrever });
    expect(reescrever).not.toHaveBeenCalled();
    expect(acabar).toHaveBeenCalledTimes(1);
    expect(r.post.gancho).toBe("pontuado");
    expect(r.post.avaliacao).toMatchObject({ nota: 100, voltas: 0, portao: [] });
  });

  it("portão de variação reconta no próximo arquétipo da rotação e grava o arquétipo novo", async () => {
    const notas = [nota({}, { portao: [{ regra: "variacao", motivo: "O arquétipo repete o último post da marca." }] }), nota({})];
    const reescrever = vi.fn(async (p: PostGerado, _pedidos: PedidoReescrita[]) => ({ ...p, gancho: "recontado" }));
    const r = await cicloDoPost(post("Ele mordeu", { arquetipo: "historia" }), { ...base, avaliar: async () => notas.shift()!, reescrever, outroArquetipo: () => "cena_do_grupo" });
    expect(reescrever.mock.calls[0][1]).toEqual([{ criterio: "historia", motivo: expect.stringMatching(/^O arquétipo repete o último post da marca\. Reconte no arquétipo cena do grupo:/) }]);
    expect(r.post).toMatchObject({ gancho: "recontado", arquetipo: "cena_do_grupo" });
  });

  it("portão que o ciclo não resolve (variação sem outro arquétipo) fica no aviso, sem rodar à toa", async () => {
    const reescrever = vi.fn(async (p: PostGerado) => p);
    const r = await cicloDoPost(post(), { ...base, avaliar: async () => nota({}, { portao: [{ regra: "variacao", motivo: "O arquétipo repete o último post da marca." }] }), reescrever });
    expect(reescrever).not.toHaveBeenCalled();
    expect(r.post.avaliacao?.aviso).toMatch(/^Nota 100 de 100\. Não sai como está: O arquétipo repete o último post da marca/);
  });
});

describe("Auditoria da Fase 2: a variação dentro do lote", () => {
  it("o 1º do lote compara com a marca; os outros, com o anterior do lote; sem o anterior, com nada", async () => {
    const { variacaoNoLote } = await import("@/lib/motor/ciclo");
    const lote = [{ arquetipo: "historia" as const }, { arquetipo: "confronto" as const }, { arquetipo: "historia" as const }];
    expect(variacaoNoLote(lote, 0, 0, ["confronto"])).toEqual({ recentes: ["confronto"], evitar: [undefined, "confronto", "confronto"] });
    expect(variacaoNoLote(lote, 2, 0, ["historia"])).toEqual({ recentes: ["confronto"], evitar: ["confronto", undefined] });
    // A versão de um post só (o 3º do lote, sozinho): não sabe o anterior.
    expect(variacaoNoLote([{ arquetipo: "historia" as const }], 0, 2, ["historia"])).toEqual({ recentes: [], evitar: [undefined, undefined] });
  });
});

describe("Fase 3: voltas 0 só avalia", () => {
  it("com voltas 0 e sem 3ª volta, nenhuma reescrita e a nota fica gravada", async () => {
    const reescrever = vi.fn(async (p: PostGerado) => p);
    const r = await cicloDoPost(post(), { avaliar: async () => nota({ gancho: 20 }), reescrever, acabar: (p) => p, prazoMs: 200_000, voltas: 0, terceiraSeSobrarMs: Infinity });
    expect(reescrever).not.toHaveBeenCalled();
    expect(r.post.avaliacao).toMatchObject({ nota: 80, voltas: 0 });
  });
});
