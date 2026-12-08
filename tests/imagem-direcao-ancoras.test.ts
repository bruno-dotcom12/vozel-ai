// Rodada 10 (Lente): a cena da capa respeita o lugar, o bicho, o objeto e o tema do post. Casos reais das notas do
// Bruno (data/qualidade/notas-bruno-r8b.json): 103 Pantanal com savana africana, 54 Pantanal só com binóculos, 98 a
// shih tzu Pipoca virou golden e border collie, 123 creche de Cuiabá com arquitetura mediterrânea, 114 contabilidade
// com planta de arquitetura e compasso.
import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import {
  ancorasDaEntrada,
  cenaInfiel,
  direcaoPorRegra,
  escreverDirecao,
  montarPromptDirecao,
  montarPromptImagem,
  problemasDaCena,
  type EntradaImagem,
} from "@/lib/imagem/direcao";

const PALETA = { primaria: "#1f6f4a", secundaria: "#f2b134", destaque: "#c2452d", fundo: "#ffffff", texto: "#111111" };

function entrada(marca: string, nicho: string, gancho: string, slides: string[], resumo?: string): EntradaImagem {
  return {
    post: {
      id: `p-${marca}`, gancho, formato: "carrossel", rede_principal: "instagram", template: "capa-gancho",
      slides: slides.map((s) => {
        const [titulo, ...resto] = s.split(": ");
        return { titulo, texto: resto.join(": ") };
      }),
    } as EntradaImagem["post"],
    brand: { nome: marca, dominio: "exemplo.com.br", paleta: PALETA },
    contexto: { nicho, resumo },
  };
}

// Nota 103 (nota 5): "a capa é IA de savana africana com jipe e acácia, não é Pantanal".
const PANTANAL_ONCA = entrada("Pantanal Raiz Expedições", "turismo", "5 coisas que fizeram um pai de 68 anos chorar com uma onça", [
  "5 coisas que fizeram um pai de 68 anos chorar com uma onça: O que a gente aprendeu com a viagem do Marcelo, do pai dele e da filha de 9 anos. Deslize.",
  "A cena: O Marcelo, de Cuiabá, foi com o pai de 68 e a filha de 9. O guia Zé Carlos parou o carro três vezes só para o pai tirar foto de uma onça.",
  "4. Sair cedo: Bicho aparece de manhã cedo e no fim da tarde. Saímos antes do sol, quando quase todo pacote ainda está parado.",
]);
// Nota 54: "imagem de binóculos em cima de uma mesa... sem bicho e sem lugar".
const PANTANAL_HORARIO = entrada("Pantanal Raiz Expedições", "turismo", "Viagem ao Pantanal não é ruim pela falta de bicho.", [
  "Pantanal Raiz Expedições: Viagem ao Pantanal não é ruim por falta de bicho. É ruim por excesso de gente e horário errado.",
]);
// Nota 98: "a capa mostra golden e border collie, não a personagem".
const PIPOCA = entrada("Pata Mansa Creche e Banho", "pets", "Quem diria que a Pipoca ia puxar a coleira até a porta da creche?", [
  "A Pipoca tinha pânico de creche. Hoje puxa a coleira na porta: O que eu fiz com ela, em 4 passos que você pode usar com o seu cachorro.",
  "Ela chegou com medo: A Marilene tem a Pipoca, uma shih tzu de 4 anos. Só de falar em creche, a Pipoca travava.",
], "Creche e banho para cães em Cuiabá (MT).");
// Nota 123: "IA com arquitetura mediterrânea que não parece Cuiabá".
const SEM_ENERGIA = entrada("Pata Mansa Creche e Banho", "pets", "Faltou energia com 40 cachorros no calor. O que a gente fez", [
  "Sábado à tarde, sem ventilador: Em 2023 uma tempestade derrubou a energia da creche. Tinha 40 cachorros lá e estava um calor absurdo.",
], "Creche e banho para cães em Cuiabá (MT).");
// Nota 114: "Imagem IA de planta de arquitetura com compasso, não tem nada a ver com contabilidade".
const CONTABIL = entrada("Contábil Barão Geraldo", "contabilidade", "Vou desenhar no papel o imposto do seu negócio. Comenta CONTA.", [
  "Contábil Barão Geraldo: Vou desenhar no papel o imposto do seu negócio. Comenta CONTA e a gente faz a simulação com os seus números.",
]);

const SAVANA = "Golden hour on the African savanna: a safari jeep parked under a lone acacia tree, warm dust in the air, a seamless deep green (#1f6f4a) sky gradient, calm lower third.";
const PANTANAL_BOM = "Documentary wildlife photograph at sunrise in the Pantanal wetlands of Brazil: a jaguar resting on a riverbank among water hyacinths, mist over the slow river, deep green (#1f6f4a) gallery forest, calm water in the lower third.";
const BINOCULOS = "Editorial still life of a pair of binoculars and a straw hat on a wooden table, soft morning light, deep green (#1f6f4a) backdrop, calm lower third.";
const GOLDEN = "A golden retriever and a border collie playing in a sunny yard, warm light, deep green (#1f6f4a) fence, calm lower third.";
const SHIH_TZU = "A small shih tzu dog walking happily toward an open daycare gate, tail up, warm afternoon light, deep green (#1f6f4a) walls, calm lower third.";
const MEDITERRANEO = "Dogs resting in the shade of a Mediterranean courtyard with terracotta tiles and whitewashed arches, buckets of water, warm light.";
const PLANTA = "Art-directed still life of an architectural floor plan with a drafting compass and a pencil on a deep green (#1f6f4a) desk, hard light.";
const PAPEL = "Art-directed still life of a single blank sheet of paper with a hand-drawn arrow splitting into two paths of colored string, a pencil resting beside it, deep green (#1f6f4a) seamless backdrop, calm lower third.";

describe("âncoras do post", () => {
  it("Pantanal pelo nome da marca e a onça pelo texto; Cuiabá (de onde o cliente é) não troca o lugar", () => {
    const a = ancorasDaEntrada(PANTANAL_ONCA);
    expect(a.lugar?.nome).toBe("Pantanal");
    expect(a.bichos.map((b) => b.nome)).toEqual(["onça"]);
  });

  it("raça citada vale mais que 'cachorro'; Cuiabá do resumo vira lugar só de apoio", () => {
    const a = ancorasDaEntrada(PIPOCA);
    expect(a.bichos.map((b) => b.nome)).toEqual(["shih tzu"]);
    expect(a.lugar).toMatchObject({ nome: "Cuiabá", exigido: false });
  });

  it("pet sem bicho nomeado: o nicho pede um cachorro ou gato na cena", () => {
    const a = ancorasDaEntrada(entrada("Pata Mansa", "pets", "Três perguntas antes de escolher a creche", ["Pergunta 1: quem cuida à noite?"]));
    expect(a.bichos.map((b) => b.nome)).toEqual(["pet"]);
  });

  it("post sem lugar nem bicho (fintech): nenhuma âncora", () => {
    const a = ancorasDaEntrada(entrada("Cobra Fácil", "fintech", "R$ 6 mil perdidos numa sexta de extrato", ["Conferência 1: o pago que não caiu"]));
    expect(a).toMatchObject({ lugar: null, bichos: [] });
    expect(cenaInfiel(PAPEL, a)).toEqual([]);
  });
});

describe("cenaInfiel: casos reais", () => {
  it("103: savana africana, jipe e acácia no lugar do Pantanal, e sem a onça", () => {
    const p = cenaInfiel(SAVANA, ancorasDaEntrada(PANTANAL_ONCA));
    expect(p.join(" ")).toMatch(/savanna/);
    expect(p.join(" ")).toMatch(/acacia/);
    expect(p.join(" ")).toMatch(/jaguar/);
    expect(cenaInfiel(PANTANAL_BOM, ancorasDaEntrada(PANTANAL_ONCA))).toEqual([]);
  });

  it("54: binóculos na mesa, sem o Pantanal", () => {
    expect(cenaInfiel(BINOCULOS, ancorasDaEntrada(PANTANAL_HORARIO)).join(" ")).toMatch(/Pantanal/);
  });

  it("98: golden e border collie no lugar da shih tzu", () => {
    const p = cenaInfiel(GOLDEN, ancorasDaEntrada(PIPOCA)).join(" ");
    expect(p).toMatch(/shih tzu/);
    expect(p).toMatch(/golden retriever|border collie/);
    expect(cenaInfiel(SHIH_TZU, ancorasDaEntrada(PIPOCA))).toEqual([]);
  });

  it("123: pátio mediterrâneo para uma creche de Cuiabá", () => {
    expect(cenaInfiel(MEDITERRANEO, ancorasDaEntrada(SEM_ENERGIA)).join(" ")).toMatch(/mediterranean/i);
  });

  it("114: planta de arquitetura com compasso na contabilidade; na arquitetura, pode", () => {
    expect(cenaInfiel(PLANTA, ancorasDaEntrada(CONTABIL)).join(" ")).toMatch(/floor plan|drafting/);
    expect(cenaInfiel(PAPEL, ancorasDaEntrada(CONTABIL))).toEqual([]);
    const arq = entrada("Ateliê Marisol", "arquitetura", "A sogra dormiu duas semanas no escritório e não percebeu", ["Como 62 m² viraram escritório e quarto: a planta"]);
    expect(cenaInfiel(PLANTA, ancorasDaEntrada(arq))).toEqual([]);
  });

  it("problemasDaCena junta texto, corpo em close e fidelidade (a capa pronta do motor passa pelo mesmo crivo)", () => {
    expect(problemasDaCena(SAVANA, PANTANAL_ONCA).length).toBeGreaterThan(0);
    expect(problemasDaCena(PANTANAL_BOM, PANTANAL_ONCA)).toEqual([]);
    expect(problemasDaCena("A laptop screen on a desk in the Pantanal with a jaguar outside", PANTANAL_ONCA)).toContain("laptop");
  });
});

const llmSequencia = (...respostas: string[]): LLM & { gerar: ReturnType<typeof vi.fn> } => {
  let i = 0;
  return { nome: "teste", gerar: vi.fn(async () => JSON.stringify({ estilo: "fotografia", cena: respostas[Math.min(i++, respostas.length - 1)] })) };
};

describe("escreverDirecao com âncoras", () => {
  it("a IA manda as âncoras no pedido e a cena infiel ganha uma segunda chance com o motivo", async () => {
    const pedido = JSON.parse(montarPromptDirecao(PANTANAL_ONCA));
    expect(pedido.ancoras.lugar).toMatch(/Pantanal/);
    expect(pedido.ancoras.bichos).toEqual(["jaguar"]);
    const llm = llmSequencia(SAVANA, PANTANAL_BOM);
    const d = await escreverDirecao(PANTANAL_ONCA, llm);
    expect(d).toMatchObject({ cena: PANTANAL_BOM, origem: "ia" });
    expect(String(llm.gerar.mock.calls[1][1])).toMatch(/savanna/);
  });

  it("se a IA insiste na savana, a regra monta a cena pelas âncoras (Pantanal e onça)", async () => {
    const d = await escreverDirecao(PANTANAL_ONCA, llmSequencia(SAVANA, SAVANA));
    expect(d.origem).toBe("regra");
    expect(d.cena).toMatch(/jaguar/);
    expect(d.cena).toMatch(/Pantanal/);
    expect(cenaInfiel(d.cena, ancorasDaEntrada(PANTANAL_ONCA))).toEqual([]);
  });

  it("sem IA: a regra de pets sempre tem o bicho, e a raça quando o post diz", () => {
    for (let v = 0; v < 3; v++) {
      expect(cenaInfiel(direcaoPorRegra({ ...SEM_ENERGIA, variacao: v }).cena, ancorasDaEntrada(SEM_ENERGIA)), `variação ${v}`).toEqual([]);
      expect(direcaoPorRegra({ ...PIPOCA, variacao: v }).cena).toMatch(/shih tzu/);
    }
  });
});

describe("prompt da imagem com as âncoras (vale também para a cena pronta do motor)", () => {
  it("Pantanal: cenário e bicho fixos e a lista do que não pode", () => {
    const p = montarPromptImagem(PANTANAL_ONCA, { estilo: "fotografia", cena: PANTANAL_BOM, origem: "ia" });
    expect(p).toMatch(/Setting: the Pantanal/);
    expect(p).toMatch(/jaguar/);
    expect(p).toMatch(/savanna/);
  });

  it("contabilidade: nada de planta de arquitetura; post sem âncora fica como antes", () => {
    expect(montarPromptImagem(CONTABIL, { estilo: "fotografia", cena: PAPEL, origem: "ia" })).toMatch(/floor plans?/);
    const semAncora = entrada("Cobra Fácil", "fintech", "R$ 6 mil perdidos numa sexta de extrato", ["Conferência 1: o pago que não caiu"]);
    expect(montarPromptImagem(semAncora, { estilo: "fotografia", cena: PAPEL, origem: "ia" })).not.toMatch(/Setting:|must be clearly visible|belongs? to another/);
  });
});
