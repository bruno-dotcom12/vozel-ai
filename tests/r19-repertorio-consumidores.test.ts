// Rodada 19 (Forja, Onda 2): o escritor, as reescritas e o avaliador de cada vaga só recebem as regras escolhidas para ela, mais
// as marcadas "sempre". O post e o roteiro guardam `regras_usadas`; sem esse campo (sem a chave), valem todas, como sempre valeram.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pautaDosRoteiros, pedidoDoPost, pedidoDoResto, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import { saidaMotorSchema, saidaParaAnaliseIA } from "@/lib/motor/saida";
import { corrigirTiques } from "@/lib/aprendizado/tiques";
import { reescreverPost } from "@/lib/motor/ciclo";
import { reescreverAlvos, type AlvosDaCirurgia } from "@/lib/motor/cirurgia";
import { corrigirTiquesDosRoteiros } from "@/lib/motor/tiques-roteiro";
import { aplicarPortaoRoteiros } from "@/lib/qualidade/portao-roteiro-ia";
import { postDoRoteiro } from "@/lib/qualidade/avaliador";
import { pecaDoPost } from "@/lib/qualidade/avaliador/subjetivo";
import { comRepertorioPadrao, escolhidasDosRoteiros, regrasDosItens } from "@/lib/regras-motor/repertorio";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import type { ResultadoChecagem } from "@/lib/qualidade/checagem-ia";
import type { PostGerado, Rede } from "@/lib/types";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

let n = 0;
const regra = (principio: string, etapas: Etapa[], formatos: string[] = [], sempre = false): RegraMotor => {
  const quando = new Date(Date.UTC(2026, 9, 1, 10, 0, ++n)).toISOString();
  const alcance = { etapas, formatos, ...(sempre ? { sempre: true } : {}) };
  return novaRegra({ estado: "ligada", principio, alcance, proposta: propostaExemplo({ principio, alcance }), decidida_em: quando, ligada_em: quando });
};
const P_A = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P_B = "Cada lâmina continua a anterior, com o sujeito retomado, como quem conta a um amigo, sem pular de assunto.";
const P_FIXA = "A legenda repete só a chamada final e conta o resto com palavras novas, sem copiar as lâminas do post.";
const A = regra(P_A, ["escritor", "legenda"]);
const B = regra(P_B, ["escritor", "legenda"]);
const FIXA = regra(P_FIXA, ["escritor", "legenda"], [], true);
const todas = [A, B, FIXA];

const R_A = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";
const R_B = "No vídeo, cada cena mostra o que a fala diz, sem deixar a imagem sozinha contando outra coisa.";
const VA = regra(R_A, ["roteiro"]);
const VB = regra(R_B, ["roteiro"]);

const gravador = (resposta = "{}") => {
  const chamadas: { sistema: string; prompt: string }[] = [];
  const llm: LLM = { nome: "falso", gerar: async (sistema, prompt) => (chamadas.push({ sistema, prompt }), resposta) };
  return { llm, chamadas };
};
const postBase = (extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "O Simples sobre o lucro",
  slides: [{ titulo: "O Simples sobre o lucro", texto: "" }, { titulo: "1. Pague pelo faturamento", texto: "O Simples incide sobre o faturamento." }, { titulo: "2. Guarde as notas", texto: "Anote tudo." }, { titulo: "3. Fale com o contador", texto: "Toda semana. Salve para o fechamento." }],
  legendas: { instagram: "O Simples sobre o lucro.\n\nSalve e use no fechamento do mês." } as Record<Rede, string>,
  hashtags: [], padrao_inspirador: "", por_que: "", ...extra,
});
const roteiroBase = (extra: Partial<RoteiroVideo> = {}): RoteiroVideo => ({
  id: "v1", titulo: "Três sinais de filtro sujo", rede: "instagram", duracao_seg: 45, gancho: "Pois é, todo mês alguém me pergunta isso. Seu ar pinga água?", gancho_tela: "Seu ar pinga água?",
  cenas: [
    { fala: "Abri o filtro. Simples assim.", tela: "Filtro de 6 meses", como_gravar: "Mostre o filtro sujo em close, na mão." },
    { fala: "Primeiro sinal: cheiro de mofo quando liga.", tela: "1. Cheiro de mofo" },
    { fala: "Segundo: o ar sai fraco mesmo no máximo.", tela: "2. Ar fraco" },
    { fala: "Terceiro: pinga água na parede.", tela: "3. Pinga água" },
  ],
  chamada_final: "Salve e confira o seu antes do verão.", legenda: "Quanto tempo faz que você não olha o filtro do ar?\n\nConta aqui embaixo.", ...extra,
});
const semIa = async (rs: RoteiroVideo[]): Promise<ResultadoChecagem[]> => rs.map((r) => ({ post_id: r.id, status: "pulado", problemas: [], ms: 0 }));
const alvos: AlvosDaCirurgia = { laminas: [1], legenda: true, gatilhos: [], motivos: new Map([[1, ["a lâmina repete a anterior"]]]) };

/** O que cada passo seguinte manda ao modelo, com a escolha da vaga (ids) ou sem ela. */
const PASSOS: { nome: string; rodar: (usadas: string[] | undefined) => Promise<string>; regras: RegraMotor[]; escolhida: RegraMotor; outra: RegraMotor }[] = [
  {
    nome: "tiques em trechos", regras: todas, escolhida: A, outra: B,
    rodar: async (u) => { const g = gravador(JSON.stringify({ trechos: [] })); await corrigirTiques([postBase({ gancho: "Gancho comum", slides: [{ titulo: "Gancho comum", texto: "Não é sorte. É método." }], ...(u ? { regras_usadas: u } : {}) })], g.llm, { regras: todas }); return g.chamadas[0].prompt; },
  },
  {
    nome: "tiques no post inteiro", regras: todas, escolhida: A, outra: B,
    rodar: async (u) => { const g = gravador(JSON.stringify({ posts: [] })); await corrigirTiques([postBase(u ? { regras_usadas: u } : {})], g.llm, { regras: todas, soSaude: true, voltas: 1, alemDisso: () => [{ corrigir: "troque lucro por faturamento", aviso: "fato" }] }); return g.chamadas[0].prompt; },
  },
  {
    nome: "ciclo (reescreverPost)", regras: todas, escolhida: A, outra: B,
    rodar: async (u) => { const g = gravador(JSON.stringify({ posts: [], gancho: "x", slides: [], legendas: {} })); await reescreverPost(g.llm, postBase(u ? { regras_usadas: u } : {}), [{ criterio: "gancho", motivo: "sem virada." }], { regras: todas }); return g.chamadas[0].prompt; },
  },
  {
    nome: "cirurgia (reescreverAlvos)", regras: todas, escolhida: A, outra: B,
    rodar: async (u) => { const g = gravador(JSON.stringify({ laminas: [], legenda: "" })); await reescreverAlvos(g.llm, postBase(u ? { regras_usadas: u } : {}), alvos, { regras: todas }); return g.chamadas[0].prompt; },
  },
  {
    nome: "tiques dos roteiros", regras: [VA, VB], escolhida: VA, outra: VB,
    rodar: async (u) => { const g = gravador(JSON.stringify({ textos: [] })); await corrigirTiquesDosRoteiros([roteiroBase({ gancho: "Seu ar pinga água? O filtro pede socorro.", ...(u ? { regras_usadas: u } : {}) })], g.llm, { regras: [VA, VB] }); return g.chamadas[0].prompt; },
  },
  {
    nome: "portão dos roteiros", regras: [VA, VB], escolhida: VA, outra: VB,
    rodar: async (u) => { const g = gravador(JSON.stringify({ roteiros: [] })); await aplicarPortaoRoteiros([roteiroBase(u ? { regras_usadas: u } : {})], g.llm, {}, { checar: semIa, regras: [VA, VB] }); return g.chamadas[0].prompt; },
  },
];

describe.each(PASSOS)("a reescrita $nome", (p) => {
  const fixas = p.regras.filter((r) => r.alcance.sempre);
  it("sem escolha guardada (sem a chave), leva todas as regras, como sempre levou", async () => {
    const prompt = await p.rodar(undefined);
    for (const r of p.regras) expect(prompt).toContain(r.principio);
  });

  it("com a escolha da vaga, leva só a escolhida e as 'sempre'", async () => {
    const prompt = await p.rodar([p.escolhida.id]);
    expect(prompt).toContain(p.escolhida.principio);
    expect(prompt).not.toContain(p.outra.principio);
    for (const r of fixas) expect(prompt).toContain(r.principio);
  });

  it("com a escolha vazia, não leva nenhuma do repertório (só as 'sempre')", async () => {
    const prompt = await p.rodar([]);
    expect(prompt).not.toContain(p.escolhida.principio);
    expect(prompt).not.toContain(p.outra.principio);
    for (const r of fixas) expect(prompt).toContain(r.principio);
  });
});

describe("o pedido de cada vaga leva só as regras que o estrategista escolheu para ela", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
  const ctx = montarContexto(cora, pref, {});
  const pauta = pautaDoLote(ctx, 3, null, {}, null);
  const roteiros = pautaDosRoteiros(ctx, pauta, 2);

  it("sem regras_escolhidas na vaga, todas (o motor de antes)", () => {
    const pedido = pedidoDoPost(pauta, 0, { regras: todas });
    for (const r of todas) expect(pedido).toContain(r.principio);
  });

  it("com regras_escolhidas, só as escolhidas e as 'sempre'; a vaga ao lado leva as dela", () => {
    const p = pauta.map((x, i) => ({ ...x, regras_escolhidas: i === 0 ? [A.id] : i === 1 ? [B.id] : [] }));
    const p1 = pedidoDoPost(p, 0, { regras: todas });
    expect(p1).toContain(P_A);
    expect(p1).not.toContain(P_B);
    expect(p1).toContain(P_FIXA);
    const p2 = pedidoDoPost(p, 1, { regras: todas });
    expect(p2).toContain(P_B);
    expect(p2).not.toContain(P_A);
    const p3 = pedidoDoPost(p, 2, { regras: todas });
    expect(p3).not.toContain(P_A);
    expect(p3).not.toContain(P_B);
    expect(p3).toContain(P_FIXA);
  });

  it("o roteiro leva as dele; o pedido dos roteiros juntos, a união das escolhidas (ou todas, sem escolha)", () => {
    const comEscolha = roteiros.map((r, i) => ({ ...r, regras_escolhidas: i === 0 ? [VA.id] : [] }));
    const r1 = pedidoDoRoteiro(pauta, comEscolha, 0, null, { regras: [VA, VB] });
    expect(r1).toContain(R_A);
    expect(r1).not.toContain(R_B);
    const r2 = pedidoDoRoteiro(pauta, comEscolha, 1, null, { regras: [VA, VB] });
    expect(r2).not.toContain(R_A);
    expect(r2).not.toContain(R_B);
    const juntos = pedidoDoResto(pauta, "roteiros", null, { regras: [VA, VB], escolhidas: escolhidasDosRoteiros(comEscolha) });
    expect(juntos).toContain(R_A);
    expect(juntos).not.toContain(R_B);
    const semEscolha = pedidoDoResto(pauta, "roteiros", null, { regras: [VA, VB], escolhidas: escolhidasDosRoteiros(roteiros) });
    expect(semEscolha).toContain(R_A);
    expect(semEscolha).toContain(R_B);
  });
});

describe("escolhidasDosRoteiros, regrasDosItens e comRepertorioPadrao", () => {
  it("escolhidasDosRoteiros: a união das escolhidas; sem nenhuma escolha guardada, undefined", () => {
    expect(escolhidasDosRoteiros([{}, {}])).toBeUndefined();
    expect(escolhidasDosRoteiros(undefined)).toBeUndefined();
    expect([...(escolhidasDosRoteiros([{ regras_escolhidas: ["a"] }, { regras_escolhidas: ["b", "a"] }]) ?? [])].sort()).toEqual(["a", "b"]);
    expect(escolhidasDosRoteiros([{ regras_escolhidas: [] }])).toEqual([]);
  });

  it("regrasDosItens: todas se algum item não tem escolha; senão, as da união mais as 'sempre'", () => {
    expect(regrasDosItens(todas, [{ regras_usadas: [A.id] }, {}])).toBe(todas);
    expect(regrasDosItens(todas, [{ regras_usadas: [A.id] }, { regras_usadas: [] }]).map((r) => r.id)).toEqual([A.id, FIXA.id]);
    expect(regrasDosItens(undefined, [{ regras_usadas: [] }])).toBeUndefined();
  });

  it("comRepertorioPadrao: com regra de repertório, a vaga sem escolha fica com lista vazia; sem regra de repertório, nada muda", () => {
    const vagas = [{ x: 1, regras_escolhidas: [A.id] }, { x: 2 }];
    expect(comRepertorioPadrao(vagas, todas)).toEqual([{ x: 1, regras_escolhidas: [A.id] }, { x: 2, regras_escolhidas: [] }]);
    expect(comRepertorioPadrao(vagas, [FIXA])).toBe(vagas);
    expect(comRepertorioPadrao(vagas, [])).toBe(vagas);
    expect(comRepertorioPadrao(vagas, undefined)).toBe(vagas);
    expect(comRepertorioPadrao(vagas, [{ ...A, estado: "desligada" }])).toBe(vagas);
  });
});

describe("o post e o roteiro guardam as regras que receberam", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
  const post = { post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes", gancho: "Você sabe quanto cada boleto atrasado custa?", slides_ou_arte: [{ titulo: "Você sabe quanto cada boleto atrasado custa?", texto: "" }, { titulo: "A conta", texto: "R$ 11 mil em 3 meses." }], legenda: "Legenda.", hashtags: [], chamada_final: "", por_que_funciona: "" };
  const roteiro = { roteiro_id: "origem-v1", titulo: "t", rede: "instagram", duracao_seg: 40, gancho: "Você sabe quanto custa?", gancho_tela: "Quanto custa?", cenas: [{ fala: "Abri a planilha." }, { fala: "Olha a conta." }], chamada_final: "Comenta CONTA.", legenda: "Legenda." };
  const bruto = saidaMotorSchema.parse({ posts: [post], roteiros: [roteiro] });
  const base = { brand: cora.brand, palpite: "fintech" as const, quantidade: 4, redes: ["instagram"] as Rede[] };

  it("regras_usadas da pauta chega ao post (inclusive a lista vazia); sem ela, o post não ganha o campo", () => {
    expect(saidaParaAnaliseIA(bruto, { ...base, pautaPorPostId: new Map([["p1", { rede: "instagram", regras_usadas: [A.id] }]]) }).extrasPosts[0].regras_usadas).toEqual([A.id]);
    expect(saidaParaAnaliseIA(bruto, { ...base, pautaPorPostId: new Map([["p1", { rede: "instagram", regras_usadas: [] }]]) }).extrasPosts[0].regras_usadas).toEqual([]);
    expect(saidaParaAnaliseIA(bruto, { ...base, pautaPorPostId: new Map([["p1", { rede: "instagram" }]]) }).extrasPosts[0]).not.toHaveProperty("regras_usadas");
  });

  it("o roteiro leva regras_usadas pelo id que o código deu a ele; sem o mapa, não ganha o campo", () => {
    const r = saidaParaAnaliseIA(bruto, { ...base, regrasPorRoteiro: new Map([["origem-v1", [VA.id]]]) });
    expect(r.roteiros?.[0]).toMatchObject({ regras_usadas: [VA.id] });
    expect(saidaParaAnaliseIA(bruto, base).roteiros?.[0]).not.toHaveProperty("regras_usadas");
  });
});

describe("o avaliador de cada vaga só faz a pergunta da regra que ela recebeu", () => {
  const comPergunta = (principio: string): RegraMotor => ({ ...regra(principio, ["escritor"]), pergunta: { texto: `A peça segue este princípio: ${principio}`, criterio: "utilidade", ruim_se_sim: false } });
  const PA = comPergunta(P_A);
  const PB = comPergunta(P_B);
  const entrada = { regras: [PA, PB] } as never;

  it("sem escolha guardada, as duas perguntas; com escolha, só a da regra escolhida; vazia, nenhuma", () => {
    expect(pecaDoPost(postBase(), entrada).regras?.map((r) => r.id)).toEqual([PA.id, PB.id]);
    expect(pecaDoPost(postBase({ regras_usadas: [PA.id] }), entrada).regras?.map((r) => r.id)).toEqual([PA.id]);
    expect(pecaDoPost(postBase({ regras_usadas: [] }), entrada).regras).toEqual([]);
  });

  it("o roteiro vira post para o avaliador levando a escolha dele", () => {
    expect(postDoRoteiro(roteiroBase({ regras_usadas: [VA.id] })).regras_usadas).toEqual([VA.id]);
    expect(postDoRoteiro(roteiroBase())).not.toHaveProperty("regras_usadas");
  });
});
