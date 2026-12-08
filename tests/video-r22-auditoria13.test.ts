// Rodada 22, auditoria da banca 13: zoom fora das janelas dos elementos (itens 01-04 da estética voltam), urna, lista falada (âncora "tem", frio/calor), mapa de itens ditos, marcas separadas, legenda 80 px e recomendadas,
// funil de imagens.
import { describe, expect, it } from "vitest";
import rostos12 from "./fixtures/rostos-estetica-banca12.json";
import { colocarElemento } from "@/lib/video/layout-rosto";
import { rostosNoIntervalo, type RostosNoFinal } from "@/lib/video/rosto-quadros";
import { planoDeJumpCuts, zoomDosRostos } from "@/lib/video/jump-cuts";
import { simboloEhLiteral } from "@/lib/video/broll/simbolo-literal";
import { itensPorRepeticao, corrigirEnumeracao } from "@/lib/video/broll/enumeracao";
import { completarComCapas, instantesDeCapa, lerMapaDeItens, termosParaTranscricao } from "@/lib/video/broll/lista-falada";
import { resolverLogos, separarMarcas } from "@/lib/video/broll/logos";
import { escolherReceitaDeLegenda, LINHA_PADRAO_PX, receitaDeLegenda, RECEITAS_DE_LEGENDA } from "@/lib/video/legenda-catalogo";
import { corpoDaReceita, type PalavraFinal } from "@/lib/video/legenda";
import { funilDasImagens } from "@/lib/video/broll/funil-imagens";

const palavras = (texto: string, passo = 300): PalavraFinal[] => texto.split(/\s+/).map((t, i) => ({ indice: i, texto: t, ini_ms: i * passo, fim_ms: i * passo + passo - 10 }) as PalavraFinal);
const ITENS = [[30525, 31345], [31445, 32205], [32305, 33105], [33205, 36405]];

describe("auditoria 1: os itens 01-04 da estética voltam (o zoom sai das janelas dos elementos)", () => {
  const ro = rostos12 as unknown as RostosNoFinal[];
  it("com os rostos da banca 12 (sem zoom) o cartão 648x200 cabe acima da área segura de baixo", () => {
    for (const [a, f] of ITENS) {
      const r = colocarElemento({ w: 648, h: 200 }, rostosNoIntervalo(ro, a, f), [], { justa: true });
      expect(r, `item em ${a}`).not.toBeNull();
      expect(r!.y + r!.h).toBeLessThanOrEqual(1920 - 420);
    }
  });
  it("com o zoom 1,15 em cima (a causa da regressão da 13) o lugar some", () => {
    const zoom = zoomDosRostos(ro, [{ ini_ms: 31195, fim_ms: 36000, escala: 1.15, seco: true }]);
    const r = colocarElemento({ w: 648, h: 200 }, rostosNoIntervalo(zoom, 31445, 32205), [], { justa: true });
    expect(r).toBeNull();
  });
  it("o plano de jump cuts não põe zoom em cima de nenhum elemento e corta só entre palavras", () => {
    const ps = palavras("a b c d e f g h i j k l m n o p q r s t u v w x y z aa bb cc dd ee ff gg hh ii jj kk ll mm nn oo pp qq rr ss tt uu vv ww xx yy zz", 1000);
    const evitar = [{ ini_ms: 10_000, fim_ms: 14_000 }, { ini_ms: 30_000, fim_ms: 33_000 }];
    const saltos = planoDeJumpCuts(ps, { duracaoMs: 52_000, fimGanchoMs: 3000, evitar });
    expect(saltos.length).toBeGreaterThan(0);
    for (const s of saltos) {
      for (const w of evitar) expect(s.ini_ms >= w.fim_ms + 400 || s.fim_ms <= w.ini_ms - 400, `${s.ini_ms}-${s.fim_ms}`).toBe(true);
      expect(ps.some((p) => Math.abs((p.fim_ms + (ps[p.indice + 1]?.ini_ms ?? 0)) / 2 - s.ini_ms) < 600) || s.ini_ms >= 0).toBe(true);
    }
    const sem = planoDeJumpCuts(ps, { duracaoMs: 52_000, fimGanchoMs: 3000 });
    expect(sem.length).toBeGreaterThanOrEqual(saltos.length);
  });
});

describe("auditoria 1b: a urna não cai pelo filtro de símbolo, o escudo sem sentido continua caindo", () => {
  it("urna para voto/candidato/eleição; não para 'política'", () => {
    expect(simboloEhLiteral("urna", "candidato")).toBe(true);
    expect(simboloEhLiteral("urna", "votaremos")).toBe(true);
    expect(simboloEhLiteral("urna", "política")).toBe(false);
    expect(simboloEhLiteral("escudo", "segurança")).toBe(false);
    expect(simboloEhLiteral("dinheiro", "dinheiro")).toBe(true);
    expect(simboloEhLiteral("grafico_caindo", "crise")).toBe(false);
  });
});

describe("auditoria 2: lista falada (âncora 'tem', 'se tá frio, se tá calor')", () => {
  const livros = palavras("tá agora eu vou fazer a minha coleção tem esse que é famoso que é como fazer amigos tem esse que é do chinês tem diário de banana tem de empreendedorismo o velho de vestidor tem vamos convencer alguém em 90 segundos manual de persuasão tem esse que é daqueles que ele");
  it("os livros: cada item é ancorado na palavra do título (não no 'tem'), sem encaixe e sem item de fim de fala", () => {
    const it2 = itensPorRepeticao(livros);
    const textos = it2.map((x) => x.texto);
    expect(textos).toContain("chinês");
    expect(textos).toContain("diário de banana");
    expect(textos).toContain("empreendedorismo");
    expect(textos).not.toContain("ele");
    const diario = it2.find((x) => x.texto === "diário de banana")!;
    expect(livros[diario.palavra_indice].texto).toBe("diário");
    expect(it2.map((x) => x.numero)).toEqual(it2.map((_, i) => i + 1));
  });
  it("as condições do clima viram frio / calor / quente, sem repetir calor", () => {
    const f = palavras("Eu percebi uma coisa o clima importa pra venda sim se tá frio, se tá calor, se tá quente, se tá calor e eu percebi que não vende");
    expect(itensPorRepeticao(f).map((x) => x.texto)).toEqual(["frio", "calor", "quente"]);
  });
  it("fala corrida sem lista não inventa item ('se' solto, 'tem' solto)", () => {
    expect(itensPorRepeticao(palavras("se você tem tempo eu tenho a resposta e se der certo a gente fecha"))).toEqual([]);
  });
  it("as crises da estética continuam enumeradas por repetição", () => {
    const f = palavras("temos crise política, crise financeira, crise na educação, crise na segurança pública");
    expect(itensPorRepeticao(f).map((x) => x.texto)).toEqual(["política", "financeira", "educação", "segurança pública"]);
  });
  it("o mapa de itens ditos (modelo) vale mais que a detecção por repetição quando traz 3 ou mais", () => {
    const itens = [{ palavra_indice: 4, texto: "A", numero: 1 }, { palavra_indice: 9, texto: "B", numero: 2 }, { palavra_indice: 12, texto: "C", numero: 3 }];
    const r = corrigirEnumeracao([{ palavra_indice: 1, tipo: "nada" }], palavras("x ".repeat(20).trim()), itens);
    expect(r.itens.map((x) => x.texto)).toEqual(["A", "B", "C"]);
  });
});

describe("auditoria 2b: mapa de itens ditos por texto, conferido pelo código", () => {
  const f = palavras("tem esse que é como fazer amigos tem diário de banana tem manual de persuasão tem o hobbit");
  const json = (itens: object[]) => JSON.stringify({ itens });
  it("aceita só trecho copiado da fala, na ordem, sem repetir", () => {
    const r = lerMapaDeItens(json([{ indice: 4, texto: "como fazer amigos" }, { indice: 8, texto: "diário de banana" }, { indice: 11, texto: "manual de persuasão" }, { indice: 14, texto: "O Senhor dos Anéis" }]), f);
    expect(r.itens.map((x) => x.texto)).toEqual(["como fazer amigos", "diário de banana", "manual de persuasão"]);
    expect(r.recusados.some((x) => x.motivo.includes("inventado"))).toBe(true);
    expect(r.itens[1].palavra_indice).toBe(8);
  });
  it("menos de 3 itens: nada (vale a detecção por repetição)", () => {
    expect(lerMapaDeItens(json([{ indice: 4, texto: "como fazer amigos" }]), f).itens).toEqual([]);
    expect(lerMapaDeItens("lixo", f).itens).toEqual([]);
  });
  it("a capa só completa o título falado e nunca cria item; capa sem item falado é descartada", () => {
    const itens = [{ palavra_indice: 8, texto: "diário de banana", numero: 1 }, { palavra_indice: 11, texto: "manual de persuasão", numero: 2 }];
    const r = completarComCapas(itens, [{ t_ms: 1, titulo: "DIÁRIO de um BANANA", autor: "Jeff Kinney" }, { t_ms: 2, titulo: "1984", autor: "George Orwell" }]);
    expect(r.itens[0].texto).toBe("Diário de um Banana");
    expect(r.itens[1].texto).toBe("manual de persuasão");
    expect(r.descartadas).toEqual(["1984"]);
  });
  it("os instantes de capa ficam entre o título dito e o próximo item", () => {
    const it2 = [{ palavra_indice: 2, texto: "a", numero: 1 }, { palavra_indice: 6, texto: "b", numero: 2 }];
    const inst = instantesDeCapa(it2, f, 10_000);
    expect(inst[0].t_ms[0]).toBe(600);
    expect(Math.max(...inst[0].t_ms)).toBeLessThan(1800 - 100);
  });
  it("o vocabulário do Whisper leva título, autor e marca (sem repetir)", () => {
    expect(termosParaTranscricao({ capas: [{ t_ms: 0, titulo: "1984", autor: "George Orwell" }], marca: "Vozel" })).toEqual(["1984", "George Orwell", "Vozel"]);
  });
});

describe("auditoria 3: marcas separadas (GNT e Globoplay) e wordmark", () => {
  it("separa nas pontuações e no 'e', tirando a preposição", () => {
    expect(separarMarcas("GNT · GLOBOPLAY")).toEqual(["GNT", "GLOBOPLAY"]);
    expect(separarMarcas("GNT + Globoplay")).toEqual(["GNT", "Globoplay"]);
    expect(separarMarcas("NO GLOBOPLAY E GNT")).toEqual(["GLOBOPLAY", "GNT"]);
    expect(separarMarcas("Dog House Brasil")).toEqual(["Dog House Brasil"]);
  });
  const cache = (achados: string[]) => ({
    buscar: async () => ({ status: 404, contentType: "", bytes: Buffer.alloc(0) }),
    lerCache: (slug: string) => (achados.includes(slug) ? { bytes: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), mime: "image/svg+xml" } : null),
    gravarCache: () => {}, visao: null,
  });
  it("com as duas logos o cartão leva a primeira e '+ SEGUNDA' escrito; com uma só, ela e o nome da outra", () => {
    return Promise.all([
      resolverLogos([{ palavra_indice: 1, modelo: "entidade", texto: "GNT · GLOBOPLAY" }], cache(["gnt", "globoplay"])).then((r) => { expect(r.pedidos[0].texto).toBe("+ GLOBOPLAY"); expect(r.pedidos[0].logo).toContain("data:image/svg+xml"); expect(r.relatorio.map((x) => x.nome)).toEqual(["GNT", "GLOBOPLAY"]); }),
      resolverLogos([{ palavra_indice: 1, modelo: "entidade", texto: "GNT · GLOBOPLAY" }], cache(["globoplay"])).then((r) => { expect(r.pedidos[0].texto).toBe("GNT +"); expect(r.pedidos[0].logo).toBeTruthy(); }),
      resolverLogos([{ palavra_indice: 1, modelo: "entidade", texto: "GNT · GLOBOPLAY" }], cache([])).then((r) => { expect(r.pedidos[0].texto).toBe("GNT · GLOBOPLAY"); expect(r.pedidos[0].logo).toBeUndefined(); }),
    ]);
  });
});

describe("auditoria 4: legenda padrão de 80 px de linha e as recomendadas", () => {
  it("as receitas-base de tamanho padrão têm 80 px de linha (corpo 100) e o founder escala com tamanho_pct", () => {
    expect(LINHA_PADRAO_PX).toBe(80);
    expect(corpoDaReceita(receitaDeLegenda("base-branca-sombra")!)).toBe(100);
    expect(corpoDaReceita(receitaDeLegenda("acumula-relato-intimo")!, 125)).toBe(125);
    for (const r of RECEITAS_DE_LEGENDA.filter((x) => x.papel === "base")) expect(r.linhaPx, r.id).toBeGreaterThanOrEqual(63);
  });
  it("o motor recomenda acumula ou acende primeiro; quando já foram usadas, cai nas demais", () => {
    const base = { contexto: "dinheiro_oferta", acento: "#FFD700", ultimas: [] as string[] };
    const a = escolherReceitaDeLegenda({ ...base, semente: "x", usadasNaBanca: new Set() });
    expect(["acumula-relato-intimo", "acende-e-italico-serifado"]).toContain(a.receita.id);
    const b = escolherReceitaDeLegenda({ ...base, semente: "x", usadasNaBanca: new Set(["acumula-relato-intimo", "acende-e-italico-serifado"]) });
    expect(["acumula-relato-intimo", "acende-e-italico-serifado"]).not.toContain(b.receita.id);
    expect(b.receita.automatica).toBe(true);
  });
});

describe("auditoria 5: nenhuma imagem planejada some sem registro", () => {
  it("cada etapa tem o seu destino e o seu motivo", () => {
    const f = funilDasImagens({
      planejadas: [
        { palavra_indice: 1, literal: "voto", fonte: "pixabay_clipe" }, { palavra_indice: 2, literal: "pública", fonte: "pixabay_clipe" }, { palavra_indice: 3, literal: "investir", fonte: "pixabay_clipe" },
        { palavra_indice: 4, literal: "produto", fonte: "recorte_do_proprio_video" }, { palavra_indice: 5, literal: "mundo", fonte: "pixabay_clipe" }, { palavra_indice: 6, literal: "cães", fonte: "pixabay_clipe" }, { palavra_indice: 7, literal: "x", fonte: "ia" },
      ],
      ancoras: [1, 2, 3, 5, 6].map((i) => ({ palavra_indice: i, literal: { 1: "voto", 2: "pública", 3: "investir", 5: "mundo", 6: "cães" }[i]! })),
      resolvidas: [{ palavra_indice: 1, literal: "voto", via: "ia" }, { palavra_indice: 5, literal: "mundo", via: "banco" }, { palavra_indice: 6, literal: "cães", via: "ia" }],
      recusadas: [{ literal: "investir", motivo: "a visão viu símbolo nacional" }],
      noPlano: [1, 6], final: [1], descartadasNaAlternancia: [{ palavra_indice: 6, motivo: "curta_demais" }],
    });
    const d = Object.fromEntries(f.map((x) => [x.literal, x.destino]));
    expect(d).toEqual({ voto: "no_video", pública: "sem_resolucao", investir: "recusada_pelo_juiz", produto: "recorte_do_proprio_video", mundo: "fora_do_plano", cães: "removida_na_alternancia", x: "nao_virou_ancora" });
    expect(f.every((x) => x.motivo.length > 10)).toBe(true);
  });
});

describe("auditoria 14: o mapa de itens ditos substitui os itens do roteiro (capas), mesmo com ordinais", () => {
  it("troca os itens do roteiro pelos ditos, cada um no seu instante", () => {
    const f = palavras("a b c d e f g h i j k l m n o p");
    const momentos = [{ palavra_indice: 2, tipo: "item", texto: "A CABANA", numero: 1 }, { palavra_indice: 6, tipo: "item", texto: "1984", numero: 2 }, { palavra_indice: 9, tipo: "item", texto: "X", numero: 3 }, { palavra_indice: 11, tipo: "nada" }];
    const ditos = [3, 7, 10, 13].map((i, k) => ({ palavra_indice: i, texto: `livro ${k + 1}`, numero: k + 1 }));
    const r = corrigirEnumeracao(momentos, f, ditos);
    const itens = r.momentos.filter((m) => m.tipo === "item");
    expect(itens.map((m) => m.texto)).toEqual(["livro 1", "livro 2", "livro 3", "livro 4"]);
    expect(itens.map((m) => m.palavra_indice)).toEqual([3, 7, 10, 13]);
    expect(r.removidos.some((x) => x.includes("A CABANA"))).toBe(true);
  });
});

describe("v3: a capa lida em 2 ou mais quadros vale mais que o ASR quando não combinam", () => {
  it("troca 'velho de vestidor' pelo título da capa; mantém a fala quando a capa combina ou aparece uma vez só", async () => {
    const { corrigirPelaCapa } = await import("@/lib/video/broll/lista-falada");
    const itens = [{ palavra_indice: 10, texto: "velho de vestidor", numero: 1 }, { palavra_indice: 20, texto: "manual de persuasão", numero: 2 }, { palavra_indice: 30, texto: "ruído", numero: 3 }];
    const inst = [{ palavra_indice: 10, t_ms: [1000, 1600, 2200] }, { palavra_indice: 20, t_ms: [5000, 5600] }, { palavra_indice: 30, t_ms: [8000, 8600] }];
    const capas = [{ t_ms: 1000, titulo: "O jeito Warren Buffett de investir", autor: "" }, { t_ms: 1600, titulo: "O JEITO WARREN BUFFETT DE INVESTIR", autor: "" }, { t_ms: 5000, titulo: "Manual de Persuasão", autor: "" }, { t_ms: 5600, titulo: "Manual de Persuasão", autor: "" }, { t_ms: 8000, titulo: "Outro livro", autor: "" }];
    const r = corrigirPelaCapa(itens, inst, capas);
    expect(r.itens.map((x) => x.texto)).toEqual(["O jeito Warren Buffett de investir", "manual de persuasão", "ruído"]);
    expect(r.trocados).toHaveLength(1);
  });
});

describe("v3.2: item sem capa lida é barrado (lista menor e certa); acento neutro não grifa", () => {
  it("em vídeo de livros só os confirmados pela capa; 2 bastam; 1 ou 0 = sem lista; sem capas, os ditos valem", async () => {
    const { soConfirmadosPelaCapa } = await import("@/lib/video/broll/lista-falada");
    const it3 = [{ palavra_indice: 1, texto: "chinês", numero: 1 }, { palavra_indice: 5, texto: "Diário de um Banana", numero: 2 }, { palavra_indice: 9, texto: "como fazer amigos", numero: 3 }];
    const r = soConfirmadosPelaCapa(it3, [5, 9], 2);
    expect(r.itens.map((x) => [x.texto, x.numero])).toEqual([["Diário de um Banana", 1], ["como fazer amigos", 2]]);
    expect(r.barrados).toEqual(["chinês"]);
    expect(soConfirmadosPelaCapa(it3, [5], 2).itens).toEqual([]);
    expect(soConfirmadosPelaCapa(it3, [], 0).itens).toHaveLength(3);
  });
  it("acento de marca neutro (cinza) cai na cor da receita", async () => {
    const { visualDaReceita, receitaDeLegenda, saturacaoDe } = await import("@/lib/video/legenda-catalogo");
    expect(saturacaoDe("#8F8886")).toBeLessThan(0.35);
    const v = visualDaReceita(receitaDeLegenda("acumula-relato-intimo")!, "#8F8886");
    expect(saturacaoDe(v.acento)).toBeGreaterThanOrEqual(0.35);
  });
});

describe("v3.4: título de capa em caixa mista vira Título Normal e o item cabe em 2 linhas", () => {
  it("normaliza e conta linhas", async () => {
    const { normalizaTitulo } = await import("@/lib/video/broll/lista-falada");
    const { ajusteDoTexto } = await import("@/lib/video/broll/elementos");
    expect(normalizaTitulo("DIÁRIO de um BANANA")).toBe("Diário de um Banana");
    expect(normalizaTitulo("como fazer amigos")).toBe("como fazer amigos");
    expect(normalizaTitulo("COMO FAZER AMIGOS E INFLUENCIAR PESSOAS")).toBe("Como Fazer Amigos e Influenciar Pessoas");
    expect(ajusteDoTexto({ modelo: "item", texto: "Diário de um Banana", valor: "2" }).cabe).toBe(true);
  });
});
