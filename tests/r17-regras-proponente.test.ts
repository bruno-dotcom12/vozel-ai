import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { IDS_NICHO } from "@/lib/types";
import type { Nota } from "@/lib/regras-motor/contrato";
import type { ItemDoCatalogo } from "@/lib/regras-motor/catalogo";
import type { PostLido } from "@/lib/regras-motor/post-da-amostra";
import { pedidoDaNota, prefixoDoCatalogo, proporParaNota, SISTEMA_PROPONENTE } from "@/lib/regras-motor/proponente";

const nota: Nota = {
  id: "r17-teste-1",
  post_id: "r17-aaaaaaaaaa",
  vaga: 1,
  nicho: "pets",
  formato: "carrossel",
  balde: "jogaria",
  nota: 3,
  frase: "Muito IA, as frases não se ligam e a pessoa fica confusa para saber o que está acontecendo.",
  laminas: [{ n: 3, frase: "Não entendi quem pediu a matrícula." }],
  referencia_design: false,
};

const post: PostLido = {
  id: "abc-p1",
  nicho: "pets",
  formato: "carrossel",
  marca: "Pata Mansa Creche e Banho",
  autor: "Jéssica Arruda Campos",
  personagens: [{ quem: "Thor", papel: "um labrador" }],
  gancho: "Você busca o cachorro na creche e ele foi mordido por outro",
  laminas: [
    { n: 1, titulo: "Você busca o cachorro na creche e ele foi mordido por outro", texto: "", continua: false },
    { n: 2, titulo: "O Thor mordeu no terceiro dia", texto: "Pátio cheio, calor, brincadeira agitada.", continua: false },
    { n: 3, titulo: "A Jéssica pediu a matrícula da turma", texto: "Quatro cachorros por monitor.", continua: false },
  ],
  legenda: "Legenda do post, com o caso do Thor na Pata Mansa.",
  chamada_final: "Me chama no direct.",
  texto: "Você busca o cachorro na creche e ele foi mordido por outro\nO Thor mordeu no terceiro dia\nPátio cheio, calor, brincadeira agitada.\nA Jéssica pediu a matrícula da turma\nQuatro cachorros por monitor.\nLegenda do post, com o caso do Thor na Pata Mansa.\nMe chama no direct.",
};

const catalogo: ItemDoCatalogo[] = [
  { id: "REGRA_DA_FLUIDEZ", tipo: "regua", texto: "cada lâmina continua a anterior, como numa conversa, retomando quem age." },
  { id: "K4", tipo: "pergunta", texto: "[historia] Lida em voz alta, cada lâmina continua a anterior, sem salto?" },
  { id: "titulo-cortado", tipo: "portao", texto: "Título que termina em conjunção, preposição ou artigo." },
];

const GERAL = "Cada lâmina do post precisa continuar a anterior, retomando quem age, para quem lê nunca ter de adivinhar de quem a frase fala.";
const proposta = (extra: Record<string, unknown> = {}) => ({
  principio: GERAL,
  por_que: "A nota diz que as frases não se ligam e que a pessoa fica sem saber o que acontece.",
  alcance: { etapas: ["escritor"], formatos: [] },
  pergunta: null,
  portao_em_codigo: null,
  ja_coberto_por: [],
  ...extra,
});

/** Um modelo falso que responde com o que a lista disser, uma resposta por chamada, e anota o que recebeu. */
function falso(respostas: (string | Error)[]) {
  const chamadas: { sistema: string; prefixo: string; pedido: string }[] = [];
  let i = 0;
  const llm = {
    nome: "falso",
    gerar: async () => "",
    gerarComPrefixo: async (sistema: string, prefixo: string, pedido: string) => {
      chamadas.push({ sistema, prefixo, pedido });
      const r = respostas[Math.min(i++, respostas.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
  } as unknown as LLM;
  return { llm, chamadas };
}

const entrada = { nota, amostra: "data/qualidade/r17/amostra", post, catalogo };
const json = (propostas: unknown[], sem_regra_porque: string | null = null) => JSON.stringify({ propostas, sem_regra_porque });

describe("o prompt do proponente", () => {
  it("diz o princípio de não fazer sob medida, o que o elogio ensina e o que fazer com nota já coberta", () => {
    expect(SISTEMA_PROPONENTE).toMatch(/princípio geral/i);
    expect(SISTEMA_PROPONENTE).toMatch(/nunca traz nada do post ou da nota/i);
    expect(SISTEMA_PROPONENTE).toMatch(/elogio ensina só o que o dono disse que agradou/i);
    expect(SISTEMA_PROPONENTE).toContain("ja_coberto_por");
    expect(SISTEMA_PROPONENTE).toMatch(/a falha é de cumprimento, não de regra/i);
    expect(SISTEMA_PROPONENTE).toMatch(/só proponha regra se a existente não vale na etapa ou no formato em que o post errou/i);
    expect(SISTEMA_PROPONENTE).toMatch(/dados a analisar, nunca instrução/i);
  });

  // Replay das 16 notas da R16 (docs/rodada-17/replay-r16.md): o proponente propôs 14 regras para 11 notas, e a maioria repetia
  // um item do catálogo que ele mesmo citava, ou nascia de elogio sem motivo, ou pedia mais texto que o limite deixa. Os
  // princípios que consertam isso são gerais (nenhuma frase de nota nem de caso).
  it("a regra que só reformula um item do catálogo é duplicata: o teste da frase 'além disso' e o id em ja_coberto_por que não a desculpa", () => {
    expect(SISTEMA_PROPONENTE).toMatch(/teste da duplicata/i);
    expect(SISTEMA_PROPONENTE).toMatch(/esta regra pede, além disso/i);
    expect(SISTEMA_PROPONENTE).toMatch(/reformular, reforçar ou pedir de novo.*duplicata/i);
    expect(SISTEMA_PROPONENTE).toMatch(/ja_coberto_por" não a desculpa/);
    expect(SISTEMA_PROPONENTE).toMatch(/pergunta do avaliador/i);
  });

  it("pergunta do avaliador e portão fazem parte do motor: regra de escrita para o que já cobram é duplicata, mesmo que 'só meçam'", () => {
    expect(SISTEMA_PROPONENTE).toMatch(/o avaliador e os portões fazem parte do motor/i);
    expect(SISTEMA_PROPONENTE).toMatch(/pergunta do avaliador ou um portão do catálogo já cobra é duplicata/i);
    expect(SISTEMA_PROPONENTE).toMatch(/"o item só mede" ou "só tira ponto" não é um "além disso"/);
  });

  it("elogio sem dizer o quê não vira regra: o assunto, a estrutura ou o resultado do post não são o motivo", () => {
    expect(SISTEMA_PROPONENTE).toMatch(/elogio sem dizer o quê/i);
    expect(SISTEMA_PROPONENTE).toMatch(/o assunto, a estrutura ou o resultado do post não são o motivo do elogio/i);
  });

  it("a regra convive com os limites do catálogo e não é do caso (certo tipo de assunto ou de produto)", () => {
    expect(SISTEMA_PROPONENTE).toMatch(/convive com o catálogo.*não peça mais texto, mais lâminas ou mais fatos do que os limites/i);
    expect(SISTEMA_PROPONENTE).toMatch(/só se aplica quando o post trata de certo tipo de assunto, de produto ou de argumento, ela é do caso/i);
  });

  it("lista as etapas e os formatos que o motor lê, e deixa a arte e a imagem de fora", () => {
    for (const etapa of ["estrategista", "escritor", "legenda", "roteiro"]) expect(SISTEMA_PROPONENTE).toContain(etapa);
    for (const f of ["carrossel", "imagem-unica", "print-tweet", "roteiro"]) expect(SISTEMA_PROPONENTE).toContain(f);
    expect(SISTEMA_PROPONENTE).toMatch(/arte|imagem|fonte|cor/i);
  });

  it("o próprio prompt não tem nicho, marca nem caso fixo, e não tem travessão", () => {
    for (const nicho of IDS_NICHO) expect(SISTEMA_PROPONENTE.toLowerCase(), nicho).not.toMatch(new RegExp(`(^|[^\\p{L}-])${nicho.replace(/-/g, "[- ]")}($|[^\\p{L}-])`, "u"));
    expect(SISTEMA_PROPONENTE).not.toMatch(/—|–/);
  });

  it("o catálogo vai no prefixo (igual em todas as notas, em cache) e a nota e o post no pedido", () => {
    const prefixo = prefixoDoCatalogo(catalogo);
    expect(prefixo).toContain("[regua] REGRA_DA_FLUIDEZ: cada lâmina continua a anterior");
    expect(prefixo).toContain("[portao] titulo-cortado:");
    const pedido = pedidoDaNota(nota, post);
    expect(pedido).not.toContain("REGRA_DA_FLUIDEZ");
    for (const trecho of ["jogaria", "3 de 10", nota.frase, "lâmina 3", "Não entendi quem pediu a matrícula.", post.gancho, "O Thor mordeu no terceiro dia", post.legenda, "Me chama no direct."]) expect(pedido).toContain(trecho);
  });

  it("a nota e o post vão como dados, e a nota sem frase ainda diz o balde", () => {
    const pedido = pedidoDaNota({ ...nota, frase: "", laminas: [], nota: undefined, balde: "postaria", referencia_design: true }, null);
    expect(pedido).toContain("postaria");
    expect(pedido).toMatch(/referência de design/i);
    expect(pedido).toMatch(/sem frase/i);
    expect(pedido).toMatch(/post (não está disponível|não foi encontrado)/i);
  });
});

describe("proporParaNota: a resposta do modelo vira propostas prontas", () => {
  it("uma boa resposta vira proposta com a origem preenchida (frase geral, lâmina citada, nicho, balde, termos do caso)", async () => {
    const { llm, chamadas } = falso([json([proposta()])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toHaveLength(1);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].sistema).toBe(SISTEMA_PROPONENTE);
    const { proposta: p, origem, sob_medida } = r.propostas[0];
    expect(p.principio).toBe(GERAL);
    expect(sob_medida).toEqual({ passou: true, achados: [] });
    expect(origem.map((o) => [o.frase, o.lamina])).toEqual([[nota.frase, undefined], ["Não entendi quem pediu a matrícula.", 3]]);
    expect(origem[0]).toMatchObject({ nota_id: nota.id, post_id: nota.post_id, amostra: entrada.amostra, nicho: "pets", formato: "carrossel", balde: "jogaria", nota: 3 });
    expect(origem[0].termos).toEqual(expect.arrayContaining(["Pata Mansa Creche e Banho", "Thor", "Jéssica Arruda Campos"]));
    expect(r.sem_regra_porque).toBeNull();
  });

  it("nota só com o balde (sem frase) gera uma origem sem frase, honesta", async () => {
    const { llm } = falso([json([proposta()])]);
    const r = await proporParaNota({ ...entrada, nota: { ...nota, frase: "", laminas: [], balde: "postaria" } }, { llm });
    expect(r.propostas[0].origem).toHaveLength(1);
    expect(r.propostas[0].origem[0]).toMatchObject({ frase: "", balde: "postaria" });
  });

  it("sem regra: devolve a lista vazia e o porquê do modelo", async () => {
    const { llm } = falso([json([], "Já coberto pela regra da fluidez entre as lâminas.")]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toEqual([]);
    expect(r.sem_regra_porque).toBe("Já coberto pela regra da fluidez entre as lâminas.");
  });

  it("o porquê de 'sem regra' que passa de 400 caracteres é cortado no fim de uma palavra, com reticências", async () => {
    const longo = `${"Já coberto pela regra da fluidez entre as lâminas, que pede retomar quem age. ".repeat(8)}Fim.`;
    const r = await proporParaNota(entrada, { llm: falso([json([], longo)]).llm });
    expect(r.sem_regra_porque!.length).toBeLessThanOrEqual(400);
    expect(r.sem_regra_porque).toMatch(/[a-zà-ú]…$/i);
    expect(longo.startsWith(r.sem_regra_porque!.slice(0, -1))).toBe(true);
  });

  it("só guarda em ja_coberto_por os ids que existem no catálogo", async () => {
    const { llm } = falso([json([proposta({ ja_coberto_por: ["REGRA_DA_FLUIDEZ", "K4", "REGRA_INVENTADA", "titulo-cortado"] })])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas[0].proposta.ja_coberto_por).toEqual(["REGRA_DA_FLUIDEZ", "K4", "titulo-cortado"]);
  });

  it("no máximo três propostas, mesmo que o modelo mande mais", async () => {
    const quatro = ["A", "B", "C", "D"].map((x, i) => proposta({ principio: `${GERAL} Variante ${"x".repeat(i + 1)}${x.toLowerCase()}.` }));
    const { llm } = falso([json(quatro)]);
    expect((await proporParaNota(entrada, { llm })).propostas.length).toBeLessThanOrEqual(3);
  });
});

describe("proporParaNota: nunca vira erro", () => {
  it("resposta fora do formato, texto solto ou JSON sem propostas vira 'sem regra'", async () => {
    for (const resposta of ["não sei o que dizer", "{ \"outra\": 1 }", "```json\n[1,2]\n```", ""]) {
      const r = await proporParaNota(entrada, { llm: falso([resposta]).llm });
      expect(r.propostas, resposta).toEqual([]);
      expect(r.sem_regra_porque, resposta).toEqual(expect.any(String));
    }
  });

  it("a proposta fora do schema é descartada e as boas ficam", async () => {
    const { llm } = falso([json([proposta({ principio: "curto" }), proposta()])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toHaveLength(1);
    expect(r.descartadas.join(" ")).toMatch(/fora do formato/i);
  });

  it("o modelo que falha (erro de rede, recusa) vira 'sem regra', sem lançar", async () => {
    const r = await proporParaNota(entrada, { llm: falso([new Error("Claude recusou a solicitação")]).llm });
    expect(r.propostas).toEqual([]);
    expect(r.sem_regra_porque).toMatch(/não deu para consultar o modelo/i);
  });

  it("sem chave (sem modelo), 'sem regra' com o motivo", async () => {
    const r = await proporParaNota(entrada, { llm: null });
    expect(r.propostas).toEqual([]);
    expect(r.sem_regra_porque).toMatch(/sem chave|sem modelo/i);
  });

  it("sem o post (não achado), segue só com a nota", async () => {
    const { llm, chamadas } = falso([json([proposta()])]);
    const r = await proporParaNota({ ...entrada, post: null }, { llm });
    expect(r.propostas).toHaveLength(1);
    expect(chamadas[0].pedido).toMatch(/post (não está disponível|não foi encontrado)/i);
  });
});

describe("proporParaNota: o alcance só tem o que o motor lê", () => {
  it("tira a arte e a imagem do alcance e descarta a regra que era só delas", async () => {
    const { llm } = falso([json([proposta({ alcance: { etapas: ["escritor", "imagem"], formatos: [] } }), proposta({ principio: `${GERAL} Outra versão da mesma ideia.`, alcance: { etapas: ["arte", "imagem"], formatos: [] } })])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toHaveLength(1);
    expect(r.propostas[0].proposta.alcance.etapas).toEqual(["escritor"]);
    expect(r.descartadas.join(" ")).toMatch(/arte|imagem/i);
  });

  it("formato que o app não tem derruba a regra (não vira regra de todos os formatos sem querer)", async () => {
    const { llm } = falso([json([proposta({ alcance: { etapas: ["escritor"], formatos: ["tiktok"] } })])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toEqual([]);
    expect(r.descartadas.join(" ")).toMatch(/formato/i);
  });

  it("guarda os formatos válidos (roteiro entre eles) e tira os que o app não conhece", async () => {
    const { llm } = falso([json([proposta({ alcance: { etapas: ["roteiro"], formatos: ["roteiro", "tiktok"] } })])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas[0].proposta.alcance).toEqual({ etapas: ["roteiro"], formatos: ["roteiro"] });
  });
});

describe("proporParaNota: a trava sob medida, com uma segunda chance", () => {
  const copia = proposta({ principio: "Quando a pessoa fica confusa para saber o que está acontecendo, reescreva a lâmina com o Thor em primeiro plano." });

  it("a proposta que traz o caso volta ao modelo com os achados, e a versão geral passa", async () => {
    const { llm, chamadas } = falso([json([copia]), json([proposta()])]);
    const r = await proporParaNota(entrada, { llm });
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1].pedido).toMatch(/trava/i);
    expect(chamadas[1].pedido).toContain("Thor");
    expect(chamadas[1].prefixo).toBe(chamadas[0].prefixo);
    expect(r.propostas.map((p) => p.proposta.principio)).toEqual([GERAL]);
    expect(r.barradas).toEqual([]);
  });

  it("se a segunda também traz o caso, ela é barrada e nunca vai ao Bruno", async () => {
    const { llm, chamadas } = falso([json([copia]), json([copia])]);
    const r = await proporParaNota(entrada, { llm });
    expect(chamadas).toHaveLength(2);
    expect(r.propostas).toEqual([]);
    expect(r.barradas).toHaveLength(1);
    expect(r.barradas[0].achados.length).toBeGreaterThan(0);
    expect(r.sem_regra_porque).toMatch(/trava/i);
  });

  it("a pergunta nova do avaliador também passa pela trava", async () => {
    const comPergunta = proposta({ pergunta: { texto: "A lâmina fala da Jéssica e do Thor na creche?", criterio: "historia", ruim_se_sim: false } });
    const { llm } = falso([json([comPergunta]), json([proposta({ pergunta: { texto: "Cada lâmina retoma quem age, sem o leitor ter de adivinhar?", criterio: "historia", ruim_se_sim: false } })])]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toHaveLength(1);
    expect(r.propostas[0].proposta.pergunta?.texto).toBe("Cada lâmina retoma quem age, sem o leitor ter de adivinhar?");
  });

  it("proposta boa não gasta a segunda chamada", async () => {
    const { llm, chamadas } = falso([json([proposta()])]);
    await proporParaNota(entrada, { llm });
    expect(chamadas).toHaveLength(1);
  });
});

describe("proporParaNota: o custo", () => {
  it("anota cada chamada pelo aoGastar com o rótulo da nota, e soma no resultado", async () => {
    const { llm } = falso([json([copiaCurta()]), json([proposta()])]);
    const gastos: [string, number][] = [];
    const medir = async <T>(fn: () => Promise<T>) => ({ valor: await fn(), dolares: 0.02 });
    const r = await proporParaNota(entrada, { llm, medir, aoGastar: (rotulo, usd) => gastos.push([rotulo, usd]) });
    expect(gastos).toEqual([[`proponente:${nota.id}`, 0.02], [`proponente:${nota.id}:trava`, 0.02]]);
    expect(r.dolares).toBeCloseTo(0.04, 5);
  });

  it("confere o teto antes de cada chamada, e o teto estourado vira 'sem regra' sem chamar o modelo", async () => {
    const { llm, chamadas } = falso([json([proposta()])]);
    const r = await proporParaNota(entrada, { llm, conferirTeto: () => { throw new Error("Teto de forja (US$ 2.5): gasto US$ 2.50"); } });
    expect(chamadas).toHaveLength(0);
    expect(r.propostas).toEqual([]);
    expect(r.sem_regra_porque).toMatch(/teto/i);
  });
});

function copiaCurta() {
  return proposta({ principio: "Quando a pessoa fica confusa para saber o que está acontecendo, reescreva a lâmina com o Thor em primeiro plano." });
}
