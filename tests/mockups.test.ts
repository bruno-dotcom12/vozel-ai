import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null, salvarAnalise: async () => undefined, contarUso: async () => 0, registrarUso: async () => undefined,
    listarDecisoes: async () => [], listarResultados: async () => [], listarVirais: async () => [], buscarAnalise: async () => null,
  },
}));
// Nenhuma IA nos mockups: se alguém chamar o LLM, o teste quebra.
const llm = vi.hoisted(() => ({ chamadas: 0, prompts: [] as string[], resposta: "" }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({ nome: "falso", gerar: async (_s: string, p: string) => { llm.chamadas++; llm.prompts.push(p); return llm.resposta; } }),
}));

import { POST } from "@/app/api/mockups/route";
import { cenaSchema } from "@/lib/editor/cena";
import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { temaLimpo } from "@/lib/mockups";
import { dadosDoOnboarding, descricaoSimples, escolhaDoMockup, fraseDaAbertura, limparResposta, montarMockups, nomeSimples, slidesDoMockup, variar, type EscolhasMockups } from "@/lib/mockups";
import { TEMA_DO_NICHO, TEXTOS_NICHO } from "@/lib/mockups/textos-nicho";
import { IDS_NICHO } from "@/lib/types";
import { estilosParaContexto, formatosPelasEscolhas, ordenarPelasEscolhas } from "@/lib/mockups/escolhas";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import type { BrandProfile, PadraoViral } from "@/lib/types";
import { construirCatalogo, padroesDoNicho } from "@/lib/virais/catalogo";
import { itensDoArquivo } from "@/lib/virais";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand as BrandProfile;
const catalogo = construirCatalogo(itensDoArquivo());
const padroes = padroesDoNicho(catalogo, "fintech", 20);
const pref = preferenciasSchema.parse({
  perfil_alvo: "founder",
  publico_alvo: "Donas de loja de bairro",
  founder: { nome: "Ana Souza" },
  conhecimento_founder: {
    problema_cliente: "A dona de loja não sabe quanto entrou no caixa no fim do dia.",
    objecao_cliente: "Banco digital é seguro para empresa",
    diferencial: "A gente mostra o caixa do dia no celular, sem planilha.",
    crenca_contraria: "Planilha não é controle financeiro, é esperança.",
    historia: "No primeiro ano quase fechei a loja por não saber o caixa. Hoje ensino outras donas a não passar por isso.",
  },
});

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  llm.chamadas = 0;
  llm.prompts = [];
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("mockups sem IA", () => {
  it("de 6 a 8, variados, com cena válida da marca e as palavras da pessoa", () => {
    const m = montarMockups(cora, pref, padroes, 8);
    expect(m.length).toBeGreaterThanOrEqual(6);
    expect(m.length).toBeLessThanOrEqual(8);
    expect(new Set(m.map((x) => x.formato)).size).toBeGreaterThanOrEqual(4);
    for (const x of m) {
      expect(cenaSchema.safeParse(x.cena).success).toBe(true);
      expect(x.cena.laminas.length).toBeLessThanOrEqual(3);
      expect(x.frase.length).toBeGreaterThan(5);
      expect(x.frase).not.toMatch(/\[PREENCHER|undefined|null/);
    }
    // A cor da marca está na cena.
    expect(JSON.stringify(m[0].cena).toLowerCase()).toContain(cora.paleta.primaria.toLowerCase());
    expect(m.some((x) => x.frase_origem === "voce")).toBe(true);
    expect(llm.chamadas).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("não inventa: sem número não há dado de impacto; sem história não há bastidor; sem caso nem depoimento não há prova", () => {
    const vazio = dadosDoOnboarding({ ...cora, paragrafos: [], headings: { h1: [], h2: [] }, provas: [] }, null);
    expect(vazio.numero).toBeNull();
    expect(slidesDoMockup("dado-impacto", "x", vazio)).toBeNull();
    expect(slidesDoMockup("bastidor", "x", vazio)).toBeNull();
    expect(fraseDaAbertura("prova-social", { ...vazio, depoimento: null })).toBeNull();
    expect(fraseDaAbertura("historia-pessoal", vazio)).toBeNull();
    // O modelo do formato entra só com o público e o tema, sem fato.
    expect(fraseDaAbertura("erro-comum", vazio)).toMatchObject({ origem: "modelo" });
  });

  it("frases com as palavras da pessoa quando existem", () => {
    const d = dadosDoOnboarding(cora, pref);
    expect(fraseDaAbertura("contraintuitivo", d)).toEqual({ frase: "Planilha não é controle financeiro, é esperança", origem: "voce" });
    // Dúvida que não é pergunta não vira abertura (vira pergunta-modelo); a que é pergunta, sim.
    expect(fraseDaAbertura("pergunta", d)).toMatchObject({ origem: "modelo" });
    expect(fraseDaAbertura("pergunta", { ...d, objecao: "Banco digital é seguro para empresa?" })).toEqual({ frase: "Banco digital é seguro para empresa?", origem: "voce" });
    expect(fraseDaAbertura("historia-pessoal", d)?.frase).toBe("No primeiro ano quase fechei a loja por não saber o caixa");
    // Citação: o nome da founder só quando a frase é dela; frase-modelo sai assinada pela marca.
    expect(slidesDoMockup("citacao", "Frase", d, "voce")).toEqual([{ titulo: "Ana Souza", texto: "Frase" }]);
    expect(slidesDoMockup("citacao", "Frase", d, "modelo")).toEqual([{ titulo: d.marca, texto: "Frase" }]);
  });

  it("auditoria R3 e R10: todos em 4:5, sem frase repetida, tema sem sigla, público curto, bastidor sem repetir o título", async () => {
    const { temaLimpo, publicoCurto } = await import("@/lib/mockups");
    const m = montarMockups(cora, pref, padroes, 8);
    expect(m.every((x) => x.cena.tamanho === "feed")).toBe(true);
    expect(new Set(m.map((x) => x.frase.toLowerCase())).size).toBe(m.length);
    expect(temaLimpo("healthtech / Bem-estar feminino")).toBe("bem-estar feminino");
    expect(temaLimpo("SaaS")).toBeNull();
    expect(publicoCurto("Mulheres de 40 a 55 anos que sentem os sintomas da menopausa")).toBe("mulheres de 40 a 55 anos");
    const d = dadosDoOnboarding(cora, pref);
    expect(fraseDaAbertura("erro-comum", { ...d, publico: "mulheres de 40 a 55 anos" })?.frase).toBe("O erro mais comum entre mulheres de 40 a 55 anos");
    const bastidor = slidesDoMockup("bastidor", "No primeiro ano quase fechei a loja por não saber o caixa", d)!;
    expect(bastidor[0].texto).not.toContain("No primeiro ano quase fechei");
    // Lista vem dos textos do nicho (fintech para a Cora), não de itens genéricos (auditoria A3).
    const lista = slidesDoMockup("lista", "x", d)!.slice(1).map((i) => i.titulo);
    expect(TEXTOS_NICHO.fintech.listas).toContainEqual(lista);
  });

  it("respostas cruas viram frase limpa; recorte curto não vira frase (casos do metodo-claro.com)", () => {
    expect(limparResposta("que menopausa nao tem cura rápida")).toBe("Menopausa não tem cura rápida");
    expect(limparResposta("porque temos um ótimo canal de distribuição")).toBe("Temos um ótimo canal de distribuição");
    expect(limparResposta("menopausa em mulheres")).toBeNull();
    expect(limparResposta("Nao sei")).toBeNull();
    const d = dadosDoOnboarding(cora, preferenciasSchema.parse({ conhecimento_founder: {
      problema_cliente: "menopausa em mulheres", diferencial: "porque temos um ótimo canal de distribuição", crenca_contraria: "que menopausa nao tem cura rápida" } }));
    expect(d.problema).toBeNull();
    expect(fraseDaAbertura("contraintuitivo", d)).toEqual({ frase: "Menopausa não tem cura rápida", origem: "voce" });
    // O diferencial não vira abertura; e o antes e depois nunca cola a resposta crua (vem dos textos do nicho).
    expect(fraseDaAbertura("promessa", d)).toMatchObject({ origem: "modelo" });
    expect(fraseDaAbertura("promessa", d)?.frase).not.toMatch(/porque|canal de distribuição/);
    const ad = slidesDoMockup("antes-depois", "x", d)!;
    expect(ad.map((x) => x.titulo)).toEqual(["Antes", "Depois"]);
    expect(TEXTOS_NICHO[d.nicho!].antesDepois).toContainEqual([ad[0].texto, ad[1].texto]);
  });

  it("auditoria A3 (R10: um exemplo por molde), nenhuma arte repetida, nenhuma resposta crua no texto", () => {
    const respostas = {
      problema_cliente: "Homem que quer se vestir bem sem pensar muito e não tem tempo de ir a loja",
      diferencial: "Tecido com tecnologia que não amassa e não precisa passar",
      objecao_cliente: "Será que o tamanho vai servir em mim?",
    };
    const p2 = preferenciasSchema.parse({ perfil_alvo: "founder", conhecimento_founder: respostas });
    const m = montarMockups(cora, p2, padroes, 8);
    expect(m.length).toBeGreaterThanOrEqual(6);
    // R10: o carrossel pode aparecer como passo a passo e como comparação (artes diferentes); o molde nunca repete.
    expect(new Set(m.map((x) => x.molde)).size).toBe(m.length);
    const artes = m.map((x) => JSON.stringify(x.cena.laminas[0]));
    expect(new Set(artes).size).toBe(m.length);
    const textos = m.flatMap((x) => x.cena.laminas.flatMap((l) => JSON.stringify(l)));
    // A cena carrega o texto (senão a checagem abaixo passaria à toa).
    const comFrase = m.filter((x) => ["capa-gancho", "citacao", "print-x", "lista"].includes(x.template));
    expect(comFrase.length).toBeGreaterThan(2);
    for (const x of comFrase) expect(textos.some((t) => t.includes(JSON.stringify(x.frase.slice(0, 12)).slice(1, -1)))).toBe(true);
    // Sem tema, a frase-modelo usa a contração certa ("do seu mercado", nunca "de o seu mercado").
    expect(m.map((x) => x.frase).join(" ")).not.toMatch(/\b(de|em) o seu/);
    const ad = m.find((x) => x.template === "antes-depois");
    if (ad) expect(JSON.stringify(ad.cena.laminas[0])).toMatch(/Antes|Depois/i);
    for (const r of [respostas.problema_cliente, respostas.diferencial]) {
      expect(textos.some((t) => t.includes(r.slice(0, 30)))).toBe(false);
    }
  });

  it("reauditoria N4: saúde sem conselho de saúde genérico; segundo exemplo do mesmo modelo com outra lista", () => {
    const saude = TEXTOS_NICHO.healthtech.listas.flat().join(" ");
    expect(saude).not.toMatch(/durma|beba|água|exerc|mexa o corpo|dieta|alimenta|remédio/i);
    const d = { ...dadosDoOnboarding(cora, pref), nicho: "healthtech" as const };
    const a = slidesDoMockup("lista", "x", d, "modelo", 0)!.slice(1);
    const b = slidesDoMockup("lista", "y", d, "modelo", 1)!.slice(1);
    expect(a).not.toEqual(b);
    const ad0 = slidesDoMockup("antes-depois", "x", d, "modelo", 0);
    const ad1 = slidesDoMockup("antes-depois", "x", d, "modelo", 1);
    expect(ad0).not.toEqual(ad1);
  });

  it("reauditoria F2: tema concreto, nunca 'o seu mercado'", () => {
    expect(temaLimpo("Saúde mental digital: terapia online para empresas e pessoas")).toBe("saúde mental digital");
    expect(temaLimpo("Terapia online para empresas, pessoas e planos de saúde corporativos")).toBe("terapia online para empresas");
    expect(temaLimpo("Terapia online e presencial para empresas e pessoas de todo o Brasil")).toBe("terapia online e presencial");
    expect(temaLimpo("healthtech / Bem-estar feminino")).toBe("bem-estar feminino");
    const semSegmento = dadosDoOnboarding(cora, null);
    expect(semSegmento.tema).not.toBe("o seu mercado");
    expect(Object.values(TEMA_DO_NICHO)).toContain(semSegmento.tema);
    const m = montarMockups(cora, null, padroes, 8);
    expect(m.map((x) => x.frase).join(" ")).not.toMatch(/seu mercado/);
  });

  it("nichos novos: saúde sem conselho de saúde nem promessa; advocacia sem causa ganha; todo nicho com textos e tema", () => {
    for (const n of ["healthtech", "odontologia", "estetica", "nutricao", "psicologia", "fitness"] as const) {
      const textos = [...TEXTOS_NICHO[n].listas.flat(), ...TEXTOS_NICHO[n].antesDepois.flat()].join(" ");
      expect(TEXTOS_NICHO[n].listas.flat().join(" ")).not.toMatch(/durma|beba|água|mexa o corpo|\bcoma\b|\bevite\b|\btome\b/i);
      expect(textos).not.toMatch(/\bcura|garant|emagre|resultado em|em \d+ dias|rejuvenesc/i);
    }
    expect([...TEXTOS_NICHO.advocacia.listas.flat(), ...TEXTOS_NICHO.advocacia.antesDepois.flat()].join(" ")).not.toMatch(/ganh|garant|vitória|indeniza/i);
    for (const n of IDS_NICHO) {
      expect(TEXTOS_NICHO[n].antesDepois.length).toBeGreaterThanOrEqual(2);
      expect(TEXTOS_NICHO[n].listas.length).toBeGreaterThanOrEqual(2);
      expect(TEMA_DO_NICHO[n].length).toBeGreaterThan(2);
    }
  });

  it("contrações nas frases-modelo", async () => {
    const { contrair } = await import("@/lib/mockups");
    expect(contrair("O lado de o seu mercado que pouca gente vê")).toBe("O lado do seu mercado que pouca gente vê");
    expect(contrair("O que quase ninguém faz certo em a área")).toBe("O que quase ninguém faz certo na área");
    expect(contrair("Por onde começar em finanças")).toBe("Por onde começar em finanças");
  });

  it("nome e descrição para o founder, sem jargão", () => {
    const m = montarMockups(cora, pref, padroes, 8);
    for (const x of m) {
      expect(`${x.nome_simples} ${x.descricao}`).not.toMatch(/gancho|slide|CTA|tweet|cheat|hook|palavra-chave/i);
      expect(x.descricao).toMatch(/^[A-ZÀ-Ú].*\.$/);
      expect(x.descricao.split(/(?<=\.)\s/)).toHaveLength(1);
    }
    expect(nomeSimples("carrossel", "pergunta")).toBe("Carrossel que abre com uma pergunta");
    expect(descricaoSimples("print-tweet", "polemica")).toBe("Uma opinião curta, com cara de post escrito na hora, abrindo com uma opinião forte.");
  });

  it("variedade: um de cada formato primeiro", () => {
    const v = variar(padroes);
    const primeiros = v.slice(0, new Set(padroes.map((p) => p.formato)).size);
    expect(new Set(primeiros.map((p) => p.formato)).size).toBe(primeiros.length);
  });

  it("rota: sem IA e sem rede, com e sem preferências; brand incompleto é 400", async () => {
    const pedir = (corpo: unknown) => POST(new Request("https://x.test/api/mockups", { method: "POST", body: JSON.stringify(corpo) }));
    const r = await pedir({ brand: cora, preferencias: pref });
    expect(r.status).toBe(200);
    const { mockups } = await r.json();
    expect(mockups.length).toBeGreaterThanOrEqual(6);
    expect((await pedir({ brand: cora })).status).toBe(200);
    expect((await pedir({ brand: cora, preferencias: { perfil_alvo: "inexistente" } })).status).toBe(200);
    expect((await pedir({ brand: { nome: "x" } })).status).toBe(400);
    expect(llm.chamadas).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("escolhas dos mockups no motor", () => {
  const [a, b, c] = padroes;
  const escolhas: EscolhasMockups = { gostei: [escolhaDoMockup({ padrao_id: c.id, formato: c.formato, tipo_gancho: c.tipo_gancho, template: c.template_sugerido })], nao_quero: [escolhaDoMockup({ padrao_id: a.id, formato: a.formato, tipo_gancho: a.tipo_gancho, template: a.template_sugerido })] };

  it("preferencias aceitam mockups; sem escolha, nada muda", () => {
    expect(preferenciasSchema.parse({ mockups: escolhas }).mockups?.gostei[0].padrao_id).toBe(c.id);
    expect(ordenarPelasEscolhas(padroes, (p) => p, undefined)).toBe(padroes);
    expect(formatosPelasEscolhas(["carrossel", "citacao"], undefined)).toEqual(["carrossel", "citacao"]);
    expect(estilosParaContexto({ gostei: [], nao_quero: [] })).toBeNull();
  });

  it("biblioteca: 'gostei' sobe para o topo e 'não quero' sai", () => {
    const o = ordenarPelasEscolhas(padroes, (p: PadraoViral) => p, escolhas);
    expect(o[0].id).toBe(c.id);
    expect(o.some((p) => p.id === a.id)).toBe(false);
    expect(o.some((p) => p.id === b.id)).toBe(true);
  });

  it("rodízio: formato de 'gostei' primeiro; formato só com 'não quero' sai; nunca esvazia", () => {
    const e: EscolhasMockups = {
      gostei: [{ padrao_id: "citacao--polemica", formato: "citacao", tipo_gancho: "polemica", template: "citacao" }],
      nao_quero: [{ padrao_id: "print-tweet--polemica", formato: "print-tweet", tipo_gancho: "polemica", template: "print-x" }],
    };
    const f = formatosPelasEscolhas(["carrossel", "print_de_tweet", "citacao", "estatico"], e);
    expect(f[0]).toBe("citacao");
    expect(f).not.toContain("print_de_tweet");
    expect(formatosPelasEscolhas(["print_de_tweet"], { gostei: [], nao_quero: e.nao_quero })).toEqual(["print_de_tweet"]);
  });

  it("CONTEXTO e pauta: estilos escolhidos com nome legível e abertura preferida por post", () => {
    const p = preferenciasSchema.parse({ ...pref, mockups: escolhas });
    const ctx = montarContexto(cora, p, { quantidade: 3 });
    expect(ctx.estilos_escolhidos?.preferidos[0]).toMatch(/com abertura de/);
    expect(ctx.estilos_escolhidos?.evitar).toHaveLength(1);
    expect("estilos_escolhidos" in montarContexto(cora, pref, {})).toBe(false);
    const pauta = pautaDoLote(ctx, 3, p.mockups);
    expect(pauta.every((x) => x.abertura_preferida)).toBe(true);
    expect(pedidoDoPost(pauta, 0)).toMatch(/abertura preferida: /);
  });

  it("primeira pauta: o CONTEXTO leva os estilos e a biblioteca já sem o padrão recusado", async () => {
    llm.resposta = JSON.stringify({ posts: [{ post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Planilha não é controle", slides_ou_arte: [{ titulo: "Planilha não é controle", texto: "x" }, { titulo: "b", texto: "c" }], legenda: "Planilha não é controle financeiro, é esperança. E isso custa caro para quem tem loja.", hashtags: [], origem_tema: "founder" }], roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
    const p = preferenciasSchema.parse({ ...pref, mockups: escolhas });
    await analisar({ ...cora, url: "https://mock-escolhas.com.br", dominio: "mock-escolhas.com.br" }, { quantidade: 1, identificadores: [], preferencias: p });
    const prompt = llm.prompts[0];
    expect(prompt).toContain('"estilos_escolhidos"');
    const refs = JSON.parse(prompt.replace(/^CONTEXTO:\n/, "")).referencias_nicho as { padrao: string }[];
    expect(refs.length).toBeGreaterThan(3);
    expect(refs[0].padrao).toBe(c.nome);
    expect(refs.some((r) => r.padrao === a.nome)).toBe(false);
  });
});
