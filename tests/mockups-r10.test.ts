// Mockups no fim do onboarding, versão R10 (prioridade 2 do Bruno, docs/rodada-fotos-e-mockups.md): sem custo de IA,
// pela ordem dos padrões do radar no nicho (catálogo vivo; sem modelo, os curados), com os moldes da R10 (passo,
// checklist, número, comparação, grifo), 6 a 8 de formatos diferentes, "por que funciona" e o link do viral.
// Achados do radar (docs/pesquisa/radar-o-que-viraliza.md): gancho com número é raro nos virais; "mandar para alguém"
// pesa mais que "salvar".
import { describe, expect, it, vi } from "vitest";
import { cenaSchema } from "@/lib/editor/cena";
import { DEMOS } from "@/lib/engine/demo";
import { montarMockups, type Mockup, type VideoDosMockups } from "@/lib/mockups";
import { TEXTOS_NICHO } from "@/lib/mockups/textos-nicho";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { ViralParecido } from "@/lib/radar/contrato";
import type { BrandProfile, PadraoViral } from "@/lib/types";
import { construirCatalogo, padroesDoNicho } from "@/lib/virais/catalogo";
import { itensDoArquivo } from "@/lib/virais";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand as BrandProfile;
const semNumeroNoSite: BrandProfile = { ...cora, paragrafos: [], headings: { h1: ["Conta digital para empresas"], h2: [] }, provas: [] };
const catalogo = construirCatalogo(itensDoArquivo());
const padroes = padroesDoNicho(catalogo, "fintech", 20);
const pref = preferenciasSchema.parse({
  perfil_alvo: "founder",
  publico_alvo: "Donas de loja de bairro",
  founder: { nome: "Ana Souza" },
  conhecimento_founder: {
    problema_cliente: "A dona de loja não sabe quanto entrou no caixa no fim do dia.",
    crenca_contraria: "Planilha não é controle financeiro, é esperança.",
    historia: "No primeiro ano quase fechei a loja por não saber o caixa. Hoje ensino outras donas a não passar por isso.",
  },
});

const prova = (link: string, por_que: string): ViralParecido => ({
  id: link, origem: "radar", link, perfil: "@contaazul", formato: "video", tipo_gancho: "curiosidade", texto_gancho: "x", multiplo: 7.1, numero: null,
  por_que, miniatura: null, data: "2026-09-20", nicho: "fintech",
} as unknown as ViralParecido);

const video: VideoDosMockups = { padrao_id: "video--curiosidade", tipo_gancho: "curiosidade", prova: prova("https://www.instagram.com/reel/abc/", "Mostra um erro do caixa que todo dono comete, e quem assiste manda para o sócio.") };
const moldes = (m: Mockup[]) => m.map((x) => x.molde);

describe("mockups R10: moldes e variedade", () => {
  it("6 a 8, um de cada molde, sempre com passo a passo, checklist, opinião curta e vídeo curto; cena válida da marca", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const m = montarMockups(semNumeroNoSite, pref, padroes, 8, {}, video);
    expect(m.length).toBeGreaterThanOrEqual(6);
    expect(m.length).toBeLessThanOrEqual(8);
    expect(new Set(moldes(m)).size).toBe(m.length);
    for (const obrigatorio of ["passo", "checklist", "opiniao", "roteiro"]) expect(moldes(m)).toContain(obrigatorio);
    for (const x of m) expect(cenaSchema.safeParse(x.cena).success).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("não inventa: sem número real não há número em destaque; antes e depois nunca sem duas fotos", () => {
    const m = montarMockups(semNumeroNoSite, pref, padroes, 8, {}, video);
    expect(moldes(m)).not.toContain("numero");
    expect(moldes(m)).not.toContain("antes-depois");
    const comCaso = preferenciasSchema.parse({ ...pref, conhecimento_founder: { ...pref.conhecimento_founder, caso_com_numero: "A Padaria Sol passou a fechar o caixa em 15 minutos" } });
    const n = montarMockups(semNumeroNoSite, comCaso, padroes, 8, {}, video).find((x) => x.molde === "numero");
    expect(n).toBeTruthy();
    expect(JSON.stringify(n!.cena)).toContain("15");
  });

  it("o carrossel mostra o molde da R10 na lâmina de destaque: passo com os itens do nicho, checklist com as caixinhas", () => {
    const m = montarMockups(semNumeroNoSite, pref, padroes, 8, {}, video);
    const itens = TEXTOS_NICHO.fintech.listas.flat();
    for (const molde of ["passo", "checklist"] as const) {
      const x = m.find((y) => y.molde === molde)!;
      expect(x.lamina_destaque).toBe(1);
      expect(x.cena.laminas.length).toBeGreaterThanOrEqual(2);
      const destaque = JSON.stringify(x.cena.laminas[1]);
      expect(itens.some((t) => destaque.includes(t))).toBe(true);
    }
  });

  it("achado do radar: gancho com número no máximo em dois (a lista numerada e o número real), e nunca primeiro", () => {
    const m = montarMockups(cora, pref, padroes, 8, {}, video);
    expect(m.filter((x) => x.tipo_gancho === "numero").length).toBeLessThanOrEqual(2);
    expect(m[0].tipo_gancho).not.toBe("numero");
  });

  it("opinião curta em até 20 palavras (regra do print da R10)", () => {
    const longa = preferenciasSchema.parse({ ...pref, conhecimento_founder: { ...pref.conhecimento_founder, crenca_contraria: "Planilha não é controle financeiro de verdade porque ninguém abre a planilha depois da segunda semana do mês e o caixa some sem ninguém perceber o que aconteceu" } });
    const op = montarMockups(cora, longa, padroes, 8, {}, video).find((x) => x.molde === "opiniao")!;
    expect(op.frase.split(/\s+/).length).toBeLessThanOrEqual(20);
  });

  it("vídeo curto: gancho escrito na tela (até 42 caracteres), padrão de vídeo do radar e a prova dele", () => {
    const r = montarMockups(cora, pref, padroes, 8, {}, video).find((x) => x.molde === "roteiro")!;
    expect(r.formato).toBe("video");
    // O padrão segue a abertura da capa (auditoria de 02/10: capa específica, nunca "o que ninguém te conta"); o vídeo
    // do radar vai como referência do formato.
    expect(r.padrao_id).toBe(`video--${r.tipo_gancho}`);
    expect(r.roteiro!.gancho_tela.length).toBeLessThanOrEqual(42);
    expect(r.prova?.link).toBe("https://www.instagram.com/reel/abc/");
    // Com a mesma abertura do vídeo do radar, o padrão é o dele.
    const mesmo = montarMockups(cora, pref, padroes, 8, {}, { ...video, padrao_id: "video--erro-comum", tipo_gancho: "erro-comum" }).find((x) => x.molde === "roteiro")!;
    if (mesmo.tipo_gancho === "erro-comum") expect(mesmo.padrao_id).toBe("video--erro-comum");
    // Sem padrão de vídeo no radar, sai assim mesmo, sem prova.
    const sem = montarMockups(cora, pref, padroes, 8, {}, null).find((x) => x.molde === "roteiro")!;
    expect(sem.prova ?? null).toBeNull();
  });
});

describe("mockups R10: por que funciona e a ordem do radar", () => {
  it("todo mockup diz por que funciona; com viral do radar, o porquê e o link são dele", () => {
    const carrossel = padroes.find((p) => p.formato === "carrossel" && p.tipo_gancho !== "numero")!;
    const provas = { [carrossel.id]: prova("https://www.instagram.com/p/xyz/", "Conta o erro que o dono comete sem perceber, em passos, e dá vontade de mandar para o sócio.") };
    const m = montarMockups(cora, pref, padroes, 8, provas, video);
    for (const x of m) {
      expect(x.por_que_funciona.length).toBeGreaterThan(20);
      expect(x.por_que_funciona).not.toMatch(/gancho|slide|CTA|engajamento|viral|algoritmo/i);
    }
    const doRadar = m.find((x) => x.prova?.link === "https://www.instagram.com/p/xyz/")!;
    expect(doRadar.formato).toBe("carrossel");
    expect(doRadar.por_que_funciona).toBe(provas[carrossel.id].por_que);
  });

  it("a ordem segue o radar: o padrão mais forte do nicho (sem número) vira o primeiro mockup", () => {
    const forte = padroes.find((p) => p.formato === "print-tweet" && p.tipo_gancho === "polemica")!;
    const opiniaoPrimeiro: PadraoViral[] = [forte, ...padroes.filter((p) => p.id !== forte.id)];
    const m = montarMockups(cora, pref, opiniaoPrimeiro, 8, {}, video);
    expect(m[0].molde).toBe("opiniao");
    expect(m[0].padrao_id).toBe(opiniaoPrimeiro[0].id);
  });

  it("nome e descrição pelo molde, em português simples", () => {
    const m = montarMockups(cora, pref, padroes, 8, {}, video);
    const passo = m.find((x) => x.molde === "passo")!;
    expect(passo.nome_simples).toMatch(/^Passo a passo que /);
    for (const x of m) expect(`${x.nome_simples} ${x.descricao}`).not.toMatch(/gancho|slide|CTA|tweet|hook/i);
  });
});

describe("mockups R10: escolhas viram sinal para a 1ª pauta", () => {
  it("a escolha leva o molde; o CONTEXTO nomeia pelo molde (e o vídeo como vídeo curto); escolha antiga sem molde segue valendo", async () => {
    const { escolhaDoMockup, escolhasMockupsSchema } = await import("@/lib/mockups");
    const { estilosParaContexto } = await import("@/lib/mockups/escolhas");
    const m = montarMockups(cora, pref, padroes, 8, {}, video);
    const passo = m.find((x) => x.molde === "passo")!;
    const roteiro = m.find((x) => x.molde === "roteiro")!;
    expect(escolhaDoMockup(passo)).toMatchObject({ molde: "passo" });
    const e = escolhasMockupsSchema.parse({ gostei: [escolhaDoMockup(passo), escolhaDoMockup(roteiro)], nao_quero: [{ padrao_id: "lista--numero", formato: "lista", tipo_gancho: "numero", template: "lista" }] });
    const nomes = estilosParaContexto(e)!;
    expect(nomes.preferidos[0]).toMatch(/^Passo a passo com abertura de /);
    expect(nomes.preferidos[1]).toMatch(/^Vídeo curto com abertura de /);
    expect(nomes.evitar[0]).toMatch(/^Lista com abertura de número/);
  });

  it("o motor da R10 respeita: formato marcado primeiro no rodízio e a abertura marcada em cada post", async () => {
    const { escolhaDoMockup } = await import("@/lib/mockups");
    const { montarContexto } = await import("@/lib/motor/contexto");
    const { pautaDoLote } = await import("@/lib/motor/paralelo");
    const m = montarMockups(cora, pref, padroes, 8, {}, video);
    const opiniao = m.find((x) => x.molde === "opiniao")!;
    const p = preferenciasSchema.parse({ ...pref, mockups: { gostei: [escolhaDoMockup(opiniao)], nao_quero: [] } });
    const pauta = pautaDoLote(montarContexto(cora, p, { quantidade: 4 }), 4, p.mockups);
    // Rodada 13: print de tweet só nasce de um viral de print; sem ele, a opinião marcada vira frase em destaque.
    expect(pauta[0].formato_preferido).toBe("citacao");
    expect(pauta.every((x) => x.abertura_preferida)).toBe(true);
  });
});

describe("mockups R10: cada molde com o texto certo (folha de capturas de 02/10)", () => {
  it("opinião curta é opinião: abre com a crença da pessoa (se passar no portão), nunca com frase de tutorial", () => {
    const limpa = preferenciasSchema.parse({ ...pref, conhecimento_founder: { ...pref.conhecimento_founder, crenca_contraria: "Planilha sozinha nunca mostrou o caixa do dia." } });
    const m = montarMockups(cora, limpa, padroes, 8, {}, video);
    const op = m.find((x) => x.molde === "opiniao")!;
    expect(op.frase).toBe("Planilha sozinha nunca mostrou o caixa do dia");
    expect(["polemica", "contraintuitivo", "erro-comum"]).toContain(op.tipo_gancho);
    // A crença fica para a opinião: nenhum outro exemplo usa a mesma frase.
    expect(m.filter((x) => x.frase === op.frase)).toHaveLength(1);
    // Sem crença, a opinião sai de uma frase-modelo de opinião, nunca de "como começar".
    const semCrenca = preferenciasSchema.parse({ ...pref, conhecimento_founder: { problema_cliente: pref.conhecimento_founder!.problema_cliente } });
    const op2 = montarMockups(cora, semCrenca, padroes, 8, {}, video).find((x) => x.molde === "opiniao")!;
    expect(op2.frase).not.toMatch(/^Como começar|^Por que escolher/);
  });

  it("frase em destaque só com as palavras da pessoa (nunca frase-modelo promocional grifada)", () => {
    for (const p of [pref, null]) {
      const f = montarMockups(cora, p, padroes, 8, {}, video).find((x) => x.molde === "frase");
      if (f) expect(f.frase_origem).toBe("voce");
    }
  });
});

describe("mockups R10: marca sem respostas do onboarding (folha da Sallve, 02/10)", () => {
  const sallve = DEMOS.find((d) => d.id === "sallve")!.brand as BrandProfile;
  const padroesDtc = padroesDoNicho(catalogo, "ecommerce-dtc", 20);

  it("ainda dá 6 exemplos, sem frase promocional e sem o vídeo repetir o passo a passo cortado", async () => {
    const { publicoCurto } = await import("@/lib/mockups");
    const m = montarMockups(sallve, null, padroesDtc, 8, {}, null);
    expect(m.length).toBeGreaterThanOrEqual(6);
    expect(new Set(moldes(m)).size).toBe(m.length);
    expect(m.map((x) => x.frase).join(" | ")).not.toMatch(/Por que escolher/);
    const roteiro = m.find((x) => x.molde === "roteiro")!;
    expect(roteiro.roteiro!.gancho_tela.length).toBeLessThanOrEqual(42);
    for (const x of m) if (x !== roteiro) expect(x.frase.startsWith(roteiro.frase)).toBe(false);
    // Público de uma palavra ("pessoas") não vira "o erro mais comum entre pessoas".
    expect(publicoCurto("pessoas")).toBeNull();
    expect(m.map((x) => x.frase).join(" | ")).not.toMatch(/entre pessoas\b/);
    // A frase-modelo em destaque sai assinada pela marca e sem grifo (o grifo é da frase da pessoa).
    const frase = m.find((x) => x.molde === "frase");
    if (frase && frase.frase_origem !== "voce") expect(JSON.stringify(frase.cena)).not.toMatch(/"destaque":\{"trecho"/);
  });
});

describe("mockups R10: capas pelas regras do portão (auditoria da folha da Cora, 02/10)", () => {
  const sallve = DEMOS.find((d) => d.id === "sallve")!.brand as BrandProfile;
  const padroesDtc = padroesDoNicho(catalogo, "ecommerce-dtc", 20);
  const clickbait = /ningu[eé]m (te )?(conta|fala)|pouca gente (v[eê]|sabe)|o que quase ningu[eé]m|o lado de/i;

  it("nenhuma capa com tique, 'não é X, é Y', fórmula bloqueada, clickbait ou mais de 12 palavras, nem quando é da pessoa", async () => {
    const { tiquesDosTextos } = await import("@/lib/aprendizado/tiques");
    const { formulasDoTexto } = await import("@/lib/qualidade/repeticao");
    const comFormula = preferenciasSchema.parse({ ...pref, conhecimento_founder: { ...pref.conhecimento_founder, historia: "Em 2019 quase fechei a loja por não saber o caixa." } });
    for (const [brand, p, ps] of [[cora, pref, padroes], [cora, comFormula, padroes], [sallve, null, padroesDtc]] as const) {
      const m = montarMockups(brand, p, ps, 8, {}, video);
      expect(m.length).toBeGreaterThanOrEqual(6);
      for (const x of m) {
        expect(tiquesDosTextos([{ onde: "gancho", texto: x.frase }]), x.frase).toEqual([]);
        expect(formulasDoTexto(x.frase), x.frase).toEqual([]);
        expect(x.frase, x.frase).not.toMatch(clickbait);
        expect(x.frase.split(/\s+/).length, x.frase).toBeLessThanOrEqual(12);
      }
    }
    // "Planilha não é controle financeiro, é esperança" é "não é X, é Y": não sai, mesmo sendo da pessoa.
    expect(montarMockups(cora, pref, padroes, 8, {}, video).map((x) => x.frase)).not.toContain("Planilha não é controle financeiro, é esperança");
  });

  it("assunto específico antes da frase-modelo: o passo a passo e o checklist têm título que bate com os itens; nada de 'sobre finanças'", async () => {
    const { TITULOS_DAS_LISTAS } = await import("@/lib/mockups/textos-nicho");
    for (const [brand, ps, nicho] of [[cora, padroes, "fintech"], [sallve, padroesDtc, "ecommerce-dtc"]] as const) {
      const m = montarMockups(brand, null, ps, 8, {}, video);
      for (const molde of ["passo", "checklist"] as const) expect(TITULOS_DAS_LISTAS[nicho]).toContain(m.find((x) => x.molde === molde)!.frase);
      expect(m.map((x) => x.frase).join(" | ")).not.toMatch(/sobre (finanças|compras online)\b/);
      // A abertura do nome bate com a capa que saiu (nada de "abre com uma pergunta" numa capa sem pergunta).
      for (const x of m) if (x.tipo_gancho === "pergunta") expect(x.frase.trim().endsWith("?"), x.frase).toBe(true);
    }
  });

  it("todo nicho tem título para as duas listas, curto, sem número e sem passar no portão por engano", async () => {
    const { TITULOS_DAS_LISTAS, TEXTOS_NICHO: T } = await import("@/lib/mockups/textos-nicho");
    const { tiquesDosTextos } = await import("@/lib/aprendizado/tiques");
    for (const n of Object.keys(T) as (keyof typeof T)[]) {
      expect(TITULOS_DAS_LISTAS[n], n).toHaveLength(2);
      for (const t of TITULOS_DAS_LISTAS[n]) {
        expect(t.split(/\s+/).length, t).toBeLessThanOrEqual(10);
        expect(t, t).not.toMatch(/\d|grátis|garant|\bcura/i);
        expect(tiquesDosTextos([{ onde: "gancho", texto: t }]), t).toEqual([]);
      }
    }
  });
});

describe("mockups R10: nada repetido entre exemplos (folhas de 02/10, segunda rodada)", () => {
  const sallve = DEMOS.find((d) => d.id === "sallve")!.brand as BrandProfile;
  const padroesDtc = padroesDoNicho(catalogo, "ecommerce-dtc", 20);
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/);
  const trigramas = (s: string) => { const w = norm(s); return new Set(w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(" "))); };

  it("duas capas nunca dividem 3 palavras seguidas, e o vídeo não repete item visível do checklist", () => {
    for (const [brand, ps] of [[cora, padroes], [sallve, padroesDtc]] as const) {
      const m = montarMockups(brand, null, ps, 8, {}, null);
      expect(m.length).toBeGreaterThanOrEqual(6);
      for (const a of m) for (const b of m) if (a !== b) expect([...trigramas(a.frase)].some((t) => trigramas(b.frase).has(t)), `${a.frase} x ${b.frase}`).toBe(false);
      const checklist = JSON.stringify(m.find((x) => x.molde === "checklist")!.cena.laminas[1]);
      expect(checklist.includes(m.find((x) => x.molde === "roteiro")!.frase)).toBe(false);
    }
  });
});
