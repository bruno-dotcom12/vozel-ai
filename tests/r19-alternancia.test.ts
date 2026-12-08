// Rodada 19 (Forja, Onda 1): a alternância. A fonte da ideia de cada vaga (vivência, post que rendeu, notícia, crença
// contrária, viral do radar) entra em rodízio dentro do lote e entre lotes; a forma evita as formas recentes da marca.
// Funções puras, sem modelo. Regra geral, nunca caso, nicho ou frase fixos.
import { describe, expect, it } from "vitest";
import {
  alternanciaLigada,
  fontesDoLote,
  FONTES_DA_IDEIA,
  materialDasFontes,
  postsQueRenderam,
  type MaterialDasFontes,
} from "@/lib/motor/alternancia";
import { escolherFormas, FORMAS_APROVADAS } from "@/lib/motor/formas";

const tudo: MaterialDasFontes = {
  vivencia: true,
  post_que_rendeu: [
    { id: "conta:marca:1", usuario: "marca", assunto: "bastidor da entrega", gancho: "Ninguém vê o que acontece antes da caixa sair", multiplo: 3.1, formato: "carrossel", por_que: "bastidor" },
    { id: "conta:marca:2", usuario: "marca", assunto: "erro de cobrança", gancho: "O erro que custa um mês", multiplo: 2.2, formato: "imagem", por_que: "dor" },
  ],
  noticia: [],
  crenca_contraria: true,
  viral_radar: true,
};
const tipos = (xs: ReturnType<typeof fontesDoLote>) => xs.map((x) => x!.tipo as string);

describe("alternanciaLigada", () => {
  it("só com ALTERNANCIA=1", () => {
    expect(alternanciaLigada({})).toBe(false);
    expect(alternanciaLigada({ ALTERNANCIA: "0" })).toBe(false);
    expect(alternanciaLigada({ ALTERNANCIA: "1" })).toBe(true);
  });
});

describe("fontesDoLote: rodízio dentro do lote", () => {
  it("não repete a fonte no lote enquanto houver fonte com material", () => {
    const f = fontesDoLote(4, tudo, []);
    expect(new Set(tipos(f)).size).toBe(4);
  });

  it("fonte sem material (notícia vazia) é pulada e a vaga registra de onde caiu", () => {
    const f = fontesDoLote(5, tudo, []);
    expect(tipos(f)).not.toContain("noticia");
    // Quatro fontes têm material: no quinto post o ciclo recomeça.
    expect(f.filter((x) => x?.caiu_de?.includes("noticia")).length).toBeGreaterThan(0);
  });

  it("lote maior que as fontes com material recomeça o ciclo, sem deixar vaga sem fonte", () => {
    const f = fontesDoLote(9, tudo, []);
    expect(f.every(Boolean)).toBe(true);
    const contagem = new Map<string, number>();
    for (const x of f) contagem.set(x!.tipo, (contagem.get(x!.tipo) ?? 0) + 1);
    // Nenhuma fonte passa de 3 vezes em 9 vagas com 4 fontes (2, 2, 2, 3).
    expect(Math.max(...contagem.values())).toBeLessThanOrEqual(3);
  });

  it("sem nenhuma fonte com material, a vaga fica sem fonte", () => {
    const f = fontesDoLote(2, { vivencia: false, post_que_rendeu: [], noticia: [], crenca_contraria: false, viral_radar: false }, []);
    expect(f).toEqual([undefined, undefined]);
  });

  it("notícia com material entra no rodízio e leva o link como referência", () => {
    const noticia = [{ titulo: "Regra nova", resumo: "o que mudou", url: "https://exemplo.com/regra", data: "2026-10-01" }];
    const f = fontesDoLote(5, { ...tudo, noticia }, []);
    const n = f.find((x) => x?.tipo === "noticia");
    expect(n?.ref).toBe("https://exemplo.com/regra");
  });

  it("post que rendeu leva o id do post do perfil; dois posts do lote não pegam o mesmo", () => {
    const f = fontesDoLote(9, tudo, []);
    const refs = f.filter((x) => x?.tipo === "post_que_rendeu").map((x) => x!.ref);
    expect(refs.length).toBeGreaterThan(1);
    expect(refs[0]).not.toBe(refs[1]);
    expect(refs.every((r) => /^conta:marca:[12]$/.test(r ?? ""))).toBe(true);
  });
});

describe("fontesDoLote: rodízio entre lotes", () => {
  it("o lote novo não começa pela fonte do último post da marca", () => {
    for (const ultimo of FONTES_DA_IDEIA.filter((t) => t !== "noticia")) {
      const f = fontesDoLote(1, tudo, [ultimo]);
      expect(f[0]?.tipo, `depois de ${ultimo}`).not.toBe(ultimo);
    }
  });

  it("começa pela fonte que a marca usa há mais tempo, nunca pela mais recente", () => {
    // O mais novo primeiro: viral do radar, crença contrária, vivência. Sobra o post que rendeu (nunca usado).
    const f = fontesDoLote(2, tudo, ["viral_radar", "crenca_contraria", "vivencia"]);
    expect(f[0]?.tipo).toBe("post_que_rendeu");
    expect(f[1]?.tipo).toBe("vivencia");
  });

  it("dois lotes seguidos alternam: as fontes do segundo são outras", () => {
    const um = tipos(fontesDoLote(3, tudo, []));
    const dois = tipos(fontesDoLote(3, tudo, [...um].reverse()));
    expect(dois.filter((t) => um.includes(t)).length).toBeLessThan(3);
    expect(dois[0]).not.toBe(um[um.length - 1]);
  });

  it("o post do perfil usado no lote anterior não volta de primeira", () => {
    const f = fontesDoLote(9, tudo, ["post_que_rendeu"], [], ["conta:marca:1"]);
    expect(f.find((x) => x?.tipo === "post_que_rendeu")?.ref).toBe("conta:marca:2");
  });
});

describe("fontesDoLote: a fonte que o estrategista trocou", () => {
  it("a preferida vale quando tem material e as outras vagas giram em volta dela", () => {
    const f = fontesDoLote(3, tudo, [], ["viral_radar", undefined, undefined]);
    expect(f[0]?.tipo).toBe("viral_radar");
    expect(new Set(tipos(f)).size).toBe(3);
  });

  it("a preferida sem material não vale (a vaga cai na do rodízio)", () => {
    const f = fontesDoLote(1, tudo, [], ["noticia"]);
    expect(f[0]?.tipo).not.toBe("noticia");
  });
});

describe("materialDasFontes: do que o motor já tem", () => {
  const ctx = (extra: Record<string, unknown> = {}) =>
    ({ memoria_founder: [], conhecimento_founder: {}, noticias: [], ...extra }) as never;

  it("vivência vem da memória ou da história do founder; crença, do conhecimento dele", () => {
    expect(materialDasFontes(ctx(), null, []).vivencia).toBe(false);
    expect(materialDasFontes(ctx({ memoria_founder: [{ id: "m1" }] }), null, []).vivencia).toBe(true);
    expect(materialDasFontes(ctx({ conhecimento_founder: { historia: "Comecei na garagem" } }), null, []).vivencia).toBe(true);
    expect(materialDasFontes(ctx({ conhecimento_founder: { crenca_contraria: "Preço baixo não vende" } }), null, []).crenca_contraria).toBe(true);
  });

  it("notícia vem de ctx.noticias com título e link; viral, de haver post no lote de virais", () => {
    const m = materialDasFontes(ctx({ noticias: [{ titulo: "A", resumo: "B", url: "https://x.com/a", data: "2026-10-01" }, { titulo: "sem link", resumo: "", url: "", data: "" }] }), { nicho: "x", posts: [{}], videos: [] } as never, []);
    expect(m.noticia).toHaveLength(1);
    expect(m.viral_radar).toBe(true);
    expect(materialDasFontes(ctx(), { nicho: "x", posts: [], videos: [] } as never, []).viral_radar).toBe(false);
  });
});

describe("postsQueRenderam: o que o perfil já provou, do acervo (sem Meta)", () => {
  const conta = (usuario: string) => ({
    usuario,
    voz: "",
    acima_da_media: [
      { multiplo: 1.1, formato: "imagem", assunto: "A", gancho: "Gancho A", por_que: "p" },
      { multiplo: 3.4, formato: "carrossel", assunto: "B", gancho: "Gancho B", por_que: "p" },
      { multiplo: 0.8, formato: "video", assunto: "C", gancho: "Gancho C", por_que: "p" },
    ],
  });

  it("do mais forte ao mais fraco, só acima da média, com id da conta e da posição", () => {
    const r = postsQueRenderam({ conta: conta("marca") } as never, 4);
    expect(r.map((p) => p.id)).toEqual(["conta:marca:2", "conta:marca:1"]);
    expect(r[0].multiplo).toBe(3.4);
  });

  it("junta a conta da empresa e a do founder; sem acervo, lista vazia", () => {
    expect(postsQueRenderam({ conta: conta("marca"), founder: conta("pessoa") } as never, 4).map((p) => p.usuario)).toContain("pessoa");
    expect(postsQueRenderam(null)).toEqual([]);
    expect(postsQueRenderam({} as never)).toEqual([]);
  });
});

describe("escolherFormas: evita as formas recentes da marca", () => {
  const vaga = { formato: "carrossel" as const };

  it("sem recentes, o resultado é o de sempre", () => {
    expect(escolherFormas([vaga, vaga]).map((f) => f?.id)).toEqual(escolherFormas([vaga, vaga], []).map((f) => f?.id));
  });

  it("a forma que a marca acabou de usar não é a escolhida quando há outra compatível livre", () => {
    const primeira = escolherFormas([vaga])[0]!.id;
    const nova = escolherFormas([vaga], [primeira])[0]!.id;
    expect(nova).not.toBe(primeira);
  });

  it("a preferida do estrategista também cede a uma livre quando é recente", () => {
    const compativeis = FORMAS_APROVADAS.filter((f) => f.formato.includes("carrossel"));
    expect(compativeis.length).toBeGreaterThan(2);
    const recente = compativeis[0].id;
    const r = escolherFormas([{ ...vaga, preferida: recente }], [recente]);
    expect(r[0]!.id).not.toBe(recente);
  });

  it("a preferida que não é recente continua valendo", () => {
    const compativeis = FORMAS_APROVADAS.filter((f) => f.formato.includes("carrossel"));
    const r = escolherFormas([{ ...vaga, preferida: compativeis[1].id }], [compativeis[0].id]);
    expect(r[0]!.id).toBe(compativeis[1].id);
  });

  it("com todas as compatíveis recentes, volta a que a marca usa há mais tempo", () => {
    const compativeis = FORMAS_APROVADAS.filter((f) => f.formato.includes("carrossel")).map((f) => f.id);
    // O mais novo primeiro: a última da lista é a mais antiga.
    const r = escolherFormas([vaga], compativeis);
    expect(r[0]!.id).toBe(compativeis[compativeis.length - 1]);
  });

  it("no lote, continua sem repetir forma", () => {
    const r = escolherFormas([vaga, vaga, vaga], ["x"]);
    expect(new Set(r.map((f) => f!.id)).size).toBe(3);
  });
});
